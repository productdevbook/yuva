import Foundation
import os

enum SessionError: Error, Equatable {
    case signedOut
    case refused(String?)
}

/// One workspace's sign-in: sends its requests and keeps its tokens fresh, one refresh at a time.
actor Session {
    struct Clock: Sendable {
        var now: @Sendable () -> Date = { Date() }
        var pause: @Sendable (Duration) async throws -> Void = { try await Task.sleep(for: $0) }
    }

    // The server takes the same refresh token again for 60 seconds after its first use, so an answer that
    // got lost is asked for again well within them.
    private static let retryPauses: [Duration] = [.seconds(1), .seconds(3)]
    private static let retryWindow: TimeInterval = 40
    private static let log = Logger(subsystem: "Yuva", category: "session")

    let id: String
    private let api: APIClient
    private let oauth: OAuthClient
    private let store: any SecretStore
    private let clock: Clock
    private var tokens: Tokens?
    private var refreshing: Task<Tokens, any Error>?
    private var closed = false

    init(id: String, server: Server, transport: any Transport, store: any SecretStore, clock: Clock) {
        self.id = id
        self.api = APIClient(server: server, transport: transport)
        self.oauth = OAuthClient(server: server, transport: transport)
        self.store = store
        self.clock = clock
    }

    func send<T: Decodable & Sendable>(_ request: APIRequest, as type: T.Type = T.self) async throws -> T {
        try APIClient.decoder.decode(type, from: await data(for: request))
    }

    func data(for request: APIRequest) async throws -> Data {
        var tokens = try current()
        if tokens.expiresAt.timeIntervalSince(clock.now()) < 60 { tokens = try await refreshed(after: tokens) }
        do {
            return try await api.send(request, accessToken: tokens.access)
        } catch let error as APIError where error.status == 401 {
            tokens = try await refreshed(after: tokens)
            return try await api.send(request, accessToken: tokens.access)
        }
    }

    /// Ends the session on this device and returns the refresh token to revoke, when there is one.
    func close() async -> String? {
        closed = true
        _ = try? await refreshing?.value
        let last = try? tokens ?? store.value(Tokens.self, for: id)
        tokens = nil
        do {
            try store.delete(id)
        } catch {
            Self.log.error("Tokens were not deleted: \(String(describing: error), privacy: .public)")
        }
        return last?.refresh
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
        let latest = try current()
        if latest.access != stale.access { return latest }
        // Not a child of the caller: a screen that goes away must not cancel a refresh the server has begun.
        let task = Task {
            defer { refreshing = nil }
            return try await withBackgroundTime { try await self.exchange(latest) }
        }
        refreshing = task
        return try await task.value
    }

    private func exchange(_ old: Tokens) async throws -> Tokens {
        do {
            let new = try await grant(for: old).tokens(at: clock.now())
            tokens = new
            do {
                try store.set(new, for: id)
            } catch {
                Self.log.error("Tokens were not saved: \(String(describing: error), privacy: .public)")
            }
            return new
        } catch let failure as OAuthFailure where failure.error == "invalid_grant" {
            tokens = nil
            try? store.delete(id)
            throw SessionError.signedOut
        } catch let failure as OAuthFailure where failure.error == "invalid_client" {
            throw SessionError.refused(failure.errorDescription)
        }
    }

    private func grant(for old: Tokens) async throws -> OAuthClient.Grant {
        let started = clock.now()
        var pauses = Self.retryPauses[...]
        while true {
            do {
                return try await oauth.refresh(old.refresh)
            } catch let error where Self.answerMayBeLost(error) {
                guard let pause = pauses.popFirst(), clock.now().timeIntervalSince(started) < Self.retryWindow else { throw error }
                try await clock.pause(pause)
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
