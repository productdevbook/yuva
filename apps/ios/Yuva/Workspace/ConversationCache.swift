import Foundation

/// What was opened on this device lately, to read it without a connection. Every account has its own.
/// All work happens in order on one queue, so that nothing removed is written back by an earlier save.
final class ConversationCache: @unchecked Sendable {
    struct List: Codable, Sendable {
        let filter: ConversationList.Filter
        var items: [Conversation]
        let updatedAt: Date
    }

    struct Thread: Codable, Sendable {
        var conversation: Conversation
        var contact: Conversation.Person?
        var messages: [Message]
        var earlier: String?
        let updatedAt: Date
    }

    static let longestStay: TimeInterval = 30 * 86_400

    private let folder: URL
    private let attachments: AttachmentFiles
    private let queue = DispatchQueue(label: "cache", qos: .userInitiated)
    // Only touched on the queue.
    private var isClosed = false
    private var downloads: [UUID: Download] = [:]

    private struct Download {
        let message: Message
        let conversation: Conversation
        /// Something was removed since it was asked for that it may belong to.
        var isOutdated = false
    }

    init(folder: URL, attachments: AttachmentFiles, now: Date = .now) {
        self.folder = folder
        self.attachments = attachments
        queue.async { [self] in
            for file in files("Lists") + files("Threads") {
                let date = try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
                if now.timeIntervalSince(date ?? .distantPast) > Self.longestStay { remove(file) }
            }
        }
    }

    // MARK: Reading and writing

    func list(_ filter: ConversationList.Filter) async -> List? { await read(name(filter)) }
    func thread(_ id: Conversation.ID) async -> Thread? { await read(name(id)) }
    func directory() async -> Directory? { await read("directory.json") }
    /// The last event that was applied to what is kept here.
    func position() async -> Int? { await read("position.json") }

    func save(_ list: List) { write(list, name(list.filter)) }
    func save(_ thread: Thread) { write(thread, name(thread.conversation.id)) }
    func save(_ directory: Directory) { write(directory, "directory.json") }
    func save(position: Int) { write(position, "position.json") }

    private func name(_ filter: ConversationList.Filter) -> String { "Lists/\(filter.view.rawValue)-\(filter.inboxID ?? "all").json" }
    private func name(_ conversation: Conversation.ID) -> String { "Threads/\(conversation).json" }

    private func read<T: Decodable & Sendable>(_ name: String) async -> T? {
        await withCheckedContinuation { result in
            queue.async { [self] in result.resume(returning: decode(folder.appending(path: name))) }
        }
    }

    private func write(_ value: some Encodable & Sendable, _ name: String) {
        queue.async { [self] in store(value, folder.appending(path: name)) }
    }

    private func decode<T: Decodable>(_ file: URL) -> T? {
        (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
    }

    private func store(_ value: some Encodable, _ file: URL) {
        guard !isClosed, let data = try? JSONEncoder().encode(value) else { return }
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        do {
            try data.write(to: file, options: [.atomic, .completeFileProtection])
        } catch {
            // What could not be brought up to date may hold something that was removed.
            try? FileManager.default.removeItem(at: file)
        }
    }

    private func files(_ name: String) -> [URL] {
        (try? FileManager.default.contentsOfDirectory(
            at: folder.appending(path: name), includingPropertiesForKeys: [.contentModificationDateKey]
        )) ?? []
    }

    /// Downloads a file and keeps it to show it, unless the sign-in it was asked for with is over. The server is asked
    /// again when a removal overtook the answer: it knows whether the file is still the member's to see.
    nonisolated(nonsending) func file(
        _ attachment: Attachment, of message: Message, in conversation: Conversation, load: () async throws -> Data
    ) async throws -> URL {
        while true {
            let id = UUID()
            queue.async { [self] in downloads[id] = Download(message: message, conversation: conversation) }
            let data: Data
            do {
                data = try await load()
            } catch {
                queue.async { [self] in downloads[id] = nil }
                throw error
            }
            if let file = try await keep(data, attachment, id) { return file }
        }
    }

    private func keep(_ data: Data, _ attachment: Attachment, _ id: UUID) async throws -> URL? {
        try await withCheckedThrowingContinuation { result in
            queue.async { [self] in
                result.resume(with: Result {
                    let download = downloads.removeValue(forKey: id)
                    if isClosed { throw CancellationError() }
                    guard let download, !download.isOutdated else { return nil }
                    return try attachments.save(data, for: attachment, of: download.message)
                })
            }
        }
    }

    private func outdate(_ matches: (Download) -> Bool) {
        for (id, download) in downloads where matches(download) { downloads[id]?.isOutdated = true }
    }

    // MARK: Removing

    /// Removes what an event says must no longer be here.
    func apply(_ event: RealtimeEvent) {
        switch event {
        case .message(let message) where message.redactedAt != nil:
            queue.async { [self] in redact(message) }
        case .conversationGone(let id, _), .conversationMoved(let id):
            remove { $0.id == id }
        case .contactDeleted(let id):
            remove { $0.contactId == id }
        case .inboxAccess(let inbox, granted: false):
            remove { $0.inboxId == inbox }
        case .reload:
            // The events that were missed may have named anything.
            clear()
        default:
            break
        }
    }

    /// Removes one conversation, also what an answer from before the event about it put back.
    func forget(_ id: Conversation.ID) { remove { $0.id == id } }

    func clear() {
        queue.async { [self] in
            outdate { _ in true }
            attachments.delete()
            try? FileManager.default.removeItem(at: folder)
        }
    }

    func size() async -> Int {
        await withCheckedContinuation { result in
            queue.async { [self] in result.resume(returning: FileManager.default.size(of: folder) + attachments.size) }
        }
    }

    /// Removes everything and keeps nothing more.
    func close() {
        queue.sync {
            isClosed = true
            attachments.delete()
            try? FileManager.default.removeItem(at: folder)
        }
    }

    private func remove(_ matches: @escaping @Sendable (Conversation) -> Bool) {
        queue.async { [self] in
            outdate { matches($0.conversation) }
            for file in files("Threads") {
                let thread: Thread? = decode(file)
                if thread.map({ matches($0.conversation) }) ?? true { remove(file) }
            }
            changeLists { $0.items.removeAll(where: matches) }
        }
    }

    /// A list, or a conversation with its files.
    private func remove(_ file: URL) {
        if file.deletingLastPathComponent().lastPathComponent == "Threads" {
            attachments.delete(of: file.deletingPathExtension().lastPathComponent)
        }
        try? FileManager.default.removeItem(at: file)
    }

    private func redact(_ message: Message) {
        outdate { $0.message.id == message.id }
        attachments.delete(of: message)
        let file = folder.appending(path: name(message.conversationId))
        if var thread: Thread = decode(file), let index = thread.messages.firstIndex(where: { $0.id == message.id }) {
            thread.messages[index] = message
            store(thread, file)
        }
        changeLists { list in
            for index in list.items.indices where list.items[index].lastMessage?.id == message.id { list.items[index].lastMessage = nil }
        }
    }

    private func changeLists(_ change: (inout List) -> Void) {
        for file in files("Lists") {
            guard var list: List = decode(file) else { continue }
            let before = list.items
            change(&list)
            if list.items != before { store(list, file) }
        }
    }
}
