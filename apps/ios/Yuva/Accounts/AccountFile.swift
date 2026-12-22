import Foundation

struct SavedAccounts: Codable, Sendable {
    var accounts: [Account] = []
    var selection: Account.ID?
}

/// The list of signed-in workspaces, without their tokens, kept out of backups.
struct AccountFile: Sendable {
    let folder: URL

    static let standard = AccountFile(folder: .applicationSupportDirectory.appending(path: "Accounts", directoryHint: .isDirectory))

    private var file: URL { folder.appending(path: "accounts.json") }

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
