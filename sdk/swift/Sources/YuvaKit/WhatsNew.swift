import Foundation

public struct YuvaInboxWhatsNew: Codable, Sendable, Hashable {
    public let url: String
    public let locales: [String]
    public let defaultLocale: String
    public let latestPublishedAt: Date?

    public init(from decoder: any Decoder) throws {
        let container = try? decoder.container(keyedBy: CodingKeys.self)
        url = (try? container?.decode(String.self, forKey: .url)) ?? ""
        locales = (try? container?.decode([String].self, forKey: .locales)) ?? []
        defaultLocale = (try? container?.decode(String.self, forKey: .defaultLocale)) ?? ""
        latestPublishedAt = try? container?.decode(Date.self, forKey: .latestPublishedAt)
    }

    enum CodingKeys: String, CodingKey { case url, locales, defaultLocale, latestPublishedAt }
}

public enum YuvaWhatsNewLabel: String, Codable, Sendable {
    case new, improved, fixed
}

public struct YuvaWhatsNewImage: Codable, Sendable, Hashable {
    public let url: String
    public let width: Int?
    public let height: Int?
}

public struct YuvaChangelog: Codable, Sendable, Hashable {
    public let name: String
    public let description: String
    public let locale: String
    public let locales: [String]
    public let defaultLocale: String
    public let url: String
    public let latestPublishedAt: Date?
}

public struct YuvaWhatsNewEntry: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let number: Int
    public let locale: String
    public let fallback: Bool
    public let title: String
    public let excerpt: String
    public let html: String
    public let labels: [YuvaWhatsNewLabel]
    public let image: YuvaWhatsNewImage?
    public let publishedAt: Date
    public let url: String

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        number = (try? container.decode(Int.self, forKey: .number)) ?? 0
        locale = (try? container.decode(String.self, forKey: .locale)) ?? ""
        fallback = (try? container.decode(Bool.self, forKey: .fallback)) ?? false
        title = try container.decode(String.self, forKey: .title)
        excerpt = (try? container.decode(String.self, forKey: .excerpt)) ?? ""
        html = (try? container.decode(String.self, forKey: .html)) ?? ""
        labels = ((try? container.decode([String].self, forKey: .labels)) ?? []).compactMap(YuvaWhatsNewLabel.init(rawValue:))
        image = try? container.decode(YuvaWhatsNewImage.self, forKey: .image)
        publishedAt = try container.decode(Date.self, forKey: .publishedAt)
        url = (try? container.decode(String.self, forKey: .url)) ?? ""
    }

    enum CodingKeys: String, CodingKey {
        case id, number, locale, fallback, title, excerpt, html, labels, image, publishedAt, url
    }
}

public struct YuvaWhatsNew: Codable, Sendable, Hashable {
    public let changelog: YuvaChangelog
    public let items: [YuvaWhatsNewEntry]
    public let nextCursor: String?
}

struct WhatsNewMark: Sendable {
    static let freshWindow: TimeInterval = 30 * 24 * 3600

    let channelKey: String
    var suite: String?

    private var defaults: UserDefaults { suite.flatMap(UserDefaults.init(suiteName:)) ?? .standard }
    private var key: String { "yuva.whatsNew.seen." + channelKey }

    var seen: Date? {
        get { (defaults.object(forKey: key) as? Double).map(Date.init(timeIntervalSinceReferenceDate:)) }
        nonmutating set { defaults.set(newValue?.timeIntervalSinceReferenceDate, forKey: key) }
    }

    var since: Date { seen ?? Date().addingTimeInterval(-Self.freshWindow) }
}

struct WhatsNewCount: Equatable {
    let latest: Date
    let seen: Date?
}

extension YuvaClient {
    public func whatsNew(locale: String? = nil, cursor: String? = nil, limit: Int? = nil) async throws -> YuvaWhatsNew {
        try await publicRequest("GET", "/whats-new", query: Self.locale(locale) + paging(cursor, limit), fresh: true)
    }

    public func whatsNewEntry(id: String, locale: String? = nil) async throws -> YuvaWhatsNewEntry {
        try await publicRequest("GET", "/whats-new/\(id)", query: Self.locale(locale))
    }

    public func markWhatsNewSeen(_ publishedAt: Date) async {
        if publishedAt > whatsNewMark.since { whatsNewMark.seen = publishedAt }
        await countWhatsNew()
    }

    func countWhatsNew() async {
        let generation = unreadRuntime.generation
        let since = whatsNewMark.since
        guard let latest = session?.inbox.whatsNew?.latestPublishedAt, latest > since else {
            whatsNewCounted = nil
            return await unread.show(whatsNew: 0, generation: generation)
        }
        let wanted = WhatsNewCount(latest: latest, seen: whatsNewMark.seen)
        guard whatsNewCounted != wanted else { return }
        do {
            let feed = try await whatsNew(limit: 10)
            guard generation == unreadRuntime.generation, whatsNewMark.seen == wanted.seen else { return }
            whatsNewCounted = wanted
            await unread.show(whatsNew: feed.items.filter { $0.publishedAt > since }.count, generation: generation)
        } catch let error as YuvaError where error.isOff {
            await unread.show(whatsNew: 0, generation: generation)
        } catch {}
    }
}
