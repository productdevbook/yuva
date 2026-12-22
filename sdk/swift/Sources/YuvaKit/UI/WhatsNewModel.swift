import Foundation
import Observation

@MainActor
@Observable
final class WhatsNewModel {
    static let pageSize = 20

    let client: YuvaClient
    private(set) var items: [YuvaWhatsNewEntry] = []
    private(set) var notice: HelpNotice? = .loading
    private(set) var loadingMore = false
    private(set) var moreFailed = false
    private let since: Date
    private var opened: Set<String> = []
    private var cursor: String?

    init(client: YuvaClient) {
        self.client = client
        since = client.whatsNewMark.since
    }

    var canLoadMore: Bool { cursor != nil }

    func isUnread(_ entry: YuvaWhatsNewEntry) -> Bool { entry.publishedAt > since && !opened.contains(entry.id) }

    func open(_ entry: YuvaWhatsNewEntry) { opened.insert(entry.id) }

    func load(refresh: Bool = false) async {
        guard refresh || items.isEmpty else { return }
        if items.isEmpty { notice = .loading }
        do {
            let feed = try await client.whatsNew(limit: Self.pageSize)
            items = feed.items
            cursor = feed.nextCursor
            notice = items.isEmpty ? .off : nil
            if let newest = items.map(\.publishedAt).max() { await client.markWhatsNewSeen(newest) }
        } catch {
            if Task.isCancelled { return }
            let error = error as? YuvaError
            if items.isEmpty || error?.isOff == true {
                items = []
                cursor = nil
                notice = HelpNotice(error)
            }
            if error?.isOff == true { await client.refreshAfterPageWentOff() }
        }
    }

    func loadMore() async {
        guard let cursor, !loadingMore else { return }
        loadingMore = true
        moreFailed = false
        defer { loadingMore = false }
        do {
            let page = try await client.whatsNew(cursor: cursor, limit: Self.pageSize)
            let known = Set(items.map(\.id))
            items += page.items.filter { !known.contains($0.id) }
            self.cursor = page.nextCursor
        } catch {
            moreFailed = !Task.isCancelled
        }
    }
}

extension WhatsNewModel: Hashable {
    nonisolated static func == (left: WhatsNewModel, right: WhatsNewModel) -> Bool { left === right }
    nonisolated func hash(into hasher: inout Hasher) { hasher.combine(ObjectIdentifier(self)) }
}
