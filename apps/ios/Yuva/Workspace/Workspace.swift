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
    @ObservationIgnored let files: AttachmentFiles
    @ObservationIgnored private let session: Session
    @ObservationIgnored private let accounts: Accounts
    @ObservationIgnored private let pause: @Sendable (Duration) async throws -> Void
    @ObservationIgnored private var socket: (any Socket)?
    @ObservationIgnored private var position: Int?
    @ObservationIgnored private var viewing: String?
    @ObservationIgnored private var listeners: [UUID: AsyncStream<RealtimeEvent>.Continuation] = [:]

    init(account: Account, session: Session, accounts: Accounts, pause: @escaping @Sendable (Duration) async throws -> Void = { try await Task.sleep(for: $0) }) {
        self.account = account
        self.session = session
        self.accounts = accounts
        self.pause = pause
        files = AttachmentFiles(account: account.id)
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
            if Self.concernsTheSignIn(error) { await accounts.handle(error, of: account.id) }
            throw error
        }
    }

    private static func concernsTheSignIn(_ error: any Error) -> Bool {
        switch error {
        case is SessionError: true
        case APIError.problem(let problem): ["not_a_member", "sso_required", "member_apps_disabled"].contains(problem.code)
        default: false
        }
    }

    // MARK: Shared between the screens

    func loadDirectory() async {
        async let inboxes = send(.inboxes, as: Page<Inbox>.self)
        async let members = send(.members, as: Page<Member>.self)
        async let teams = send(.teams, as: Page<Team>.self)
        async let labels = send(.labels, as: Page<ConversationLabel>.self)
        guard let loaded = try? await Directory(
            inboxes: inboxes.items, members: members.items, teams: teams.items, labels: labels.items
        ) else { return }
        directory = loaded
    }

    func loadCounts() async {
        if let counts = try? await send(.conversationCounts, as: ConversationCounts.self) { self.counts = counts }
    }

    func loadUnreadActivity() async {
        if let counts = try? await send(.feedCounts, as: FeedCounts.self) { unreadActivity = counts.unread }
    }

    /// The names of the other members who have the conversation open.
    func viewers(of conversation: String) -> [String] {
        (viewers[conversation] ?? []).compactMap { directory.member($0)?.displayName }.sorted()
    }

    func typists(in conversation: String) -> [Typist] {
        (typists[conversation] ?? [:]).keys.sorted { ($0.name ?? "") < ($1.name ?? "") }
    }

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
                viewers = [:]
                typists = [:]
                if Task.isCancelled { return }
                connection = .interrupted
                if Self.concernsTheSignIn(error) { return await accounts.handle(error, of: account.id) }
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
