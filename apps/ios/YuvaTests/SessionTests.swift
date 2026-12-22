import Foundation
import Testing
@testable import Yuva

struct SessionTests {
    private let yuva = FakeYuva()
    private let store = MemoryStore()
    private let clock = TestClock()

    private func signedIn() async throws -> Session {
        let server = Server(issuer: yuva.issuer)
        let oauth = OAuthClient(server: server, transport: yuva)
        let pkce = PKCE()
        let callback = try await yuva.approve(oauth.authorizationURL(pkce: pkce, state: "s", deviceName: "iPhone", workspaceID: nil))
        let grant = try await oauth.exchange(code: oauth.code(from: callback, state: "s"), verifier: pkce.verifier)
        try store.set(grant.tokens(at: clock.now), for: "a")
        return session()
    }

    private func session(_ clock: Session.Clock? = nil) -> Session {
        Session(
            id: "a", server: Server(issuer: yuva.issuer), transport: yuva, store: store, revocations: Revocations(store: MemoryStore()),
            clock: clock ?? self.clock.session
        )
    }

    private func saved() throws -> Tokens? { try store.value(Tokens.self, for: "a") }

    private func refreshes() async -> [String] {
        await yuva.forms("/oauth/token").filter { $0["grant_type"] == "refresh_token" }.map { $0["refresh_token"]! }
    }

    @Test func requestsAtOnceShareOneRefresh() async throws {
        let session = try await signedIn()
        await yuva.expireAccess()
        let gate = await yuva.hold("/oauth/token")
        let requests = (0..<8).map { _ in Task { try await session.send(Me.request, as: Me.self) } }
        while await yuva.count("/v1/me") < 8 { await Task.yield() }
        while await refreshes().isEmpty { await Task.yield() }
        await gate.open()
        for request in requests { _ = try await request.value }
        #expect(await refreshes() == ["rt1"])
        #expect(try saved()?.refresh == "rt2")
    }

    @Test func refreshesBeforeTheTokenExpires() async throws {
        let session = try await signedIn()
        _ = try await session.send(Me.request, as: Me.self)
        #expect(await refreshes().isEmpty)
        clock.advance(3550)
        _ = try await session.send(Me.request, as: Me.self)
        #expect(await refreshes() == ["rt1"])
        #expect(await yuva.count("/v1/me") == 2)
    }

    @Test func lostAnswerIsAskedForAgainWithTheSameToken() async throws {
        let session = try await signedIn()
        await yuva.expireAccess()
        await yuva.change { $0.lostRefreshAnswers = 2 }
        _ = try await session.send(Me.request, as: Me.self)
        #expect(await refreshes() == ["rt1", "rt1", "rt1"])
        #expect(try saved()?.refresh == "rt4")
        #expect(await yuva.liveGrants == 1)
    }

    /// The connection goes after the answer got lost and is back after `pauses` of them.
    private func gap(until pauses: Int) async throws -> Session {
        _ = try await signedIn()
        await yuva.expireAccess()
        await yuva.change { $0.lostRefreshAnswers = 1 }
        let start = clock.now
        return session(Session.Clock(now: { clock.now }, pause: { pause in
            if clock.now == start { await yuva.change { $0.offline = true } }
            clock.advance(pause / .seconds(1))
            if clock.now.timeIntervalSince(start) >= Double(1 + 3 * pauses) { await yuva.change { $0.offline = false } }
        }))
    }

    @Test func aLostAnswerIsAskedForThroughAGapInTheConnection() async throws {
        let session = try await gap(until: 5)
        _ = try await session.send(Me.request, as: Me.self)
        #expect(await refreshes() == ["rt1", "rt1"])
        #expect(try saved()?.refresh == "rt3")
    }

    @Test func aGapLongerThanTheServerWaitsEndsTheRepeating() async throws {
        let session = try await gap(until: 100)
        let start = clock.now
        await #expect(throws: URLError(.notConnectedToInternet)) { try await session.send(Me.request, as: Me.self) }
        #expect(clock.now.timeIntervalSince(start) <= 40)
        #expect(try saved()?.refresh == "rt1")
    }

    @Test func aRestartAfterALostAnswerStillSignsIn() async throws {
        let first = try await signedIn()
        await yuva.expireAccess()
        await yuva.change { $0.lostRefreshAnswers = 3 }
        await #expect(throws: URLError.self) { try await first.send(Me.request, as: Me.self) }
        #expect(try saved()?.refresh == "rt1")
        _ = try await session().send(Me.request, as: Me.self)
        #expect(await yuva.liveGrants == 1)
    }

    @Test func aScreenThatGoesAwayDoesNotStopTheRefresh() async throws {
        let session = try await signedIn()
        await yuva.expireAccess()
        let gate = await yuva.hold("/oauth/token")
        let screen = Task { try await session.send(Me.request, as: Me.self) }
        while await refreshes().isEmpty { await Task.yield() }
        screen.cancel()
        await gate.open()
        _ = await screen.result
        _ = try await session.send(Me.request, as: Me.self)
        #expect(await refreshes() == ["rt1"])
        #expect(try saved()?.refresh == "rt2")
    }

    @Test func serverErrorsKeepTheSession() async throws {
        let session = try await signedIn()
        await yuva.expireAccess()
        await yuva.change { $0.refreshStatus = 503 }
        await #expect(throws: APIError.unreadable(status: 503)) { try await session.send(Me.request, as: Me.self) }
        #expect(try saved()?.refresh == "rt1")
        await yuva.change { $0.refreshStatus = 200 }
        _ = try await session.send(Me.request, as: Me.self)
    }

    @Test func offlineIsNotRetried() async throws {
        let session = try await signedIn()
        clock.advance(4000)
        await yuva.change { $0.offline = true }
        await #expect(throws: URLError(.notConnectedToInternet)) { try await session.send(Me.request, as: Me.self) }
        #expect(try saved() != nil)
    }

    @Test func revokedGrantDeletesTheTokens() async throws {
        let session = try await signedIn()
        await yuva.endGrants(of: "m1")
        await #expect(throws: SessionError.signedOut) { try await session.send(Me.request, as: Me.self) }
        #expect(try saved() == nil)
        await #expect(throws: SessionError.signedOut) { try await session.send(Me.request, as: Me.self) }
        #expect(await refreshes().count == 1)
    }

    @Test func appsTurnedOffKeepTheTokens() async throws {
        let session = try await signedIn()
        await yuva.expireAccess()
        await yuva.change { $0.appsOff = true }
        await #expect(throws: SessionError.refused("member apps are turned off on this server")) {
            try await session.send(Me.request, as: Me.self)
        }
        #expect(try saved() != nil)
    }

    @Test func tokensThatWereNotSavedAreSavedAgainBeforeTheyAreUsed() async throws {
        let session = try await signedIn()
        await yuva.expireAccess()
        store.refuseWrites(1)
        _ = try await session.send(Me.request, as: Me.self)
        #expect(try saved()?.refresh == "rt2")
    }

    @Test func tokensThatCannotBeSavedAreNotUsed() async throws {
        let session = try await signedIn()
        await yuva.expireAccess()
        store.refuseWrites(3)
        await #expect(throws: KeychainError.self) { try await session.send(Me.request, as: Me.self) }
        #expect(await yuva.count("/v1/me") == 1)
        #expect(try saved()?.refresh == "rt1")
        _ = try await session.send(Me.request, as: Me.self)
        #expect(await refreshes() == ["rt1"])
        #expect(try saved()?.refresh == "rt2")
    }

    @Test func closingWaitsForTheRefreshAndReturnsItsToken() async throws {
        let session = try await signedIn()
        await yuva.expireAccess()
        let gate = await yuva.hold("/oauth/token")
        let request = Task { try await session.send(Me.request, as: Me.self) }
        while await refreshes().isEmpty { await Task.yield() }
        let closing = Task { await session.close() }
        while await session.isSignedIn { await Task.yield() }
        await gate.open()
        #expect(await closing.value?.revocation.refresh == "rt2")
        _ = await request.result
        #expect(try saved() == nil)
    }
}
