import Foundation

struct SavedAccounts: Codable, Sendable {
    var accounts: [Account] = []
    var selection: Account.ID?
}

/// The list of signed-in workspaces, without their tokens, and a folder for what each keeps. Nothing of it is backed up.
struct AccountFile: Sendable {
    let folder: URL

    static let standard = AccountFile(folder: .applicationSupportDirectory.appending(path: "Accounts", directoryHint: .isDirectory))

    private var file: URL { folder.appending(path: "accounts.json") }

    private var data: URL { folder.appending(path: "Data", directoryHint: .isDirectory) }

    func data(of account: Account.ID) -> URL { data.appending(path: AttachmentFiles.name(of: account), directoryHint: .isDirectory) }

    func deleteData(of account: Account.ID) { try? FileManager.default.removeItem(at: data(of: account)) }

    func deleteData(except accounts: [Account.ID]) {
        let known = Set(accounts.map(AttachmentFiles.name))
        for name in (try? FileManager.default.contentsOfDirectory(atPath: data.path())) ?? [] where !known.contains(name) {
            try? FileManager.default.removeItem(at: data.appending(path: name))
        }
    }

    /// Nil when nothing was saved on this device yet.
    func load() throws -> SavedAccounts? {
        let data: Data
        do {
            data = try Data(contentsOf: file)
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            return nil
        }
        return try JSONDecoder().decode(SavedAccounts.self, from: data)
    }

    func save(_ saved: SavedAccounts) throws {
        var folder = folder
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        try JSONEncoder().encode(saved).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}
