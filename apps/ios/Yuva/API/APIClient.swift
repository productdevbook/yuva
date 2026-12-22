import Foundation

struct APIRequest: Sendable {
    var method = "GET"
    var path: String
    var query: [String: String] = [:]
    var body: Data?
    var headers: [String: String] = [:]
}

/// The server's problem document.
struct Problem: Decodable, Error, Equatable {
    let status: Int
    let code: String
    let detail: String?
}

enum APIError: Error, Equatable {
    case problem(Problem)
    case unreadable(status: Int)

    var status: Int {
        switch self {
        case .problem(let problem): problem.status
        case .unreadable(let status): status
        }
    }
}

struct APIClient: Sendable {
    let server: Server
    let transport: any Transport

    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }()

    func send(_ request: APIRequest, accessToken: String) async throws -> Data {
        var http = URLRequest(url: server.endpoint(request.path, query: request.query))
        http.httpMethod = request.method
        http.httpBody = request.body
        http.setValue("application/json", forHTTPHeaderField: "Accept")
        if request.body != nil { http.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        for (name, value) in request.headers { http.setValue(value, forHTTPHeaderField: name) }
        http.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await transport.send(http)
        guard (200..<300).contains(response.statusCode) else {
            if let problem = try? Self.decoder.decode(Problem.self, from: data) { throw APIError.problem(problem) }
            throw APIError.unreadable(status: response.statusCode)
        }
        return data
    }
}
