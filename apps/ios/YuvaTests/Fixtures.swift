import Foundation
@testable import Yuva

enum Fixture {
    static func conversation(
        _ id: String, inbox: String = "i1", assignee: String? = "m1", status: String = "open", updated: Int = 0, extra: String = ""
    ) -> String {
        let assignee = assignee.map { #""assignee_id":"\#($0)","# } ?? ""
        return #"""
            {"id":"\#(id)","number":7,"inbox_id":"\#(inbox)","contact_id":"c1","kind":"conversation","subject":"Hello","status":"\#(status)",
            "priority":"normal","spam":false,\#(assignee)"labels":[],"last_activity_at":"\#(time(updated))","updated_at":"\#(time(updated))"\#(extra)}
            """#
    }

    static let contact = #","contact":{"id":"c1","name":"Grace"},"unread":true"#

    static func message(_ id: String, in conversation: String = "a", at second: Int = 0, body: String = "Hi", extra: String = "") -> String {
        #"""
        {"id":"\#(id)","conversation_id":"\#(conversation)","kind":"message","direction":"in","author":{"type":"contact","contact_id":"c1"},
        "body":"\#(body)","attachments":[],"draft":false,"created_at":"\#(time(second))"\#(extra)}
        """#
    }

    static func page(_ items: [String], next: String? = nil) -> FakeYuva.Answer {
        .init(body: #"{"items":[\#(items.joined(separator: ","))]\#(next.map { #","next_cursor":"\#($0)""# } ?? "")}"#)
    }

    static func event(_ type: String, id: Int? = nil, _ data: String) -> String {
        #"{\#(id.map { #""id":\#($0),"# } ?? "")"type":"\#(type)","workspace_id":"w1","created_at":"\#(time(0))","data":\#(data)}"#
    }

    static func time(_ second: Int) -> String { ServerDate.text(Date(timeIntervalSince1970: 1_800_000_000 + Double(second))) }

    static func decode<T: Decodable>(_ json: String, as type: T.Type = T.self) throws -> T {
        try APIClient.decoder.decode(type, from: Data(json.utf8))
    }
}

/// A signed-in workspace on a fake server.
@MainActor
struct Desk {
    let yuva = FakeYuva()
    let file = AccountFile(folder: .temporaryDirectory.appending(path: UUID().uuidString))
    let accounts: Accounts
    let workspace: Workspace
    private let dependencies: Accounts.Dependencies

    init(clock: Session.Clock = TestClock().session, members: [String] = ["m1"]) async throws {
        dependencies = .init(transport: yuva, tokens: MemoryStore(), revocations: MemoryStore(), file: file, clock: clock)
        accounts = Accounts(dependencies)
        let yuva = yuva
        for member in members {
            try await accounts.signIn(at: "support.example.com", deviceName: "iPhone") { try await yuva.approve($0, member: member) }
        }
        let account = accounts.items[0]
        workspace = accounts.workspace(account.id)!
    }

    var outbox: Outbox { workspace.outbox }

    /// The app after it was stopped and opened again.
    func restarted() -> (accounts: Accounts, workspace: Workspace) {
        let accounts = Accounts(dependencies)
        return (accounts, accounts.workspace(workspace.account.id)!)
    }

    func answer(_ call: String, _ answer: FakeYuva.Answer) async { await yuva.change { $0.answers[call] = answer } }
}

/// Waits for something another task does.
@MainActor
func eventually(_ condition: () async -> Bool) async -> Bool {
    // Only a test that fails waits this long, also on a slow machine.
    let end = ContinuousClock.now + .seconds(60)
    while .now < end {
        if await condition() { return true }
        try? await Task.sleep(for: .milliseconds(10))
    }
    return await condition()
}
