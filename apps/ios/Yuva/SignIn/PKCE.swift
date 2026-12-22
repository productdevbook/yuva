import CryptoKit
import Foundation

struct PKCE: Sendable {
    let verifier: String

    init(verifier: String = PKCE.random()) {
        self.verifier = verifier
    }

    var challenge: String { Data(SHA256.hash(data: Data(verifier.utf8))).base64URL }

    static func random() -> String {
        var generator = SystemRandomNumberGenerator()
        return Data((0..<32).map { _ in UInt8.random(in: .min ... .max, using: &generator) }).base64URL
    }
}

extension Data {
    var base64URL: String {
        base64EncodedString()
            .replacing("+", with: "-")
            .replacing("/", with: "_")
            .replacing("=", with: "")
    }
}
