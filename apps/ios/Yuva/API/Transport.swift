import Foundation

protocol Transport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
    func connect(_ request: URLRequest) async throws -> any Socket
}

final class URLSessionTransport: NSObject, Transport, URLSessionTaskDelegate {
    private let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 15
        return URLSession(configuration: configuration)
    }()

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request, delegate: self)
        guard let response = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, response)
    }

    func connect(_ request: URLRequest) async throws -> any Socket { try await WebSocket.open(request) }

    // A request that carries a token or a code is never sent on to another address.
    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest
    ) async -> URLRequest? {
        let original = task.originalRequest
        let plain = original?.httpMethod == "GET" && original?.value(forHTTPHeaderField: "Authorization") == nil
        return plain && request.url?.scheme == "https" ? request : nil
    }
}
