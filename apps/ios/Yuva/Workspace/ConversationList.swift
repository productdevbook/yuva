import Foundation
import Observation

/// The conversations of one view of the inbox.
@MainActor @Observable
final class ConversationList {
    enum View: String, CaseIterable, Codable, Identifiable {
        case mine, unassigned, all, starred, snoozed, closed
        var id: Self { self }
    }

    struct Filter: Hashable, Codable, Sendable {
        var view = View.mine
        var inboxID: String?
        var search = ""

        /// A search looks everywhere the member can see, whatever the view.
        var query: [String: String?] {
            var query: [String: String?] = ["inbox_id": inboxID]
            if !search.isEmpty {
                query["q"] = search
                query["timezone"] = TimeZone.current.identifier
                return query
            }
            switch view {
            case .mine: query.merge(["assignee": "me", "status": "open"]) { $1 }
            case .unassigned: query.merge(["assignee": "unassigned", "status": "open", "automatic": "false"]) { $1 }
            case .all: query["status"] = "open,pending"
            case .starred: query["starred"] = "true"
            case .snoozed: query["status"] = "snoozed"
            case .closed: query["status"] = "closed"
            }
            return query
        }

        func keeps(_ conversation: Conversation, for member: String) -> Bool {
            if let inboxID, conversation.inboxId != inboxID { return false }
            if !search.isEmpty { return true }
            if conversation.spam { return false }
            return switch view {
            case .mine: conversation.assigneeId == member && conversation.status == .open
            case .unassigned: conversation.assigneeId == nil && conversation.status == .open
            case .all: conversation.status == .open || conversation.status == .pending
            case .starred: conversation.starred != false
            case .snoozed: conversation.status == .snoozed
            case .closed: conversation.status == .closed
            }
        }
    }

    static let pageSize = 30

    private(set) var filter = Filter()
    private(set) var items: [Conversation] = [] {
        didSet { for item in items { workspace.known[item.id] = item } }
    }
    private(set) var isLoading = true
    private(set) var isLoadingMore = false
    private(set) var failure: Failure?
    private(set) var updatedAt: Date?
    private(set) var nextCursor: String?

    @ObservationIgnored private let workspace: Workspace
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var reload: Task<Void, Never>?

    init(workspace: Workspace) { self.workspace = workspace }

    func show(_ filter: Filter) async {
        if filter != self.filter {
            self.filter = filter
            items = []
            updatedAt = nil
            nextCursor = nil
            failure = nil
        }
        if items.isEmpty, filter.search.isEmpty, let kept = await workspace.cache.list(filter), items.isEmpty, filter == self.filter {
            items = kept.items
            updatedAt = kept.updatedAt
        }
        await load()
    }

    /// Loads as much as is shown now, so that a refresh does not take away what was scrolled to.
    func load() async {
        generation += 1
        let mine = generation
        isLoading = true
        defer { if mine == generation { isLoading = false } }
        async let counts: Void = workspace.loadCounts()
        do {
            var loaded: [Conversation] = []
            var cursor: String?
            repeat {
                let page = try await page(after: cursor)
                loaded += page.items
                cursor = page.nextCursor
            } while cursor != nil && loaded.count < items.count
            guard mine == generation else { return }
            items = Self.unique(loaded)
            nextCursor = cursor
            failure = nil
            updatedAt = Date()
            if filter.search.isEmpty { workspace.cache.save(.init(filter: filter, items: items, updatedAt: Date())) }
        } catch {
            guard mine == generation else { return }
            if let failure = Failure(error) { self.failure = failure }
        }
        await counts
    }

    func loadMore() async {
        guard let cursor = nextCursor, !isLoadingMore, !isLoading else { return }
        let mine = generation
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page = try await page(after: cursor)
            guard mine == generation else { return }
            items = Self.unique(items + page.items)
            nextCursor = page.nextCursor
            failure = nil
        } catch {
            guard mine == generation else { return }
            if let failure = Failure(error) { self.failure = failure }
        }
    }

    private func page(after cursor: String?) async throws -> Page<Conversation> {
        try await workspace.send(.page("/v1/conversations", filter.query, cursor: cursor, limit: Self.pageSize))
    }

    private static func unique(_ items: [Conversation]) -> [Conversation] {
        var seen: Set<String> = []
        return items.filter { seen.insert($0.id).inserted }
    }

    // MARK: Live

    func follow() async {
        for await event in workspace.events() { apply(event) }
    }

    func apply(_ event: RealtimeEvent) {
        switch event {
        case .conversation(let conversation):
            if let index = items.firstIndex(where: { $0.id == conversation.id }) {
                items[index] = items[index].updated(with: conversation)
                if !filter.keeps(items[index], for: workspace.account.memberID) { items.remove(at: index) }
            }
            loadSoon()
        case .conversationGone(let id, _), .conversationMoved(let id):
            items.removeAll { $0.id == id }
            loadSoon()
        case .contact(let contact):
            for index in items.indices where items[index].contactId == contact.id { items[index].contact = contact.person }
        case .contactDeleted(let id):
            items.removeAll { $0.contactId == id }
            loadSoon()
        case .inboxAccess(let inbox, let granted):
            if !granted { items.removeAll { $0.inboxId == inbox } }
            loadSoon()
        case .read(let read):
            if let index = items.firstIndex(where: { $0.id == read.conversationId }) { items[index].unread = read.unread }
        case .message(let message) where !message.draft:
            loadSoon()
        case .ready where failure != nil, .reload:
            loadSoon()
        default:
            break
        }
    }

    /// A busy workspace sends many events at once; they cost one load a second.
    private func loadSoon() {
        guard reload == nil else { return }
        reload = Task {
            try? await Task.sleep(for: .seconds(1))
            reload = nil
            await load()
        }
    }
}
