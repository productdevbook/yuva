import Foundation

struct ConversationSummary: Codable, Hashable, Sendable {
    let id: String
    let inboxId: String
    let subject: String
    let contact: Conversation.Person
}

struct FeedItem: Codable, Hashable, Identifiable, Sendable {
    enum Event: String, Tolerant {
        case mentioned, unknown
        case assignedToMe = "assigned_to_me"
        case assignedToMyTeam = "assigned_to_my_team"
        case forwardAnswer = "forward_answer"
        case slaBreached = "sla_breached"
        case scheduledSendFailed = "scheduled_send_failed"
        case mailForwarded = "mail_forwarded"
        case broadcastApprovalRequested = "broadcast_approval_requested"
        case broadcastChangesRequested = "broadcast_changes_requested"
        case broadcastApproved = "broadcast_approved"
        case discussionPost = "discussion_post"
        case snoozeReturned = "snooze_returned"
        case followedActivity = "followed_activity"
        case replyFailed = "reply_failed"
        case ratedBad = "rated_bad"
    }

    enum State: String, Tolerant, CaseIterable { case inbox, snoozed, done, unknown }

    struct Broadcast: Codable, Hashable, Sendable { let name: String }
    struct Discussion: Codable, Hashable, Sendable { let title: String }

    let id: String
    let event: Event
    var conversation: ConversationSummary?
    var broadcast: Broadcast?
    var discussion: Discussion?
    var actor: String?
    var text: String?
    let createdAt: Date
    var read: Bool
    var state: State
    var snoozedUntil: Date?
    var returnedAt: Date?
}

struct FeedCounts: Decodable, Sendable {
    let unread: Int
}

struct Mention: Codable, Hashable, Identifiable, Sendable {
    struct Note: Codable, Hashable, Sendable {
        let id: String
        let text: String
        let author: Author
        let createdAt: Date
    }

    let note: Note
    let conversation: ConversationSummary
    var seen: Bool

    var id: String { note.id }
}
