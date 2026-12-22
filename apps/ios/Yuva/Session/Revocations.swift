import Foundation
import os

/// Sign-outs the server has not answered yet, kept in the Keychain so that they survive a restart.
struct Revocations: Sendable {
    struct Note: Sendable {
        let key: String
        let revocation: Revocation
        var isSaved = true
    }

    private static let log = Logger(subsystem: "Yuva", category: "revocations")
    let store: any SecretStore

    func note(_ revocation: Revocation) -> Note {
        var note = Note(key: UUID().uuidString, revocation: revocation)
        do {
            try store.set(revocation, for: note.key)
        } catch {
            Self.log.error("A sign-out was not saved: \(String(describing: error), privacy: .public)")
            note.isSaved = false
        }
        return note
    }

    /// Notes the sign-out of tokens nobody uses any more. They stay in their store until it is saved.
    func take(_ id: String, on server: Server, from tokens: any SecretStore) {
        do {
            let left = try tokens.value(Tokens.self, for: id)
            if let left, !note(Revocation(server: server, refresh: left.refresh)).isSaved { return }
            try tokens.delete(id)
        } catch {
            Self.log.error("Tokens left behind were not taken: \(String(describing: error), privacy: .public)")
        }
    }

    func drop(_ note: Note) { try? store.delete(note.key) }

    func all() -> [Note] {
        ((try? store.keys()) ?? []).compactMap { key in
            (try? store.value(Revocation.self, for: key)).map { Note(key: key, revocation: $0) }
        }
    }
}
