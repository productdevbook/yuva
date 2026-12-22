import Foundation
import Testing
@testable import YuvaKit

@Suite @MainActor final class AiTests {
    private static let answers = #","ai":{"name":"Luna","now":true,"ask_consent":false,"privacy_url":"https://acme.test/privacy"}"#
    private static let asks = #","ai":{"name":"Luna","now":true,"ask_consent":true}"#

    private let root = URL.temporaryDirectory.appending(path: "yuva-ai-" + UUID().uuidString)
    private let server = FakeServer()

    init() { server.acceptsMessages = true }

    deinit { try? FileManager.default.removeItem(at: root) }

    private func client() -> YuvaClient { makeClient(server, store: MemoryStore(), root: root) }

    private func conversation(_ extra: String = "", id: String = "c1") -> String {
        #"{"id":"\#(id)","kind":"conversation","subject":"","status":"open","unread":false,"#
            + #""created_at":"2026-01-01T00:00:00Z"\#(extra)}"#
    }

    private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try YuvaJSON.decoder.decode(type, from: Data(json.utf8))
    }

    private func inbox(_ extra: String) throws -> YuvaInbox {
        try decode(
            YuvaInbox.self,
            #"{"id":"i1","name":"Acme","branding":{},"default_locale":"en","timezone":"UTC","mode":"live","open_now":true\#(extra)}"#)
    }

    private func started(_ client: YuvaClient) async -> ThreadModel {
        server.reply("GET /client/v1/conversations/c1", 200, conversation(#","ai_handling":true"#))
        let model = ThreadModel(client: client, conversationId: "c1")
        await model.load()
        return model
    }

    private var posts: [Recorded] {
        server.requests.filter { $0.method == "POST" && $0.path.hasPrefix("/client/v1/conversations") && !$0.path.hasSuffix("/read") }
    }

    private func has(_ flag: String, _ request: Recorded?) -> Bool {
        guard let request, let object = try? JSONSerialization.jsonObject(with: Data(request.raw.utf8)) as? [String: Any]
        else { return false }
        return object[flag] as? Bool == true
    }

    @Test func decodesTheAgent() throws {
        let ai = try #require(try inbox(Self.answers).ai)
        #expect(ai.name == "Luna" && ai.now && !ai.askConsent)
        #expect(ai.privacyPage?.absoluteString == "https://acme.test/privacy")
        #expect(try decode(YuvaConversation.self, conversation(#","ai_handling":true"#)).aiHandling)
        #expect(try decode(YuvaMessageAuthor.self, #"{"type":"bot","ai":true,"name":"Luna"}"#).ai)
    }

    @Test func anOlderServerAndBrokenValuesDecode() throws {
        #expect(try inbox("").ai == nil)
        #expect(try inbox(#","ai":null"#).ai == nil)
        #expect(try inbox(#","ai":{"now":"later"}"#).ai?.now == false)
        #expect(try inbox(#","ai":{"now":true,"privacy_url":"javascript:alert(1)"}"#).ai?.privacyPage == nil)
        #expect(try !decode(YuvaConversation.self, conversation()).aiHandling)
        #expect(try !decode(YuvaMessageAuthor.self, #"{"type":"bot","name":"Luna"}"#).ai)
    }

    @Test func theLabelIsSpokenWithTheName() throws {
        let label = L.t("ai.label")
        #expect(try decode(YuvaMessageAuthor.self, #"{"type":"bot","ai":true,"name":"Luna"}"#).spokenName == "Luna (\(label))")
        #expect(try decode(YuvaMessageAuthor.self, #"{"type":"bot","ai":true}"#).spokenName == label)
        #expect(try decode(YuvaMessageAuthor.self, #"{"type":"bot","name":"Luna"}"#).spokenName == "Luna")
    }

    @Test func theAgentAndABotOfTheSameNameAreTwoGroups() throws {
        let items = try [#","ai":true"#, ""].enumerated().map { index, ai in
            let message = try decode(
                YuvaMessage.self,
                #"{"id":"m\#(index)","conversation_id":"c1","direction":"out","author":{"type":"bot","name":"Luna"\#(ai)},"#
                    + #""body":"hi","attachments":[],"created_at":"2026-01-01T10:00:00Z"}"#)
            return ThreadItem(id: message.id, message: message, body: "hi", uploads: [], state: .sent, createdAt: message.createdAt)
        }
        #expect(ThreadLayout.rows(items).map(\.first) == [true, true])
    }

    @Test func theClientSendsBooleansAndMultipartFields() async throws {
        let client = client()
        _ = try await client.startConversation(body: "hi", aiConsent: true)
        #expect(has("ai_consent", posts.last) && !has("ask_person", posts.last))
        _ = try await client.askPerson(conversationId: "c1")
        #expect(has("ask_person", posts.last) && !has("ai_consent", posts.last))
        #expect(posts.last?.body["body"] == nil || posts.last?.body["body"] == L.t("ai.personMessage"))
        #expect(posts.last?.raw.contains(L.t("ai.personMessage")) == true)
        _ = try await client.sendMessage(conversationId: "c1", body: "hi")
        #expect(!has("ask_person", posts.last) && !has("ai_consent", posts.last))

        let file = YuvaUpload(filename: "a.txt", contentType: "text/plain", data: Data("a".utf8))
        _ = try await client.sendMessage(conversationId: "c1", body: "hi", attachments: [file], askPerson: true, aiConsent: true)
        #expect(posts.last?.field("ask_person") == "true")
        #expect(posts.last?.field("ai_consent") == "true")
    }

    @Test func theOutboxKeepsBothForLater() async throws {
        let first = client()
        try await first.start()
        server.refuse(400, "validation_failed")
        let sent = try await first.outbox.send(conversationId: "c1", body: "a person, please", askPerson: true, aiConsent: true)
        #expect(sent.askPerson)
        #expect(await until { await first.outbox.pending(conversationId: "c1").first?.state == .failed })
        #expect(await first.outbox.pending(conversationId: "c1").first?.askPerson == true)
        await first.outbox.retry(clientId: sent.clientId)
        #expect(await until { self.posts.count == 2 })
        #expect(has("ask_person", posts.last) && has("ai_consent", posts.last))
    }

    @Test func theLineStandsBeforeTheFirstMessageOnly() async throws {
        server.inboxExtra = Self.answers
        let model = ThreadModel(client: client(), conversationId: nil)
        #expect(model.aiIntro == nil)
        await model.load()
        #expect(model.aiIntro?.askConsent == false)
        #expect(await model.send("hi", uploads: []) == nil)
        #expect(model.aiIntro == nil)
        #expect(await until { self.posts.count == 1 })
        #expect(!has("ai_consent", posts.last) && !has("ask_person", posts.last))
    }

    @Test func outsideItsHoursThereIsNoLine() async {
        server.inboxExtra = #","ai":{"name":"Luna","now":false,"ask_consent":true}"#
        let model = ThreadModel(client: client(), conversationId: nil)
        await model.load()
        #expect(model.aiIntro == nil)
    }

    @Test(arguments: [(AiChoice.agent, "ai_consent", "ask_person"), (.person, "ask_person", "ai_consent")])
    func theChoiceGoesWithTheFirstMessageOnly(choice: AiChoice, sent: String, other: String) async throws {
        server.inboxExtra = Self.asks
        let client = client()
        let former = ThreadModel(client: client, conversationId: nil)
        await former.load()

        let model = ThreadModel(client: client, conversationId: nil)
        await model.load()
        model.choose(choice)
        former.choose(choice == .agent ? .person : .agent)
        await model.load()
        #expect(model.aiChoice == choice)
        #expect(await model.send("hi", uploads: []) == nil)
        #expect(await until { await model.syncOutbox(); return model.conversationId == "new1" })
        #expect(has(sent, posts.last) && !has(other, posts.last))
        #expect(model.aiChoice == nil)

        #expect(await model.send("more", uploads: []) == nil)
        #expect(await until { self.posts.count == 2 })
        #expect(!has(sent, posts.last) && !has(other, posts.last))
    }

    @Test func aMessageWithoutAChoiceIsSentWithoutOne() async throws {
        server.inboxExtra = Self.asks
        let model = ThreadModel(client: client(), conversationId: nil)
        await model.load()
        #expect(model.aiIntro?.askConsent == true)
        #expect(await model.send("hi", uploads: []) == nil)
        #expect(await until { self.posts.count == 1 })
        #expect(!has("ai_consent", posts.last) && !has("ask_person", posts.last))
    }

    @Test func aChoiceInOneComposerIsNotSentFromAnother() async throws {
        server.inboxExtra = Self.asks
        let client = client()
        let model = ThreadModel(client: client, conversationId: nil)
        await model.load()
        let other = ThreadModel(client: client, conversationId: nil)
        await other.load()
        other.choose(.agent)
        #expect(model.aiChoice == nil)
        #expect(await model.send("hi", uploads: []) == nil)
        #expect(await until { self.posts.count == 1 })
        #expect(!has("ai_consent", posts.last) && !has("ask_person", posts.last))
    }

    @Test func signingOutForgetsTheChoice() async throws {
        server.inboxExtra = Self.asks
        let client = client()
        let model = ThreadModel(client: client, conversationId: nil)
        await model.load()
        model.choose(.agent)
        await client.signOut()
        #expect(await model.send("hi", uploads: []) == nil)
        #expect(await until { self.posts.count == 1 })
        #expect(!has("ai_consent", posts.last))
        await model.load()
        #expect(model.aiChoice == nil)
    }

    @Test(arguments: [(AiChoice.agent, "ai_consent"), (.person, "ask_person")])
    func afterARestartALaterMessageKeepsTheChoiceOfTheFirst(choice: AiChoice, flag: String) async throws {
        server.inboxExtra = Self.asks
        server.refuse(400, "validation_failed")
        let first = ThreadModel(client: client(), conversationId: nil)
        await first.load()
        first.choose(choice)
        #expect(await first.send("one", uploads: []) == nil)
        #expect(await until { await first.syncOutbox(); return first.items.last?.state == .failed })

        let restarted = ThreadModel(client: client(), conversationId: nil)
        await restarted.load()
        #expect(restarted.items.map(\.body) == ["one"])
        #expect(await restarted.send("two", uploads: []) == nil)
        #expect(await until { self.server.accepted.map(\.body) == ["two"] })
        #expect(has(flag, posts.last))
    }

    @Test func consentStaysBehindWhenAConversationIsMerged() async throws {
        let client = client()
        try await client.start()
        server.refuse(400, "validation_failed")
        let sent = try await client.outbox.send(conversationId: "c2", body: "hi", aiConsent: true)
        #expect(await until { await client.outbox.pending(conversationId: "c2").first?.state == .failed })
        #expect(has("ai_consent", posts.last))
        _ = await client.handle(Data(#"{"type":"conversation.removed","data":{"id":"c2","merged_into_id":"c1"}}"#.utf8))
        await client.outbox.retry(clientId: sent.clientId)
        #expect(await until { self.server.accepted.map(\.conversationId) == ["c1"] })
        #expect(!has("ai_consent", posts.last))
    }

    @Test func aNewConversationKeepsTheConsentOfItsWaitingMessages() {
        let entry = OutboxEntry(
            clientId: "a", conversationId: nil, body: "hi", helpArticleId: nil, askPerson: nil, aiConsent: true, files: [],
            createdAt: Date())
        var index = OutboxIndex()
        index.messages = [entry]
        index.move(from: nil, to: "c2")
        #expect(index.messages.first?.conversationId == "c2" && index.messages.first?.aiConsent == true)
        index.move(from: "c2", to: "c1")
        #expect(index.messages.first?.conversationId == "c1" && index.messages.first?.aiConsent == nil)
    }

    @Test func askingForAPersonIsSentOnceAndKeepsTheText() async throws {
        let model = await started(client())
        #expect(model.canAskPerson)
        model.text = "Half a sentence"
        async let first = model.askPerson()
        async let second = model.askPerson()
        #expect(await [first, second] == [nil, nil])
        #expect(!model.canAskPerson)
        #expect(await until { await model.syncOutbox(); return model.items.last?.state == .sent })
        #expect(posts.count == 1)
        #expect(has("ask_person", posts.last))
        #expect(model.text == "Half a sentence")
        #expect(model.conversation?.aiHandling == false)
        #expect(!model.canAskPerson)
    }

    @Test func aRefusedRequestStaysARequestWhenItIsSentAgain() async throws {
        let model = await started(client())
        server.refuse(400, "validation_failed")
        _ = await model.askPerson()
        #expect(await until { await model.syncOutbox(); return model.items.last?.state == .failed })
        #expect(!model.canAskPerson)
        await model.retry(try #require(model.items.last?.id))
        #expect(await until { self.posts.count == 2 })
        #expect(has("ask_person", posts.last))
        #expect(posts.first?.field("client_id") == posts.last?.field("client_id"))
    }

    @Test func theButtonFollowsTheServerAndTypingCarriesTheLabel() async throws {
        server.reply("GET /client/v1/conversations/c1", 200, conversation())
        let client = client()
        let model = ThreadModel(client: client, conversationId: "c1")
        await model.load()
        #expect(!model.canAskPerson)
        let listening = Task { await model.listen() }
        defer { listening.cancel() }
        #expect(await until { await !client.subscribers.isEmpty })

        func update(_ handling: Bool) async {
            let extra = #","ai_handling":\#(handling)"#
            server.reply("GET /client/v1/conversations/c1", 200, conversation(extra))
            let frame = #"{"type":"conversation.updated","data":{"id":"c1","status":"open"\#(extra)}}"#
            _ = await client.handle(Data(frame.utf8))
        }
        await update(true)
        #expect(await until { model.canAskPerson })
        await update(false)
        #expect(await until { !model.canAskPerson })

        let typing = #"{"type":"typing","data":{"conversation_id":"c1","typing":true,"author":{"type":"bot","ai":true,"name":"Luna"}}}"#
        _ = await client.handle(Data(typing.utf8))
        #expect(await until { model.typingAuthor?.ai == true })
    }

    @Test func theButtonGoesWhenTheRefreshAfterAHandoverFails() async throws {
        let client = client()
        let model = await started(client)
        #expect(model.canAskPerson)
        let listening = Task { await model.listen() }
        defer { listening.cancel() }
        #expect(await until { await !client.subscribers.isEmpty })
        server.reply("GET /client/v1/conversations/c1", 500)
        _ = await client.handle(
            Data(#"{"type":"conversation.updated","data":{"id":"c1","status":"open","ai_handling":false}}"#.utf8))
        #expect(await until { !model.canAskPerson })
    }

    @Test func theEventSaysWhoAnswers() async throws {
        let client = client()
        var events = client.events().makeAsyncIterator()
        #expect(await until { await !client.subscribers.isEmpty })
        for (extra, expected) in [(#","ai_handling":true"#, true), ("", nil)] as [(String, Bool?)] {
            _ = await client.handle(Data(#"{"type":"conversation.updated","data":{"id":"c1","status":"open"\#(extra)}}"#.utf8))
            while let event = await events.next() {
                guard case .conversationUpdated(_, _, _, _, _, let handling) = event else { continue }
                #expect(handling == expected)
                break
            }
        }
    }
}
