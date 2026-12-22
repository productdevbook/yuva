import Foundation

struct Tokens: Codable, Equatable, Sendable, CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    var access: String
    var refresh: String
    var expiresAt: Date

    var description: String { "Tokens(expiresAt: \(expiresAt))" }
    var debugDescription: String { description }
    var customMirror: Mirror { Mirror(self, children: ["expiresAt": expiresAt]) }
}

/// A sign-out the server has not heard of yet.
struct Revocation: Codable, Sendable {
    let server: Server
    let refresh: String
}
