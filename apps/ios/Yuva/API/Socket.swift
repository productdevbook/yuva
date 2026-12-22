import Foundation

/// An open WebSocket.
protocol Socket: Sendable {
    func receive() async throws -> String
    func send(_ text: String) async throws
    /// Sends a last frame, when there is one, and closes.
    func close(saying text: String?)
}

final class WebSocket: NSObject, Socket, URLSessionWebSocketDelegate, @unchecked Sendable {
    // The server pings every 30 seconds; silence for longer means the connection is dead.
    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.timeoutIntervalForRequest = 90
        return URLSession(configuration: configuration)
    }()
    private static let openTimeout = Duration.seconds(15)

    private let task: URLSessionWebSocketTask
    private let lock = NSLock()
    private var opening: CheckedContinuation<Void, any Error>?

    private init(_ request: URLRequest) {
        task = Self.session.webSocketTask(with: request)
        task.maximumMessageSize = 8 << 20
        super.init()
        task.delegate = self
    }

    static func open(_ request: URLRequest) async throws -> WebSocket {
        var request = request
        var address = request.url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }
        address?.scheme = "wss"
        request.url = address?.url
        let socket = WebSocket(request)
        let timeout = Task {
            try await Task.sleep(for: openTimeout)
            socket.task.cancel()
        }
        defer { timeout.cancel() }
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                socket.lock.withLock { socket.opening = continuation }
                socket.task.resume()
            }
        } onCancel: {
            socket.task.cancel()
        }
        return socket
    }

    func receive() async throws -> String {
        let message = try await withTaskCancellationHandler {
            try await task.receive()
        } onCancel: {
            task.cancel(with: .goingAway, reason: nil)
        }
        switch message {
        case .string(let text): return text
        case .data(let data): return String(decoding: data, as: UTF8.self)
        @unknown default: return ""
        }
    }

    func send(_ text: String) async throws { try await task.send(.string(text)) }

    func close(saying text: String?) {
        guard let text else { return task.cancel(with: .goingAway, reason: nil) }
        task.send(.string(text)) { [task] _ in task.cancel(with: .goingAway, reason: nil) }
    }

    private func opened(_ result: Result<Void, any Error>) {
        let waiting = lock.withLock {
            defer { opening = nil }
            return opening
        }
        waiting?.resume(with: result)
    }

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
        opened(.success(()))
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
        if let status = (task.response as? HTTPURLResponse)?.statusCode, status != 101 {
            opened(.failure(APIError.unreadable(status: status)))
        } else {
            opened(.failure(error ?? URLError(.networkConnectionLost)))
        }
    }

    // The request carries a token: it is never sent on to another address.
    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest
    ) async -> URLRequest? { nil }
}
