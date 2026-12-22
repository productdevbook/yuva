import Foundation
import Observation

/// The workspace on screen: its requests, its live connection and what is shared between its screens.
@MainActor @Observable
final class Workspace {
    enum Connection { case connecting, live, interrupted }

    let account: Account
    private(set) var directory = Directory()
    private(set) var counts: ConversationCounts?
    private(set) var unreadActivity = 0
    private(set) var connection = Connection.connecting
    private var viewers: [String: Set<String>] = [:]
    private var typists: [String: [Typist: Date]] = [:]

    /// False while the app is in the background: what arrives then was not read.
    @ObservationIgnored var isOnScreen = true
    /// What the lists showed last, so that a conversation opens with its name.
    @ObservationIgnored var known: [Conversation.ID: Conversation] = [:]
    /// Signatures the server does not have yet, by inbox.
    @ObservationIgnored var signatureDrafts: [Inbox.ID: String] = [:]
    @ObservationIgnored let outbox: Outbox
    @ObservationIgnored let cache: ConversationCache
    @ObservationIgnored private let session: Session
    @ObservationIgnored private let accounts: Accounts
    @ObservationIgnored private let pause: @Sendable (Duration) async throws -> Void
    @ObservationIgnored private var socket: (any Socket)?
    @ObservationIgnored private var position: Int?
    @ObservationIgnored private var viewing: String?
    @ObservationIgnored private var listeners: [UUID: AsyncStream<RealtimeEvent>.Continuation] = [:]

    init(
        account: Account, session: Session, accounts: Accounts, outbox: Outbox, cache: ConversationCache,
        pause: @escaping @Sendable (Duration) async throws -> Void
    ) {
        self.account = account
        self.session = session
        self.accounts = accounts
        self.pause = pause
        self.outbox = outbox
        self.cache = cache
        outbox.onSent = { [weak self] in self?.tell(.message($0)) }
    }

    // MARK: Requests

    func send<T: Decodable & Sendable>(_ request: APIRequest, as type: T.Type = T.self) async throws -> T {
        try await reporting { try await self.session.send(request) }
    }

    @discardableResult
    func data(for request: APIRequest) async throws -> Data {
        try await reporting { try await self.session.data(for: request) }
    }

    private func reporting<T: Sendable>(_ work: () async throws -> T) async throws -> T {
        do {
            return try await work()
        } catch {
            if Accounts.concernsTheSignIn(error) { await accounts.handle(error, of: account.id) }
            throw error
        }
    }

    /// What the server says about the person belongs to the list of workspaces too.
    func show(_ me: Me) { accounts.show(me, of: account.id) }

    // MARK: Shared between the screens

    func loadDirectory() async {
        if directory.inboxes.isEmpty, let kept = await cache.directory(), directory.inboxes.isEmpty { directory = kept }
        async let inboxes = send(.inboxes, as: Page<Inbox>.self)
        async let members = send(.members, as: Page<Member>.self)
        async let teams = send(.teams, as: Page<Team>.self)
        async let labels = send(.labels, as: Page<ConversationLabel>.self)
        guard let loaded = try? await Directory(
            inboxes: inboxes.items, members: members.items, teams: teams.items, labels: labels.items
        ) else { return }
        directory = loaded
        cache.save(loaded)
    }

    func loadCounts() async {
        if let counts = try? await send(.conversationCounts, as: ConversationCounts.self) { self.counts = counts }
    }

    func loadUnreadActivity() async {
        guard let counts = try? await send(.feedCounts, as: FeedCounts.self) else { return }
        unreadActivity = counts.unread
        accounts.setUnread(counts.unread, of: account.id)
    }

    /// The names of the other members who have the conversation open.
    func viewers(of conversation: String) -> [String] {
        (viewers[conversation] ?? []).compactMap { directory.member($0)?.displayName }.sorted()
    }

    func typists(in conversation: String) -> [Typist] {
        (typists[conversation] ?? [:]).keys.sorted { ($0.name ?? "") < ($1.name ?? "") }
    }

    /// Whether the member may still send it. The server decides about one whose inbox is not known.
    func canWrite(_ item: Outgoing) -> Bool { item.inboxID.map { directory.inbox($0)?.isWritable == true } ?? true }

    // MARK: Live events

    /// Every event from now on.
    func events() -> AsyncStream<RealtimeEvent> {
        let id = UUID()
        return AsyncStream { continuation in
            listeners[id] = continuation
            continuation.onTermination = { _ in
                Task { @MainActor [weak self] in self?.listeners[id] = nil }
            }
        }
    }

    /// Tells the screens about something, whether the server sent it or this device did it.
    func tell(_ event: RealtimeEvent) {
        cache.apply(event)
        if case .message(let message) = event { outbox.confirm(message) }
        for listener in listeners.values { listener.yield(event) }
    }

    /// Tells the others that the member has a conversation open, or none.
    func view(_ conversation: String?) {
        guard viewing != conversation else { return }
        viewing = conversation
        guard let socket else { return }
        Task { try? await socket.send(Self.viewingFrame(conversation)) }
    }

    func leave(_ conversation: String) { if viewing == conversation { view(nil) } }

    private static func viewingFrame(_ conversation: String?) -> String {
        #"{"type":"viewing","conversation_id":\#(conversation.map { "\"\($0)\"" } ?? "null")}"#
    }

    /// Stays connected until the task is cancelled.
    func stayLive() async {
        var failures = 0
        if position == nil { position = await cache.position() }
        while !Task.isCancelled {
            do {
                let socket = try await session.connect(.realtime(after: position))
                self.socket = socket
                defer {
                    socket.close(saying: Self.viewingFrame(nil))
                    self.socket = nil
                }
                while true {
                    let (event, id) = RealtimeEvent.read(try await socket.receive())
                    if case .ready = event { failures = 0 }
                    await apply(event, id: id)
                }
            } catch {
                if let position { cache.save(position: position) }
                viewers = [:]
                typists = [:]
                if Task.isCancelled { return }
                connection = .interrupted
                if Accounts.concernsTheSignIn(error) { return await accounts.handle(error, of: account.id) }
                // A handshake has no problem document to read: /v1/me tells what is wrong.
                if let error = error as? APIError, error.status == 403 { await accounts.refresh(account.id) }
            }
            try? await pause(.seconds(min(pow(2, Double(failures)), 20) * .random(in: 0.8...1.2)))
            failures += 1
        }
    }

    private func apply(_ event: RealtimeEvent, id: Int?) async {
        if let id { position = max(position ?? 0, id) }
        switch event {
        case .ready(let last):
            let isFirst = position == nil
            position = max(position ?? 0, last)
            connection = .live
            if let viewing { try? await socket?.send(Self.viewingFrame(viewing)) }
            outbox.start()
            // What happened between loading a screen and this moment was sent to nobody.
            if isFirst {
                tell(.reload)
            } else {
                Task { await loadDirectory() }
                Task { await loadUnreadActivity() }
            }
        case .viewing(let conversation, let member, let isViewing):
            if isViewing { viewers[conversation, default: []].insert(member) } else { viewers[conversation]?.remove(member) }
        case .typing(let conversation, let typist, let isTyping):
            show(typist, in: conversation, typing: isTyping)
        case .message(let message) where !message.draft:
            typists[message.conversationId] = typists[message.conversationId]?.filter {
                message.author.type == .member ? $0.key.memberId != message.author.memberId : $0.key.type != message.author.type
            }
        case .directoryChanged, .inboxAccess:
            Task { await loadDirectory() }
        case .feedChanged:
            Task { await loadUnreadActivity() }
        case .reload:
            Task { await loadDirectory() }
            Task { await loadUnreadActivity() }
        default:
            break
        }
        tell(event)
        if case .ready = event, let position { cache.save(position: position) }
    }

    // MARK: Changes

    func change(_ conversation: Conversation.ID, _ fields: [String: JSONValue]) async throws {
        tell(.conversation(try await send(.update(conversation, fields))))
    }

    func setStarred(_ on: Bool, _ conversation: Conversation) async throws {
        try await data(for: .star(conversation.id, on))
        var changed = conversation
        changed.starred = on
        tell(.conversation(changed))
    }

    func setUnread(_ unread: Bool, _ conversation: Conversation.ID) async throws {
        tell(.read(try await send(unread ? .markUnread(conversation) : .markRead(conversation, message: nil))))
    }

    /// Those who can see an inbox. Nobody but its owner learns who else sees a personal mailbox.
    func members(of inbox: Inbox) async throws -> [Member] {
        let listed = try await send(.inboxMembers(inbox.id), as: Page<Member>.self).items
        guard inbox.mailbox == nil else { return listed }
        let ids = Set(listed.map(\.id))
        return directory.members.filter { $0.seesEveryInbox || ids.contains($0.id) }
    }

    private func show(_ typist: Typist, in conversation: String, typing: Bool) {
        guard typing else { typists[conversation]?[typist] = nil; return }
        let now = Date()
        typists[conversation, default: [:]][typist] = now
        Task {
            try? await Task.sleep(for: .seconds(6))
            if typists[conversation]?[typist] == now { typists[conversation]?[typist] = nil }
        }
    }
}
