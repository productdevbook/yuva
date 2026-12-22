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

    /// Called when an account was signed in, or signed out or removed.
    @ObservationIgnored var onSignIn: (Account.ID, Bool) -> Void = { _, _ in }
    /// Called when something written has left an outbox.
    @ObservationIgnored var onGone: (Outgoing.ID) -> Void = { _ in }

    // One for each account for as long as the app runs, also after a sign-out: see Session.
    @ObservationIgnored private var sessions: [Account.ID: Session] = [:]
    @ObservationIgnored private var outboxes: [Account.ID: Outbox] = [:]
    @ObservationIgnored private var caches: [Account.ID: ConversationCache] = [:]
    // Counts the times an account was signed in, signed out or removed, so that an answer from before is not applied.
    @ObservationIgnored private var changes: [Account.ID: Int] = [:]
    @ObservationIgnored private let dependencies: Dependencies
    @ObservationIgnored private let revocations: Revocations
    // Notes of sign-ins that are not finished. They are sent only when the app ends or the sign-in fails before it is.
    @ObservationIgnored private var unfinished: Set<String> = []
    @ObservationIgnored private let log = Logger(subsystem: "Yuva", category: "accounts")

    init(_ dependencies: Dependencies = Dependencies()) {
        self.dependencies = dependencies
        revocations = Revocations(store: dependencies.revocations)
        do {
            let saved = try dependencies.file.load() ?? SavedAccounts()
            items = saved.accounts
            selection = saved.selection
            // Tokens outlive the app's own files when it is deleted, and nothing lists them then.
            let known = Set(items.map(\.id))
            for key in try dependencies.tokens.keys() where !known.contains(key) {
                revocations.take(key, on: Account.server(of: key), from: dependencies.tokens)
            }
            dependencies.file.deleteData(except: items.map(\.id))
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

    /// A number that is another one after each sign-in and sign-out of the account.
    func change(of id: Account.ID) -> Int { changes[id, default: 0] }

    var unread: Int { items.reduce(0) { $0 + ($1.state == .active ? $1.unread : 0) } }

    func setUnread(_ unread: Int, of id: Account.ID) {
        guard let index = items.firstIndex(where: { $0.id == id }), items[index].unread != unread else { return }
        items[index].unread = unread
        save()
    }

    /// Sends the requests of one workspace.
    func session(_ id: Account.ID) -> Session? {
        if let session = sessions[id] { return session }
        return account(id).map { session(id, on: $0.server) }
    }

    /// What the screens of one workspace work with.
    func workspace(_ id: Account.ID) -> Workspace? {
        guard let account = account(id), let session = session(id), let outbox = outbox(id) else { return nil }
        return Workspace(
            account: account, session: session, accounts: self, outbox: outbox, cache: cache(id), pause: dependencies.clock.pause
        )
    }

    /// What the member wrote in one workspace and the server does not have yet.
    func outbox(_ id: Account.ID) -> Outbox? {
        if let outbox = outboxes[id] { return outbox }
        guard account(id) != nil, let session = session(id) else { return nil }
        let folder = dependencies.file.data(of: id).appending(path: "Outbox", directoryHint: .isDirectory)
        let outbox = Outbox(folder: folder, clock: dependencies.clock) { [weak self] request in
            do {
                return try await session.data(for: request)
            } catch {
                if Self.concernsTheSignIn(error) { await self?.handle(error, of: id) }
                throw error
            }
        }
        outbox.onGone = { [weak self] in self?.onGone($0) }
        outboxes[id] = outbox
        return outbox
    }

    private func cache(_ id: Account.ID) -> ConversationCache {
        if let cache = caches[id] { return cache }
        let folder = dependencies.file.data(of: id).appending(path: "Cache", directoryHint: .isDirectory)
        let cache = ConversationCache(folder: folder, attachments: AttachmentFiles(account: id), now: dependencies.clock.now())
        caches[id] = cache
        return cache
    }

    private func closeCache(_ id: Account.ID) {
        cache(id).close()
        caches[id] = nil
    }

    func sendWaiting() {
        for account in items where account.state == .active { outbox(account.id)?.start() }
    }

    /// Writes down what is being written, before the app may be stopped.
    func saveDrafts() {
        for outbox in outboxes.values { outbox.save() }
    }

    private func session(_ id: Account.ID, on server: Server) -> Session {
        if let session = sessions[id] { return session }
        let session = Session(
            id: id, server: server, transport: dependencies.transport, store: dependencies.tokens, revocations: revocations,
            clock: dependencies.clock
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
            let id = UUID()
            let note = revocations.note(Revocation(server: server, refresh: grant.refreshToken, signIn: id))
            guard note.isSaved else {
                await send(note)
                throw SignInError.failed
            }
            unfinished.insert(note.key)
            defer { unfinished.remove(note.key) }
            let replaced: Revocations.Note?
            do {
                replaced = try await add(grant, as: id, server: server)
            } catch {
                await send(note)
                throw error
            }
            revocations.drop(note)
            if let replaced { await send(replaced) }
        } catch is URLError {
            throw SignInError.unreachable(server.name)
        } catch let failure as OAuthFailure {
            throw failure.errorDescription.map { SignInError.refused($0) } ?? SignInError.failed
        } catch APIError.problem(let problem) {
            throw problem.detail.map { SignInError.refused($0) } ?? SignInError.failed
        }
    }

    /// Returns the sign-out of the sign-in it replaced, to be sent.
    private func add(_ grant: OAuthClient.Grant, as signIn: UUID, server: Server) async throws -> Revocations.Note? {
        guard let memberID = grant.memberId else { throw SignInError.failed }
        let now = dependencies.clock.now()
        let api = APIClient(server: server, transport: dependencies.transport)
        let me = try APIClient.decoder.decode(Me.self, from: await api.send(Me.request, accessToken: grant.accessToken))
        guard let account = Account(server: server, memberID: memberID, me: me, at: now) else { throw SignInError.failed }

        var tokens = grant.tokens(at: now)
        tokens.signIn = signIn
        let replaced = try await session(account.id, on: server).replace(with: tokens)
        changes[account.id, default: 0] += 1
        troubles[account.id] = nil
        if let index = items.firstIndex(where: { $0.id == account.id }) {
            items[index] = account
        } else {
            items.append(account)
        }
        selection = account.id
        save()
        outbox(account.id)?.start()
        onSignIn(account.id, true)
        return replaced
    }

    // MARK: Signing out

    func signOut(_ id: Account.ID) async {
        guard let account = account(id), let session = session(id) else { return }
        // Written before the account is forgotten. A refresh may be spending this token; the server ends the grant
        // for a spent one too.
        let saved = try? dependencies.tokens.value(Tokens.self, for: id)
        let noted = saved.map { revocations.note(Revocation(server: account.server, refresh: $0.refresh)) }.flatMap { $0.isSaved ? $0 : nil }
        forget(id)
        let last = await session.close(isNoted: noted != nil)
        if let note = noted ?? last { await send(note) }
    }

    private func forget(_ id: Account.ID) {
        items.removeAll { $0.id == id }
        changes[id, default: 0] += 1
        troubles[id] = nil
        closeCache(id)
        outboxes.removeValue(forKey: id)?.clear()
        dependencies.file.deleteData(of: id)
        if selection == id { selection = nil }
        save()
        onSignIn(id, false)
    }

    /// The note stays until the server has answered, so signing out offline still ends the grant.
    private func send(_ note: Revocations.Note) async {
        let oauth = OAuthClient(server: note.revocation.server, transport: dependencies.transport)
        do {
            try await withBackgroundTime { try await oauth.revoke(note.revocation.refresh) }
        } catch is OAuthFailure {
        } catch {
            return
        }
        revocations.drop(note)
    }

    private func sendRevocations() async {
        for session in sessions.values { await session.settle() }
        for note in revocations.all() where !unfinished.contains(note.key) && !isInUse(note) { await send(note) }
    }

    /// Whether the sign-in it would end was finished after all, and only the note could not be deleted.
    private func isInUse(_ note: Revocations.Note) -> Bool {
        guard let signIn = note.revocation.signIn else { return false }
        let tokens = dependencies.tokens
        do {
            return try tokens.keys().contains { try tokens.value(Tokens.self, for: $0)?.signIn == signIn }
        } catch {
            return true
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
        let change = changes[id]
        let result: Result<Me, any Error>
        do {
            result = .success(try await session.send(Me.request))
        } catch {
            result = .failure(error)
        }
        guard changes[id] == change, self.account(id) != nil else { return }
        switch result {
        case .success(let me):
            guard show(me, of: id) else { return await leave(id) }
            outbox(id)?.start()
        case .failure(let error):
            await handle(error, of: id)
        }
    }

    /// Says whether the person is still a member.
    @discardableResult
    func show(_ me: Me, of id: Account.ID) -> Bool {
        guard let index = items.firstIndex(where: { $0.id == id && $0.state != .signedOut }) else { return true }
        let old = items[index]
        guard let current = Account(server: old.server, memberID: old.memberID, me: me, at: dependencies.clock.now()) else { return false }
        items[index] = current
        troubles[id] = nil
        save()
        return true
    }

    nonisolated static func concernsTheSignIn(_ error: any Error) -> Bool {
        switch error {
        case is SessionError: true
        case APIError.problem(let problem): ["not_a_member", "sso_required", "member_apps_disabled"].contains(problem.code)
        default: false
        }
    }

    /// Every screen of a workspace hands its failed requests here; the state they mean applies to that workspace only.
    func handle(_ error: any Error, of id: Account.ID) async {
        switch error {
        case SessionError.signedOut:
            // An answer to the sign-in before this one.
            if let session = session(id), await session.isSignedIn { return }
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
        if state == .signedOut {
            changes[id, default: 0] += 1
            closeCache(id)
        }
        items[index].state = state
        troubles[id] = nil
        save()
        if state == .signedOut { onSignIn(id, false) }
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
