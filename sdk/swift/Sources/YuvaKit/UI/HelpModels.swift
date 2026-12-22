import Foundation
import Observation

enum HelpNotice {
    case loading, failed, gone, off

    init(_ error: YuvaError?) {
        self = switch error {
        case let error? where error.isNotFound: .gone
        case let error? where error.code == "whats_new_off" || error.code == "roadmap_off": .off
        default: .failed
        }
    }
}

@MainActor
@Observable
final class HelpLoader<Value: Sendable> {
    private(set) var value: Value?
    private(set) var notice: HelpNotice? = .loading
    private let client: YuvaClient
    private let fetch: @Sendable (YuvaClient) async throws -> Value

    init(client: YuvaClient, fetch: @escaping @Sendable (YuvaClient) async throws -> Value) {
        self.client = client
        self.fetch = fetch
    }

    func load() async {
        guard value == nil else { return }
        notice = .loading
        do {
            value = try await fetch(client)
            notice = nil
        } catch {
            if Task.isCancelled { return }
            let error = error as? YuvaError
            notice = HelpNotice(error)
            if error?.isOff == true { await client.refreshAfterPageWentOff() }
        }
    }
}

@MainActor
@Observable
final class HelpSearch {
    static let minimumLength = 2
    static let maximumLength = 200
    static let limit = 10

    var query: String
    private(set) var results: YuvaHelpSearchResults?
    private(set) var failed = false
    private let client: YuvaClient
    private let pause: Duration
    private let settle: Duration
    private var searched = ""
    private var counted: String?
    private var sequence = 0
    private var pending: Task<Void, Never>?

    init(client: YuvaClient, query: String = "", pause: Duration = .milliseconds(250), settle: Duration = .seconds(1.5)) {
        self.client = client
        self.query = query
        self.pause = pause
        self.settle = settle
    }

    private var term: String {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        return String(String.UnicodeScalarView(trimmed.unicodeScalars.prefix(Self.maximumLength)))
    }

    var active: Bool { term.count >= Self.minimumLength }

    func changed() {
        pending?.cancel()
        sequence += 1
        guard active else {
            results = nil
            failed = false
            return
        }
        let settled = ContinuousClock.now + settle
        pending = Task { [weak self, pause] in
            try? await Task.sleep(for: pause)
            guard !Task.isCancelled else { return }
            await self?.run(final: false)
            try? await Task.sleep(until: settled, clock: .continuous)
            guard !Task.isCancelled else { return }
            await self?.run(final: true)
        }
    }

    func submit() async {
        pending?.cancel()
        await run(final: true)
    }

    func opened(_ article: YuvaHelpArticleSummary) -> String {
        let query = searched
        let count = counted != query
        if count {
            pending?.cancel()
            counted = query
        }
        Task { [client] in
            if count { _ = try? await client.searchHelp(query: query, limit: Self.limit, final: true) }
            try? await client.helpSearchClicked(query: query, locale: article.locale, articleId: article.id)
        }
        return query
    }

    private func run(final: Bool) async {
        let term = term
        guard active, !final || counted != term else { return }
        if final { counted = term }
        sequence += 1
        let mine = sequence
        do {
            let found = try await client.searchHelp(query: term, limit: Self.limit, final: final)
            guard mine == sequence else { return }
            results = found
            searched = term
            failed = false
        } catch {
            if final, counted == term { counted = nil }
            guard mine == sequence, !Task.isCancelled else { return }
            let code = (error as? YuvaError)?.code
            switch code {
            case "query_empty":
                results = YuvaHelpSearchResults(items: [], partial: false)
                failed = false
            case "rate_limited", "locale_not_offered":
                results = results ?? YuvaHelpSearchResults(items: [], partial: false)
                failed = false
            default:
                failed = true
                if code == "help_off" { await client.refreshAfterPageWentOff() }
            }
        }
    }
}

@MainActor
@Observable
final class HelpVerdict {
    private(set) var given: YuvaHelpRating?
    private(set) var sending = false
    private let client: YuvaClient
    private let article: YuvaHelpArticle
    private let search: String?

    init(client: YuvaClient, article: YuvaHelpArticle, search: String?) {
        self.client = client
        self.article = article
        self.search = search
    }

    func load() async {
        given = await client.helpRating(article)
    }

    func rate(_ rating: YuvaHelpRating) async {
        let previous = given
        guard !sending, rating != previous else { return }
        sending = true
        given = rating
        defer { sending = false }
        do {
            try await client.rateHelpArticle(
                id: article.id, rating: rating, previous: previous, locale: article.locale, search: search)
            await client.keepHelpRating(rating, for: article)
        } catch {
            given = previous
        }
    }
}
