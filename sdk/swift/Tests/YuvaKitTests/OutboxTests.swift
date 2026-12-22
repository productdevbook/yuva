import Foundation
import Testing
@testable import YuvaKit

@MainActor
private func until(_ condition: @MainActor () async -> Bool) async -> Bool {
    for _ in 0..<500 {
        if await condition() { return true }
        try? await Task.sleep(for: .milliseconds(20))
    }
    return false
}

private func token(_ subject: String) -> String {
    let payload = Data(#"{"sub":"\#(subject)"}"#.utf8).base64EncodedString()
        .replacingOccurrences(of: "=", with: "").replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
    return "e30.\(payload).sig"
}

private final class Identity: @unchecked Sendable {
    private let lock = NSLock()
    private var value: String?

    init(_ value: String?) { self.value = value }

    var token: String? {
        get { lock.withLock { value } }
        set { lock.withLock { value = newValue } }
    }
}

private extension YuvaClient {
    func makeNextPauseLong(_ lane: String = "") { outboxRuntime.attempts[lane] = 6 }
    func isPaused(_ lane: String = "") -> Bool { outboxRuntime.pauses[lane] != nil }
}

@Suite(.serialized) @MainActor final class OutboxTests {
    private let root = URL.temporaryDirectory.appending(path: "yuva-outbox-" + UUID().uuidString)
    private let server = FakeServer()
    private let store = MemoryStore()

    init() { server.acceptsMessages = true }

    deinit { try? FileManager.default.removeItem(at: root) }

    private func client(_ identity: Identity? = nil) -> YuvaClient {
        makeClient(server, store: store, identity: identity.map { identity in { @Sendable in identity.token } }, root: root)
    }

    private var files: OutboxStore { OutboxStore(channelKey: "pk", root: root) }

    private func state(_ client: YuvaClient, _ conversationId: String? = nil) async -> [YuvaOutboxState] {
        await client.outbox.pending(conversationId: conversationId).map(\.state)
    }

    private func pausedOffline(_ client: YuvaClient, _ body: String = "hi") async throws -> YuvaOutboxMessage {
        server.setOffline(true)
        await client.makeNextPauseLong()
        let message = try await client.outbox.send(body: body)
        #expect(await until { await client.isPaused() })
        server.setOffline(false)
        return message
    }

    @Test func aMessageSentOfflineIsShownAfterReopeningAndRestartingAndSentOnce() async throws {
        server.setOffline(true)
        let photo = YuvaUpload(filename: "a.pdf", contentType: "application/pdf", data: Data("%PDF".utf8))
        weak var former: YuvaClient?
        let sent: YuvaOutboxMessage
        do {
            let first = client()
            former = first
            sent = try await first.outbox.send(body: "from the plane", attachments: [photo])
            let reopened = ThreadModel(client: first, conversationId: nil)
            await reopened.load()
            #expect(reopened.items.map(\.id) == [sent.clientId])
            #expect(!reopened.failed)
        }
        // Its worker would otherwise deliver the message in place of the restarted client.
        #expect(await until { former == nil })

        let restarted = client()
        let model = ThreadModel(client: restarted, conversationId: nil)
        await model.load()
        #expect(model.items.map(\.body) == ["from the plane"])
        #expect(model.items.first?.uploads.first?.data == photo.data)
        #expect(model.items.first?.state != .failed)

        server.setOffline(false)
        await restarted.outbox.retry(clientId: sent.clientId)
        #expect(await until { await restarted.outbox.pending().isEmpty })
        #expect(server.accepted.map(\.clientId) == [sent.clientId])
        let raw = try #require(server.requests.last { $0.path == "/client/v1/conversations" }?.raw)
        #expect(raw.contains("filename=\"a.pdf\"") && raw.contains("%PDF"))

        await model.syncOutbox()
        #expect(model.conversationId == "new1")
        #expect(model.items.map(\.state) == [.sent])
        #expect(!FileManager.default.fileExists(atPath: files.directory.path))
    }

    @Test func aLostAnswerIsRepeatedWithTheSameClientId() async throws {
        let client = client()
        server.refuse(500, "internal")
        let sent = try await client.outbox.send(conversationId: "c1", body: "hi")
        #expect(await until { await client.outbox.pending(conversationId: "c1").isEmpty })
        let ids = server.requests.filter { $0.path.hasSuffix("/c1/messages") }.map { $0.field("client_id") }
        #expect(ids == [sent.clientId, sent.clientId])
        #expect(server.accepted.count == 1)
    }

    @Test(arguments: [408, 429, 500, 503]) func aTemporaryFailureStaysQueued(status: Int) async throws {
        let client = client()
        await client.makeNextPauseLong()
        server.refuse(status, "later")
        let sent = try await client.outbox.send(body: "hi")
        #expect(await until { await client.isPaused() })
        #expect(await state(client) == [.queued])
        await client.outbox.retry(clientId: sent.clientId)
        #expect(await until { self.server.accepted.count == 1 })
    }

    @Test func retryAfterHoldsUntilTheUserRetries() async throws {
        let client = client()
        server.refuse(429, "rate_limited", retryAfter: "600")
        let sent = try await client.outbox.send(body: "hi")
        #expect(await until { await client.isPaused() })

        await client.flushOutbox()
        try await client.outbox.send(body: "second")
        try await Task.sleep(for: .milliseconds(200))
        #expect(server.accepted.isEmpty)
        #expect(await state(client) == [.queued, .queued])

        await client.outbox.retry(clientId: sent.clientId)
        #expect(await until { self.server.accepted.map(\.body) == ["hi", "second"] })
    }

    @Test func anExpiredSessionIsRenewedOnce() async throws {
        let client = client()
        try await client.start()
        server.refuse(401, "unauthenticated")
        let sent = try await client.outbox.send(body: "hi")
        #expect(await until { self.server.accepted.count == 1 })
        #expect(server.accepted.first?.clientId == sent.clientId)
        #expect(server.accepted.first?.bearer == "t2")
        #expect(server.requests.filter { $0.method == "POST" && $0.path == "/client/v1/session" }.count == 2)

        await client.makeNextPauseLong("c1")
        server.refuse(401, "unauthenticated")
        server.refuse(401, "unauthenticated")
        try await client.outbox.send(conversationId: "c1", body: "again")
        #expect(await until { await client.isPaused("c1") })
        #expect(await state(client, "c1") == [.queued])
        #expect(server.requests.filter { $0.method == "POST" && $0.path == "/client/v1/session" }.count == 3)
    }

    @Test func aRefusedMessageWaitsForTheUser() async throws {
        let client = client()
        server.refuse(403, "contact_blocked")
        let refused = try await client.outbox.send(conversationId: "c1", body: "refused")
        #expect(await until { await self.state(client, "c1") == [.failed] })
        let error = await client.outbox.pending(conversationId: "c1").first?.error
        #expect(error?.status == 403 && error?.code == "contact_blocked" && error?.detail == "refused")

        try await client.outbox.send(conversationId: "c1", body: "next")
        #expect(await until { self.server.accepted.map(\.body) == ["next"] })
        await client.flushOutbox()
        try await Task.sleep(for: .milliseconds(200))
        #expect(await state(client, "c1") == [.failed])

        await client.outbox.retry(clientId: refused.clientId)
        #expect(await until { self.server.accepted.map(\.body) == ["next", "refused"] })

        server.refuse(400, "validation_failed")
        let deleted = try await client.outbox.send(conversationId: "c1", body: "deleted")
        #expect(await until { await self.state(client, "c1") == [.failed] })
        await client.outbox.discard(clientId: deleted.clientId)
        #expect(await state(client, "c1").isEmpty)
        #expect(!FileManager.default.fileExists(atPath: files.directory.path))
    }

    @Test func laterMessagesJoinTheConversationOfTheFirstInOrder() async throws {
        server.setOffline(true)
        let client = client()
        let model = ThreadModel(client: client, conversationId: nil)
        for body in ["one", "two", "three"] { #expect(await model.send(body, uploads: []) == nil) }
        #expect(model.items.map(\.body) == ["one", "two", "three"])
        server.setOffline(false)
        await client.flushOutbox()
        #expect(await until { self.server.accepted.count == 3 })
        #expect(server.accepted.map(\.body) == ["one", "two", "three"])
        #expect(Set(server.accepted.map(\.conversationId)) == ["new1"])
        #expect(server.requests.filter { $0.path == "/client/v1/conversations" && $0.field("body") != "one" }.isEmpty)

        #expect(await model.send("four", uploads: []) == nil)
        #expect(await until { self.server.accepted.count == 4 })
        #expect(server.accepted.last?.conversationId == "new1")
    }

    @Test func aMessageDeliveredBeforeTheThreadLooksStaysInIt() async throws {
        let client = client()
        let model = ThreadModel(client: client, conversationId: nil)
        let queued = try await client.enqueue(conversationId: nil, body: "one", attachments: [])
        #expect(await until { await client.delivery(queued.clientId) != nil })

        await model.syncOutbox(queued)
        #expect(model.items.map(\.body) == ["one"])
        #expect(model.items.map(\.state) == [.sent])
        #expect(model.conversationId == "new1")

        #expect(await model.send("two", uploads: []) == nil)
        #expect(await until { self.server.accepted.count == 2 })
        #expect(server.accepted.last?.conversationId == "new1")
    }

    @Test func aFirstMessageDeliveredAtOnceNeverLeavesTheThread() async throws {
        let client = client()
        for number in 0..<40 {
            let model = ThreadModel(client: client, conversationId: nil)
            let listening = Task { await model.listen() }
            #expect(await model.send("\(number)", uploads: []) == nil)
            #expect(model.items.map(\.body) == ["\(number)"])
            #expect(await until { model.items.first?.state == .sent })
            #expect(model.conversationId == server.accepted.last?.conversationId)
            listening.cancel()
        }
    }

    @Test(arguments: ["start", "foreground", "reconnect", "thread"])
    func waitingMessagesAreSentWhen(_ moment: String) async throws {
        let client = client()
        _ = try await pausedOffline(client)
        switch moment {
        case "start": try await client.start()
        case "foreground": NotificationCenter.default.post(name: ForegroundObserver.notification, object: nil)
        case "reconnect": _ = await client.handle(Data(#"{"type":"ready","last_event_id":1}"#.utf8))
        default: await ThreadModel(client: client, conversationId: "c1").load()
        }
        #expect(await until { self.server.accepted.count == 1 })
    }

    @Test func theFilesArePrivateAndLeftOutOfBackups() async throws {
        server.setOffline(true)
        #expect(OutboxStore(channelKey: "pk").directory.path.hasPrefix(URL.applicationSupportDirectory.path))
        try await client().outbox.send(body: "hi")
        let values = try files.directory.resourceValues(forKeys: [.isExcludedFromBackupKey])
        #expect(values.isExcludedFromBackup == true)
        #expect(OutboxStore(channelKey: "other", root: root).read().isEmpty)
    }

    @Test func aFullOutboxRefuses() async throws {
        server.setOffline(true)
        let client = client()
        for number in 0..<50 { try await client.outbox.send(body: "\(number)") }
        await #expect { try await client.outbox.send(body: "one more") } throws: {
            let error = $0 as? YuvaError
            return error?.code == "outbox_full" && error?.detail == "too many messages are waiting to be sent"
        }
        #expect(await client.outbox.pending().count == 50)

        let large = OutboxStore(channelKey: "large", root: root)
        func entry(_ bytes: Int) -> OutboxEntry {
            OutboxEntry(
                clientId: UUID().uuidString, conversationId: nil, body: "", helpArticleId: nil,
                files: [.init(filename: "a", contentType: "video/mp4", size: bytes)], createdAt: Date())
        }
        try large.add(entry(OutboxStore.maxBytes), uploads: [], owner: nil)
        #expect { try large.add(entry(1), uploads: [], owner: nil) } throws: { ($0 as? YuvaError)?.code == "outbox_full" }
    }

    @Test func draftsAreKeptPerConversationForThirtyDays() async throws {
        let client = client()
        await client.outbox.setDraft(text: "new")
        await client.outbox.setDraft(conversationId: "c1", text: "reply")
        #expect(await self.client().outbox.draft() == "new")
        #expect(await self.client().outbox.draft(conversationId: "c1") == "reply")

        try files.update(owner: nil) {
            $0.drafts["c1"] = OutboxDraft(text: "reply", updatedAt: Date().addingTimeInterval(-31 * 24 * 3600))
        }
        #expect(await client.outbox.draft(conversationId: "c1") == nil)
        #expect(await client.outbox.draft() == "new")
        await client.outbox.setDraft(text: " ")
        #expect(!FileManager.default.fileExists(atPath: files.directory.path))
    }

    @Test func signOutDeletesEverythingAndALateDraftIsNotKept() async throws {
        let client = client()
        _ = try await pausedOffline(client)
        let model = ThreadModel(client: client, conversationId: nil)
        await client.outbox.setDraft(text: "half")
        await model.restoreDraft()
        #expect(model.text == "half")

        await client.signOut()
        model.keepDraft("half typed", now: true)
        try await Task.sleep(for: .milliseconds(100))

        #expect(await client.outbox.pending().isEmpty)
        #expect(await client.outbox.draft() == nil)
        #expect(!FileManager.default.fileExists(atPath: files.directory.path))
        try await client.start()
        try await Task.sleep(for: .milliseconds(200))
        #expect(server.accepted.isEmpty)
    }

    @Test func anotherUserNeverSeesOrSendsThem() async throws {
        let identity = Identity(token("u1"))
        let client = client(identity)
        try await client.start()
        _ = try await pausedOffline(client, "from u1")
        await client.outbox.setDraft(conversationId: "c1", text: "u1's")

        identity.token = token("u2")
        server.setOffline(true)
        _ = try? await client.identify()
        #expect(await client.outbox.pending().isEmpty)
        #expect(await client.outbox.draft(conversationId: "c1") == nil)

        try await client.outbox.send(body: "from u2")
        server.setOffline(false)
        await client.flushOutbox()
        #expect(await until { !self.server.accepted.isEmpty })
        #expect(server.accepted.map(\.body) == ["from u2"])
        #expect(server.accepted.first?.bearer == "t2")
    }

    @Test func aSignedOutClientLeavesTheNextUsersMessages() async throws {
        let former = client(Identity(token("u1")))
        try await former.start()
        await former.signOut()
        let current = client(Identity(token("u2")))
        try await current.start()
        _ = try await pausedOffline(current, "from u2")

        await former.flushOutbox()
        try await Task.sleep(for: .milliseconds(200))

        #expect(await current.outbox.pending().map(\.body) == ["from u2"])
        #expect(server.accepted.isEmpty)
        #expect(store.load().subject == "u2")
    }

    @Test(arguments: [false, true]) func anotherUsersDraftLeavesTheComposer(edited: Bool) async throws {
        let former = client(Identity(token("u1")))
        try await former.start()
        await former.outbox.setDraft(text: "u1's secret")

        let model = ThreadModel(client: client(Identity(token("u2"))), conversationId: nil)
        await model.restoreDraft()
        #expect(model.text == "u1's secret")
        if edited { model.text += "!" }
        server.setOffline(true)
        await model.load()
        #expect(model.text.isEmpty)
        #expect(await model.client.outbox.draft() == nil)
    }

    @Test func aDraftClearedWhileTheThreadIsOpenLeavesTheComposer() async throws {
        let identity = Identity(token("u1"))
        let client = client(identity)
        try await client.start()
        await client.outbox.setDraft(conversationId: "c1", text: "half")
        let model = ThreadModel(client: client, conversationId: "c1")
        await model.restoreDraft()
        let listening = Task { await model.listen() }
        defer { listening.cancel() }
        try await Task.sleep(for: .milliseconds(100))

        identity.token = token("u2")
        try await client.identify()
        #expect(await until { model.text.isEmpty })
    }

    @Test func anAnonymousUserWhoSignsInKeepsThem() async throws {
        let identity = Identity(nil)
        let client = client(identity)
        try await client.start()
        let sent = try await pausedOffline(client)
        await client.outbox.setDraft(conversationId: "c1", text: "draft")

        identity.token = token("u1")
        try await client.identify()
        #expect(await until { self.server.accepted.map(\.clientId) == [sent.clientId] })
        #expect(server.accepted.first?.bearer == "t2")
        #expect(await client.outbox.draft(conversationId: "c1") == "draft")
    }

    @Test func aRemovedConversationTakesItsOwn() async throws {
        server.setOffline(true)
        let client = client()
        for id in ["c1", "c2"] {
            try await client.outbox.send(conversationId: id, body: "hi")
            await client.outbox.setDraft(conversationId: id, text: "draft")
        }
        _ = await client.handle(Data(#"{"type":"conversation.removed","data":{"id":"c1"}}"#.utf8))
        #expect(await client.outbox.pending(conversationId: "c1").isEmpty)
        #expect(await client.outbox.draft(conversationId: "c1") == nil)
        #expect(await client.outbox.pending(conversationId: "c2").count == 1)
        #expect(await client.outbox.draft(conversationId: "c2") == "draft")
    }

    @Test func aMergedConversationHandsItsOwnOver() async throws {
        let client = client()
        let photo = YuvaUpload(filename: "a.pdf", contentType: "application/pdf", data: Data("%PDF".utf8))
        server.refuse(403, "contact_blocked")
        server.refuse(429, "rate_limited", retryAfter: "600")
        try await client.outbox.send(conversationId: "c2", body: "refused")
        try await client.outbox.send(conversationId: "c2", body: "waiting", attachments: [photo])
        #expect(await until { await client.isPaused("c2") })
        await client.outbox.setDraft(conversationId: "c2", text: "draft")

        _ = await client.handle(Data(#"{"type":"conversation.removed","data":{"id":"c2","merged_into_id":"c1"}}"#.utf8))
        #expect(await client.outbox.pending(conversationId: "c2").isEmpty)
        #expect(await client.outbox.draft(conversationId: "c2") == nil)
        #expect(await client.outbox.draft(conversationId: "c1") == "draft")
        #expect(await until { self.server.accepted.map(\.body) == ["waiting"] })
        #expect(server.accepted.map(\.conversationId) == ["c1"])
        #expect(server.requests.last { $0.path == "/client/v1/conversations/c1/messages" }?.raw.contains("%PDF") == true)
        #expect(await until { await client.outbox.pending(conversationId: "c1").map(\.body) == ["refused"] })
        #expect(await state(client, "c1") == [.failed])
    }

    @Test func changesAreEvents() async throws {
        let client = client()
        let stream = client.events()
        try await Task.sleep(for: .milliseconds(100))
        try await client.outbox.send(conversationId: "c1", body: "hi")
        var seen: String?
        for await event in stream {
            if case .outboxChanged(let id) = event { seen = id; break }
        }
        #expect(seen == "c1")
    }

    @Test func theListShowsWhatWaits() async throws {
        let client = client()
        server.setOffline(true)
        try await client.outbox.send(body: "first")
        try await client.outbox.send(conversationId: "c1", body: "reply")
        let offline = ConversationsModel(client: client)
        await offline.load()
        #expect(offline.failed)
        #expect(offline.rows(.messages).map(ThreadRoute.to) == [.conversation("c1"), .new])
        #expect(offline.rows(.messages).compactMap(offline.waiting).map(\.label)
            == [L.t("thread.waiting") + ": reply", L.t("thread.waiting") + ": first"])

        server.refuse(400, "validation_failed")
        server.refuse(400, "validation_failed")
        server.setOffline(false)
        await client.flushOutbox()
        #expect(await until { await self.state(client) == [.failed] })
        let online = ConversationsModel(client: client)
        await online.load()
        #expect(online.rows(.messages).map(ThreadRoute.to) == [.new])
        #expect(online.waiting(online.rows(.messages)[0])?.label == L.t("thread.notSent") + ": first")
    }

    @Test func everyLocaleHasEveryOutboxString() throws {
        let catalog = URL(filePath: #filePath).deletingLastPathComponent()
            .appending(path: "../../Sources/YuvaKit/Resources/Localizable.xcstrings").standardizedFileURL
        let root = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: catalog)) as? [String: Any])
        let strings = try #require(root["strings"] as? [String: [String: Any]])
        for key in ["thread.waiting", "thread.notSent", "thread.delete", "error.outboxFull"] {
            #expect((strings[key]?["localizations"] as? [String: Any])?.count == 47, "\(key)")
        }
    }
}
