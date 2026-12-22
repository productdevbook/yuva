import Foundation
import Testing
@testable import YuvaKit

@Suite @MainActor struct EmailCaptureTests {
    private static let asks = #","chat":{"ask_email_offline":true},"presence":{"available":false,"members":[]}"#
    private static let available = #","chat":{"ask_email_offline":true},"presence":{"available":true,"members":[]}"#

    private func inbox(_ extra: String = asks, mode: String = "live", open: Bool = true) throws -> YuvaInbox {
        let json = """
            {"id":"i1","name":"Acme","branding":{},"default_locale":"en","timezone":"UTC","mode":"\(mode)",\
            "open_now":\(open),"feedback_categories":[]\(extra)}
            """
        return try YuvaJSON.decoder.decode(YuvaInbox.self, from: Data(json.utf8))
    }

    private func contactJSON(_ extra: String = "", identified: Bool = false) -> String {
        #"{"id":"c1","name":"Ada","identified":\#(identified)\#(extra)}"#
    }

    private func typed(_ state: String, expires: String? = nil, email: String = "a@example.com") -> String {
        let expiry = expires.map { #","expires_at":"\#($0)""# } ?? ""
        return #","typed_email":"\#(email)","email_confirmation":{"email":"\#(email)","state":"\#(state)"\#(expiry)}"#
    }

    private func contact(_ extra: String = "", identified: Bool = false) throws -> YuvaContact {
        try YuvaJSON.decoder.decode(YuvaContact.self, from: Data(contactJSON(extra, identified: identified).utf8))
    }

    private func capture(_ server: FakeServer = FakeServer()) -> EmailCapture {
        EmailCapture(client: makeClient(server, store: MemoryStore()))
    }

    @Test func decodesTheSettingAndTheConfirmation() throws {
        #expect(try inbox().askEmailOffline)
        let contact = try contact(typed("sent", expires: "2099-01-01T00:00:00Z"))
        #expect(contact.emailConfirmation?.email == "a@example.com")
        #expect(contact.emailConfirmation?.state == .sent)
        #expect(contact.emailConfirmation?.expiresAt != nil)
    }

    @Test func missingAndUnknownValuesDecode() throws {
        #expect(try !inbox("").askEmailOffline)
        #expect(try !inbox(#","chat":{}"#).askEmailOffline)
        #expect(try contact().emailConfirmation == nil)
        let unknown = try contact(typed("queued"))
        #expect(unknown.typedEmail == "a@example.com")
        #expect(unknown.emailConfirmation == nil)
    }

    @Test func asksOnlyAnonymousUsersWithoutAnAddressAfterAMessageWhenNobodyIsAvailable() throws {
        let email = capture()
        email.update(try contact())
        #expect(email.state(started: true, inbox: try inbox()) == .ask)
        #expect(email.state(started: true, inbox: try inbox(Self.available, open: false)) == .ask)
        #expect(email.state(started: true, inbox: try inbox(Self.available, mode: "async")) == .ask)
        #expect(email.state(started: true, inbox: try inbox(Self.available)) == nil)
        #expect(email.state(started: false, inbox: try inbox()) == nil)
        #expect(email.state(started: true, inbox: try inbox("")) == nil)
        #expect(email.state(started: true, inbox: nil) == nil)

        email.update(try contact(#","email":"a@example.com""#))
        #expect(email.state(started: true, inbox: try inbox()) == nil)

        email.update(try contact(identified: true))
        #expect(email.state(started: true, inbox: try inbox()) == nil)
        email.update(try contact(typed("undeliverable"), identified: true))
        #expect(email.state(started: true, inbox: try inbox()) == nil)
    }

    @Test func theConfirmationDecidesTheState() throws {
        let email = capture()
        let inbox = try inbox(Self.available)
        for (state, expected) in [
            ("sent", EmailCardState.sent), ("limited", .limited), ("undeliverable", .undeliverable),
        ] {
            email.update(try contact(typed(state)))
            #expect(email.state(started: true, inbox: inbox) == expected)
        }
        email.update(try contact(
            #","email":"a@example.com","email_confirmation":{"email":"a@example.com","state":"confirmed"}"#))
        #expect(email.state(started: true, inbox: inbox) == .confirmed)
        #expect(email.address == "a@example.com")
    }

    @Test func anExpiredLinkGoesBackToAskWhileTheCardIsOpen() async throws {
        let email = capture()
        let inbox = try inbox()
        email.update(try contact(typed("sent", expires: "2020-01-01T00:00:00Z")))
        #expect(email.state(started: true, inbox: inbox) == .ask)

        let soon = Date().addingTimeInterval(1.5).formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
        email.update(try contact(typed("sent", expires: soon)))
        #expect(email.state(started: true, inbox: inbox) == .sent)
        try await Task.sleep(for: .seconds(2.5))
        #expect(email.state(started: true, inbox: inbox) == .ask)
        #expect(email.draft == "a@example.com")
    }

    @Test func savingMovesToSentAndChangingTheAddressCanBeCancelled() async throws {
        let server = FakeServer()
        server.emailReply = (200, contactJSON(typed("sent", expires: "2099-01-01T00:00:00Z")))
        let email = capture(server)
        let inbox = try inbox()
        email.update(try contact())
        #expect(!email.canSave)
        email.draft = " a@example.com "
        #expect(email.canSave)
        await email.save()

        #expect(server.requests.last?.body == ["email": "a@example.com"])
        #expect(email.state(started: true, inbox: inbox) == .sent)

        email.edit()
        #expect(email.state(started: true, inbox: inbox) == .editing)
        #expect(email.draft == "a@example.com")
        email.draft = "b@example.com"
        email.cancel()
        #expect(email.state(started: true, inbox: inbox) == .sent)
        #expect(email.draft == "a@example.com")

        await email.resend()
        #expect(email.resent)
        #expect(server.requests.filter { $0.method == "PUT" }.count == 2)
        #expect(server.requests.last?.body == ["email": "a@example.com"])
    }

    @Test func savingWithoutAConfirmationShowsSaved() async throws {
        let server = FakeServer()
        server.emailReply = (200, contactJSON(#","typed_email":"a@example.com""#))
        let email = capture(server)
        email.update(try contact())
        email.draft = "a@example.com"
        await email.save()
        #expect(email.state(started: true, inbox: try inbox()) == .saved)
        #expect(email.address == "a@example.com")
    }

    @Test func aRefusedAddressAndARateLimitShowTheirMessage() async throws {
        let server = FakeServer()
        let email = capture(server)
        let inbox = try inbox()
        email.update(try contact())
        email.draft = "nope"

        server.emailReply = (400, #"{"status":400,"code":"validation_failed","detail":"email is not a valid address"}"#)
        await email.save()
        #expect(email.error == L.t("email.invalid"))
        #expect(email.state(started: true, inbox: inbox) == .ask)
        #expect(email.draft == "nope")

        server.emailReply = (429, #"{"status":429,"code":"rate_limited"}"#)
        await email.save()
        #expect(email.error == L.t("email.tooMany"))
        #expect(!email.sending)
    }

    @Test func aChannelThatDoesNotAskHidesTheCard() async throws {
        let server = FakeServer()
        server.emailReply = (403, #"{"status":403,"code":"forbidden"}"#)
        let email = capture(server)
        email.update(try contact())
        email.draft = "a@example.com"
        await email.save()
        #expect(email.state(started: true, inbox: try inbox()) == nil)
    }

    @Test func contactUpdatedMovesTheCardOfAnOpenThread() async throws {
        let server = FakeServer()
        server.inboxExtra = Self.asks
        let client = makeClient(server, store: MemoryStore())
        let model = ThreadModel(client: client, conversationId: nil)
        await model.load()
        #expect(model.emailState == nil)
        model.items = [ThreadItem(id: "local", body: "hi", uploads: [], state: .failed, createdAt: Date())]
        #expect(model.emailState == nil)
        model.items[0].state = .sending
        #expect(model.emailState == .ask)

        let listening = Task { await model.listen() }
        try await Task.sleep(for: .milliseconds(100))
        let frame = #"{"type":"contact.updated","id":7,"data":\#(contactJSON(typed("undeliverable")))}"#
        _ = await client.handle(Data(frame.utf8))
        try await Task.sleep(for: .milliseconds(100))
        listening.cancel()

        #expect(model.emailState == .undeliverable)
        #expect(await client.session?.contact.emailConfirmation?.state == .undeliverable)
    }

    @Test func aResyncReadsTheContactAgain() async throws {
        let server = FakeServer()
        server.inboxExtra = Self.asks
        server.contactExtra = typed("sent", expires: "2099-01-01T00:00:00Z")
        let client = makeClient(server, store: MemoryStore())
        let model = ThreadModel(client: client, conversationId: nil)
        await model.load()
        model.items = [ThreadItem(id: "local", body: "hi", uploads: [], state: .sending, createdAt: Date())]
        #expect(model.emailState == .sent)

        server.contactExtra = #","email":"a@example.com","email_confirmation":{"email":"a@example.com","state":"confirmed"}"#
        let listening = Task { await model.listen() }
        try await Task.sleep(for: .milliseconds(100))
        _ = await client.handle(Data(#"{"type":"resync_required"}"#.utf8))
        try await Task.sleep(for: .milliseconds(200))
        listening.cancel()

        #expect(model.emailState == .confirmed)
        #expect(await client.session?.contact.emailConfirmation?.state == .confirmed)
    }

    @Test func aResyncWithoutANetworkKeepsTheOpenThread() async throws {
        let server = FakeServer()
        let model = ThreadModel(client: makeClient(server, store: MemoryStore()), conversationId: nil)
        await model.load()
        server.setOffline(true)
        await model.load(refresh: true)
        #expect(!model.failed)
        #expect(model.inbox != nil)
    }

    @Test func everyLocaleHasEveryEmailString() throws {
        let catalog = URL(filePath: #filePath).deletingLastPathComponent()
            .appending(path: "../../Sources/YuvaKit/Resources/Localizable.xcstrings").standardizedFileURL
        let root = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: catalog)) as? [String: Any])
        let strings = try #require(root["strings"] as? [String: [String: Any]])
        let email = strings.filter { $0.key.hasPrefix("email.") }
        #expect(email.count == 18)
        for (key, entry) in email {
            #expect((entry["localizations"] as? [String: Any])?.count == 47, "\(key)")
        }
    }
}
