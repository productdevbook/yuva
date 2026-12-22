import Foundation

struct OAuthFailure: Decodable, Error, Equatable {
    let error: String
    let errorDescription: String?
}

struct OAuthClient: Sendable {
    static let clientID = "yuva_client_ios"
    static let scheme = "yuva"
    static let redirect = "yuva://oauth/callback"

    struct Grant: Decodable, Sendable {
        let accessToken: String
        let refreshToken: String
        let expiresIn: Int
        let workspaceId: String?
        let memberId: String?

        func tokens(at now: Date) -> Tokens {
            Tokens(access: accessToken, refresh: refreshToken, expiresAt: now.addingTimeInterval(TimeInterval(expiresIn)))
        }
    }

    let server: Server
    let transport: any Transport

    func authorizationURL(pkce: PKCE, state: String, deviceName: String, workspaceID: String?) -> URL {
        var query = [
            "response_type": "code",
            "client_id": Self.clientID,
            "redirect_uri": Self.redirect,
            "code_challenge": pkce.challenge,
            "code_challenge_method": "S256",
            "resource": server.issuer,
            "state": state,
            "device_name": deviceName,
        ]
        query["workspace_id"] = workspaceID
        return server.endpoint("/oauth/authorize", query: query)
    }

    func code(from callback: URL, state: String) throws(SignInError) -> String {
        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
        guard value("state") == state, value("iss") == server.issuer else { throw .failed }
        if let error = value("error") {
            if error == "access_denied" { throw .denied }
            throw value("error_description").map { .refused($0) } ?? .failed
        }
        guard let code = value("code"), !code.isEmpty else { throw .failed }
        return code
    }

    func exchange(code: String, verifier: String) async throws -> Grant {
        try await token([
            "grant_type": "authorization_code",
            "code": code,
            "code_verifier": verifier,
            "redirect_uri": Self.redirect,
            "resource": server.issuer,
        ])
    }

    func refresh(_ refreshToken: String) async throws -> Grant {
        try await token(["grant_type": "refresh_token", "refresh_token": refreshToken, "resource": server.issuer])
    }

    /// Revoking the refresh token ends the grant: this device is signed out on the server.
    func revoke(_ refreshToken: String) async throws {
        _ = try await post("/oauth/revoke", ["token": refreshToken])
    }

    private func token(_ values: [String: String]) async throws -> Grant {
        let data = try await post("/oauth/token", values)
        guard let grant = try? APIClient.decoder.decode(Grant.self, from: data) else { throw APIError.unreadable(status: 200) }
        return grant
    }

    private func post(_ path: String, _ values: [String: String]) async throws -> Data {
        var request = URLRequest(url: server.endpoint(path))
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let form = values.merging(["client_id": Self.clientID]) { value, _ in value }
        request.httpBody = Data(FormEncoding.encode(form).utf8)
        let (data, response) = try await transport.send(request)
        if response.statusCode == 200 { return data }
        if (400..<500).contains(response.statusCode), let failure = try? APIClient.decoder.decode(OAuthFailure.self, from: data) {
            throw failure
        }
        throw APIError.unreadable(status: response.statusCode)
    }
}
