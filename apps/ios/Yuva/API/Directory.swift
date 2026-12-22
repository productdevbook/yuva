import Foundation

struct Inbox: Codable, Hashable, Identifiable, Sendable {
    enum Mode: String, Tolerant { case live, async, unknown }
    enum Access: String, Tolerant { case owner, send, read, unknown }

    struct Mailbox: Codable, Hashable, Sendable {
        var access: Access?
    }

    let id: String
    let name: String
    var ownerMemberId: String?
    var mailbox: Mailbox?
    var mode: Mode?
    /// What replies end with when the member has no signature of their own.
    var signature: String?

    /// Owners and admins get other people's personal mailboxes listed without what is in them.
    var isReadable: Bool { mailbox == nil || mailbox?.access != nil }

    /// Whether the member may write in it. A delegate who only reads may not.
    var isWritable: Bool {
        guard let mailbox else { return true }
        return mailbox.access == .owner || mailbox.access == .send
    }
}

struct Member: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let name: String
    let email: String
    var role: Role?

    /// Owners and admins see every shared inbox, also those they were not added to.
    var seesEveryInbox: Bool { role == .owner || role == .admin }

    var displayName: String { name.isEmpty ? email : name }
}

struct Team: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let name: String
    var handle: String?
    let memberIds: [String]
    let inboxIds: [String]
}

struct ConversationLabel: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let name: String
    let color: String
}

/// What conversations refer to by id.
struct Directory: Codable, Sendable {
    var inboxes: [Inbox] = []
    var members: [Member] = []
    var teams: [Team] = []
    var labels: [ConversationLabel] = []

    func inbox(_ id: String?) -> Inbox? { inboxes.first { $0.id == id } }
    func member(_ id: String?) -> Member? { members.first { $0.id == id } }
    func team(_ id: String?) -> Team? { teams.first { $0.id == id } }
    func labels(_ ids: [String]) -> [ConversationLabel] { labels.filter { ids.contains($0.id) } }
}
