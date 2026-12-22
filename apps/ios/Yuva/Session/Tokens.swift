import Foundation

struct Tokens: Codable, Equatable, Sendable, CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    var access: String
    var refresh: String
    var expiresAt: Date
    /// The sign-in they come from. Refreshing keeps it.
    var signIn: UUID?

    var description: String { "Tokens(expiresAt: \(expiresAt))" }
    var debugDescription: String { description }
    var customMirror: Mirror { Mirror(self, children: ["expiresAt": expiresAt]) }
}

/// A sign-out the server has not heard of yet.
struct Revocation: Codable, Sendable {
    let server: Server
    let refresh: String
    /// Set when the sign-in may still be in use. It is not sent while that one's tokens are here.
    var signIn: UUID?
}
