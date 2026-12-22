import Foundation

struct Me: Decodable, Sendable {
    struct Person: Decodable, Sendable {
        enum Availability: String, Tolerant { case auto, away, unknown }

        let id: String
        let email: String
        var name: String
        var locale: String?
        var availability: Availability?
        /// When `away` ends by itself.
        var availabilityUntil: Date?
        var timeZone: String?
        var notificationsPausedUntil: Date?
        var quietHours: QuietHours?
        /// A path on the server, another one for every picture.
        var avatarUrl: String?

        func pausedUntil(_ now: Date = .now) -> Date? { notificationsPausedUntil.flatMap { $0 > now ? $0 : nil } }
    }

    struct Workspace: Decodable, Sendable {
        let id: String
        let name: String
    }

    struct Membership: Decodable, Sendable {
        let workspace: Workspace
        let memberId: String
        let role: Role
        let unread: Int
    }

    let person: Person
    let memberships: [Membership]

    static let request = APIRequest(path: "/v1/me")
}

enum Role: String, Codable, Sendable {
    case owner, admin, agent, unknown

    init(from decoder: any Decoder) throws {
        self = Role(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}
