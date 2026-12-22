import Foundation

public enum YuvaRoadmapSuggestions: String, Codable, Sendable {
    case off, moderated, open

    public init(from decoder: any Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .off
    }
}

public struct YuvaInboxRoadmap: Codable, Sendable, Hashable {
    public let url: String
    public let suggestions: YuvaRoadmapSuggestions

    public init(from decoder: any Decoder) throws {
        let container = try? decoder.container(keyedBy: CodingKeys.self)
        url = (try? container?.decode(String.self, forKey: .url)) ?? ""
        suggestions = (try? container?.decode(YuvaRoadmapSuggestions.self, forKey: .suggestions)) ?? .off
    }

    enum CodingKeys: String, CodingKey { case url, suggestions }
}

public enum YuvaIdeaStage: String, Codable, Sendable, CaseIterable {
    case ideas, planned, inProgress = "in_progress", shipped, closed

    public init(from decoder: any Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .closed
    }
}

public enum YuvaIdeaSort: String, Sendable, CaseIterable {
    case top, new
}

public enum YuvaIdeaState: String, Codable, Sendable {
    case published, pending, hidden

    public init(from decoder: any Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .published
    }
}

public enum YuvaIdeaAuthorKind: String, Codable, Sendable {
    case member, reader, anonymous

    public init(from decoder: any Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .anonymous
    }
}

public struct YuvaIdeaAuthor: Codable, Sendable, Hashable {
    public let kind: YuvaIdeaAuthorKind
    public let name: String?
    public let initials: String
    public let deleted: Bool
}

public struct YuvaRoadmapStages: Codable, Sendable, Hashable {
    public let ideas: Int
    public let planned: Int
    public let inProgress: Int
    public let shipped: Int

    public subscript(stage: YuvaIdeaStage) -> Int {
        switch stage {
        case .ideas: ideas
        case .planned: planned
        case .inProgress: inProgress
        case .shipped: shipped
        case .closed: 0
        }
    }
}

public struct YuvaRoadmap: Codable, Sendable, Hashable {
    public let name: String
    public let description: String
    public let url: String
    public let suggestions: YuvaRoadmapSuggestions
    public let stages: YuvaRoadmapStages
}

public struct YuvaIdea: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let stage: YuvaIdeaStage
    public let title: String
    public let openingPostId: String
    public let body: String
    public let bodyHtml: String
    public let author: YuvaIdeaAuthor
    public let state: YuvaIdeaState
    public let locked: Bool
    public internal(set) var votes: Int
    public let replyCount: Int
    public let mine: Bool
    public internal(set) var voted: Bool
    public let createdAt: Date

    public var canVote: Bool { !mine && state == .published && stage != .shipped && stage != .closed }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        stage = (try? container.decode(YuvaIdeaStage.self, forKey: .stage)) ?? .closed
        title = try container.decode(String.self, forKey: .title)
        openingPostId = try container.decode(String.self, forKey: .openingPostId)
        body = (try? container.decode(String.self, forKey: .body)) ?? ""
        bodyHtml = (try? container.decode(String.self, forKey: .bodyHtml)) ?? ""
        author = try container.decode(YuvaIdeaAuthor.self, forKey: .author)
        state = (try? container.decode(YuvaIdeaState.self, forKey: .state)) ?? .published
        locked = (try? container.decode(Bool.self, forKey: .locked)) ?? false
        votes = (try? container.decode(Int.self, forKey: .votes)) ?? 0
        replyCount = (try? container.decode(Int.self, forKey: .replyCount)) ?? 0
        mine = (try? container.decode(Bool.self, forKey: .mine)) ?? false
        voted = (try? container.decode(Bool.self, forKey: .voted)) ?? false
        createdAt = try container.decode(Date.self, forKey: .createdAt)
    }

    enum CodingKeys: String, CodingKey {
        case id, stage, title, openingPostId, body, bodyHtml, author, state, locked, votes, replyCount, mine, voted, createdAt
    }
}

public struct YuvaIdeaPost: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let body: String
    public let bodyHtml: String
    public let author: YuvaIdeaAuthor
    public let state: YuvaIdeaState
    public let votes: Int
    public let deleted: Bool
    public let mine: Bool
    public let voted: Bool
    public let createdAt: Date

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        body = (try? container.decode(String.self, forKey: .body)) ?? ""
        bodyHtml = (try? container.decode(String.self, forKey: .bodyHtml)) ?? ""
        author = try container.decode(YuvaIdeaAuthor.self, forKey: .author)
        state = (try? container.decode(YuvaIdeaState.self, forKey: .state)) ?? .published
        votes = (try? container.decode(Int.self, forKey: .votes)) ?? 0
        deleted = (try? container.decode(Bool.self, forKey: .deleted)) ?? false
        mine = (try? container.decode(Bool.self, forKey: .mine)) ?? false
        voted = (try? container.decode(Bool.self, forKey: .voted)) ?? false
        createdAt = try container.decode(Date.self, forKey: .createdAt)
    }

    enum CodingKeys: String, CodingKey {
        case id, body, bodyHtml, author, state, votes, deleted, mine, voted, createdAt
    }
}

public struct YuvaIdeaDetail: Sendable, Hashable {
    public internal(set) var idea: YuvaIdea
    public let posts: [YuvaIdeaPost]
}

extension YuvaIdeaDetail: Decodable {
    enum CodingKeys: String, CodingKey {
        case idea = "discussion"
        case posts
    }
}

extension YuvaClient {
    public var canJoinRoadmap: Bool { session?.contact.identified == true }

    var roadmapReader: String? { session.flatMap { $0.contact.identified ? $0.contact.id : nil } }

    public func roadmap() async throws -> YuvaRoadmap {
        try await publicRequest("GET", "/roadmap", fresh: true)
    }

    public func ideas(
        stage: YuvaIdeaStage? = nil, query: String? = nil, sort: YuvaIdeaSort = .top, cursor: String? = nil, limit: Int? = nil
    ) async throws -> YuvaPage<YuvaIdea> {
        var items = [URLQueryItem(name: "kind", value: "idea"), URLQueryItem(name: "sort", value: sort.rawValue)]
        if let stage { items.append(URLQueryItem(name: "stage", value: stage.rawValue)) }
        if let query { items.append(URLQueryItem(name: "q", value: query)) }
        let page: Page<YuvaIdea> = try await readerRequest("/discussions", query: items + paging(cursor, limit))
        return YuvaPage(items: page.items, nextCursor: page.nextCursor)
    }

    public func idea(id: String) async throws -> YuvaIdeaDetail {
        try await readerRequest("/discussions/\(id)")
    }

    public func suggestIdea(title: String, body: String, idempotencyKey: String = UUID().uuidString) async throws -> YuvaIdea {
        try await memberRequest(
            "POST", "client/v1/discussions", fields: ["kind": "idea", "title": title, "body": body], key: idempotencyKey)
    }

    public func replyToIdea(id: String, body: String, idempotencyKey: String = UUID().uuidString) async throws -> YuvaIdeaPost {
        try await memberRequest("POST", "client/v1/discussions/\(id)/posts", fields: ["body": body], key: idempotencyKey)
    }

    public func voteIdea(_ idea: YuvaIdea, voted: Bool) async throws -> YuvaIdeaPost {
        try await memberRequest(voted ? "PUT" : "DELETE", "client/v1/discussion-posts/\(idea.openingPostId)/vote")
    }
}

extension YuvaError {
    static var signInRequired: YuvaError { YuvaError(status: 403, code: "sign_in_required", detail: "only signed-in users") }

    var isOff: Bool { ["help_off", "whats_new_off", "roadmap_off"].contains(code) }
}
