import Foundation

public enum YuvaConversationStatus: String, Codable, Sendable {
    case open, pending, snoozed, closed
}

public enum YuvaAuthorType: String, Codable, Sendable {
    case contact, member, bot, system

    public init(from decoder: any Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Self(rawValue: raw) ?? .system
    }

    var isTeam: Bool { self == .member || self == .bot }
}

public enum YuvaDirection: String, Codable, Sendable {
    case `in`, out
}

public enum YuvaInboxMode: String, Codable, Sendable {
    case live, async
}

public enum YuvaRating: String, Codable, Sendable, CaseIterable {
    case good, bad
}

public struct YuvaMember: Codable, Sendable, Hashable {
    public let name: String
    public let initials: String
}

public struct YuvaPresence: Codable, Sendable, Hashable {
    public let available: Bool
    public let members: [YuvaMember]
}

public struct YuvaBranding: Codable, Sendable, Hashable {
    public let color: String?
    public let logoUrl: String?
    public let greeting: String?
}

public enum YuvaStatusImpact: String, Codable, Sendable, Comparable {
    case none, minor, major, critical

    public init(from decoder: any Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Self(rawValue: raw) ?? .none
    }

    var rank: Int {
        switch self {
        case .none: 0
        case .minor: 1
        case .major: 2
        case .critical: 3
        }
    }

    public static func < (lhs: Self, rhs: Self) -> Bool { lhs.rank < rhs.rank }
}

public enum YuvaStatusKind: String, Codable, Sendable {
    case incident, maintenance

    public init(from decoder: any Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Self(rawValue: raw) ?? .incident
    }
}

public enum YuvaStatusState: String, Codable, Sendable {
    case investigating, identified, monitoring, resolved, scheduled, inProgress = "in_progress", completed, unknown

    public init(from decoder: any Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Self(rawValue: raw) ?? .unknown
    }
}

public struct YuvaStatusIncident: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let kind: YuvaStatusKind
    public let title: String
    public let impact: YuvaStatusImpact
    public let state: YuvaStatusState
    public let updatedAt: Date
    public let url: String

    public init(
        id: String, kind: YuvaStatusKind = .incident, title: String, impact: YuvaStatusImpact = .minor,
        state: YuvaStatusState = .investigating, updatedAt: Date, url: String
    ) {
        self.id = id
        self.kind = kind
        self.title = title
        self.impact = impact
        self.state = state
        self.updatedAt = updatedAt
        self.url = url
    }
}

public struct YuvaInboxStatus: Codable, Sendable, Hashable {
    public let url: String
    public let open: [YuvaStatusIncident]

    public init(url: String, open: [YuvaStatusIncident]) {
        self.url = url
        self.open = open
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        url = (try? container.decode(String.self, forKey: .url)) ?? ""
        var decoded: [YuvaStatusIncident] = []
        if var list = try? container.nestedUnkeyedContainer(forKey: .open) {
            while !list.isAtEnd {
                if let incident = try? list.decode(YuvaStatusIncident.self) {
                    decoded.append(incident)
                } else {
                    _ = try? list.decode(Skipped.self)
                }
            }
        }
        open = decoded
    }

    private struct Skipped: Decodable {}

    enum CodingKeys: String, CodingKey { case url, open }
}

public struct YuvaInboxAi: Codable, Sendable, Hashable {
    public let name: String
    public let now: Bool
    public let askConsent: Bool
    public let privacyUrl: String?

    public init(from decoder: any Decoder) throws {
        let container = try? decoder.container(keyedBy: CodingKeys.self)
        name = (try? container?.decode(String.self, forKey: .name)) ?? ""
        now = (try? container?.decode(Bool.self, forKey: .now)) ?? false
        askConsent = (try? container?.decode(Bool.self, forKey: .askConsent)) ?? false
        privacyUrl = try? container?.decode(String.self, forKey: .privacyUrl)
    }

    enum CodingKeys: String, CodingKey { case name, now, askConsent, privacyUrl }
}

public struct YuvaInbox: Codable, Sendable {
    public let id: String
    public let name: String
    public let branding: YuvaBranding
    public let defaultLocale: String
    public let timezone: String
    public let mode: YuvaInboxMode
    public let openNow: Bool
    public let expectedReplyMinutes: Int?
    public internal(set) var presence: YuvaPresence?
    public let status: YuvaInboxStatus?
    public let attachments: YuvaAttachmentLimits?
    public let appUpdate: YuvaAppUpdate?
    public let help: YuvaInboxHelp?
    public let whatsNew: YuvaInboxWhatsNew?
    public let roadmap: YuvaInboxRoadmap?
    public let ai: YuvaInboxAi?
    private let feedbackCategoryNames: [String]?
    private let feedbackCategoryItemList: [YuvaFeedbackCategoryItem]?
    private let askForRatingValue: Bool?
    private let chat: ChatSettings?

    private struct ChatSettings: Codable, Sendable {
        let askEmailOffline: Bool?
    }

    public var askForRating: Bool { askForRatingValue ?? false }

    public var askEmailOffline: Bool { chat?.askEmailOffline ?? false }

    public var feedbackCategories: [YuvaFeedbackCategory] {
        (feedbackCategoryNames ?? []).compactMap(YuvaFeedbackCategory.init(rawValue:))
    }

    public var feedbackCategoryItems: [YuvaFeedbackCategoryItem] { feedbackCategoryItemList ?? [] }

    enum CodingKeys: String, CodingKey {
        case id, name, branding, defaultLocale, timezone, mode, openNow, expectedReplyMinutes, presence, status, attachments
        case appUpdate, help, whatsNew, roadmap, ai, chat
        case feedbackCategoryNames = "feedbackCategories"
        case feedbackCategoryItemList = "feedbackCategoryItems"
        case askForRatingValue = "askForRating"
    }
}

public enum YuvaEmailConfirmationState: String, Codable, Sendable {
    case sent, undeliverable, confirmed, limited
}

public struct YuvaEmailConfirmation: Codable, Sendable, Hashable {
    public let email: String
    public let state: YuvaEmailConfirmationState
    public let expiresAt: Date?
}

public struct YuvaContact: Codable, Sendable {
    public let id: String
    public let name: String
    public let email: String?
    public let typedEmail: String?
    public let emailConfirmation: YuvaEmailConfirmation?
    public let identified: Bool

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        name = try container.decode(String.self, forKey: .name)
        email = try container.decodeIfPresent(String.self, forKey: .email)
        typedEmail = try container.decodeIfPresent(String.self, forKey: .typedEmail)
        emailConfirmation = try? container.decodeIfPresent(YuvaEmailConfirmation.self, forKey: .emailConfirmation)
        identified = try container.decode(Bool.self, forKey: .identified)
    }

    enum CodingKeys: String, CodingKey { case id, name, email, typedEmail, emailConfirmation, identified }
}

public struct YuvaSession: Codable, Sendable {
    public let expiresAt: Date
    public let visitorId: String?
    public let contact: YuvaContact
    public let inbox: YuvaInbox
}

public struct YuvaMessagePreview: Codable, Sendable, Hashable {
    public let id: String
    public let authorType: YuvaAuthorType
    public let text: String
    private let redactedValue: Bool?
    public let createdAt: Date

    public var redacted: Bool { redactedValue ?? false }

    enum CodingKeys: String, CodingKey {
        case id, authorType, text, createdAt
        case redactedValue = "redacted"
    }
}

public struct YuvaConversation: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let kind: YuvaConversationKind?
    public let feedback: YuvaFeedbackInfo?
    public let subject: String
    public let status: YuvaConversationStatus
    public let lastMessage: YuvaMessagePreview?
    public let lastMessageAt: Date?
    public let unread: Bool
    public let lastReadByMemberAt: Date?
    public let canRate: Bool
    public let rating: YuvaRating?
    public internal(set) var aiHandling: Bool
    public let createdAt: Date

    public init(
        id: String, kind: YuvaConversationKind? = .conversation, feedback: YuvaFeedbackInfo? = nil, subject: String,
        status: YuvaConversationStatus, lastMessage: YuvaMessagePreview?, lastMessageAt: Date?, unread: Bool,
        lastReadByMemberAt: Date?, canRate: Bool = false, rating: YuvaRating? = nil, aiHandling: Bool = false, createdAt: Date
    ) {
        self.id = id
        self.kind = kind
        self.feedback = feedback
        self.subject = subject
        self.status = status
        self.lastMessage = lastMessage
        self.lastMessageAt = lastMessageAt
        self.unread = unread
        self.lastReadByMemberAt = lastReadByMemberAt
        self.canRate = canRate
        self.rating = rating
        self.aiHandling = aiHandling
        self.createdAt = createdAt
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        kind = try container.decodeIfPresent(YuvaConversationKind.self, forKey: .kind)
        feedback = try container.decodeIfPresent(YuvaFeedbackInfo.self, forKey: .feedback)
        subject = try container.decode(String.self, forKey: .subject)
        status = try container.decode(YuvaConversationStatus.self, forKey: .status)
        lastMessage = try container.decodeIfPresent(YuvaMessagePreview.self, forKey: .lastMessage)
        lastMessageAt = try container.decodeIfPresent(Date.self, forKey: .lastMessageAt)
        unread = try container.decode(Bool.self, forKey: .unread)
        lastReadByMemberAt = try container.decodeIfPresent(Date.self, forKey: .lastReadByMemberAt)
        canRate = try container.decodeIfPresent(Bool.self, forKey: .canRate) ?? false
        rating = try? container.decodeIfPresent(YuvaRating.self, forKey: .rating)
        aiHandling = try container.decodeIfPresent(Bool.self, forKey: .aiHandling) ?? false
        createdAt = try container.decode(Date.self, forKey: .createdAt)
    }
}

public struct YuvaMessageAuthor: Codable, Sendable, Hashable {
    public let type: YuvaAuthorType
    public let name: String?
    public let initials: String?
    private let aiValue: Bool?

    public var ai: Bool { aiValue ?? false }

    enum CodingKeys: String, CodingKey {
        case type, name, initials
        case aiValue = "ai"
    }
}

public struct YuvaAttachment: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let filename: String
    public let contentType: String
    public let size: Int64
    public let contentId: String?
    public let inline: Bool

    public var isImage: Bool { contentType.hasPrefix("image/") }
}

public struct YuvaMessage: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let conversationId: String
    public let direction: YuvaDirection
    public let author: YuvaMessageAuthor
    public let body: String
    public let html: String?
    public let clientId: String?
    public let attachments: [YuvaAttachment]
    private let cardList: MessageCards?
    private let redactedValue: Bool?
    public let createdAt: Date

    public var cards: [YuvaMessageCard] { cardList?.items ?? [] }
    public var redacted: Bool { redactedValue ?? false }

    enum CodingKeys: String, CodingKey {
        case id, conversationId, direction, author, body, html, clientId, attachments, createdAt
        case cardList = "cards"
        case redactedValue = "redacted"
    }
}

public struct YuvaPage<Item: Sendable>: Sendable {
    public let items: [Item]
    public let nextCursor: String?
}

public struct YuvaConversationStarted: Codable, Sendable {
    public let conversation: YuvaConversation
    public let message: YuvaMessage
}

public struct YuvaReadState: Codable, Sendable {
    public let conversationId: String
    public let lastReadMessageId: String?
    public let unread: Bool
}

public struct YuvaUpload: Sendable {
    public let filename: String
    public let contentType: String
    public let data: Data

    public init(filename: String, contentType: String, data: Data) {
        self.filename = filename
        self.contentType = contentType
        self.data = data
    }
}

public enum YuvaSubscriptionState: String, Codable, Sendable {
    case pending, subscribed, unsubscribed
}

public struct YuvaMailingList: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let name: String
    public let description: String
    public let doubleOptIn: Bool
}

public struct YuvaSubscription: Codable, Sendable, Identifiable, Hashable {
    public let list: YuvaMailingList
    public let state: YuvaSubscriptionState?

    public var id: String { list.id }
}

struct SubscriptionStatus: Codable, Sendable {
    let state: YuvaSubscriptionState
}

public enum YuvaEvent: Sendable {
    case conversationCreated(YuvaConversation)
    case conversationRemoved(id: String)
    case conversationUpdated(
        conversationId: String, status: YuvaConversationStatus, canRate: Bool, rating: YuvaRating?,
        feedbackProgress: YuvaFeedbackProgress?, aiHandling: Bool?)
    case messageCreated(YuvaMessage)
    case messageUpdated(YuvaMessage)
    case messageRedacted(YuvaMessage)
    case read(conversationId: String, readAt: Date)
    case typing(conversationId: String, typing: Bool, author: YuvaMessageAuthor)
    case presence(YuvaPresence)
    case inboxUpdated(YuvaInbox)
    case contactUpdated(YuvaContact)
    case outboxChanged(conversationId: String?)
    case resyncRequired
    case connectionChanged(connected: Bool)
}

struct Page<Item: Codable & Sendable>: Codable, Sendable {
    let items: [Item]
    let nextCursor: String?
}

struct SessionResponse: Codable, Sendable {
    let token: String
    let expiresAt: Date
    let visitorId: String?
    let contact: YuvaContact
    let inbox: YuvaInbox

    var session: YuvaSession {
        YuvaSession(expiresAt: expiresAt, visitorId: visitorId, contact: contact, inbox: inbox)
    }
}

struct Problem: Codable, Sendable {
    let title: String?
    let status: Int?
    let code: String?
    let detail: String?
}

enum YuvaJSON {
    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let text = try container.decode(String.self)
            guard let date = parseDate(text) else {
                throw DecodingError.dataCorruptedError(in: container, debugDescription: "Invalid date \(text)")
            }
            return date
        }
        return decoder
    }()

    static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        return encoder
    }()

    static func parseDate(_ text: String) -> Date? {
        var base = text
        var fraction = 0.0
        if let dot = text.firstIndex(of: ".") {
            var end = text.index(after: dot)
            while end < text.endIndex, text[end].isNumber { end = text.index(after: end) }
            fraction = Double("0" + text[dot..<end]) ?? 0
            base = String(text[..<dot]) + String(text[end...])
        }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: base)?.addingTimeInterval(fraction)
    }
}
