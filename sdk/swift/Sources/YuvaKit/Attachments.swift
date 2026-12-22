import Foundation
import UniformTypeIdentifiers

public enum YuvaAttachmentRefusal: Sendable, Equatable {
    case tooLarge(maxBytes: Int64)
    case typeNotAllowed
}

public struct YuvaAttachmentLimits: Codable, Sendable, Hashable {
    public let maxBytes: Int64
    public let types: [String]

    public init(maxBytes: Int64, types: [String]) {
        self.maxBytes = maxBytes
        self.types = types
    }

    public init(from decoder: any Decoder) throws {
        let container = try? decoder.container(keyedBy: CodingKeys.self)
        maxBytes = (try? container?.decode(Int64.self, forKey: .maxBytes)) ?? Int64.max
        types = (try? container?.decode([String].self, forKey: .types)) ?? ["*/*"]
    }

    enum CodingKeys: String, CodingKey { case maxBytes, types }

    public var acceptsFiles: Bool { !types.isEmpty }

    public func allows(contentType: String) -> Bool {
        let type = contentType.split(separator: ";").first.map { $0.trimmingCharacters(in: .whitespaces).lowercased() } ?? ""
        return types.contains { entry in
            let entry = entry.lowercased()
            if entry == "*/*" || entry == type { return true }
            return entry.hasSuffix("/*") && type.hasPrefix(entry.dropLast())
        }
    }

    public var allowsImages: Bool { allows(contentType: "image/jpeg") }

    public var allowsFiles: Bool { types.contains { !$0.lowercased().hasPrefix("image/") } }

    public func refusal(for upload: YuvaUpload) -> YuvaAttachmentRefusal? {
        refusal(contentType: upload.contentType, size: Int64(upload.data.count))
    }

    func refusal(contentType: String, size: Int64) -> YuvaAttachmentRefusal? {
        if !allows(contentType: contentType) { return .typeNotAllowed }
        if size > maxBytes { return .tooLarge(maxBytes: maxBytes) }
        return nil
    }

    static let maxFiles = 10

    var pickerTypes: [UTType] {
        var picked: [UTType] = []
        for entry in types.map({ $0.lowercased() }) {
            switch entry {
            case "image/*": picked.append(.image)
            case "video/*": picked.append(.movie)
            case "audio/*": picked.append(.audio)
            case "text/*": picked.append(.text)
            case let entry where entry.hasSuffix("/*"): return [.data]
            default: picked += UTType.types(tag: entry, tagClass: .mimeType, conformingTo: nil)
            }
        }
        return picked.isEmpty ? [.data] : picked
    }
}

enum AttachSource {
    case photos, files

    static func offered(_ limits: YuvaAttachmentLimits?) -> [AttachSource] {
        guard let limits else { return [.photos] }
        return (limits.allowsImages ? [.photos] : []) + (limits.allowsFiles ? [.files] : [])
    }
}

extension YuvaUpload {
    static func read(_ url: URL, limits: YuvaAttachmentLimits) throws -> YuvaUpload {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let values = try url.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
        let names = values.contentType.map { type in
            [type.preferredMIMEType].compactMap { $0 } + (type.tags[.mimeType] ?? [])
        } ?? []
        let contentType = names.first(where: limits.allows(contentType:)) ?? names.first ?? "application/octet-stream"
        if let refusal = limits.refusal(contentType: contentType, size: Int64(values.fileSize ?? 0)) { throw refusal.error }
        let upload = YuvaUpload(filename: url.lastPathComponent, contentType: contentType, data: try Data(contentsOf: url))
        if let refusal = limits.refusal(for: upload) { throw refusal.error }
        return upload
    }
}

final class AttachmentStore: @unchecked Sendable {
    let directory: URL
    private let lock = NSLock()
    private var images: [String: PlatformImage] = [:]
    private var epoch = 0

    init(channelKey: String, root: URL = FileManager.default.temporaryDirectory) {
        directory = root.appending(path: "yuva", directoryHint: .isDirectory)
            .appending(path: channelKey, directoryHint: .isDirectory)
    }

    var generation: Int { lock.withLock { epoch } }

    func image(_ id: String) -> PlatformImage? { lock.withLock { images[id] } }

    func keep(_ image: PlatformImage, id: String, generation: Int) -> Bool {
        lock.withLock {
            guard generation == epoch else { return false }
            images[id] = image
            return true
        }
    }

    func file(for attachment: YuvaAttachment) -> URL? {
        let url = location(of: attachment)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    func write(_ data: Data, for attachment: YuvaAttachment, generation: Int) throws -> URL? {
        try lock.withLock {
            guard generation == epoch else { return nil }
            let url = location(of: attachment)
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: url, options: .atomic)
            return url
        }
    }

    func clear() {
        lock.withLock {
            epoch += 1
            images = [:]
            try? FileManager.default.removeItem(at: directory)
        }
    }

    private func location(of attachment: YuvaAttachment) -> URL {
        let name = attachment.filename.replacingOccurrences(of: "/", with: "_")
        return directory.appending(path: attachment.id, directoryHint: .isDirectory)
            .appending(path: ["", ".", ".."].contains(name) ? "file" : name, directoryHint: .notDirectory)
    }
}

extension YuvaAttachmentRefusal {
    var error: YuvaError {
        switch self {
        case .tooLarge:
            YuvaError(
                status: 413, code: "attachment_too_large", detail: "an attachment is larger than the channel allows",
                refusal: self)
        case .typeNotAllowed:
            YuvaError(
                status: 415, code: "attachment_type_not_allowed", detail: "this type of file is not allowed", refusal: self)
        }
    }
}
