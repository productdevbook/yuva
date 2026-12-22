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
    /// Where a conversation went that was merged into another.
    var mergedIntoId: String?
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
        decoder.dateDecodingStrategy = .custom { decoder in
            let value = try decoder.singleValueContainer()
            guard let date = ServerDate.parse(try value.decode(String.self)) else {
                throw DecodingError.dataCorruptedError(in: value, debugDescription: "not a date")
            }
            return date
        }
        return decoder
    }()

    func send(_ request: APIRequest, accessToken: String) async throws -> Data {
        let (data, response) = try await transport.send(authorized(request, accessToken))
        guard (200..<300).contains(response.statusCode) else {
            if let problem = try? Self.decoder.decode(Problem.self, from: data) { throw APIError.problem(problem) }
            throw APIError.unreadable(status: response.statusCode)
        }
        return data
    }

    func connect(_ request: APIRequest, accessToken: String) async throws -> any Socket {
        try await transport.connect(authorized(request, accessToken))
    }

    private func authorized(_ request: APIRequest, _ accessToken: String) -> URLRequest {
        var http = URLRequest(url: server.endpoint(request.path, query: request.query))
        http.httpMethod = request.method
        http.httpBody = request.body
        http.setValue("application/json", forHTTPHeaderField: "Accept")
        if request.body != nil { http.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        for (name, value) in request.headers { http.setValue(value, forHTTPHeaderField: name) }
        http.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return http
    }
}
