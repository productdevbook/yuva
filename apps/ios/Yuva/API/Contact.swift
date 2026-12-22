import Foundation

struct Contact: Codable, Hashable, Identifiable, Sendable {
    let id: String
    var name: String
    var emails: [String]
    var attributes: [String: JSONValue]?
    var blocked: Bool?
    var locale: String?

    var person: Conversation.Person { Conversation.Person(id: id, name: name, email: emails.first) }
}

struct ContactNote: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let author: Author
    let body: String
    let createdAt: Date
}
