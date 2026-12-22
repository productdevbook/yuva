import Foundation
import Observation

/// One open conversation with its messages, notes and events, oldest first.
@MainActor @Observable
final class Timeline {
    enum State: Equatable {
        case loading
        case ready
        /// Deleted, in the trash or no longer the member's to see; or merged into another.
        case gone(mergedInto: String?)
        case failed(Failure)
    }

    static let pageSize = 40

    let id: String
    private(set) var state = State.loading
    private(set) var conversation: Conversation?
    private(set) var contact: Conversation.Person?
    private(set) var messages: [Message] = []
    private(set) var earlier: String?
    private(set) var isLoadingEarlier = false
    /// The last load failed while something is shown.
    private(set) var failure: Failure?
    private(set) var updatedAt: Date?

    @ObservationIgnored let workspace: Workspace
    @ObservationIgnored private var read: String?
    @ObservationIgnored private var isReading = false
    /// Answers asked for in an earlier round show what may have been taken away since.
    @ObservationIgnored private var round = 0

    init(_ id: String, known: Conversation? = nil, workspace: Workspace) {
        self.id = id
        self.workspace = workspace
        conversation = known
        contact = known?.contact
    }

    var inbox: Inbox? { workspace.directory.inbox(conversation?.inboxId) }
    /// Whether the member may send, change or retry anything here.
    var isWritable: Bool { inbox?.isWritable == true }

    // MARK: Loading

    func load() async {
        let asked = round
        do {
            async let conversation = workspace.send(.conversation(id), as: Conversation.self)
            async let page = workspace.send(.messages(of: id, cursor: nil, limit: Self.pageSize), as: Page<Message>.self)
            let (latest, loaded) = try await (conversation, page)
            guard asked == round else { return }
            self.conversation = self.conversation?.updated(with: latest) ?? latest
            show(loaded)
            state = .ready
            failure = nil
            updatedAt = Date()
            for message in messages { workspace.outbox.confirm(message) }
            await loadContact()
            keep()
        } catch {
            if asked == round { fail(error) }
        }
    }

    /// Shows nothing until the server has said that the conversation is still the member's to see.
    private func loadAnew() async {
        round += 1
        workspace.cache.forget(id)
        clear()
        state = .loading
        await load()
    }

    private func clear() {
        messages = []
        conversation = nil
        contact = nil
        earlier = nil
        failure = nil
        updatedAt = nil
    }

    /// Shows what was kept on this device until the server answers.
    private func loadKept() async {
        guard state == .loading, let kept = await workspace.cache.thread(id), state == .loading else { return }
        conversation = conversation?.updated(with: kept.conversation) ?? kept.conversation
        contact = contact ?? kept.contact
        messages = kept.messages
        earlier = kept.earlier
        updatedAt = kept.updatedAt
        state = .ready
    }

    private func keep() {
        guard state == .ready, let conversation else { return }
        workspace.cache.save(.init(
            conversation: conversation, contact: contact, messages: messages, earlier: earlier, updatedAt: updatedAt ?? Date()
        ))
    }

    private func show(_ page: Page<Message>) {
        let newest = Array(page.items.reversed())
        // What was loaded before stays above only when nothing is missing in between.
        if let first = newest.first, page.nextCursor != nil, let index = messages.firstIndex(where: { $0.id == first.id }) {
            messages = messages[..<index] + newest
        } else {
            // Some may have come over the live connection while this page was on its way.
            let known = Set(newest.map(\.id)), last = newest.last?.createdAt ?? .distantPast
            messages = newest + messages.filter { !$0.draft && !known.contains($0.id) && $0.createdAt > last }
            earlier = page.nextCursor
        }
    }

    private func loadContact() async {
        guard contact == nil, let conversation else { return }
        let asked = round
        let loaded = try? await workspace.send(.contact(conversation.contactId), as: Contact.self).person
        if asked == round { contact = loaded }
    }

    private func fail(_ error: any Error) {
        guard let failure = Failure(error) else { return }
        if failure == .notFound {
            var target: String?
            if case APIError.problem(let problem) = error { target = problem.mergedIntoId }
            leave(mergedInto: target)
        } else if state != .ready {
            state = .failed(failure)
        } else {
            self.failure = failure
        }
    }

    private func leave(mergedInto target: String?) {
        clear()
        state = .gone(mergedInto: target)
        workspace.tell(.conversationGone(id, deleted: false))
    }

    func loadEarlier() async {
        guard let cursor = earlier, !isLoadingEarlier else { return }
        let asked = round
        isLoadingEarlier = true
        defer { isLoadingEarlier = false }
        do {
            let page = try await workspace.send(.messages(of: id, cursor: cursor, limit: Self.pageSize), as: Page<Message>.self)
            guard asked == round, earlier == cursor else { return }
            let known = Set(messages.map(\.id))
            messages = page.items.reversed().filter { !known.contains($0.id) } + messages
            earlier = page.nextCursor
            failure = nil
        } catch {
            if asked == round { fail(error) }
        }
    }

    // MARK: Live

    /// Keeps the conversation up to date for as long as it is open.
    func run() async {
        workspace.view(id)
        defer { workspace.leave(id) }
        let events = workspace.events()
        await loadKept()
        await load()
        await markRead()
        for await event in events {
            await apply(event)
            if event.concerns(id) { keep() }
            await markRead()
        }
    }

    func apply(_ event: RealtimeEvent) async {
        switch event {
        case .conversation(let update) where update.id == id:
            conversation = conversation?.updated(with: update) ?? update
        case .message(let message) where message.conversationId == id:
            put(message)
        case .draftGone(let message) where message.conversationId == id:
            messages.removeAll { $0.id == message.id }
        case .contactRead(let conversation, let time) where conversation == id:
            self.conversation?.lastReadByContactAt = time
        case .conversationMoved(let conversation) where conversation == id:
            await loadAnew()
        case .conversationGone(let conversation, _) where conversation == id:
            if case .gone = state { return }
            await loadAnew()
        case .contact(let contact) where contact.id == conversation?.contactId:
            self.contact = contact.person
        case .contactDeleted(let contact) where contact == conversation?.contactId:
            await loadAnew()
        case .inboxAccess(let inbox, let isGranted) where inbox == conversation?.inboxId:
            if isGranted { await load() } else { await loadAnew() }
        case .ready where failure != nil || state != .ready, .reload:
            await load()
        default:
            break
        }
    }

    func put(_ message: Message) {
        messages.removeAll { $0.id == message.id }
        let index = messages.lastIndex { $0.createdAt <= message.createdAt }.map { $0 + 1 } ?? 0
        messages.insert(message, at: index)
    }

    // MARK: Reading

    /// The newest entry that counts as read when it is on screen.
    var newest: String? { messages.last { !$0.draft }?.id }

    func markRead() async {
        guard workspace.isOnScreen, state == .ready, let newest, newest != read, !isReading else { return }
        isReading = true
        defer { isReading = false }
        guard let result = try? await workspace.send(.markRead(id, message: newest), as: ConversationRead.self) else { return }
        read = newest
        conversation?.unread = result.unread
        workspace.tell(.read(result))
    }

    // MARK: Changes

    func change(_ fields: [String: JSONValue]) async throws { try await workspace.change(id, fields) }

    /// Sends once more what could not be delivered.
    func retry(_ message: Message) async throws { workspace.tell(.message(try await workspace.send(.retry(message.id)))) }

    func sendDraft(_ message: Message) async throws { workspace.tell(.message(try await workspace.send(.sendDraft(message.id)))) }

    func unschedule(_ message: Message) async throws { workspace.tell(.message(try await workspace.send(.unschedule(message.id)))) }

    /// Changes the text only: the draft keeps its recipients, sender, design and files.
    func edit(_ draft: Message, text: String) async throws {
        workspace.tell(.message(try await workspace.send(.editDraft(draft.id, text))))
    }

    /// Downloads a file to show it.
    func file(_ attachment: Attachment, of message: Message) async throws -> URL {
        guard let conversation else { throw CancellationError() }
        return try await workspace.cache.file(attachment, of: message, in: conversation) {
            try await workspace.data(for: .attachment(attachment.id))
        }
    }

    func fullEmail(of message: Message) async throws -> FullEmail { try await workspace.send(.fullEmail(message.id)) }
}
