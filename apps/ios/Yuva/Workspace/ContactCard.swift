import Foundation
import Observation

/// One customer: who they are, what the team noted about them and what they wrote before.
@MainActor @Observable
final class ContactCard {
    let id: String
    private(set) var contact: Contact?
    private(set) var notes: [ContactNote] = []
    private(set) var conversations: [Conversation] = []
    private(set) var failure: Failure?
    private(set) var moreNotes: String?
    private(set) var moreConversations: String?

    @ObservationIgnored private let workspace: Workspace

    init(_ id: String, workspace: Workspace) {
        self.id = id
        self.workspace = workspace
    }

    func load() async {
        do {
            async let contact = workspace.send(.contact(id), as: Contact.self)
            async let notes = workspace.send(.contactNotes(id, cursor: nil, limit: 25), as: Page<ContactNote>.self)
            async let conversations = workspace.send(.conversations(of: id, cursor: nil, limit: 25), as: Page<Conversation>.self)
            let loaded = try await (contact, notes, conversations)
            self.contact = loaded.0
            self.notes = loaded.1.items
            moreNotes = loaded.1.nextCursor
            self.conversations = loaded.2.items
            moreConversations = loaded.2.nextCursor
            failure = nil
        } catch {
            if let failure = Failure(error) { self.failure = failure }
        }
    }

    func loadMoreNotes() async throws {
        let page = try await workspace.send(.contactNotes(id, cursor: moreNotes, limit: 25), as: Page<ContactNote>.self)
        notes += page.items
        moreNotes = page.nextCursor
    }

    func loadMoreConversations() async throws {
        let page = try await workspace.send(.conversations(of: id, cursor: moreConversations, limit: 25), as: Page<Conversation>.self)
        conversations += page.items
        moreConversations = page.nextCursor
    }

    /// Changes only what is named: somebody else may have changed the rest meanwhile.
    func save(name: String, attributes: [String: JSONValue]) async throws {
        var fields: [String: JSONValue] = [:]
        if name != contact?.name { fields["name"] = .string(name) }
        if !attributes.isEmpty { fields["set_attributes"] = .object(attributes) }
        guard !fields.isEmpty else { return }
        let saved = try await workspace.send(.updateContact(id, fields), as: Contact.self)
        contact = saved
        workspace.tell(.contact(saved))
    }

    func addNote(_ text: String) async throws {
        notes.insert(try await workspace.send(.addContactNote(id, text)), at: 0)
    }

    func delete(_ note: ContactNote) async throws {
        try await workspace.data(for: .deleteContactNote(note.id, of: id))
        notes.removeAll { $0.id == note.id }
    }

    func canDelete(_ note: ContactNote) -> Bool {
        note.author.memberId == workspace.account.memberID || workspace.account.role == .owner || workspace.account.role == .admin
    }

    func author(of note: ContactNote) -> String {
        workspace.directory.member(note.author.memberId)?.displayName ?? note.author.name ?? String(localized: "Former member")
    }
}

/// An attribute as it is edited: text, that keeps the type of the value it replaces.
struct AttributeField: Identifiable, Equatable {
    let id = UUID()
    var key: String
    var text: String
    let original: JSONValue?

    init(key: String = "", value: JSONValue? = nil) {
        self.key = key
        original = value
        text = value?.shown ?? ""
    }

    var isEditable: Bool {
        switch original {
        case .array, .object: false
        default: true
        }
    }

    var value: JSONValue {
        switch original {
        case .bool: ["true", "false"].contains(text.lowercased()) ? .bool(text.lowercased() == "true") : .string(text)
        case .number: Double(text).map { .number($0) } ?? .string(text)
        default: .string(text)
        }
    }

    /// What differs between the fields and the attributes they started from. A removed one is null.
    static func changes(_ fields: [AttributeField], from attributes: [String: JSONValue]) -> [String: JSONValue] {
        var changes: [String: JSONValue] = [:]
        let named = fields.filter { !$0.key.isEmpty }
        for field in named where field.isEditable && attributes[field.key]?.shown != field.text { changes[field.key] = field.value }
        for key in attributes.keys where !named.contains(where: { $0.key == key }) { changes[key] = .null }
        return changes
    }
}

extension JSONValue {
    var shown: String {
        switch self {
        case .null: ""
        case .string(let text): text
        default: APIRequest.encoded(self).map { String(decoding: $0, as: UTF8.self) } ?? ""
        }
    }
}
