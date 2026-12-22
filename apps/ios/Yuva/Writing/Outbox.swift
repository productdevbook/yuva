import Foundation
import Observation
import os

/// The replies and notes of one account that the server does not have yet, with those still being written.
/// It lives as long as the app and is kept on the device until everything is sent or the member signs out.
@MainActor @Observable
final class Outbox {
    // The server forgets an Idempotency-Key after 24 hours.
    static let longestWait: TimeInterval = 20 * 3600
    static let undoTime: TimeInterval = 6

    private(set) var items: [Outgoing] = []
    /// The one the server is getting now.
    private(set) var sending: Outgoing.ID?
    /// The last attempt found no connection, or a server that could not answer.
    private(set) var isInterrupted = false

    /// Called with what the server stored.
    @ObservationIgnored var onSent: (Message) -> Void = { _ in }
    @ObservationIgnored private var drafts: [Conversation.ID: Reply] = [:]
    @ObservationIgnored private let folder: URL
    @ObservationIgnored private let send: @MainActor (APIRequest) async throws -> Data
    @ObservationIgnored private let clock: Session.Clock
    @ObservationIgnored private var work: Task<Void, Never>?
    @ObservationIgnored private var resting: Task<Void, Never>?
    @ObservationIgnored private var isWoken = false
    @ObservationIgnored private var saving: Task<Void, Never>?
    @ObservationIgnored private let log = Logger(subsystem: "Yuva", category: "outbox")

    private struct Saved: Codable {
        var items: [Outgoing]
        var drafts: [Conversation.ID: Reply]
    }

    init(folder: URL, clock: Session.Clock, send: @escaping @MainActor (APIRequest) async throws -> Data) {
        self.folder = folder
        self.clock = clock
        self.send = send
        do {
            let saved = try JSONDecoder().decode(Saved.self, from: Data(contentsOf: list))
            items = saved.items
            drafts = saved.drafts
            removeUnusedFiles()
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
        } catch {
            // Kept beside the new one: it may be the only copy of what the member wrote.
            log.error("The outbox was not loaded: \(String(describing: error), privacy: .public)")
            try? FileManager.default.moveItem(at: list, to: folder.appending(path: "outbox-\(UUID().uuidString).json"))
        }
    }

    func items(of conversation: Conversation.ID) -> [Outgoing] { items.filter { $0.conversationID == conversation } }

    /// Those that wait for the member and not for the server.
    var stopped: [Outgoing] { items.filter { $0.state != .waiting } }

    /// What would be lost with the account.
    var unsent: Int { items.count + drafts.values.count { !$0.isEmpty } }

    // MARK: Writing

    func draft(for conversation: Conversation.ID) -> Reply { drafts[conversation] ?? Reply() }

    func setDraft(_ reply: Reply, for conversation: Conversation.ID) {
        drafts[conversation] = reply == Reply() ? nil : reply
        guard saving == nil else { return }
        saving = Task {
            try? await Task.sleep(for: .milliseconds(500))
            if !Task.isCancelled { save() }
        }
    }

    func attach(_ data: Data, name: String, contentType: String) throws -> Reply.File {
        let file = Reply.File(id: UUID().uuidString, name: AttachmentFiles.safe(name), contentType: contentType, size: data.count)
        let url = url(of: file)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        return file
    }

    func url(of file: Reply.File) -> URL { files.appending(path: file.id).appending(path: file.name, directoryHint: .notDirectory) }

    func remove(_ attached: [Reply.File]) {
        for file in attached { try? FileManager.default.removeItem(at: files.appending(path: file.id)) }
    }

    // MARK: Sending

    func add(_ reply: Reply, to conversation: Conversation.ID, recipient: String, closes: Bool = false, at time: Date? = nil) {
        let now = clock.now()
        items.append(Outgoing(
            id: UUID().uuidString, conversationID: conversation, recipient: recipient, reply: reply, closes: closes, sendAt: time,
            key: UUID().uuidString, queuedAt: now, notBefore: now.addingTimeInterval(Self.undoTime)
        ))
        drafts[conversation] = nil
        save()
        start()
    }

    /// Whether taking it back is sure to stop it.
    func canTakeBack(_ item: Outgoing) -> Bool {
        item.id != sending && (item.state != .waiting || !item.mayHaveArrived)
    }

    /// Takes one out of the outbox to go on writing it.
    func takeBack(_ id: Outgoing.ID) -> Reply? {
        guard let index = items.firstIndex(where: { $0.id == id }), canTakeBack(items[index]) else { return nil }
        let reply = items.remove(at: index).reply
        wake()
        save()
        return reply
    }

    func delete(_ id: Outgoing.ID) {
        if let reply = takeBack(id) { remove(reply.files) }
    }

    /// Sends one again that was refused or got too old. The server still stores it only once.
    func sendAgain(_ id: Outgoing.ID) {
        change(id) {
            $0.state = .waiting
            // The answer to a refused request is repeated for its key.
            $0.key = UUID().uuidString
            $0.queuedAt = clock.now()
            $0.notBefore = clock.now()
        }
        start()
    }

    /// The server has it, as another answer or an event tells.
    func confirm(_ message: Message) {
        guard let id = message.clientId, id != sending, let index = items.firstIndex(where: { $0.id == id }) else { return }
        remove(items.remove(at: index).reply.files)
        save()
    }

    /// Goes on now: the connection may be back, or the member signed in again.
    func start() {
        wake()
        guard work == nil else { return }
        work = Task {
            await sendAll()
            work = nil
        }
    }

    private func wake() {
        isWoken = true
        resting?.cancel()
    }

    func clear() {
        work?.cancel()
        saving?.cancel()
        items = []
        drafts = [:]
        try? FileManager.default.removeItem(at: folder)
    }

    private func sendAll() async {
        var failures = 0
        while !Task.isCancelled, let item = items.first(where: { $0.state == .waiting }) {
            isWoken = false
            let now = clock.now()
            if now.timeIntervalSince(item.queuedAt) > Self.longestWait {
                change(item.id) { $0.state = .expired }
            } else if item.notBefore > now {
                await withBackgroundTime { await self.rest(item.notBefore.timeIntervalSince(now)) }
            } else {
                switch await withBackgroundTime({ await self.attempt(item) }) {
                case .done:
                    failures = 0
                    isInterrupted = false
                case .signInNeeded:
                    return
                case .tryLater:
                    isInterrupted = true
                    await rest(min(pow(2, Double(failures)), 60))
                    failures += 1
                }
            }
        }
        if items.isEmpty { isInterrupted = false }
    }

    private func rest(_ seconds: TimeInterval) async {
        if isWoken { return }
        let pause = Task { [clock] in _ = try? await clock.pause(.seconds(seconds)) }
        resting = pause
        await pause.value
        resting = nil
    }

    private enum Outcome { case done, tryLater, signInNeeded }

    private func attempt(_ item: Outgoing) async -> Outcome {
        guard items.contains(where: { $0.id == item.id }) else { return .done }
        sending = item.id
        defer { sending = nil }
        do {
            let files = try await Self.read(item.reply.files.map(url))
            // Written before it leaves: the app may be gone when the answer comes.
            change(item.id) { $0.mayHaveArrived = true }
            let answer = try await send(item.request(files))
            guard items.contains(where: { $0.id == item.id }) else { return .done }
            if let message = try? APIClient.decoder.decode(Message.self, from: answer) { onSent(message) }
            items.removeAll { $0.id == item.id }
            remove(item.reply.files)
            save()
            return .done
        } catch let error as URLError {
            if Self.neverLeft.contains(error.code) { change(item.id) { $0.mayHaveArrived = item.mayHaveArrived } }
            return .tryLater
        } catch let error where Accounts.concernsTheSignIn(error) {
            return .signInNeeded
        } catch let error as APIError where Self.isPassing(error) {
            return .tryLater
        } catch is CancellationError {
            return .tryLater
        } catch {
            var detail: String?
            if case APIError.problem(let problem) = error { detail = problem.detail }
            change(item.id) { $0.state = .refused(detail) }
            return .done
        }
    }

    private static let neverLeft: Set<URLError.Code> = [
        .notConnectedToInternet, .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed, .secureConnectionFailed, .dataNotAllowed,
        .internationalRoamingOff,
    ]

    private static func isPassing(_ error: APIError) -> Bool {
        switch error {
        case .problem(let problem):
            problem.status >= 500 || [401, 408, 425, 429].contains(problem.status) || problem.code == "idempotency_key_in_use"
        // Something between the app and the server answered.
        case .unreadable(let status):
            status != 413
        }
    }

    @concurrent private static func read(_ urls: [URL]) async throws -> [Data] { try urls.map { try Data(contentsOf: $0) } }

    private func change(_ id: Outgoing.ID, _ edit: (inout Outgoing) -> Void) {
        guard let index = items.firstIndex(where: { $0.id == id }) else { return }
        edit(&items[index])
        save()
    }

    // MARK: On the device

    private var list: URL { folder.appending(path: "outbox.json") }
    private var files: URL { folder.appending(path: "Files", directoryHint: .isDirectory) }

    func save() {
        saving?.cancel()
        saving = nil
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try JSONEncoder().encode(Saved(items: items, drafts: drafts))
                .write(to: list, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        } catch {
            log.error("The outbox was not saved: \(String(describing: error), privacy: .public)")
        }
    }

    private func removeUnusedFiles() {
        let used = Set((items.map(\.reply) + drafts.values).flatMap(\.files).map(\.id))
        for name in (try? FileManager.default.contentsOfDirectory(atPath: files.path())) ?? [] where !used.contains(name) {
            try? FileManager.default.removeItem(at: files.appending(path: name))
        }
    }
}
