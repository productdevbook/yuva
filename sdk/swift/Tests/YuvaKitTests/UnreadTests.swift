import Foundation
import Testing
@testable import YuvaKit

private func otherToken() -> String {
    let payload = Data(#"{"sub":"u2"}"#.utf8).base64EncodedString().replacingOccurrences(of: "=", with: "")
    return "e30.\(payload).sig"
}

private final class Identity: @unchecked Sendable {
    var token: String? = identityToken
}

@MainActor
@Suite struct UnreadTests {
    private let server = FakeServer()
    private let store = MemoryStore()

    private func frame(_ type: String, _ data: String = "{}") -> Data {
        Data(#"{"type":"\#(type)","conversation_id":"c1","data":\#(data)}"#.utf8)
    }

    private func settled(_ client: YuvaClient) async throws {
        #expect(await until { await client.unreadRuntime.scheduled == nil })
        await client.unread.refresh()
    }

    @Test func startAndIdentifyCount() async throws {
        server.setUnread(2)
        let client = makeClient(server, store: store, identity: { identityToken })
        #expect(client.unread.messages == 0)
        try await client.start()
        #expect(await until { client.unread.messages == 2 })
        server.setUnread(3)
        try await client.identify()
        #expect(await until { client.unread.messages == 3 })
    }

    @Test(arguments: ["message.created", "conversation.created", "conversation.removed", "resync_required", "ready"])
    func aFrameCountsAgain(_ type: String) async throws {
        let client = makeClient(server, store: store)
        try await client.start()
        try await settled(client)
        server.setUnread(1)
        _ = await client.handle(frame(type, #"{"id":"c1"}"#))
        #expect(await until { client.unread.messages == 1 })
    }

    @Test func membersReadingIsNoReasonToCount() async throws {
        let client = makeClient(server, store: store)
        try await client.start()
        try await settled(client)
        let calls = server.unreadCalls.count
        _ = await client.handle(frame("read", #"{"conversation_id":"c1","read_at":"2026-01-01T00:00:00Z"}"#))
        try await Task.sleep(for: UnreadRuntime.pause * 2)
        #expect(server.unreadCalls.count == calls)
    }

    @Test func readingCountsAgain() async throws {
        server.setUnread(1)
        server.readReceipts = true
        let client = makeClient(server, store: store)
        await client.unread.refresh()
        try await client.start()
        #expect(await until { client.unread.messages == 1 })
        server.setUnread(0)
        _ = try await client.markRead(conversationId: "c1")
        #expect(await until { client.unread.messages == 0 })
    }

    @Test func aBurstIsOneRequest() async throws {
        let client = makeClient(server, store: store)
        try await client.start()
        try await settled(client)
        let calls = server.unreadCalls.count
        for _ in 0..<20 { _ = await client.handle(frame("message.created")) }
        #expect(await until { self.server.unreadCalls.count > calls })
        try await Task.sleep(for: UnreadRuntime.pause * 2)
        #expect(server.unreadCalls.count == calls + 1)
    }

    @Test func aRefreshDuringAnotherCountsOnceMore() async throws {
        let client = makeClient(server, store: store)
        try await client.start()
        try await settled(client)
        let calls = server.unreadCalls.count
        server.unreadDelay = 0.2
        server.setUnread(1)
        let first = Task { await client.unread.refresh() }
        #expect(await until { server.unreadCalls.count == calls + 1 })
        server.setUnread(2)
        async let second: Void = client.unread.refresh()
        async let third: Void = client.unread.refresh()
        _ = await (first.value, second, third)
        #expect(client.unread.messages == 2)
        #expect(server.unreadCalls.count == calls + 2)
    }

    @Test func withNothingStoredItAsksNothing() async {
        let client = makeClient(server, store: store, isForeground: true)
        await client.unread.refresh()
        #expect(client.unread.messages == 0)
        #expect(server.requests.isEmpty && server.unreadCalls.isEmpty)
        #expect(await !client.isRealtimeRunning)
    }

    @Test func afterAPushItCountsWithTheStoredSession() async {
        store.save(StoredSession(token: "saved", expiresAt: Date().addingTimeInterval(3600), visitorId: "v1"))
        server.setUnread(4)
        let client = makeClient(server, store: store)
        await client.unread.refresh()
        #expect(client.unread.messages == 4)
        #expect(server.unreadCalls.map(\.bearer) == ["saved"])
        #expect(!server.requests.contains { $0.method == "POST" })
    }

    @Test func anExpiredSessionIsResumedByItsVisitor() async {
        store.save(StoredSession(token: "old", expiresAt: Date().addingTimeInterval(-10), visitorId: "v1"))
        server.setUnread(1)
        let client = makeClient(server, store: store)
        await client.unread.refresh()
        #expect(client.unread.messages == 1)
        #expect(server.requests.map { $0.body["visitor_id"] } == ["v1"])
    }

    @Test func aRefusedSessionMakesNoVisitor() async {
        store.save(StoredSession(token: "gone", expiresAt: Date().addingTimeInterval(3600), visitorId: "v1"))
        server.refusedTokens = ["gone"]
        let client = makeClient(server, store: store)
        await client.unread.refresh()
        #expect(client.unread.messages == 0)
        #expect(!server.requests.contains { $0.method == "POST" })
    }

    @Test func aFailureKeepsTheNumberAndAnOldServerLeavesZero() async throws {
        server.setUnread(2)
        let client = makeClient(server, store: store)
        try await client.start()
        await client.unread.refresh()
        server.setUnread(0, status: 500)
        await client.unread.refresh()
        #expect(client.unread.messages == 2)
        server.setOffline(true)
        await client.unread.refresh()
        #expect(client.unread.messages == 2)
        server.setOffline(false)
        server.setUnread(0, status: 404)
        await client.unread.refresh()
        #expect(client.unread.messages == 0)
    }

    @Test func signOutIsZeroAtOnceAndALateAnswerIsDropped() async throws {
        server.setUnread(2)
        let client = makeClient(server, store: store, identity: { identityToken })
        try await client.start()
        await client.unread.refresh()
        #expect(client.unread.messages == 2)
        let calls = server.unreadCalls.count
        server.unreadDelay = 0.3
        let late = Task { await client.unread.refresh() }
        #expect(await until { server.unreadCalls.count > calls })
        await client.signOut()
        #expect(client.unread.messages == 0)
        await late.value
        #expect(client.unread.messages == 0)
        let after = server.unreadCalls.count
        await client.unread.refresh()
        #expect(client.unread.messages == 0)
        #expect(server.unreadCalls.count == after)
    }

    @Test func anotherUserStartsAtZero() async throws {
        server.setUnread(2)
        let identity = Identity()
        let client = makeClient(server, store: store, identity: { identity.token })
        try await client.start()
        await client.unread.refresh()
        #expect(client.unread.messages == 2)
        server.setUnread(0, status: 500)
        identity.token = otherToken()
        try await client.identify()
        #expect(await until { client.unread.messages == 0 })
    }

    @Test func theConnectionIsHeldInTheForegroundOnly() async throws {
        let client = makeClient(server, store: store)
        try await client.start()
        #expect(await !client.isRealtimeRunning)
        client.foreground.center.post(name: ForegroundObserver.entered, object: nil)
        #expect(await until { await client.isRealtimeRunning })
        client.foreground.center.post(name: ForegroundObserver.left, object: nil)
        #expect(await until { await !client.isRealtimeRunning })
    }

    @Test func comingToTheForegroundCounts() async throws {
        let client = makeClient(server, store: store)
        try await client.start()
        try await settled(client)
        server.setUnread(5)
        client.foreground.center.post(name: ForegroundObserver.entered, object: nil)
        #expect(await until { client.unread.messages == 5 })
    }

    @Test func signOutLetsTheConnectionGo() async throws {
        let client = makeClient(server, store: store, isForeground: true)
        try await client.start()
        #expect(await client.isRealtimeRunning)
        await client.signOut()
        #expect(await !client.isRealtimeRunning)
    }

    @Test func aDroppedClientLetsGoOfItsConnection() async throws {
        var client: YuvaClient? = makeClient(server, store: store, isForeground: true)
        weak let dropped = client
        try await client?.start()
        client = nil
        #expect(await until { dropped == nil })
    }
}
