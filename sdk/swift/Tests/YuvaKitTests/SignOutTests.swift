import Foundation
import Testing
@testable import YuvaKit

final class MemoryStore: SessionStorage, @unchecked Sendable {
    private let lock = NSLock()
    private var value: StoredSession

    init(_ value: StoredSession = StoredSession()) {
        self.value = value
    }

    func load() -> StoredSession { lock.withLock { value } }
    func save(_ stored: StoredSession) { lock.withLock { value = stored } }
    func clear() { lock.withLock { value = StoredSession() } }
}

struct Recorded: Sendable {
    let method: String
    let path: String
    let bearer: String?
    let body: [String: String]
    var language: String?
    var raw = ""
    var query: [String: String] = [:]
    var idempotencyKey: String?

    func field(_ name: String) -> String {
        if let value = body[name] { return value }
        guard let start = raw.range(of: "name=\"\(name)\"\r\n\r\n"),
              let end = raw.range(of: "\r\n", range: start.upperBound..<raw.endIndex)
        else { return "" }
        return String(raw[start.upperBound..<end.lowerBound])
    }
}

final class FakeServer: @unchecked Sendable {
    private let lock = NSLock()
    private var log: [Recorded] = []
    private var issued = 0
    private var offline = false
    private var identifiedTokens: Set<String> = []
    var inboxExtra = ""
    var greetings: (String?) -> String? = { _ in nil }
    var contactExtra = ""
    var failPush = false
    var emailReply = (404, "")
    var acceptsMessages = false
    var failMessages = false
    private var helpReplies: [String: (Int, String)] = [:]
    var refusals: [(status: Int, code: String, retryAfter: String?)] = []
    private var stored: [(conversationId: String, clientId: String, body: String, bearer: String)] = []

    var accepted: [(conversationId: String, clientId: String, body: String, bearer: String)] { lock.withLock { stored } }

    func refuse(_ status: Int, _ code: String, retryAfter: String? = nil) {
        lock.withLock { refusals.append((status, code, retryAfter)) }
    }

    func stopRefusing() { lock.withLock { refusals = [] } }

    var requests: [Recorded] { lock.withLock { log } }
    var unreadReply = (404, 0)
    private var unreadLog: [Recorded] = []
    var unreadCalls: [Recorded] { lock.withLock { unreadLog } }
    var unreadDelay: TimeInterval = 0
    var refusedTokens: Set<String> = []
    var readReceipts = false

    func setUnread(_ count: Int, status: Int = 200) { lock.withLock { unreadReply = (status, count) } }

    func replyHelp(_ call: String, _ status: Int = 200, _ body: String = "") {
        lock.withLock { helpReplies[call] = (status, body) }
    }

    private var replies: [String: (Int, String)] = [:]

    func reply(_ call: String, _ status: Int = 200, _ body: String = "") {
        lock.withLock { replies[call] = (status, body) }
    }

    func setOffline(_ value: Bool) { lock.withLock { offline = value } }

    func headers(_ request: Recorded) -> [String: String]? {
        lock.withLock {
            guard request.method == "POST", request.path.hasPrefix("/client/v1/conversations") else { return nil }
            return refusals.first?.retryAfter.map { ["Retry-After": $0] }
        }
    }

    private func receive(_ request: Recorded) -> (Int, Data) {
        if failMessages { return (500, Data()) }
        if !refusals.isEmpty {
            let refusal = refusals.removeFirst()
            return (refusal.status, Data(#"{"status":\#(refusal.status),"code":"\#(refusal.code)","detail":"refused"}"#.utf8))
        }
        guard acceptsMessages else { return (404, Data()) }
        let clientId = request.field("client_id")
        let parts = request.path.split(separator: "/")
        let found = stored.first { $0.clientId == clientId }
        let id = found?.conversationId ?? (parts.count > 3 ? String(parts[3]) : "new\(stored.count + 1)")
        if found == nil { stored.append((id, clientId, request.field("body"), request.bearer ?? "")) }
        let message = message(id, clientId, request.field("body"))
        return (201, Data((parts.count > 3 ? message : #"{"conversation":\#(conversation(id)),"message":\#(message)}"#).utf8))
    }

    private func message(_ conversationId: String, _ clientId: String, _ body: String) -> String {
        #"{"id":"m-\#(clientId)","conversation_id":"\#(conversationId)","direction":"in","author":{"type":"contact"},"#
            + #""body":"\#(body)","client_id":"\#(clientId)","attachments":[],"created_at":"2099-01-01T00:00:00Z"}"#
    }

    private func conversation(_ id: String) -> String {
        #"{"id":"\#(id)","kind":"conversation","subject":"","status":"open","unread":false,"#
            + #""created_at":"2026-01-01T00:00:00Z"}"#
    }

    private func read(_ path: String) -> (Int, Data) {
        let parts = path.split(separator: "/")
        if parts.count == 3 {
            let ids = Set(stored.map(\.conversationId)).sorted()
            return (200, Data(#"{"items":[\#(ids.map(conversation).joined(separator: ","))]}"#.utf8))
        }
        let id = String(parts[3])
        if parts.count == 4 { return (200, Data(conversation(id).utf8)) }
        let messages = stored.filter { $0.conversationId == id }.reversed().map { message(id, $0.clientId, $0.body) }
        return (200, Data(#"{"items":[\#(messages.joined(separator: ","))]}"#.utf8))
    }

    func respond(_ request: Recorded) throws -> (Int, Data) {
        if request.path == "/client/v1/unread" { return try countUnread(request) }
        return try lock.withLock {
            log.append(request)
            if offline { throw URLError(.notConnectedToInternet) }
            if let reply = replies[request.method + " " + request.path] { return (reply.0, Data(reply.1.utf8)) }
            if readReceipts, request.path.hasSuffix("/read") {
                return (200, Data(#"{"conversation_id":"c1","read_at":"2026-01-01T00:00:00Z","unread":false}"#.utf8))
            }
            if request.path.hasPrefix("/client/v1/conversations") {
                if request.method == "POST" { return receive(request) }
                if request.method == "GET", acceptsMessages { return read(request.path) }
            }
            let help = "/client/v1/channels/pk/help"
            if request.path.hasPrefix(help) {
                let reply = helpReplies[request.method + " " + request.path.dropFirst(help.count)]
                return (reply?.0 ?? 404, Data((reply?.1 ?? #"{"status":404,"code":"not_found"}"#).utf8))
            }
            switch (request.method, request.path) {
            case ("DELETE", "/client/v1/session"):
                return (204, Data())
            case ("POST", "/client/v1/session"):
                issued += 1
                let identified = request.body["identity_token"] != nil
                if identified { identifiedTokens.insert("t\(issued)") }
                return (201, Data(session(token: "t\(issued)", identified: identified).utf8))
            case ("GET", "/client/v1/session") where refusedTokens.contains(request.bearer ?? ""):
                return (401, Data())
            case ("GET", "/client/v1/session"):
                return (200, Data(session(token: nil, identified: false).utf8))
            case ("GET", "/client/v1/channels/pk"):
                return (200, Data(inbox.utf8))
            case ("POST", "/client/v1/push-devices"):
                guard !failPush else { return (500, Data()) }
                let token = request.body["token"] ?? ""
                let json = #"{"id":"dev-\#(token)","platform":"ios","app_id":"\#(request.body["app_id"] ?? "")","#
                    + #""created_at":"2099-01-01T00:00:00Z","updated_at":"2099-01-01T00:00:00Z"}"#
                return (200, Data(json.utf8))
            case ("DELETE", let path) where path.hasPrefix("/client/v1/push-devices/"):
                return (204, Data())
            case ("PUT", "/client/v1/contact/email"):
                return (emailReply.0, Data(emailReply.1.utf8))
            case ("GET", let path) where path.hasPrefix("/client/v1/attachments/"):
                return (200, Data("file".utf8))
            case ("GET", "/client/v1/subscriptions"):
                return (200, Data(Self.subscriptions.utf8))
            case ("PUT", let path) where path.hasPrefix("/client/v1/subscriptions/"):
                guard identifiedTokens.contains(request.bearer ?? "") else {
                    return (403, Data(#"{"status":403,"code":"identity_required","detail":"only signed-in users"}"#.utf8))
                }
                let state = path.hasSuffix("/double") ? "pending" : "subscribed"
                return (200, Data(#"{"state":"\#(state)"}"#.utf8))
            case ("DELETE", let path) where path.hasPrefix("/client/v1/subscriptions/"):
                return (204, Data())
            default:
                return (404, Data())
            }
        }
    }

    private func countUnread(_ request: Recorded) throws -> (Int, Data) {
        let reply = try lock.withLock {
            unreadLog.append(request)
            if offline { throw URLError(.notConnectedToInternet) }
            return refusedTokens.contains(request.bearer ?? "") ? (401, 0) : unreadReply
        }
        Thread.sleep(forTimeInterval: unreadDelay)
        return (reply.0, Data(#"{"conversations":\#(reply.1)}"#.utf8))
    }

    private static let subscriptions = """
        {"items":[\
        {"list":{"id":"news","name":"News","description":"Monthly","double_opt_in":false},"state":"subscribed"},\
        {"list":{"id":"double","name":"Beta","description":"","double_opt_in":true}}]}
        """

    private func session(token: String?, identified: Bool) -> String {
        let tokenField = token.map { "\"token\":\"\($0)\"," } ?? ""
        return """
            {\(tokenField)"expires_at":"2099-01-01T00:00:00Z",\
            "contact":{"id":"c1","name":"Ada","identified":\(identified)\(contactExtra)},\
            "inbox":\(inbox)}
            """
    }

    private var greeting: String { greetings(log.last?.language).map { #""greeting":"\#($0)""# } ?? "" }

    private var inbox: String {
        """
        {"id":"i1","name":"Acme","branding":{\(greeting)},"default_locale":"en","timezone":"UTC",\
        "mode":"live","open_now":true,"feedback_categories":[]\(inboxExtra)}
        """
    }
}

final class StubProtocol: URLProtocol, @unchecked Sendable {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var servers: [String: FakeServer] = [:]

    static func session(for server: FakeServer) -> URLSession {
        let id = UUID().uuidString
        lock.withLock { servers[id] = server }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubProtocol.self]
        configuration.httpAdditionalHeaders = ["X-Stub": id]
        return URLSession(configuration: configuration)
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        let id = request.value(forHTTPHeaderField: "X-Stub") ?? ""
        guard let server = Self.lock.withLock({ Self.servers[id] }), let url = request.url else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        let body = Self.body(request)
        let recorded = Recorded(
            method: request.httpMethod ?? "GET", path: url.path,
            bearer: request.value(forHTTPHeaderField: "Authorization")?.replacingOccurrences(of: "Bearer ", with: ""),
            body: Self.fields(body), language: request.value(forHTTPHeaderField: "Accept-Language"),
            raw: String(decoding: body, as: UTF8.self), query: Self.query(url),
            idempotencyKey: request.value(forHTTPHeaderField: "Idempotency-Key"))
        do {
            let headers = server.headers(recorded)
            let (status, data) = try server.respond(recorded)
            let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: headers)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    private static func body(_ request: URLRequest) -> Data {
        var data = request.httpBody ?? Data()
        if data.isEmpty, let stream = request.httpBodyStream {
            stream.open()
            defer { stream.close() }
            var buffer = [UInt8](repeating: 0, count: 4096)
            while stream.hasBytesAvailable {
                let count = stream.read(&buffer, maxLength: buffer.count)
                if count <= 0 { break }
                data.append(buffer, count: count)
            }
        }
        return data
    }

    private static func query(_ url: URL) -> [String: String] {
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        return Dictionary(items.map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { $1 })
    }

    private static func fields(_ data: Data) -> [String: String] {
        let object = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
        return object.compactMapValues { $0 as? String }
    }
}

let identityToken: String = {
    let payload = Data(#"{"sub":"u1"}"#.utf8).base64EncodedString()
        .replacingOccurrences(of: "=", with: "").replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
    return "e30.\(payload).sig"
}()

func makeClient(
    _ server: FakeServer, store: MemoryStore, identity: (@Sendable () async throws -> String?)? = nil,
    maxAttachmentSize: Int = YuvaConfiguration.defaultMaxAttachmentSize,
    root: URL = .temporaryDirectory.appending(path: "yuva-tests-" + UUID().uuidString), isForeground: Bool = false
) -> YuvaClient {
    let configuration = YuvaConfiguration(
        serverURL: URL(string: "https://yuva.test")!, channelKey: "pk", identityToken: identity,
        maxAttachmentSize: maxAttachmentSize)
    return YuvaClient(
        configuration: configuration, urlSession: StubProtocol.session(for: server), store: store, appId: "dev.test",
        outbox: OutboxStore(channelKey: "pk", root: root), foreground: ForegroundObserver(center: NotificationCenter()),
        isForeground: isForeground,
        whatsNewMark: WhatsNewMark(channelKey: "pk", suite: "yuva-tests." + root.lastPathComponent))
}

private func savedSession(_ token: String) -> StoredSession {
    StoredSession(token: token, expiresAt: Date().addingTimeInterval(3600), subject: "u1")
}

private final class Asked: @unchecked Sendable { var value = false }

@Suite struct SignOutTests {
    @Test func revokesTheStoredTokenWhenItWasNeverLoaded() async {
        let server = FakeServer()
        let store = MemoryStore(savedSession("old"))
        let client = makeClient(server, store: store, identity: { identityToken })

        await client.signOut()

        #expect(server.requests.map(\.method) == ["DELETE"])
        #expect(server.requests.first?.bearer == "old")
        #expect(store.load().token == nil)
        #expect(store.load().pendingRevoke == nil)
        #expect(await client.session == nil)
    }

    @Test func keepsAPendingRevokeWhenOfflineAndRetriesBeforeTheNextSession() async throws {
        let server = FakeServer()
        let store = MemoryStore(savedSession("old"))
        server.setOffline(true)

        await makeClient(server, store: store, identity: { identityToken }).signOut()

        #expect(store.load().token == nil)
        #expect(store.load().pendingRevoke == ["old"])

        server.setOffline(false)
        let before = server.requests.count
        try await makeClient(server, store: store).start()

        let after = Array(server.requests.dropFirst(before))
        #expect(after.map(\.method) == ["DELETE", "POST"])
        #expect(after.first?.bearer == "old")
        #expect(after.last?.body["identity_token"] == nil)
        #expect(store.load().pendingRevoke == nil)
        #expect(store.load().token == "t1")
    }

    @Test func aStartRacingSignOutLeavesNoIdentifiedSession() async throws {
        let server = FakeServer()
        let store = MemoryStore()
        let asked = Asked()
        let client = makeClient(server, store: store) {
            asked.value = true
            try await Task.sleep(for: .milliseconds(200))
            return identityToken
        }

        let starting = Task { try? await client.start() }
        #expect(await until { asked.value })
        await client.signOut()
        _ = await starting.value

        let identified = server.requests.filter { $0.method == "POST" && $0.body["identity_token"] != nil }
        #expect(identified.count == 1)
        #expect(server.requests.contains { $0.method == "DELETE" && $0.bearer == "t1" })
        #expect(store.load().token == nil)
        #expect(store.load().pendingRevoke == nil)

        try await client.start()
        let last = server.requests.last { $0.method == "POST" }
        #expect(last?.body["identity_token"] == nil)
        #expect(server.requests.filter { $0.method == "POST" && $0.body["identity_token"] != nil }.count == 1)
    }

    @Test func refusesAnAttachmentLargerThanTheLimitBeforeUploading() async {
        let server = FakeServer()
        let client = makeClient(server, store: MemoryStore(), maxAttachmentSize: 10)
        let upload = YuvaUpload(filename: "big.jpg", contentType: "image/jpeg", data: Data(count: 11))

        await #expect {
            try await client.sendMessage(conversationId: "c1", body: "", attachments: [upload])
        } throws: { error in
            (error as? YuvaError)?.code == "attachment_too_large"
        }
        #expect(server.requests.isEmpty)
    }
}
