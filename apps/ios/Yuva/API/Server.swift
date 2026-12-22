import Foundation

struct Server: Codable, Hashable, Sendable {
    static let hosted = "https://app.useyuva.com"

    let issuer: String

    var url: URL { URL(string: issuer)! }

    var name: String {
        if issuer == Self.hosted { return "useyuva.com" }
        let host = url.host(percentEncoded: false) ?? issuer
        return url.port.map { "\(host):\($0)" } ?? host
    }

    func endpoint(_ path: String, query: [String: String] = [:]) -> URL {
        var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)!
        let base = parts.percentEncodedPath
        parts.percentEncodedPath = (base.hasSuffix("/") ? String(base.dropLast()) : base) + path
        if !query.isEmpty { parts.percentEncodedQuery = FormEncoding.encode(query) }
        return parts.url!
    }

    /// The https origin of what a person typed: with or without a scheme, a path or a trailing slash.
    static func origin(of entered: String) throws(SignInError) -> String {
        let text = entered.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let typed = URLComponents(string: text.contains("://") ? text : "https://" + text),
              let host = typed.encodedHost, !host.isEmpty, typed.user == nil, typed.password == nil
        else { throw .notAnAddress }
        guard typed.scheme?.lowercased() == "https" else { throw .notSecure }
        var origin = URLComponents()
        origin.scheme = "https"
        origin.encodedHost = host.lowercased()
        origin.port = typed.port == 443 ? nil : typed.port
        guard let string = origin.string, origin.url != nil else { throw .notAnAddress }
        return string
    }
}

enum FormEncoding {
    private static let unreserved = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")

    static func encode(_ values: [String: String]) -> String {
        values.sorted { $0.key < $1.key }
            .map { "\(escape($0.key))=\(escape($0.value))" }
            .joined(separator: "&")
    }

    private static func escape(_ text: String) -> String {
        text.addingPercentEncoding(withAllowedCharacters: unreserved) ?? ""
    }
}
