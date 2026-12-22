import Foundation
#if canImport(UIKit)
import UIKit
#else
import AppKit
#endif

public enum YuvaOutboxState: String, Sendable {
    case sending, queued, failed
}

public struct YuvaOutboxMessage: Sendable, Identifiable {
    public let clientId: String
    public let conversationId: String?
    public let body: String
    public let attachments: [YuvaUpload]
    public let state: YuvaOutboxState
    public let error: YuvaError?
    public let askPerson: Bool
    public let createdAt: Date

    public var id: String { clientId }
}

public struct YuvaOutbox: Sendable {
    let client: YuvaClient

    @discardableResult
    public func send(
        conversationId: String? = nil, body: String, attachments: [YuvaUpload] = [], helpArticleId: String? = nil,
        askPerson: Bool = false, aiConsent: Bool = false
    ) async throws -> YuvaOutboxMessage {
        try await client.enqueue(
            conversationId: conversationId, body: body, attachments: attachments, helpArticleId: helpArticleId,
            askPerson: askPerson, aiConsent: aiConsent)
    }

    public func pending(conversationId: String? = nil) async -> [YuvaOutboxMessage] {
        await client.waiting(conversationId)
    }

    public func retry(clientId: String) async {
        await client.retryWaiting(clientId)
    }

    public func discard(clientId: String) async {
        await client.discardWaiting(clientId)
    }

    public func draft(conversationId: String? = nil) async -> String? {
        await client.draft(conversationId).text
    }

    public func setDraft(conversationId: String? = nil, text: String) async {
        await client.setDraft(conversationId, text: text)
    }
}

struct OutboxEntry: Codable, Sendable {
    struct File: Codable, Sendable {
        let filename: String
        let contentType: String
        let size: Int
    }

    struct Failure: Codable, Sendable {
        let status: Int
        let code: String
        let detail: String?
    }

    let clientId: String
    var conversationId: String?
    let body: String
    let helpArticleId: String?
    var askPerson: Bool?
    var aiConsent: Bool?
    let files: [File]
    let createdAt: Date
    var failure: Failure?

    var bytes: Int { files.reduce(body.utf8.count) { $0 + $1.size } }
}

struct OutboxDraft: Codable, Sendable {
    let text: String
    let updatedAt: Date
}

struct OutboxIndex: Codable, Sendable {
    var owner: String?
    var messages: [OutboxEntry] = []
    var drafts: [String: OutboxDraft] = [:]

    var isEmpty: Bool { messages.isEmpty && drafts.isEmpty }

    mutating func move(from: String?, to target: String) {
        for position in messages.indices where messages[position].conversationId == from {
            messages[position].conversationId = target
            if from != nil { messages[position].aiConsent = nil }
        }
        if let draft = drafts.removeValue(forKey: from ?? ""), drafts[target] == nil { drafts[target] = draft }
    }
}

struct OutboxStore: Sendable {
    static let maxMessages = 50
    static let maxBytes = 100 * 1024 * 1024
    static let draftLifetime: TimeInterval = 30 * 24 * 3600

    private static let lock = NSLock()

    let directory: URL
    private var indexURL: URL { directory.appending(path: "outbox.json", directoryHint: .notDirectory) }

    init(channelKey: String, root: URL = .applicationSupportDirectory) {
        directory = root.appending(path: "yuva", directoryHint: .isDirectory)
            .appending(path: channelKey, directoryHint: .isDirectory)
            .appending(path: "outbox", directoryHint: .isDirectory)
    }

    func read() -> OutboxIndex {
        Self.lock.withLock { (try? load()) ?? OutboxIndex() }
    }

    func update(owner: String?, _ change: (inout OutboxIndex) throws -> Void) throws {
        try Self.lock.withLock {
            var index = try load()
            if index.isEmpty { index.owner = owner }
            try change(&index)
            try save(index)
        }
    }

    func add(_ entry: OutboxEntry, uploads: [YuvaUpload], owner: String?) throws {
        try update(owner: owner) { index in
            let bytes = index.messages.reduce(entry.bytes) { $0 + $1.bytes }
            guard index.messages.count < Self.maxMessages, bytes <= Self.maxBytes else {
                throw YuvaError(status: 0, code: "outbox_full", detail: "too many messages are waiting to be sent")
            }
            if !uploads.isEmpty {
                try prepareDirectory()
                let folder = folder(entry.clientId)
                do {
                    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                    for (number, upload) in uploads.enumerated() {
                        try upload.data.write(to: folder.appending(path: String(number)), options: Self.writing)
                    }
                } catch {
                    try? FileManager.default.removeItem(at: folder)
                    throw error
                }
            }
            index.messages.append(entry)
        }
    }

    func uploads(of entry: OutboxEntry) throws -> [YuvaUpload] {
        try entry.files.enumerated().map { number, file in
            YuvaUpload(
                filename: file.filename, contentType: file.contentType,
                data: try Data(contentsOf: folder(entry.clientId).appending(path: String(number)), options: .mappedIfSafe))
        }
    }

    func clear() {
        Self.lock.withLock { try? FileManager.default.removeItem(at: directory) }
    }

    private static let writing: Data.WritingOptions = [.atomic, .completeFileProtectionUntilFirstUserAuthentication]

    private func folder(_ clientId: String) -> URL {
        directory.appending(path: clientId, directoryHint: .isDirectory)
    }

    private func load() throws -> OutboxIndex {
        guard FileManager.default.fileExists(atPath: indexURL.path) else { return OutboxIndex() }
        let data = try Data(contentsOf: indexURL)
        guard var index = try? JSONDecoder().decode(OutboxIndex.self, from: data) else { return OutboxIndex() }
        let oldest = Date().addingTimeInterval(-Self.draftLifetime)
        index.drafts = index.drafts.filter { $0.value.updatedAt > oldest }
        return index
    }

    private func save(_ index: OutboxIndex) throws {
        guard !index.isEmpty else {
            if FileManager.default.fileExists(atPath: directory.path) { try FileManager.default.removeItem(at: directory) }
            return
        }
        try prepareDirectory()
        try JSONEncoder().encode(index).write(to: indexURL, options: Self.writing)
        let kept = Set(index.messages.map(\.clientId) + [indexURL.lastPathComponent])
        for name in (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? [] where !kept.contains(name) {
            try? FileManager.default.removeItem(at: directory.appending(path: name))
        }
    }

    private func prepareDirectory() throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var url = directory
        try url.setResourceValues(values)
    }
}

struct OutboxDelivery: Sendable {
    let message: YuvaMessage
    let conversation: YuvaConversation?
}

struct OutboxPreview: Sendable, Equatable {
    let conversationId: String?
    let text: String
    let failed: Bool
    let createdAt: Date
}

struct OutboxAttachmentMissing: Error {}

enum AiChoice: Sendable {
    case agent, person
}

struct OutboxRuntime {
    struct Pause {
        let nap: Task<Void, Never>
        let ordered: Bool
    }

    var subject: String??
    var generation = 0
    var workers: [String: Task<Void, Never>] = [:]
    var pauses: [String: Pause] = [:]
    var attempts: [String: Int] = [:]
    var sending: Set<String> = []
    var delivered: [String: OutboxDelivery] = [:]
    var user = 0

    mutating func stop(_ lane: String) {
        workers.removeValue(forKey: lane)?.cancel()
        pauses.removeValue(forKey: lane)?.nap.cancel()
        attempts[lane] = nil
    }
}

enum OutboxStep {
    case done, again
    case pause(Task<Void, Never>)
}

final class ForegroundObserver: @unchecked Sendable {
    let center: NotificationCenter
    private var tokens: [any NSObjectProtocol] = []

    init(center: NotificationCenter = .default) {
        self.center = center
    }

    static var entered: Notification.Name {
        #if canImport(UIKit)
        UIApplication.willEnterForegroundNotification
        #else
        NSApplication.didBecomeActiveNotification
        #endif
    }

    static var left: Notification.Name {
        #if canImport(UIKit)
        UIApplication.didEnterBackgroundNotification
        #else
        NSApplication.didHideNotification
        #endif
    }

    @MainActor static var isForeground: Bool {
        #if canImport(UIKit)
        UIApplication.shared.applicationState != .background
        #else
        true
        #endif
    }

    func observe(_ action: @escaping @Sendable (_ foreground: Bool) -> Void) {
        tokens = [(Self.entered, true), (Self.left, false)].map { name, foreground in
            center.addObserver(forName: name, object: nil, queue: nil) { _ in action(foreground) }
        }
    }

    deinit {
        tokens.forEach(center.removeObserver)
    }
}

extension YuvaClient {
    public nonisolated var outbox: YuvaOutbox { YuvaOutbox(client: self) }

    private func lane(_ conversationId: String?) -> String { conversationId ?? "" }

    func enqueue(
        conversationId: String?, body: String, attachments: [YuvaUpload], helpArticleId: String? = nil, follows: String? = nil,
        askPerson: Bool = false, aiConsent: Bool = false
    ) throws -> YuvaOutboxMessage {
        let limits = attachmentLimits
        if let refusal = attachments.lazy.compactMap(limits.refusal(for:)).first { throw refusal.error }
        let joined = follows.flatMap { outboxRuntime.delivered[$0]?.message.conversationId }
        let target = conversationId ?? joined
        let first = target == nil && !askPerson && !aiConsent
            ? outboxStore.read().messages.first { $0.conversationId == nil } : nil
        let entry = OutboxEntry(
            clientId: UUID().uuidString, conversationId: target, body: body, helpArticleId: helpArticleId,
            askPerson: askPerson ? true : first?.askPerson, aiConsent: aiConsent ? true : first?.aiConsent,
            files: attachments.map { .init(filename: $0.filename, contentType: $0.contentType, size: $0.data.count) },
            createdAt: Date())
        try outboxStore.add(entry, uploads: attachments, owner: outboxSubject)
        broadcast(.outboxChanged(conversationId: entry.conversationId))
        wakeOutbox(entry.conversationId)
        return message(entry, attachments)
    }

    func waiting(_ conversationId: String?) -> [YuvaOutboxMessage] {
        outboxStore.read().messages.filter { $0.conversationId == conversationId }.map { entry in
            message(entry, (try? outboxStore.uploads(of: entry)) ?? [])
        }
    }

    func waitingPreviews() -> [OutboxPreview] {
        Dictionary(grouping: outboxStore.read().messages, by: \.conversationId).values.compactMap { entries in
            guard let entry = entries.last(where: { $0.failure != nil }) ?? entries.last else { return nil }
            return OutboxPreview(
                conversationId: entry.conversationId, text: entry.body.isEmpty ? entry.files.first?.filename ?? "" : entry.body,
                failed: entry.failure != nil, createdAt: entry.createdAt)
        }
    }

    var outboxGeneration: Int { outboxRuntime.generation }

    func delivery(_ clientId: String) -> OutboxDelivery? { outboxRuntime.delivered[clientId] }

    private func message(_ entry: OutboxEntry, _ attachments: [YuvaUpload]) -> YuvaOutboxMessage {
        YuvaOutboxMessage(
            clientId: entry.clientId, conversationId: entry.conversationId, body: entry.body, attachments: attachments,
            state: entry.failure != nil ? .failed : outboxRuntime.sending.contains(entry.clientId) ? .sending : .queued,
            error: entry.failure.map { YuvaError(status: $0.status, code: $0.code, detail: $0.detail) },
            askPerson: entry.askPerson == true, createdAt: entry.createdAt)
    }

    var outboxUser: Int { outboxRuntime.user }

    func changeOutboxUser() {
        outboxRuntime.user += 1
        broadcast(.outboxChanged(conversationId: nil))
    }

    func retryWaiting(_ clientId: String) {
        guard let entry = outboxStore.read().messages.first(where: { $0.clientId == clientId }) else { return }
        if entry.failure != nil {
            try? outboxStore.update(owner: outboxSubject) { index in
                for position in index.messages.indices where index.messages[position].clientId == clientId {
                    index.messages[position].failure = nil
                }
            }
            broadcast(.outboxChanged(conversationId: entry.conversationId))
        }
        wakeOutbox(entry.conversationId, always: true)
    }

    func discardWaiting(_ clientId: String) {
        guard let entry = outboxStore.read().messages.first(where: { $0.clientId == clientId }) else { return }
        try? outboxStore.update(owner: outboxSubject) { $0.messages.removeAll { $0.clientId == clientId } }
        broadcast(.outboxChanged(conversationId: entry.conversationId))
    }

    func draft(_ conversationId: String?) -> (text: String?, generation: Int) {
        (outboxStore.read().drafts[lane(conversationId)]?.text, outboxRuntime.generation)
    }

    func setDraft(_ conversationId: String?, text: String, generation: Int? = nil) {
        if let generation, generation != outboxRuntime.generation { return }
        let lane = lane(conversationId)
        let kept = text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : text
        guard outboxStore.read().drafts[lane]?.text != kept else { return }
        try? outboxStore.update(owner: outboxSubject) { index in
            index.drafts[lane] = kept.map { OutboxDraft(text: $0, updatedAt: Date()) }
        }
    }

    func clearOutbox() {
        let index = outboxStore.read()
        let changed = Set(index.messages.map(\.conversationId)).union(index.drafts.keys.map { $0.isEmpty ? nil : $0 })
        for lane in outboxRuntime.workers.keys { outboxRuntime.stop(lane) }
        outboxRuntime.generation += 1
        outboxRuntime.sending = []
        outboxRuntime.delivered = [:]
        outboxStore.clear()
        for id in changed where id != nil { broadcast(.outboxChanged(conversationId: id)) }
        changeOutboxUser()
    }

    func adoptOutbox(_ subject: String?) {
        outboxRuntime.subject = .some(subject)
        let index = outboxStore.read()
        guard index.owner != subject else { return }
        if index.owner != nil {
            clearOutbox()
        } else if !index.isEmpty {
            try? outboxStore.update(owner: subject) { $0.owner = subject }
        }
    }

    func removeFromOutbox(_ conversationId: String, mergedInto target: String? = nil) {
        outboxRuntime.stop(lane(conversationId))
        let index = outboxStore.read()
        let removed = Set(index.messages.filter { $0.conversationId == conversationId }.map(\.clientId))
        guard !removed.isEmpty || index.drafts[conversationId] != nil else { return }
        outboxRuntime.sending.subtract(removed)
        try? outboxStore.update(owner: outboxSubject) { index in
            if let target { return index.move(from: conversationId, to: target) }
            index.messages.removeAll { $0.conversationId == conversationId }
            index.drafts[conversationId] = nil
        }
        broadcast(.outboxChanged(conversationId: conversationId))
        if let target {
            broadcast(.outboxChanged(conversationId: target))
            wakeOutbox(target)
        }
    }

    func flushOutbox() {
        for id in Set(outboxStore.read().messages.filter { $0.failure == nil }.map(\.conversationId)) { wakeOutbox(id) }
    }

    private func wakeOutbox(_ conversationId: String?, always: Bool = false) {
        let lane = lane(conversationId)
        guard outboxRuntime.workers[lane] == nil else {
            if let pause = outboxRuntime.pauses[lane], always || !pause.ordered { pause.nap.cancel() }
            return
        }
        outboxRuntime.workers[lane] = Task { [weak self] in
            while let step = await self?.stepOutbox(conversationId) {
                switch step {
                case .done: return
                case .again: continue
                case .pause(let nap): await nap.value
                }
            }
        }
    }

    // A client the host stopped using can still wake up: it must not touch the messages of the user who came after.
    private func isMine(_ index: OutboxIndex) -> Bool { outboxRuntime.subject.map { $0 == index.owner } ?? true }

    private func stepOutbox(_ conversationId: String?) async -> OutboxStep {
        guard !Task.isCancelled else { return .done }
        let lane = lane(conversationId)
        outboxRuntime.pauses[lane] = nil
        let index = outboxStore.read()
        let next = index.messages.first { $0.conversationId == conversationId && $0.failure == nil }
        guard let entry = next, isMine(index) else {
            outboxRuntime.workers[lane] = nil
            outboxRuntime.attempts[lane] = nil
            return .done
        }
        outboxRuntime.sending.insert(entry.clientId)
        broadcast(.outboxChanged(conversationId: conversationId))
        do {
            let delivery = try await deliver(entry)
            guard !Task.isCancelled else { return .done }
            outboxRuntime.sending.remove(entry.clientId)
            try finish(entry, delivery)
            outboxRuntime.attempts[lane] = nil
            return .again
        } catch {
            guard !Task.isCancelled else { return .done }
            outboxRuntime.sending.remove(entry.clientId)
            guard outboxStore.read().messages.contains(where: { $0.clientId == entry.clientId }) else { return .again }
            if let failure = Self.failure(error), (try? fail(entry, failure)) != nil { return .again }
            return pause(lane, conversationId, after: (error as? YuvaError)?.retryAfter)
        }
    }

    private func finish(_ entry: OutboxEntry, _ delivery: OutboxDelivery) throws {
        let target = delivery.message.conversationId
        outboxRuntime.delivered[entry.clientId] = delivery
        try outboxStore.update(owner: outboxSubject) { index in
            index.messages.removeAll { $0.clientId == entry.clientId }
            if target != entry.conversationId { index.move(from: entry.conversationId, to: target) }
        }
        broadcast(.outboxChanged(conversationId: entry.conversationId))
        if target != entry.conversationId {
            broadcast(.outboxChanged(conversationId: target))
            wakeOutbox(target)
        }
    }

    private func fail(_ entry: OutboxEntry, _ failure: OutboxEntry.Failure) throws {
        try outboxStore.update(owner: outboxSubject) { index in
            for position in index.messages.indices where index.messages[position].clientId == entry.clientId {
                index.messages[position].failure = failure
            }
        }
        broadcast(.outboxChanged(conversationId: entry.conversationId))
    }

    private func pause(_ lane: String, _ conversationId: String?, after ordered: TimeInterval?) -> OutboxStep {
        let attempt = outboxRuntime.attempts[lane, default: 0]
        outboxRuntime.attempts[lane] = attempt + 1
        let delay = ordered ?? min(60.0, pow(2.0, Double(attempt))) * Double.random(in: 0.75...1.25)
        let nap = Task<Void, Never> { try? await Task.sleep(for: .seconds(delay)) }
        outboxRuntime.pauses[lane] = .init(nap: nap, ordered: ordered != nil)
        broadcast(.outboxChanged(conversationId: conversationId))
        return .pause(nap)
    }

    private static func failure(_ error: any Error) -> OutboxEntry.Failure? {
        if error is OutboxAttachmentMissing {
            return .init(status: 0, code: "attachment_unreadable", detail: "an attached file could not be read")
        }
        guard let error = error as? YuvaError, (400..<500).contains(error.status), ![401, 408, 429].contains(error.status)
        else { return nil }
        return .init(status: error.status, code: error.code, detail: error.detail)
    }
}
