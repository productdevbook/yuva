import Foundation

/// What a member is writing: a reply to the customer or a note for the team.
struct Reply: Codable, Hashable, Sendable {
    enum Kind: String, Codable, Sendable { case message, note }

    struct File: Codable, Hashable, Identifiable, Sendable {
        let id: String
        let name: String
        let contentType: String
        let size: Int
    }

    /// A member, or a team with those of its members who see the inbox.
    struct Mention: Codable, Hashable, Identifiable, Sendable {
        let name: String
        let members: [String]
        var id: String { name }
    }

    static let mostFiles = 10
    /// All files together, since a request holds them in memory. A server that takes less says so itself.
    static let largestFiles = 100 << 20

    var kind = Kind.message
    var text = ""
    var mentions: [Mention] = []
    var files: [File] = []
    var savedFiles: [SavedFile] = []
    var isSigned = true

    var isEmpty: Bool { text.allSatisfy(\.isWhitespace) && files.isEmpty && savedFiles.isEmpty }

    /// Those whose name is still in the text.
    var mentioned: [String] {
        guard kind == .note else { return [] }
        return Array(Set(mentions.filter { text.contains("@\($0.name)") }.flatMap(\.members))).sorted()
    }

    /// Adds what another reply holds, so that neither text is lost.
    func joined(with other: Reply) -> Reply {
        guard !isEmpty else { return other }
        guard !other.isEmpty else { return self }
        var result = self
        result.text = [text, other.text].filter { !$0.isEmpty }.joined(separator: "\n\n")
        result.mentions += other.mentions.filter { !mentions.contains($0) }
        result.files += other.files
        result.savedFiles += other.savedFiles.filter { !savedFiles.contains($0) }
        return result
    }
}

/// What is being written in one conversation. A reply and a note never share what they hold.
struct Draft: Codable, Hashable, Sendable {
    var current = Reply()
    /// Of the other kind, set aside until it is written on.
    private(set) var other: Reply?

    var replies: [Reply] { [current] + (other.map { [$0] } ?? []) }
    var isEmpty: Bool { replies.allSatisfy(\.isEmpty) }

    /// Goes on with the other kind: with what was set aside, or else with the same text. Only a reply becomes a note
    /// that way: what was written for the team must not reach the customer.
    mutating func turn(to kind: Reply.Kind) {
        guard kind != current.kind else { return }
        if other == nil, kind == .note { return current.kind = .note }
        let aside = other ?? Reply(kind: kind)
        other = current.isEmpty ? nil : current
        current = aside
    }

    func reply(of kind: Reply.Kind) -> Reply { replies.first { $0.kind == kind } ?? Reply(kind: kind) }

    mutating func take(back reply: Reply) {
        if reply.kind != current.kind, !(current.isEmpty && other == nil) {
            let aside = other
            other = current.isEmpty ? nil : current
            current = aside ?? Reply(kind: reply.kind)
        }
        current = reply.joined(with: current)
    }

    /// To the one it was chosen for, whatever is being written by now.
    mutating func add(_ file: Reply.File, to kind: Reply.Kind) {
        if current.kind == kind {
            current.files.append(file)
        } else {
            other = other ?? Reply(kind: kind)
            other?.files.append(file)
        }
    }

    /// The current one is on its way.
    mutating func finish() {
        current = other ?? Reply(kind: current.kind)
        other = nil
    }
}

/// A reply or note on its way to the server.
struct Outgoing: Codable, Hashable, Identifiable, Sendable {
    enum State: Codable, Hashable, Sendable {
        case waiting
        /// The server did not take it, with its reason.
        case refused(String?)
        /// Too old to be sent without the member looking at the conversation again.
        case expired
    }

    /// The server stores one message for it, however often it is sent.
    let id: String
    let conversationID: String
    let recipient: String
    /// Where the conversation was, as far as it was known.
    var inboxID: String?
    var reply: Reply
    var closes = false
    var sendAt: Date?
    var key: String
    var queuedAt: Date
    var notBefore: Date
    var state = State.waiting
    /// It may have reached the server, although no answer came back.
    var mayHaveArrived = false

    func request(_ files: [Data]) -> APIRequest {
        var fields: [String: JSONValue] = [
            "kind": .string(reply.kind.rawValue), "client_id": .string(id),
            "body": .string(reply.text.trimmingCharacters(in: .whitespacesAndNewlines)),
        ]
        if reply.kind == .message {
            fields["direction"] = "out"
            if !reply.isSigned { fields["signature"] = false }
        }
        if !reply.mentioned.isEmpty { fields["mentions"] = .strings(reply.mentioned) }
        if !reply.savedFiles.isEmpty { fields["saved_file_ids"] = .strings(reply.savedFiles.map(\.id)) }
        if closes { fields["then"] = .object(["status": "closed"]) }
        if let sendAt { fields["send_at"] = .date(sendAt) }

        var request = APIRequest.json("POST", "/v1/conversations/\(conversationID)/messages", fields)
        if !files.isEmpty {
            var form = MultipartForm(boundary: "yuva-\(id)")
            for (name, value) in fields.sorted(by: { $0.key < $1.key }) { form.add(name, value) }
            for (file, data) in zip(reply.files, files) { form.add("files", data, filename: file.name, contentType: file.contentType) }
            request.body = form.finished
            request.headers["Content-Type"] = "multipart/form-data; boundary=\(form.boundary)"
        }
        request.headers["Idempotency-Key"] = key
        return request
    }
}

private struct MultipartForm {
    let boundary: String
    private var body = Data()

    init(boundary: String) { self.boundary = boundary }

    var finished: Data { body + Data("--\(boundary)--\r\n".utf8) }

    mutating func add(_ name: String, _ value: JSONValue) {
        switch value {
        case .array(let values): for value in values { add(name, value) }
        case .string(let text): part(name, "", Data(text.utf8))
        default: part(name, "", APIRequest.encoded(value) ?? Data())
        }
    }

    mutating func add(_ name: String, _ data: Data, filename: String, contentType: String) {
        let safe = filename.replacing("\\", with: "_").replacing("\"", with: "'").components(separatedBy: .controlCharacters).joined()
        part(name, "; filename=\"\(safe)\"\r\nContent-Type: \(contentType)", data)
    }

    private mutating func part(_ name: String, _ more: String, _ data: Data) {
        body += Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\(more)\r\n\r\n".utf8) + data + Data("\r\n".utf8)
    }
}
