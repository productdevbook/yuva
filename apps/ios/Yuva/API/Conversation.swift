import Foundation

struct Conversation: Codable, Hashable, Identifiable, Sendable {
    enum Status: String, Tolerant, CaseIterable { case open, pending, snoozed, closed, unknown }
    enum Priority: String, Tolerant, CaseIterable { case urgent, high, normal, low, unknown }
    enum Kind: String, Tolerant { case conversation, feedback, unknown }
    enum Channel: String, Tolerant { case email, chat, app, api, unknown }

    struct Person: Codable, Hashable, Sendable {
        let id: String
        var name: String
        var email: String?
    }

    struct Preview: Codable, Hashable, Sendable {
        let id: String
        let authorType: Author.Kind
        var text: String
        var redacted: Bool?
    }

    struct Agent: Codable, Hashable, Sendable {
        enum State: String, Tolerant {
            case handling, stopped, unknown
            case handedOver = "handed_over"
        }

        let state: State
        var reason: HandoverReason?
    }

    let id: String
    let number: Int
    var inboxId: String
    let contactId: String
    let kind: Kind
    var channelKind: Channel?
    var subject: String
    var status: Status
    var snoozeUntil: Date?
    var priority: Priority
    var spam: Bool
    var starred: Bool?
    var assigneeId: String?
    var teamId: String?
    var ai: Agent?
    var labels: [String]
    var lastActivityAt: Date
    var lastReadByContactAt: Date?
    var updatedAt: Date

    // Only a list has these.
    var contact: Person?
    var hasAttachments: Bool?
    var lastMessage: Preview?
    var unread: Bool?
    var pinnedAt: Date?

    /// The newer of the two, with what only a list tells about it.
    func updated(with other: Conversation) -> Conversation {
        guard other.updatedAt >= updatedAt else { return self }
        var result = other
        result.starred = other.starred ?? starred
        result.contact = other.contact ?? contact
        result.hasAttachments = other.hasAttachments ?? hasAttachments
        result.lastMessage = other.lastMessage ?? lastMessage
        result.unread = other.unread ?? unread
        result.pinnedAt = other.pinnedAt ?? pinnedAt
        return result
    }
}

enum HandoverReason: String, Tolerant {
    case asked, instructions, unsure, language, attachment, limit, provider, budget, unknown
    case notInSources = "not_in_sources"
    case needsPerson = "needs_person"
    case turnedOff = "turned_off"
}

struct ConversationCounts: Decodable, Sendable {
    let mine: Int
    let unassigned: Int
}

struct ConversationRead: Codable, Sendable {
    let conversationId: String
    let unread: Bool
}
