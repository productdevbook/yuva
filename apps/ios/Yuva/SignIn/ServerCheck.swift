import Foundation

/// Finds out whether an address is a Yuva server this app can sign in to.
struct ServerCheck: Sendable {
    let transport: any Transport

    private struct Version: Decodable {
        struct MemberApps: Decodable { let api: Int }
        let version: String
        let signup: String
        let memberApps: MemberApps?
    }

    private struct Metadata: Decodable { let issuer: String }

    func run(_ entered: String) async throws -> Server {
        let origin = try Server.origin(of: entered)
        let asked = Server(issuer: origin)
        let version: Version = try await get("/v1/version", from: asked)
        guard version.memberApps != nil else { throw SignInError.appsNotAccepted }
        let metadata: Metadata = try await get("/.well-known/oauth-authorization-server", from: asked)
        guard (try? Server.origin(of: metadata.issuer)) == origin else {
            throw SignInError.otherAddress(metadata.issuer)
        }
        return Server(issuer: metadata.issuer)
    }

    private func get<T: Decodable>(_ path: String, from server: Server) async throws -> T {
        var request = URLRequest(url: server.endpoint(path))
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let data: Data, response: HTTPURLResponse
        do {
            (data, response) = try await transport.send(request)
        } catch let error as URLError where error.code != .cancelled {
            throw SignInError.unreachable(server.name)
        }
        if response.statusCode >= 500 { throw SignInError.unreachable(server.name) }
        guard response.statusCode == 200, let value = try? APIClient.decoder.decode(T.self, from: data) else {
            throw SignInError.notYuva(server.name)
        }
        return value
    }
}
