import Foundation
import os

enum SessionError: Error, Equatable {
    case signedOut
    case refused(String?)
    case notReplaced
}

/// One workspace's sign-in: sends its requests and keeps its tokens fresh. It lives on when the workspace is signed
/// out or in again, so that refreshing, replacing and closing always wait for each other.
actor Session {
    struct Clock: Sendable {
        var now: @Sendable () -> Date = { Date() }
        var pause: @Sendable (Duration) async throws -> Void = { try await Task.sleep(for: $0) }
    }

    // The server takes the same refresh token again for 60 seconds after its first use, so an answer that
    // got lost is asked for again well within them, also when the connection is gone for a while.
    private static let retryPauses: [Duration] = [.seconds(1), .seconds(3)]
    private static let reconnectPause = Duration.seconds(3)
    private static let retryWindow: TimeInterval = 40
    private static let savePauses: [Duration] = [.milliseconds(100), .milliseconds(500)]
    private static let log = Logger(subsystem: "Yuva", category: "session")

    let id: String
    private let server: Server
    private let api: APIClient
    private let oauth: OAuthClient
    private let store: any SecretStore
    private let revocations: Revocations
    private let clock: Clock
    private var tokens: Tokens?
    // Received but not in the Keychain yet. Using it would spend the saved one for good, so it waits to be saved.
    private var unsaved: Tokens?
    private var refreshing: Task<Tokens, any Error>?
    private var lastInLine: Task<Void, Never>?
    private var closed = false

    init(
        id: String, server: Server, transport: any Transport, store: any SecretStore, revocations: Revocations, clock: Clock
    ) {
        self.id = id
        self.server = server
        self.api = APIClient(server: server, transport: transport)
        self.oauth = OAuthClient(server: server, transport: transport)
        self.store = store
        self.revocations = revocations
        self.clock = clock
    }

    func send<T: Decodable & Sendable>(_ request: APIRequest, as type: T.Type = T.self) async throws -> T {
        try APIClient.decoder.decode(type, from: await data(for: request))
    }

    func data(for request: APIRequest) async throws -> Data {
        try await authorized { [api] in try await api.send(request, accessToken: $0) }
    }

    func connect(_ request: APIRequest) async throws -> any Socket {
        try await authorized { [api] in try await api.connect(request, accessToken: $0) }
    }

    private func authorized<T: Sendable>(_ work: @Sendable (String) async throws -> T) async throws -> T {
        var tokens = try current()
        if tokens.expiresAt.timeIntervalSince(clock.now()) < 60 { tokens = try await refreshed(after: tokens) }
        do {
            return try await work(tokens.access)
        } catch let error as APIError where error.status == 401 {
            tokens = try await refreshed(after: tokens)
            return try await work(tokens.access)
        }
    }

    var isSignedIn: Bool { (try? current()) != nil }

    /// Ends the session on this device and returns its sign-out, to be sent, unless one is noted already. The tokens
    /// stay in the store when the sign-out cannot be saved: nothing else could end the grant later. See `settle`.
    func close(isNoted: Bool = false) async -> Revocations.Note? {
        closed = true
        return try? await inLine { session in
            let last = isNoted ? nil : session.latest
            let note = last.map { session.revocations.note(Revocation(server: session.server, refresh: $0.refresh)) }
            session.closed = true
            session.tokens = nil
            session.unsaved = nil
            if note?.isSaved == false { return note }
            do {
                try session.store.delete(session.id)
            } catch {
                Self.log.error("Tokens were not deleted: \(String(describing: error), privacy: .public)")
            }
            return note
        }.value
    }

    /// Notes the sign-out that could not be saved when the session was closed.
    func settle() async {
        guard closed else { return }
        _ = await inLine { session in
            if session.closed { session.revocations.take(session.id, on: session.server, from: session.store) }
        }.result
    }

    /// Takes the tokens of a new sign-in and returns the old one's sign-out, to be sent. When either cannot be
    /// saved it throws and the old sign-in goes on.
    func replace(with new: Tokens) async throws -> Revocations.Note? {
        try await inLine { session in
            let note = session.latest.map {
                session.revocations.note(Revocation(server: session.server, refresh: $0.refresh, signIn: $0.signIn))
            }
            if note?.isSaved == false { throw SessionError.notReplaced }
            do {
                try session.store.set(new, for: session.id)
            } catch {
                if let note { session.revocations.drop(note) }
                throw error
            }
            session.tokens = new
            session.unsaved = nil
            session.closed = false
            return note
        }.value
    }

    private var latest: Tokens? { unsaved ?? tokens ?? (try? store.value(Tokens.self, for: id)) }

    /// Runs after everything already in line. Not a child of the caller: a screen that goes away must not cancel a
    /// refresh the server has begun.
    private func inLine<T: Sendable>(_ work: @escaping @Sendable (isolated Session) async throws -> T) -> Task<T, any Error> {
        let previous = lastInLine
        let task = Task {
            await previous?.value
            return try await work(self)
        }
        lastInLine = Task { _ = await task.result }
        return task
    }

    private func current() throws -> Tokens {
        if closed { throw SessionError.signedOut }
        if let tokens { return tokens }
        guard let saved = try store.value(Tokens.self, for: id) else { throw SessionError.signedOut }
        tokens = saved
        return saved
    }

    private func refreshed(after stale: Tokens) async throws -> Tokens {
        if let refreshing { return try await refreshing.value }
        let task = inLine { session in
            defer { session.refreshing = nil }
            let latest = try session.current()
            if latest.access != stale.access { return latest }
            return try await withBackgroundTime { try await session.exchange(latest) }
        }
        refreshing = task
        return try await task.value
    }

    private func exchange(_ old: Tokens) async throws -> Tokens {
        if let unsaved { return try await save(unsaved) }
        do {
            var new = try await grant(for: old).tokens(at: clock.now())
            new.signIn = old.signIn
            unsaved = new
            return try await save(new)
        } catch let failure as OAuthFailure where failure.error == "invalid_grant" {
            tokens = nil
            try? store.delete(id)
            throw SessionError.signedOut
        } catch let failure as OAuthFailure where failure.error == "invalid_client" {
            throw SessionError.refused(failure.errorDescription)
        }
    }

    private func save(_ new: Tokens) async throws -> Tokens {
        var pauses = Self.savePauses[...]
        while true {
            do {
                try store.set(new, for: id)
                tokens = new
                unsaved = nil
                return new
            } catch {
                Self.log.error("Tokens were not saved: \(String(describing: error), privacy: .public)")
                guard let pause = pauses.popFirst() else { throw error }
                try await clock.pause(pause)
            }
        }
    }

    private func grant(for old: Tokens) async throws -> OAuthClient.Grant {
        let last = clock.now().addingTimeInterval(Self.retryWindow)
        var pauses = Self.retryPauses[...]
        var mayBeSpent = false
        while true {
            do {
                return try await oauth.refresh(old.refresh)
            } catch {
                let next: Duration? = if Self.answerMayBeLost(error) {
                    pauses.popFirst()
                } else if mayBeSpent, let error = error as? URLError, error.code != .cancelled {
                    Self.reconnectPause
                } else {
                    nil
                }
                guard let next, clock.now().addingTimeInterval(next / .seconds(1)) <= last else { throw error }
                mayBeSpent = true
                try await clock.pause(next)
            }
        }
    }

    private static func answerMayBeLost(_ error: any Error) -> Bool {
        switch error {
        case let error as URLError:
            ![.notConnectedToInternet, .cannotFindHost, .cannotConnectToHost, .dataNotAllowed, .cancelled].contains(error.code)
        case let error as APIError:
            error.status >= 500 || error.status == 200
        default:
            false
        }
    }
}
