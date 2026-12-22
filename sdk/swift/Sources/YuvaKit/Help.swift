import Foundation

public struct YuvaInboxHelp: Codable, Sendable, Hashable {
    public let url: String
    public let locales: [String]
    public let defaultLocale: String

    public init(from decoder: any Decoder) throws {
        let container = try? decoder.container(keyedBy: CodingKeys.self)
        url = (try? container?.decode(String.self, forKey: .url)) ?? ""
        locales = (try? container?.decode([String].self, forKey: .locales)) ?? []
        defaultLocale = (try? container?.decode(String.self, forKey: .defaultLocale)) ?? ""
    }

    enum CodingKeys: String, CodingKey { case url, locales, defaultLocale }
}

public struct YuvaHelpCenter: Codable, Sendable, Hashable {
    public let name: String
    public let description: String
    public let locale: String
    public let locales: [String]
    public let defaultLocale: String
    public let url: String
    public let logoUrl: String?
    public let accentColor: String?
}

public struct YuvaHelpCollection: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let number: Int
    public let parentId: String?
    public let icon: String?
    public let name: String
    public let description: String
    public let articleCount: Int
    public let url: String
}

public struct YuvaHelpCollectionRef: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let name: String
}

public struct YuvaHelpArticleSummary: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let number: Int
    public let locale: String
    public let title: String
    public let excerpt: String
    public let url: String
    public let collection: YuvaHelpCollectionRef?
}

public struct YuvaHelp: Codable, Sendable, Hashable {
    public let center: YuvaHelpCenter
    public let collections: [YuvaHelpCollection]
    public let suggested: [YuvaHelpArticleSummary]
    public let popular: [YuvaHelpArticleSummary]
}

public struct YuvaHelpCollectionDetail: Codable, Sendable, Hashable {
    public let collection: YuvaHelpCollection
    public let collections: [YuvaHelpCollection]
    public let articles: [YuvaHelpArticleSummary]
}

public struct YuvaHelpArticle: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let number: Int
    public let locale: String
    public let fallback: Bool
    public let title: String
    public let bodyHtml: String
    public let updatedAt: Date
    public let url: String
    public let collection: YuvaHelpCollectionRef?
    public let related: [YuvaHelpArticleSummary]
}

public enum YuvaHelpHighlightField: String, Codable, Sendable {
    case title, excerpt, unknown

    public init(from decoder: any Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Self(rawValue: raw) ?? .unknown
    }
}

/// `start` and `end` are UTF-16 offsets into the article's title or excerpt.
public struct YuvaHelpHighlight: Codable, Sendable, Hashable {
    public let field: YuvaHelpHighlightField
    public let start: Int
    public let end: Int
}

public struct YuvaHelpSearchResult: Decodable, Sendable, Identifiable, Hashable {
    public let article: YuvaHelpArticleSummary
    public let highlights: [YuvaHelpHighlight]

    public var id: String { article.id }

    public init(from decoder: any Decoder) throws {
        article = try YuvaHelpArticleSummary(from: decoder)
        highlights = try decoder.container(keyedBy: CodingKeys.self)
            .decodeIfPresent([YuvaHelpHighlight].self, forKey: .highlights) ?? []
    }

    enum CodingKeys: String, CodingKey { case highlights }
}

public struct YuvaHelpSearchResults: Decodable, Sendable, Hashable {
    public let items: [YuvaHelpSearchResult]
    public let partial: Bool
}

public enum YuvaHelpRating: String, Codable, Sendable, CaseIterable {
    case up, down
}

public enum YuvaMessageCardKind: String, Codable, Sendable {
    case article, unknown

    public init(from decoder: any Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Self(rawValue: raw) ?? .unknown
    }
}

public struct YuvaMessageCard: Codable, Sendable, Identifiable, Hashable {
    public let kind: YuvaMessageCardKind
    public let articleId: String?
    public let locale: String?
    public let title: String
    public let excerpt: String?
    public let url: String

    public var id: String { articleId ?? url }
}

extension YuvaMessageCard {
    func opensInApp(_ inbox: YuvaInbox?) -> Bool { kind == .article && articleId != nil && inbox?.help != nil }
}

struct MessageCards: Codable, Sendable, Hashable {
    let items: [YuvaMessageCard]

    private struct Skipped: Decodable {}

    init(from decoder: any Decoder) throws {
        var decoded: [YuvaMessageCard] = []
        if var list = try? decoder.unkeyedContainer() {
            while !list.isAtEnd {
                if let card = try? list.decode(YuvaMessageCard.self) {
                    decoded.append(card)
                } else if (try? list.decode(Skipped.self)) == nil {
                    break
                }
            }
        }
        items = decoded
    }

    func encode(to encoder: any Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(items)
    }
}

extension YuvaMessage {
    var bodyWithoutCards: String {
        let repeated = Set(cards.map { $0.title + " - " + $0.url })
        var lines = body.components(separatedBy: "\n")
        var dropped = false
        while let last = lines.last?.trimmingCharacters(in: .whitespacesAndNewlines), last.isEmpty || repeated.contains(last) {
            if !last.isEmpty { dropped = true }
            lines.removeLast()
        }
        return dropped ? lines.joined(separator: "\n") : body
    }
}

extension YuvaClient {
    public func publicInbox() async throws -> YuvaInbox {
        try await publicRequest("GET", "")
    }

    public func help(locale: String? = nil) async throws -> YuvaHelp {
        try await publicRequest("GET", "/help", query: Self.locale(locale))
    }

    public func searchHelp(
        query: String, locale: String? = nil, limit: Int? = nil, final: Bool = false
    ) async throws -> YuvaHelpSearchResults {
        var items = [URLQueryItem(name: "q", value: query)] + Self.locale(locale)
        if let limit { items.append(URLQueryItem(name: "limit", value: String(limit))) }
        if final { items.append(URLQueryItem(name: "final", value: "true")) }
        return try await publicRequest("GET", "/help/search", query: items)
    }

    public func helpCollection(id: String, locale: String? = nil) async throws -> YuvaHelpCollectionDetail {
        try await publicRequest("GET", "/help/collections/\(id)", query: Self.locale(locale))
    }

    public func helpArticle(id: String, locale: String? = nil) async throws -> YuvaHelpArticle {
        try await publicRequest("GET", "/help/articles/\(id)", query: Self.locale(locale))
    }

    public func rateHelpArticle(
        id: String, rating: YuvaHelpRating, previous: YuvaHelpRating? = nil, locale: String, search: String? = nil
    ) async throws {
        var fields = ["rating": rating.rawValue, "locale": locale]
        fields["previous"] = previous?.rawValue
        fields["search"] = search
        let _: Empty = try await publicRequest("POST", "/help/articles/\(id)/reactions", fields: fields)
    }

    public func helpSearchClicked(query: String, locale: String, articleId: String) async throws {
        let _: Empty = try await publicRequest(
            "POST", "/help/searches/click", fields: ["q": query, "locale": locale, "article_id": articleId])
    }

    private static func locale(_ locale: String?) -> [URLQueryItem] {
        (locale ?? Locale.preferredLanguages.first).map { [URLQueryItem(name: "locale", value: $0)] } ?? []
    }

    func helpRating(_ article: YuvaHelpArticle) -> YuvaHelpRating? { helpRatings[Self.ratingKey(article)] }

    func keepHelpRating(_ rating: YuvaHelpRating, for article: YuvaHelpArticle) {
        helpRatings[Self.ratingKey(article)] = rating
    }

    private static func ratingKey(_ article: YuvaHelpArticle) -> String { article.id + " " + article.locale }
}

extension YuvaError {
    var isHelpOff: Bool { code == "help_off" }
    var isNotFound: Bool { status == 404 && code == "not_found" }
}
