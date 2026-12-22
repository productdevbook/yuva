import CryptoKit
import Foundation

/// Files of conversations that were opened on this device. They are gone when the app starts again or the
/// workspace is signed out.
struct AttachmentFiles: Sendable {
    private static let root = URL.cachesDirectory.appending(path: "Attachments", directoryHint: .isDirectory)
    private let folder: URL

    init(account: Account.ID) { folder = Self.root.appending(path: Self.name(of: account), directoryHint: .isDirectory) }

    static func name(of account: Account.ID) -> String {
        SHA256.hash(data: Data(account.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    static func deleteAll() { try? FileManager.default.removeItem(at: root) }
    func delete() { try? FileManager.default.removeItem(at: folder) }
    var size: Int { FileManager.default.size(of: folder) }

    func delete(of conversation: Conversation.ID) { try? FileManager.default.removeItem(at: place(conversation)) }
    func delete(of message: Message) { try? FileManager.default.removeItem(at: place(message)) }

    // By conversation and message, so that a removal finds them all without knowing which files there were.
    private func place(_ conversation: Conversation.ID) -> URL { folder.appending(path: conversation, directoryHint: .isDirectory) }
    private func place(_ message: Message) -> URL {
        place(message.conversationId).appending(path: message.id, directoryHint: .isDirectory)
    }

    func save(_ data: Data, for attachment: Attachment, of message: Message) throws -> URL {
        let place = place(message).appending(path: attachment.id, directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
        let file = place.appending(path: Self.safe(attachment.filename), directoryHint: .notDirectory)
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        return file
    }

    /// The name is the sender's: it must not lead out of the folder.
    static func safe(_ name: String) -> String {
        let name = String(name.map { "/\\:".contains($0) ? "-" : $0 }).components(separatedBy: .controlCharacters).joined()
        let trimmed = String(name.drop { $0 == "." || $0 == " " }.suffix(120))
        return trimmed.isEmpty ? "file" : trimmed
    }
}

extension FileManager {
    /// The bytes of all files in a folder.
    func size(of folder: URL) -> Int {
        let files = enumerator(at: folder, includingPropertiesForKeys: [.fileSizeKey])?.allObjects as? [URL] ?? []
        return files.reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
    }
}
