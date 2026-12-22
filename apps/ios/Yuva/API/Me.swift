import Foundation

struct Me: Decodable, Sendable {
    struct Person: Decodable, Sendable {
        let id: String
        let email: String
        let name: String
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
