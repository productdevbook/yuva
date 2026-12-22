import Foundation
import Security

protocol SecretStore: Sendable {
    func read(_ key: String) throws -> Data?
    func write(_ data: Data, for key: String) throws
    func delete(_ key: String) throws
    func keys() throws -> [String]
}

extension SecretStore {
    func value<T: Decodable>(_ type: T.Type, for key: String) throws -> T? {
        try read(key).map { try JSONDecoder().decode(type, from: $0) }
    }

    func set(_ value: some Encodable, for key: String) throws {
        try write(JSONEncoder().encode(value), for: key)
    }
}

struct KeychainError: Error { let status: OSStatus }

struct Keychain: SecretStore {
    let service: String
    /// Nil keeps an item to the app itself.
    var group: String?

    private func query(_ key: String? = nil) -> [CFString: Any] {
        var query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecUseDataProtectionKeychain: true]
        query[kSecAttrAccount] = key
        query[kSecAttrAccessGroup] = group
        return query
    }

    func read(_ key: String) throws -> Data? {
        var query = query(key)
        query[kSecReturnData] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw KeychainError(status: status) }
        return data
    }

    func write(_ data: Data, for key: String) throws {
        let values: [CFString: Any] = [
            kSecValueData: data,
            kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        var status = SecItemUpdate(query(key) as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query(key).merging(values) { $1 } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw KeychainError(status: status) }
    }

    func delete(_ key: String) throws {
        let status = SecItemDelete(query(key) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw KeychainError(status: status) }
    }

    func keys() throws -> [String] {
        var query = query()
        query[kSecReturnAttributes] = true
        query[kSecMatchLimit] = kSecMatchLimitAll
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return [] }
        guard status == errSecSuccess, let items = result as? [[CFString: Any]] else { throw KeychainError(status: status) }
        return items.compactMap { $0[kSecAttrAccount] as? String }
    }
}
