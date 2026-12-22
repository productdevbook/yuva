import Foundation
import Observation

/// What concerns the member: the feed, or the notes that mention them.
@MainActor @Observable
final class Activity {
    enum Tab: Hashable { case feed, mentions }

    struct Shown: Hashable {
        var tab = Tab.feed
        var state = FeedItem.State.inbox
    }

    private(set) var shown = Shown()
    private(set) var items: [FeedItem] = []
    private(set) var mentions: [Mention] = []
    private(set) var isLoading = true
    private(set) var failure: Failure?
    private(set) var updatedAt: Date?
    private(set) var nextCursor: String?

    @ObservationIgnored private let workspace: Workspace
    @ObservationIgnored private var generation = 0

    init(workspace: Workspace) { self.workspace = workspace }

    var isEmpty: Bool { shown.tab == .feed ? items.isEmpty : mentions.isEmpty }
    var hasUnread: Bool { shown.tab == .feed ? items.contains { !$0.read } : mentions.contains { !$0.seen } }

    func show(_ shown: Shown) async {
        if shown != self.shown {
            self.shown = shown
            items = []
            mentions = []
            updatedAt = nil
        }
        await load()
    }

    func load() async {
        generation += 1
        let mine = generation
        isLoading = true
        defer { if mine == generation { isLoading = false } }
        do {
            try await load(after: nil, generation: mine)
        } catch {
            if mine == generation, let failure = Failure(error) { self.failure = failure }
        }
    }

    func loadMore() async {
        guard let cursor = nextCursor, !isLoading else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            try await load(after: cursor, generation: generation)
        } catch {
            if let failure = Failure(error) { self.failure = failure }
        }
    }

    private func load(after cursor: String?, generation mine: Int) async throws {
        switch shown.tab {
        case .feed:
            let page = try await workspace.send(.feed(shown.state, cursor: cursor, limit: 30), as: Page<FeedItem>.self)
            guard mine == generation else { return }
            items = (cursor == nil ? [] : items) + page.items
            nextCursor = page.nextCursor
        case .mentions:
            let page = try await workspace.send(.mentions(cursor: cursor, limit: 30), as: Page<Mention>.self)
            guard mine == generation else { return }
            mentions = (cursor == nil ? [] : mentions) + page.items
            nextCursor = page.nextCursor
        }
        failure = nil
        updatedAt = Date()
    }

    func follow() async {
        for await event in workspace.events() {
            switch event {
            case .feedChanged where shown.tab == .feed: await load()
            case .read where shown.tab == .mentions: await load()
            case .message(let message) where shown.tab == .mentions && message.kind == .note: await load()
            case .ready where failure != nil: await load()
            case .reload, .conversationGone, .inboxAccess: await load()
            default: break
            }
        }
    }

    // MARK: Changes

    func markRead(_ item: FeedItem) async throws {
        guard !item.read else { return }
        try await workspace.data(for: .markFeedRead([item.id]))
        if let index = items.firstIndex(where: { $0.id == item.id }) { items[index].read = true }
        await workspace.loadUnreadActivity()
    }

    func markSeen(_ mention: Mention) async throws {
        guard !mention.seen else { return }
        try await workspace.data(for: .markMentionSeen(mention.id))
        if let index = mentions.firstIndex(where: { $0.id == mention.id }) { mentions[index].seen = true }
    }

    func markAllRead() async throws {
        try await workspace.data(for: shown.tab == .feed ? .markFeedRead(nil) : .markMentionsSeen)
        await load()
        await workspace.loadUnreadActivity()
    }

    func setDone(_ item: FeedItem, _ done: Bool) async throws { try await move(item, .markFeedDone(item.id, done: done)) }

    /// Until a time, or until the contact writes.
    func snooze(_ item: FeedItem, until: Date?) async throws { try await move(item, .snoozeFeed(item.id, until: until)) }

    private func move(_ item: FeedItem, _ request: APIRequest) async throws {
        try await workspace.data(for: request)
        items.removeAll { $0.id == item.id }
        await workspace.loadUnreadActivity()
    }
}
