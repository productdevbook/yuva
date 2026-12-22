import Foundation
import Observation
import os

/// The signed-in workspaces across servers.
@MainActor @Observable
final class Accounts {
    struct Dependencies {
        var transport: any Transport = URLSessionTransport()
        var tokens: any SecretStore = Keychain(service: "tokens")
        var revocations: any SecretStore = Keychain(service: "revocations")
        var file = AccountFile.standard
        var clock = Session.Clock()
    }

    enum Trouble: Equatable {
        case offline
        case failed(String?)
    }

    struct ServerGroup: Identifiable {
        let server: Server
        var accounts: [Account]
        var id: String { server.issuer }
    }

    private(set) var items: [Account] = []
    private(set) var troubles: [Account.ID: Trouble] = [:]
    /// A workspace that was taken off the list because the person is no longer a member.
    var removed: Account?
    var selection: Account.ID? {
        didSet { if selection != oldValue { save() } }
    }

    @ObservationIgnored private var sessions: [Account.ID: Session] = [:]
    @ObservationIgnored private let dependencies: Dependencies
    @ObservationIgnored private let log = Logger(subsystem: "Yuva", category: "accounts")

    init(_ dependencies: Dependencies = Dependencies()) {
        self.dependencies = dependencies
        do {
            let saved = try dependencies.file.load() ?? SavedAccounts()
            items = saved.accounts
            selection = saved.selection
            // Tokens outlive the app's own files when it is deleted, and nothing lists them then.
            let known = Set(items.map(\.id))
            for key in try dependencies.tokens.keys() where !known.contains(key) { try dependencies.tokens.delete(key) }
        } catch {
            log.error("Accounts were not loaded: \(String(describing: error), privacy: .public)")
        }
    }

    var servers: [ServerGroup] {
        items.reduce(into: []) { groups, account in
            if let index = groups.firstIndex(where: { $0.server == account.server }) {
                groups[index].accounts.append(account)
            } else {
                groups.append(ServerGroup(server: account.server, accounts: [account]))
            }
        }
    }

    func account(_ id: Account.ID?) -> Account? { items.first { $0.id == id } }

    /// Sends the requests of one workspace.
    func session(_ id: Account.ID) -> Session? {
        if let session = sessions[id] { return session }
        guard let account = account(id) else { return nil }
        let session = Session(
            id: id, server: account.server, transport: dependencies.transport, store: dependencies.tokens, clock: dependencies.clock
        )
        sessions[id] = session
        return session
    }

    // MARK: Signing in

    /// Signs in to one workspace. `browser` opens the server's page and returns the address it ends at.
    func signIn(
        at address: String, workspaceID: String? = nil, deviceName: String, browser: (URL) async throws -> URL
    ) async throws {
        let server = try await ServerCheck(transport: dependencies.transport).run(address)
        let oauth = OAuthClient(server: server, transport: dependencies.transport)
        let pkce = PKCE(), state = PKCE.random()
        let callback = try await browser(
            oauth.authorizationURL(pkce: pkce, state: state, deviceName: deviceName, workspaceID: workspaceID)
        )
        let code = try oauth.code(from: callback, state: state)
        do {
            let grant = try await oauth.exchange(code: code, verifier: pkce.verifier)
            do {
                try await add(grant, server: server)
            } catch {
                await revoke(Revocation(server: server, refresh: grant.refreshToken))
                throw error
            }
        } catch is URLError {
            throw SignInError.unreachable(server.name)
        } catch let failure as OAuthFailure {
            throw failure.errorDescription.map { SignInError.refused($0) } ?? SignInError.failed
        } catch APIError.problem(let problem) {
            throw problem.detail.map { SignInError.refused($0) } ?? SignInError.failed
        }
    }

    private func add(_ grant: OAuthClient.Grant, server: Server) async throws {
        guard let memberID = grant.memberId else { throw SignInError.failed }
        let now = dependencies.clock.now()
        let api = APIClient(server: server, transport: dependencies.transport)
        let me = try APIClient.decoder.decode(Me.self, from: await api.send(Me.request, accessToken: grant.accessToken))
        guard let account = Account(server: server, memberID: memberID, me: me, at: now) else { throw SignInError.failed }

        let replaced = await session(account.id)?.close()
        try dependencies.tokens.set(grant.tokens(at: now), for: account.id)
        sessions[account.id] = nil
        troubles[account.id] = nil
        if let index = items.firstIndex(where: { $0.id == account.id }) {
            items[index] = account
        } else {
            items.append(account)
        }
        selection = account.id
        save()
        if let replaced { await revoke(Revocation(server: server, refresh: replaced)) }
    }

    // MARK: Signing out

    func signOut(_ id: Account.ID) async {
        guard let account = account(id), let session = session(id) else { return }
        forget(id)
        guard let refresh = await session.close() else { return }
        await revoke(Revocation(server: account.server, refresh: refresh))
    }

    private func forget(_ id: Account.ID) {
        items.removeAll { $0.id == id }
        sessions[id] = nil
        troubles[id] = nil
        if selection == id { selection = nil }
        save()
    }

    /// Kept in the Keychain until the server has answered, so signing out offline still ends the grant.
    private func revoke(_ revocation: Revocation) async {
        let key = UUID().uuidString
        try? dependencies.revocations.set(revocation, for: key)
        await send(revocation, key: key)
    }

    private func send(_ revocation: Revocation, key: String) async {
        let oauth = OAuthClient(server: revocation.server, transport: dependencies.transport)
        do {
            try await withBackgroundTime { try await oauth.revoke(revocation.refresh) }
        } catch is OAuthFailure {
        } catch {
            return
        }
        try? dependencies.revocations.delete(key)
    }

    private func sendRevocations() async {
        for key in (try? dependencies.revocations.keys()) ?? [] {
            guard let revocation = try? dependencies.revocations.value(Revocation.self, for: key) else { continue }
            await send(revocation, key: key)
        }
    }

    // MARK: Staying current

    func refreshAll() async {
        await withTaskGroup { group in
            group.addTask { await self.sendRevocations() }
            for id in items.map(\.id) { group.addTask { await self.refresh(id) } }
        }
    }

    func refresh(_ id: Account.ID) async {
        guard let account = account(id), account.state != .signedOut, let session = session(id) else { return }
        let result: Result<Me, any Error>
        do {
            result = .success(try await session.send(Me.request))
        } catch {
            result = .failure(error)
        }
        guard sessions[id] === session, let index = items.firstIndex(where: { $0.id == id }) else { return }
        switch result {
        case .success(let me):
            guard let current = Account(server: account.server, memberID: account.memberID, me: me, at: dependencies.clock.now()) else {
                return await leave(id)
            }
            items[index] = current
            troubles[id] = nil
            save()
        case .failure(let error):
            await handle(error, of: id)
        }
    }

    /// Every screen of a workspace hands its failed requests here; the state they mean applies to that workspace only.
    func handle(_ error: any Error, of id: Account.ID) async {
        switch error {
        case SessionError.signedOut:
            set(.signedOut, of: id)
        case SessionError.refused(let detail):
            set(.refused(detail), of: id)
        case APIError.problem(let problem) where problem.code == "not_a_member":
            await leave(id)
        case APIError.problem(let problem) where problem.code == "sso_required":
            set(.ssoRequired, of: id)
        case APIError.problem(let problem) where problem.code == "member_apps_disabled":
            set(.refused(problem.detail), of: id)
        case is CancellationError:
            return
        case let error as URLError:
            if error.code != .cancelled { troubles[id] = .offline }
        case APIError.problem(let problem):
            troubles[id] = .failed(problem.detail)
        default:
            troubles[id] = .failed(nil)
        }
    }

    private func set(_ state: Account.State, of id: Account.ID) {
        guard let index = items.firstIndex(where: { $0.id == id }) else { return }
        items[index].state = state
        troubles[id] = nil
        save()
    }

    private func leave(_ id: Account.ID) async {
        removed = account(id)
        await signOut(id)
    }

    private func save() {
        do {
            try dependencies.file.save(SavedAccounts(accounts: items, selection: selection))
        } catch {
            log.error("Accounts were not saved: \(String(describing: error), privacy: .public)")
        }
    }
}
