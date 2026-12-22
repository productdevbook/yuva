import Foundation
import Network
import Testing
@testable import YuvaKit

private let attachment = String(repeating: "secret-attachment ", count: 1000)

private final class LocalServer: Sendable {
    private let listener: NWListener
    let url: URL

    init() async throws {
        let listener = try NWListener(using: .tcp)
        listener.newConnectionHandler = { connection in
            connection.start(queue: .global())
            connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { data, _, _, _ in
                let path = String(decoding: data ?? Data(), as: UTF8.self).split(separator: " ").dropFirst().first ?? ""
                let body = Self.body(String(path))
                let head = """
                    HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nCache-Control: max-age=600\r\n\
                    Content-Length: \(body.utf8.count)\r\nConnection: close\r\n\r\n
                    """
                connection.send(content: Data((head + body).utf8), completion: .contentProcessed { _ in connection.cancel() })
            }
        }
        await withCheckedContinuation { (ready: CheckedContinuation<Void, Never>) in
            listener.stateUpdateHandler = { if case .ready = $0 { ready.resume() } }
            listener.start(queue: .global())
        }
        self.listener = listener
        url = try #require(URL(string: "http://127.0.0.1:\(listener.port?.rawValue ?? 0)"))
    }

    deinit { listener.cancel() }

    private static func body(_ path: String) -> String {
        if path.hasPrefix("/host") { return "host-answer" }
        if path.contains("/attachments/") { return attachment }
        if path.contains("/messages") { return #"{"items":[],"note":"secret-message"}"# }
        if path.contains("/conversations") { return #"{"items":[],"note":"secret-conversation"}"# }
        if path.contains("/channels/") { return #"{"note":"secret-channel"}"# }
        return #"{"expires_at":"2099-01-01T00:00:00Z","contact":{"id":"c1","name":"secret-name","identified":true},"#
            + #""inbox":{"id":"i1","name":"Acme","branding":{},"default_locale":"en","timezone":"UTC","mode":"live","#
            + #""open_now":true,"feedback_categories":[]}}"#
    }
}

private final class DiskCache {
    let directory = URL.temporaryDirectory.appending(path: "yuva-cache-" + UUID().uuidString)
    let cache: URLCache
    let session: URLSession

    init() {
        cache = URLCache(memoryCapacity: 1 << 20, diskCapacity: 50 << 20, directory: directory)
        let configuration = URLSessionConfiguration.default
        configuration.urlCache = cache
        session = URLSession(configuration: configuration)
    }

    deinit {
        session.invalidateAndCancel()
        try? FileManager.default.removeItem(at: directory)
    }

    func holds(_ text: String) -> Bool {
        let files = FileManager.default.enumerator(at: directory, includingPropertiesForKeys: nil)
        return files?.contains { file in
            guard let url = file as? URL, let data = try? Data(contentsOf: url) else { return false }
            return data.range(of: Data(text.utf8)) != nil
        } ?? false
    }

    func waits(until condition: () -> Bool) async -> Bool {
        for _ in 0..<100 {
            if condition() { return true }
            try? await Task.sleep(for: .milliseconds(100))
        }
        return false
    }
}

@Suite struct CacheTests {
    private func client(_ server: LocalServer, _ session: URLSession) -> YuvaClient {
        let root = URL.temporaryDirectory.appending(path: "yuva-tests-" + UUID().uuidString)
        return YuvaClient(
            configuration: YuvaConfiguration(serverURL: server.url, channelKey: "pk", identityToken: { identityToken }),
            urlSession: session,
            store: MemoryStore(StoredSession(token: "t1", expiresAt: Date().addingTimeInterval(3600), subject: "u1")),
            appId: "dev.test", files: AttachmentStore(channelKey: "pk", root: root),
            outbox: OutboxStore(channelKey: "pk", root: root), foreground: ForegroundObserver(center: NotificationCenter()),
            isForeground: false, whatsNewMark: WhatsNewMark(channelKey: "pk", suite: root.lastPathComponent))
    }

    @Test func ownSessionHasNoCache() {
        let configuration = YuvaConfiguration(serverURL: URL(string: "https://yuva.test")!, channelKey: "cache-test")
        let client = YuvaClient(configuration: configuration)

        #expect(client.urlSession !== URLSession.shared)
        #expect(client.urlSession.configuration.urlCache == nil)
    }

    @Test func nothingReachesTheCacheOfAHostSession() async throws {
        let server = try await LocalServer()
        let disk = DiskCache()
        let client = client(server, disk.session)

        try await client.start()
        _ = try await client.conversations()
        _ = try await client.messages(conversationId: "v1")
        #expect(try await client.attachment(id: "a1") == Data(attachment.utf8))
        await client.updates.check()
        await client.signOut()
        _ = try await disk.session.data(from: server.url.appending(path: "host"))

        #expect(await disk.waits { disk.holds("host-answer") })
        #expect(!disk.holds("secret-"))
        #expect(!disk.holds("client/v1"))
    }

    @Test func removesWhatAnEarlierVersionStoredAndKeepsTheHostsAnswers() async throws {
        let server = try await LocalServer()
        let disk = DiskCache()
        let old = server.url.appending(path: "client/v1/attachments/a1")
        let host = server.url.appending(path: "host")
        _ = try await disk.session.data(from: old)
        _ = try await disk.session.data(from: host)
        #expect(await disk.waits { disk.holds("secret-attachment") && disk.holds("host-answer") })

        _ = try await client(server, disk.session).attachment(id: "a1")

        #expect(await disk.waits { !disk.holds("secret-attachment") })
        #expect(disk.cache.cachedResponse(for: URLRequest(url: old)) == nil)
        #expect(disk.cache.cachedResponse(for: URLRequest(url: host)) != nil)
    }
}
