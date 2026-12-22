import Foundation
import Testing
@testable import Yuva

struct KeychainTests {
    @Test func theExtensionsGroupIsApartFromTheTokens() throws {
        let service = "test-\(UUID().uuidString)"
        let group = try #require(Bundle.main.object(forInfoDictionaryKey: "PushKeychainGroup") as? String)
        let shared = Keychain(service: service, group: group), own = Keychain(service: service)
        defer { try? own.delete("a") }
        try own.write(Data("one".utf8), for: "a")
        #expect(try shared.read("a") == nil)
        try own.delete("a")
        try shared.write(Data("two".utf8), for: "a")
        #expect(try shared.read("a") == Data("two".utf8))
        #expect(try shared.keys() == ["a"])
    }

    @Test func keepsReplacesAndDeletes() throws {
        let service = "test-\(UUID().uuidString)"
        let keychain = Keychain(service: service)
        defer { try? keychain.delete("a"); try? keychain.delete("b") }
        #expect(try keychain.read("a") == nil)
        #expect(try keychain.keys().isEmpty)
        try keychain.write(Data("one".utf8), for: "a")
        try keychain.write(Data("two".utf8), for: "a")
        try keychain.write(Data("three".utf8), for: "b")
        #expect(try keychain.read("a") == Data("two".utf8))
        #expect(try Set(keychain.keys()) == ["a", "b"])

        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: "a", kSecReturnAttributes: true,
        ]
        var found: CFTypeRef?
        #expect(SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess)
        let attributes = found as? [CFString: Any]
        #expect(attributes?[kSecAttrAccessible] as? String == kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String)

        try keychain.delete("a")
        try keychain.delete("a")
        #expect(try keychain.keys() == ["b"])
    }
}
