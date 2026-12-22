import Foundation
import os

/// Sign-outs the server has not answered yet, kept in the Keychain so that they survive a restart.
struct Revocations: Sendable {
    struct Note: Sendable {
        let key: String
        let revocation: Revocation
    }

    private static let log = Logger(subsystem: "Yuva", category: "revocations")
    let store: any SecretStore

    func note(_ revocation: Revocation) -> Note {
        let note = Note(key: UUID().uuidString, revocation: revocation)
        do {
            try store.set(revocation, for: note.key)
        } catch {
            Self.log.error("A sign-out was not saved: \(String(describing: error), privacy: .public)")
        }
        return note
    }

    func drop(_ note: Note) { try? store.delete(note.key) }

    func all() -> [Note] {
        ((try? store.keys()) ?? []).compactMap { key in
            (try? store.value(Revocation.self, for: key)).map { Note(key: key, revocation: $0) }
        }
    }
}
