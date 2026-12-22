import Foundation

struct Author: Codable, Hashable, Sendable {
    enum Kind: String, Tolerant { case contact, member, system, bot, unknown }

    let type: Kind
    var memberId: String?
    var contactId: String?
    var ai: Bool?
    var name: String?
    var via: String?
}

struct Attachment: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let filename: String
    let contentType: String
    let size: Int
    var contentId: String?
    let inline: Bool

    var isPicture: Bool { contentType.hasPrefix("image/") && contentType != "image/svg+xml" }

    /// False for files that can run or load something when they are shown.
    var opensInApp: Bool {
        if isPicture || contentType.hasPrefix("audio/") || contentType.hasPrefix("video/") { return true }
        return contentType == "application/pdf" || contentType == "text/plain" || contentType == "text/csv"
    }
}

struct Message: Codable, Hashable, Identifiable, Sendable {
    enum Kind: String, Tolerant { case message, note, event, forward, unknown }
    enum Direction: String, Tolerant { case `in`, out, unknown }

    struct Delivery: Codable, Hashable, Sendable {
        enum State: String, Tolerant { case queued, sent, failed, unknown }
        let state: State
        var error: String?
    }

    struct Email: Codable, Hashable, Sendable {
        let from: String
        let to: [String]
        var cc: [String]?
        var subject: String?
        let quoted: Bool
        let unverifiedSender: Bool
        let hasRemoteImages: Bool
    }

    struct Forward: Codable, Hashable, Sendable {
        let to: [String]
    }

    struct Redactor: Codable, Hashable, Sendable {
        var memberId: String?
    }

    struct SendError: Codable, Hashable, Sendable {
        var detail: String?
    }

    struct Event: Codable, Hashable, Sendable {
        enum Kind: String, Tolerant {
            case assigned, unassigned, moved, rated, merged, unsubscribed, unknown
            case statusChanged = "status_changed"
            case labelsChanged = "labels_changed"
            case broadcastReply = "broadcast_reply"
            case feedbackProgress = "feedback_progress"
            case macroApplied = "macro_applied"
            case ruleApplied = "rule_applied"
            case splitFrom = "split_from"
            case splitTo = "split_to"
            case spamFlagged = "spam_flagged"
            case teamAssigned = "team_assigned"
            case transcriptSent = "transcript_sent"
            case agentHandedOver = "ai_handed_over"
            case agentStopped = "ai_stopped"
        }

        enum Rating: String, Tolerant { case good, bad, unknown }

        struct Named: Codable, Hashable, Sendable { var name: String? }

        let type: Kind
        var assigneeId: String?
        var teamId: String?
        var auto: Bool?
        var status: Conversation.Status?
        var addedLabels: [String]?
        var removedLabels: [String]?
        var inboxId: String?
        var aiReason: HandoverReason?
        var email: String?
        var rating: Rating?
        var macro: Named?
        var broadcast: Named?
    }

    let id: String
    let conversationId: String
    let kind: Kind
    var direction: Direction?
    let author: Author
    var body: String
    var html: String?
    var format: String?
    var clientId: String?
    var event: Event?
    var attachments: [Attachment]
    var delivery: Delivery?
    var email: Email?
    var draft: Bool
    var scheduledAt: Date?
    var sendError: SendError?
    var sentBy: Author?
    var redactedAt: Date?
    var redactedBy: Redactor?
    var forward: Forward?
    var rule: Event.Named?
    var signatureHtml: String?
    var createdAt: Date

    /// Whether changing the text changes all of a draft: HTML that was written beside it would stay as it was.
    var isEditable: Bool { draft && (html == nil || format == "markdown") }
}

/// An e-mail with the quoted history its message leaves out.
struct FullEmail: Decodable, Sendable {
    let fullText: String
    let fullHtml: String?
    let hasRemoteImages: Bool
}
