import Foundation

/// A file the server holds for a canned reply. It is sent by its id.
struct SavedFile: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let filename: String
}

struct CannedReply: Decodable, Hashable, Identifiable, Sendable {
    let id: String
    let shortcut: String
    let title: String
    let body: String
    var files: [SavedFile]?

    func matches(_ search: String) -> Bool {
        search.isEmpty || [title, shortcut, body].contains { $0.localizedStandardContains(search) }
    }

    /// The text with every `{{key}}` the app knows filled in; the others stay for the member to see.
    func text(_ values: [String: String]) -> String {
        body.replacing(/\{\{\s*([a-z_.]+)\s*\}\}/) { values[String($0.output.1)] ?? String($0.output.0) }
    }
}

struct MemberSignature: Decodable, Sendable {
    let inboxId: String
    let text: String
}
