import Foundation

public struct YuvaConfiguration: Sendable {
    public var serverURL: URL
    public var channelKey: String
    public var identityToken: (@Sendable () async throws -> String?)?
    public var maxAttachmentSize: Int
    public var sendsClientInfo: Bool

    public static let defaultMaxAttachmentSize = 25 * 1024 * 1024

    public init(
        serverURL: URL, channelKey: String, identityToken: (@Sendable () async throws -> String?)? = nil,
        maxAttachmentSize: Int = YuvaConfiguration.defaultMaxAttachmentSize, sendsClientInfo: Bool = true
    ) {
        self.serverURL = serverURL
        self.channelKey = channelKey
        self.identityToken = identityToken
        self.maxAttachmentSize = maxAttachmentSize
        self.sendsClientInfo = sendsClientInfo
    }
}

public struct YuvaError: Error, Sendable, LocalizedError {
    public let status: Int
    public let code: String
    public let detail: String?
    var refusal: YuvaAttachmentRefusal?
    var retryAfter: TimeInterval?

    public var errorDescription: String? { detail ?? code }
}

public enum YuvaOrder: String, Sendable {
    case asc, desc
}

public actor YuvaClient {
    public nonisolated let configuration: YuvaConfiguration
    public nonisolated let updates: YuvaUpdates
    nonisolated let files: AttachmentStore
    nonisolated let outboxStore: OutboxStore
    private nonisolated let foreground = ForegroundObserver()
    var outboxRuntime = OutboxRuntime()
    private let urlSession: URLSession
    private let store: any SessionStorage
    private var token: String?
    private var tokenSubject: String?
    private var identityEnabled = true
    private var cachedClientInfo: YuvaClientInfo?
    private var sessionBusy = false
    private var sessionWaiters: [CheckedContinuation<Void, Never>] = []
    private var subscribers: [UUID: AsyncStream<YuvaEvent>.Continuation] = [:]
    private var realtimeTask: Task<Void, Never>?
    private var lastEventId: Int64 = 0
    private let appId: String?
    private var pushToken: String?
    private var pushPaused = false
    private var pushDirty = false
    private var pushTask: Task<Void, Never>?
    public private(set) var session: YuvaSession?
    private(set) var sessionLanguage: String?
    var helpRatings: [String: YuvaHelpRating] = [:]

    public init(configuration: YuvaConfiguration, urlSession: URLSession = .shared) {
        self.init(configuration: configuration, urlSession: urlSession, store: SessionStore(channelKey: configuration.channelKey))
    }

    init(
        configuration: YuvaConfiguration, urlSession: URLSession, store: any SessionStorage,
        appId: String? = Bundle.main.bundleIdentifier, files: AttachmentStore? = nil,
        outbox: OutboxStore? = nil
    ) {
        self.appId = appId
        self.files = files ?? AttachmentStore(channelKey: configuration.channelKey)
        outboxStore = outbox ?? OutboxStore(channelKey: configuration.channelKey)
        self.configuration = configuration
        self.urlSession = urlSession
        self.store = store
        updates = YuvaUpdates(fetch: { try await YuvaClient.appUpdate(configuration, urlSession) })
        foreground.observe { [weak self] in
            Task { await self?.flushOutbox() }
        }
        if let pending = PushRegistry.shared.add(self) {
            Task { await self.setPushToken(pending) }
        }
    }

    @discardableResult
    public func start() async throws -> YuvaSession {
        flushOutbox()
        _ = try await sessionToken()
        if let session { return session }
        return try await refreshSession()
    }

    @discardableResult
    public func refreshSession() async throws -> YuvaSession {
        let language = Locale.preferredLanguages.first
        let info: YuvaSession = try await request("GET", "client/v1/session")
        session = info
        sessionLanguage = language
        publish(info.inbox)
        return info
    }

    @discardableResult
    public func identify() async throws -> YuvaSession {
        identityEnabled = true
        pushPaused = false
        _ = try await sessionToken(fresh: true)
        restartRealtime()
        return try await start()
    }

    public func signOut() async {
        await lockSession()
        stopRealtime()
        identityEnabled = false
        pushPaused = true
        pushTask?.cancel()
        pushTask = nil
        let stored = store.load()
        await deletePushDevice(stored)
        var pending = stored.pendingRevoke ?? []
        for candidate in [token, stored.token].compactMap({ $0 }) where !pending.contains(candidate) {
            pending.append(candidate)
        }
        token = nil
        tokenSubject = nil
        session = nil
        sessionLanguage = nil
        lastEventId = 0
        files.clear()
        helpRatings = [:]
        clearOutbox()
        outboxRuntime.subject = .some(nil)
        store.save(StoredSession(pendingRevoke: pending))
        await revoke(pending)
        unlockSession()
        if !subscribers.isEmpty { startRealtime() }
    }

    public func setPushToken(_ deviceToken: Data) {
        setPushToken(deviceToken.map { String(format: "%02x", $0) }.joined())
    }

    public func setPushToken(_ token: String) {
        pushToken = token
        pushPaused = false
        schedulePush()
    }

    public func conversations(
        kind: [YuvaConversationKind] = [], cursor: String? = nil, limit: Int? = nil
    ) async throws -> YuvaPage<YuvaConversation> {
        var query = paging(cursor, limit)
        if !kind.isEmpty { query.append(URLQueryItem(name: "kind", value: kind.map(\.rawValue).joined(separator: ","))) }
        let page: Page<YuvaConversation> = try await request("GET", "client/v1/conversations", query: query)
        return YuvaPage(items: page.items, nextCursor: page.nextCursor)
    }

    public func conversation(id: String) async throws -> YuvaConversation {
        try await request("GET", "client/v1/conversations/\(id)")
    }

    public func messages(
        conversationId: String, order: YuvaOrder = .desc, cursor: String? = nil, limit: Int? = nil
    ) async throws -> YuvaPage<YuvaMessage> {
        let query = [URLQueryItem(name: "order", value: order.rawValue)] + paging(cursor, limit)
        let page: Page<YuvaMessage> = try await request(
            "GET", "client/v1/conversations/\(conversationId)/messages", query: query)
        return YuvaPage(items: page.items, nextCursor: page.nextCursor)
    }

    public func startConversation(
        body: String, subject: String? = nil, attachments: [YuvaUpload] = [], helpArticleId: String? = nil,
        clientId: String = UUID().uuidString
    ) async throws -> YuvaConversationStarted {
        var fields = ["body": body, "client_id": clientId]
        fields["subject"] = subject
        fields["help_article_id"] = helpArticleId
        return try await request(
            "POST", "client/v1/conversations",
            body: Body(fields: fields, files: attachments, clientInfo: await clientInfoData()))
    }

    public func sendMessage(
        conversationId: String, body: String, attachments: [YuvaUpload] = [], clientId: String = UUID().uuidString
    ) async throws -> YuvaMessage {
        try await request(
            "POST", "client/v1/conversations/\(conversationId)/messages",
            body: Body(fields: ["body": body, "client_id": clientId], files: attachments, clientInfo: await clientInfoData()))
    }

    @discardableResult
    public func markRead(conversationId: String, messageId: String? = nil) async throws -> YuvaReadState {
        var fields: [String: String] = [:]
        fields["message_id"] = messageId
        return try await request(
            "POST", "client/v1/conversations/\(conversationId)/read", body: Body(fields: fields, files: []))
    }

    public func rate(conversationId: String, rating: YuvaRating, comment: String? = nil) async throws -> YuvaConversation {
        var fields = ["rating": rating.rawValue]
        if let comment = comment?.trimmingCharacters(in: .whitespacesAndNewlines), !comment.isEmpty {
            fields["comment"] = comment
        }
        return try await request(
            "POST", "client/v1/conversations/\(conversationId)/rating", body: Body(json: fields))
    }

    public func setTyping(conversationId: String, typing: Bool) async throws {
        let _: Empty = try await request(
            "POST", "client/v1/conversations/\(conversationId)/typing", body: Body(json: ["typing": typing]))
    }

    @discardableResult
    public func setContactEmail(_ email: String) async throws -> YuvaContact {
        let contact: YuvaContact = try await request(
            "PUT", "client/v1/contact/email", body: Body(fields: ["email": email], files: []))
        updateSession(contact)
        return contact
    }

    public func subscriptions() async throws -> [YuvaSubscription] {
        let page: Page<YuvaSubscription> = try await request("GET", "client/v1/subscriptions")
        return page.items
    }

    @discardableResult
    public func subscribe(listId: String, consentText: String) async throws -> YuvaSubscriptionState {
        let status: SubscriptionStatus = try await request(
            "PUT", "client/v1/subscriptions/\(listId)", body: Body(json: ["consent_text": consentText]))
        return status.state
    }

    public func unsubscribe(listId: String) async throws {
        let _: Empty = try await request("DELETE", "client/v1/subscriptions/\(listId)")
    }

    public func attachment(id: String) async throws -> Data {
        try await raw("GET", "client/v1/attachments/\(id)", query: [], body: nil).0
    }

    public func upload(contentsOf url: URL) async throws -> YuvaUpload {
        let limits = attachmentLimits
        return try await Task.detached { try YuvaUpload.read(url, limits: limits) }.value
    }

    var attachmentLimits: YuvaAttachmentLimits {
        let channel = session?.inbox.attachments
        return YuvaAttachmentLimits(
            maxBytes: min(channel?.maxBytes ?? .max, Int64(configuration.maxAttachmentSize)), types: channel?.types ?? ["*/*"])
    }

    func download(_ attachment: YuvaAttachment) async throws -> URL? {
        if let url = files.file(for: attachment) { return url }
        let generation = files.generation
        return try files.write(await self.attachment(id: attachment.id), for: attachment, generation: generation)
    }

    func postFeedback(fields: [String: String], files: [YuvaUpload]) async throws -> YuvaConversationStarted {
        var body = Body(fields: fields, files: files)
        if files.isEmpty {
            var object: [String: Any] = fields
            object["allow_email"] = fields["allow_email"] == "true"
            body.json = try JSONSerialization.data(withJSONObject: object)
        }
        return try await request("POST", "client/v1/feedback", body: body)
    }

    public nonisolated func events() -> AsyncStream<YuvaEvent> {
        let id = UUID()
        let (stream, continuation) = AsyncStream<YuvaEvent>.makeStream(bufferingPolicy: .bufferingNewest(256))
        continuation.onTermination = { [weak self] _ in
            Task { await self?.unsubscribe(id) }
        }
        Task { await subscribe(id, continuation) }
        return stream
    }

    private func subscribe(_ id: UUID, _ continuation: AsyncStream<YuvaEvent>.Continuation) {
        subscribers[id] = continuation
        startRealtime()
    }

    private func unsubscribe(_ id: UUID) {
        subscribers[id] = nil
        if subscribers.isEmpty { stopRealtime() }
    }

    func broadcast(_ event: YuvaEvent) {
        for continuation in subscribers.values { continuation.yield(event) }
    }

    // MARK: Session

    var outboxSubject: String? { outboxRuntime.subject ?? store.load().subject }

    private func outboxToken(_ entry: OutboxEntry) async throws -> String {
        let owner = outboxStore.read().owner
        if token != nil, tokenSubject != owner {
            await lockSession()
            unlockSession()
        }
        let current = try await sessionToken(fresh: token != nil && tokenSubject != owner)
        let index = outboxStore.read()
        guard current == token, tokenSubject == index.owner,
              index.messages.contains(where: { $0.clientId == entry.clientId })
        else { throw URLError(.cancelled) }
        return current
    }

    func deliver(_ entry: OutboxEntry) async throws -> OutboxDelivery {
        guard let uploads = try? outboxStore.uploads(of: entry) else { throw OutboxAttachmentMissing() }
        var fields = ["body": entry.body, "client_id": entry.clientId]
        var path = "client/v1/conversations"
        if let id = entry.conversationId {
            path += "/\(id)/messages"
        } else {
            fields["help_article_id"] = entry.helpArticleId
        }
        let body = Body(fields: fields, files: uploads, clientInfo: await clientInfoData())
        let token = try await outboxToken(entry)
        let response: (Data, Int)
        do {
            response = try await raw("POST", path, query: [], body: body, token: token)
        } catch let error as YuvaError where error.status == 401 {
            if self.token == token { dropSession() }
            let renewed = try await outboxToken(entry)
            restartRealtime()
            response = try await raw("POST", path, query: [], body: body, token: renewed)
        }
        if entry.conversationId != nil { return OutboxDelivery(message: try decode(response), conversation: nil) }
        let started: YuvaConversationStarted = try decode(response)
        return OutboxDelivery(message: started.message, conversation: started.conversation)
    }

    private func clientInfo() async -> YuvaClientInfo? {
        guard configuration.sendsClientInfo else { return nil }
        if let cachedClientInfo { return cachedClientInfo }
        let info = await YuvaClientInfo.current()
        cachedClientInfo = info
        return info
    }

    private func clientInfoData() async -> Data? {
        await clientInfo().flatMap { try? YuvaJSON.encoder.encode($0) }
    }

    private func lockSession() async {
        guard sessionBusy else {
            sessionBusy = true
            return
        }
        await withCheckedContinuation { sessionWaiters.append($0) }
    }

    private func unlockSession() {
        if sessionWaiters.isEmpty {
            sessionBusy = false
        } else {
            sessionWaiters.removeFirst().resume()
        }
    }

    private func sessionToken(fresh: Bool = false) async throws -> String {
        if !fresh, let token { return token }
        await lockSession()
        defer { unlockSession() }
        if !fresh, let token { return token }
        return try await beginSession(fresh: fresh)
    }

    private func revoke(_ tokens: [String]) async {
        var left: [String] = []
        for token in tokens {
            if await !revoke(token) { left.append(token) }
        }
        var stored = store.load()
        stored.pendingRevoke = left.isEmpty ? nil : left
        if stored.pendingRevoke == nil, stored.token == nil, stored.visitorId == nil {
            store.clear()
        } else {
            store.save(stored)
        }
    }

    private func revoke(_ token: String) async -> Bool {
        do {
            _ = try await raw("DELETE", "client/v1/session", query: [], body: nil, token: token)
            return true
        } catch let error as YuvaError {
            return error.status != 0 && error.status != 429 && error.status < 500
        } catch {
            return false
        }
    }

    private func beginSession(fresh: Bool) async throws -> String {
        if let pending = store.load().pendingRevoke, !pending.isEmpty { await revoke(pending) }
        var stored = store.load()
        let identity = identityEnabled ? try await configuration.identityToken?() : nil
        let subject = identity.flatMap(IdentityToken.subject(of:))
        if let subject { adoptOutbox(subject) }
        if !fresh, let saved = stored.token, stored.subject == subject,
           let expires = stored.expiresAt, expires > Date().addingTimeInterval(60) {
            do {
                let info: YuvaSession = try await decode(raw("GET", "client/v1/session", query: [], body: nil, token: saved))
                apply(info, token: saved, subject: subject, stored: &stored)
                return saved
            } catch let error as YuvaError where error.status == 401 || error.status == 403 {}
        }
        let clientInfo = await clientInfo()
        let request = SessionRequest(
            channelKey: configuration.channelKey, identityToken: identity, visitorId: stored.visitorId, clientInfo: clientInfo)
        let created: SessionResponse = try await decode(
            raw("POST", "client/v1/session", query: [], body: Body(json: request), token: nil))
        apply(created.session, token: created.token, subject: subject, stored: &stored)
        return created.token
    }

    private func apply(_ info: YuvaSession, token: String, subject: String?, stored: inout StoredSession) {
        if self.token != token { lastEventId = 0 }
        if stored.isAnotherUser(subject) {
            files.clear()
            helpRatings = [:]
        }
        adoptOutbox(subject)
        self.token = token
        tokenSubject = subject
        session = info
        sessionLanguage = Locale.preferredLanguages.first
        publish(info.inbox)
        stored.token = token
        stored.expiresAt = info.expiresAt
        stored.subject = subject
        if let visitor = info.visitorId {
            stored.visitorId = visitor
        } else if info.contact.identified {
            stored.visitorId = nil
        }
        store.save(stored)
        if pushTask == nil { schedulePush() }
    }

    private func updateSession(_ contact: YuvaContact) {
        guard let current = session, current.contact.id == contact.id else { return }
        session = YuvaSession(
            expiresAt: current.expiresAt, visitorId: current.visitorId, contact: contact, inbox: current.inbox)
    }

    private func publish(_ inbox: YuvaInbox) {
        let settings = inbox.appUpdate
        Task { @MainActor [updates] in updates.apply(settings) }
    }

    private func schedulePush() {
        guard pushToken != nil, !pushPaused, appId != nil else { return }
        if pushTask != nil {
            pushDirty = true
            return
        }
        pushTask = Task { await registerPush() }
    }

    private func registerPush() async {
        var attempt = 0
        while !Task.isCancelled, let token = pushToken, !pushPaused, let appId {
            do {
                let device: PushDevice = try await request(
                    "POST", "client/v1/push-devices",
                    body: Body(json: PushRegistration(platform: "ios", token: token, appId: appId)))
                if Task.isCancelled { return }
                var stored = store.load()
                stored.pushDeviceId = device.id
                store.save(stored)
                if pushDirty {
                    pushDirty = false
                    attempt = 0
                    continue
                }
                break
            } catch let error as YuvaError where error.status != 0 && error.status != 429 && error.status < 500 {
                break
            } catch {
                if attempt >= 8 { break }
                try? await Task.sleep(for: .seconds(min(60.0, pow(2.0, Double(attempt))) * Double.random(in: 0.75...1.25)))
                attempt += 1
            }
        }
        if !Task.isCancelled { pushTask = nil }
    }

    private func deletePushDevice(_ stored: StoredSession) async {
        guard let id = stored.pushDeviceId, let bearer = token ?? stored.token else { return }
        _ = try? await raw("DELETE", "client/v1/push-devices/\(id)", query: [], body: nil, token: bearer)
    }

    private func dropSession() {
        token = nil
        var stored = store.load()
        stored.token = nil
        stored.expiresAt = nil
        store.save(stored)
    }

    // MARK: HTTP

    struct Body: Sendable {
        var json: Data?
        var fields: [String: String] = [:]
        var files: [YuvaUpload] = []

        init(json: some Encodable) {
            self.json = try? YuvaJSON.encoder.encode(json)
        }

        init(fields: [String: String], files: [YuvaUpload], clientInfo: Data? = nil) {
            var fields = fields
            if files.isEmpty {
                var object: [String: Any] = fields
                if let clientInfo, let info = try? JSONSerialization.jsonObject(with: clientInfo) { object["client_info"] = info }
                json = try? JSONSerialization.data(withJSONObject: object)
            } else if let clientInfo {
                fields["client_info"] = String(decoding: clientInfo, as: UTF8.self)
            }
            self.fields = fields
            self.files = files
        }
    }

    struct Empty: Decodable {}

    private struct ChannelSettings: Decodable {
        let appUpdate: YuvaAppUpdate?
    }

    private struct PushRegistration: Encodable {
        let platform: String
        let token: String
        let appId: String
    }

    private struct PushDevice: Decodable {
        let id: String
    }

    private nonisolated func url(_ path: String, query: [URLQueryItem] = []) -> URL {
        var url = configuration.serverURL.appending(path: path)
        if !query.isEmpty { url.append(queryItems: query) }
        return url
    }

    private func paging(_ cursor: String?, _ limit: Int?) -> [URLQueryItem] {
        var items: [URLQueryItem] = []
        if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
        if let limit { items.append(URLQueryItem(name: "limit", value: String(limit))) }
        return items
    }

    private func request<T: Decodable>(
        _ method: String, _ path: String, query: [URLQueryItem] = [], body: Body? = nil
    ) async throws -> T {
        try decode(try await raw(method, path, query: query, body: body))
    }

    func publicRequest<T: Decodable>(
        _ method: String, _ path: String, query: [URLQueryItem] = [], fields: [String: String]? = nil
    ) async throws -> T {
        let body = fields.map { Body(fields: $0, files: []) }
        return try decode(
            try await raw(method, "client/v1/channels/\(configuration.channelKey)" + path, query: query, body: body, token: nil))
    }

    private func raw(_ method: String, _ path: String, query: [URLQueryItem], body: Body?) async throws -> (Data, Int) {
        if let body, body.files.contains(where: { $0.data.count > configuration.maxAttachmentSize }) {
            throw YuvaError(
                status: 413, code: "attachment_too_large", detail: "an attachment is larger than the server allows")
        }
        if let body, let limits = session?.inbox.attachments,
           let refusal = body.files.lazy.compactMap(limits.refusal(for:)).first {
            throw refusal.error
        }
        let token = try await sessionToken()
        do {
            return try await raw(method, path, query: query, body: body, token: token)
        } catch let error as YuvaError where error.status == 401 {
            if self.token == token { dropSession() }
            let renewed = try await sessionToken(fresh: true)
            restartRealtime()
            return try await raw(method, path, query: query, body: body, token: renewed)
        }
    }

    private func raw(
        _ method: String, _ path: String, query: [URLQueryItem], body: Body?, token: String?
    ) async throws -> (Data, Int) {
        var request = URLRequest(url: url(path, query: query))
        request.httpMethod = method
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            if body.files.isEmpty {
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = body.json
            } else {
                let boundary = "yuva-" + UUID().uuidString
                request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
                request.httpBody = Self.multipart(body, boundary: boundary)
            }
        }
        return try await Self.perform(request, urlSession)
    }

    private static func appUpdate(_ configuration: YuvaConfiguration, _ urlSession: URLSession) async throws -> YuvaAppUpdate? {
        let url = configuration.serverURL.appending(path: "client/v1/channels/\(configuration.channelKey)")
        let (data, _) = try await perform(URLRequest(url: url), urlSession)
        return try YuvaJSON.decoder.decode(ChannelSettings.self, from: data).appUpdate
    }

    private static func setLanguage(_ request: inout URLRequest) {
        guard let language = Locale.preferredLanguages.first else { return }
        request.setValue(language, forHTTPHeaderField: "Accept-Language")
    }

    private static func perform(_ request: URLRequest, _ urlSession: URLSession) async throws -> (Data, Int) {
        var request = request
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        setLanguage(&request)
        let (data, response) = try await urlSession.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let problem = try? YuvaJSON.decoder.decode(Problem.self, from: data)
            throw YuvaError(
                status: status, code: problem?.code ?? "http_\(status)", detail: problem?.detail ?? problem?.title,
                retryAfter: retryAfter(response))
        }
        return (data, status)
    }

    private static func retryAfter(_ response: URLResponse) -> TimeInterval? {
        guard let value = (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Retry-After"), let seconds = Int(value),
              seconds >= 0
        else { return nil }
        return TimeInterval(min(max(seconds, 1), 24 * 3600))
    }

    private func decode<T: Decodable>(_ response: (Data, Int)) throws -> T {
        if T.self == Empty.self { return Empty() as! T }
        return try YuvaJSON.decoder.decode(T.self, from: response.0)
    }

    private static func multipart(_ body: Body, boundary: String) -> Data {
        var data = Data()
        func line(_ text: String) { data.append(Data((text + "\r\n").utf8)) }
        for (name, value) in body.fields.sorted(by: { $0.key < $1.key }) {
            line("--\(boundary)")
            line("Content-Disposition: form-data; name=\"\(name)\"")
            line("")
            line(value)
        }
        for file in body.files {
            let filename = file.filename.filter { $0 != "\"" && !$0.isNewline }
            line("--\(boundary)")
            line("Content-Disposition: form-data; name=\"files\"; filename=\"\(filename)\"")
            line("Content-Type: \(file.contentType)")
            line("")
            data.append(file.data)
            line("")
        }
        line("--\(boundary)--")
        return data
    }

    // MARK: Realtime

    private func startRealtime() {
        guard realtimeTask == nil else { return }
        realtimeTask = Task { await runRealtime() }
    }

    private func stopRealtime() {
        realtimeTask?.cancel()
        realtimeTask = nil
    }

    private func restartRealtime() {
        guard realtimeTask != nil else { return }
        stopRealtime()
        startRealtime()
    }

    private func runRealtime() async {
        var attempt = 0
        var connectedBefore = false
        while !Task.isCancelled {
            var socket: URLSessionWebSocketTask?
            do {
                let token = try await sessionToken()
                var query: [URLQueryItem] = []
                if lastEventId > 0 { query.append(URLQueryItem(name: "last_event_id", value: String(lastEventId))) }
                var components = URLComponents(url: url("client/v1/realtime", query: query), resolvingAgainstBaseURL: false)!
                components.scheme = components.scheme == "https" ? "wss" : "ws"
                let task = urlSession.webSocketTask(with: Self.handshake(components.url!, token: token))
                socket = task
                task.resume()
                try await withTaskCancellationHandler {
                    while true {
                        let message = try await task.receive()
                        if case .string(let text) = message, handle(Data(text.utf8)) {
                            attempt = 0
                            if connectedBefore { Task { await refetchInbox() } }
                            connectedBefore = true
                        }
                    }
                } onCancel: {
                    task.cancel(with: .normalClosure, reason: nil)
                }
            } catch {
                if Task.isCancelled { break }
                broadcast(.connectionChanged(connected: false))
                if socket?.closeCode.rawValue == 1008 {
                    lastEventId = 0
                    dropSession()
                    broadcast(.resyncRequired)
                }
            }
            if Task.isCancelled { break }
            let delay = min(30.0, pow(2.0, Double(attempt))) * Double.random(in: 0.75...1.25)
            attempt += 1
            try? await Task.sleep(for: .seconds(delay))
        }
    }

    static func handshake(_ url: URL, token: String) -> URLRequest {
        var request = URLRequest(url: url)
        request.setValue("yuva, yuva.token.\(token)", forHTTPHeaderField: "Sec-WebSocket-Protocol")
        setLanguage(&request)
        return request
    }

    private func refetchInbox() async {
        guard let info = try? await refreshSession() else { return }
        broadcast(.inboxUpdated(info.inbox))
    }

    func refreshAfterHelpWentOff() async {
        if session != nil { await refetchInbox() }
    }

    private struct Envelope: Decodable {
        let type: String
        let id: Int64?
        let conversationId: String?
        let lastEventId: Int64?
    }

    private struct Payload<T: Decodable>: Decodable {
        let data: T
    }

    private struct StatusData: Decodable {
        let id: String
        let status: YuvaConversationStatus
        let canRate: Bool?
        let rating: String?
        let feedbackProgress: String?
    }

    private struct RemovedData: Decodable {
        let id: String
        let mergedIntoId: String?
    }

    private struct ReadData: Decodable {
        let conversationId: String
        let readAt: Date
    }

    private struct TypingData: Decodable {
        let conversationId: String
        let typing: Bool
        let author: YuvaMessageAuthor
    }

    func handle(_ data: Data) -> Bool {
        let decoder = YuvaJSON.decoder
        guard let envelope = try? decoder.decode(Envelope.self, from: data) else { return false }
        if let id = envelope.id { lastEventId = max(lastEventId, id) }
        func payload<T: Decodable>(_ type: T.Type) -> T? {
            try? decoder.decode(Payload<T>.self, from: data).data
        }
        switch envelope.type {
        case "ready":
            lastEventId = max(lastEventId, envelope.lastEventId ?? 0)
            broadcast(.connectionChanged(connected: true))
            flushOutbox()
            return true
        case "resync_required":
            broadcast(.resyncRequired)
        case "conversation.created":
            if let conversation = payload(YuvaConversation.self) { broadcast(.conversationCreated(conversation)) }
        case "conversation.removed":
            let removed = payload(RemovedData.self)
            if let id = removed?.id ?? envelope.conversationId {
                removeFromOutbox(id, mergedInto: removed?.mergedIntoId)
                broadcast(.conversationRemoved(id: id))
            }
        case "conversation.updated":
            if let status = payload(StatusData.self) {
                broadcast(.conversationUpdated(
                    conversationId: status.id, status: status.status, canRate: status.canRate ?? false,
                    rating: status.rating.flatMap(YuvaRating.init(rawValue:)),
                    feedbackProgress: status.feedbackProgress.flatMap(YuvaFeedbackProgress.init(rawValue:))))
            }
        case "message.created":
            if let message = payload(YuvaMessage.self) { broadcast(.messageCreated(message)) }
        case "message.updated":
            if let message = payload(YuvaMessage.self) { broadcast(.messageUpdated(message)) }
        case "message.redacted":
            if let message = payload(YuvaMessage.self) { broadcast(.messageRedacted(message)) }
        case "read":
            if let read = payload(ReadData.self) {
                broadcast(.read(conversationId: read.conversationId, readAt: read.readAt))
            }
        case "typing":
            if let typing = payload(TypingData.self) {
                broadcast(.typing(conversationId: typing.conversationId, typing: typing.typing, author: typing.author))
            }
        case "presence":
            if let presence = payload(YuvaPresence.self) { broadcast(.presence(presence)) }
        case "inbox.updated":
            if let inbox = payload(YuvaInbox.self) {
                if let current = session {
                    session = YuvaSession(
                        expiresAt: current.expiresAt, visitorId: current.visitorId, contact: current.contact, inbox: inbox)
                }
                publish(inbox)
                broadcast(.inboxUpdated(inbox))
            }
        case "contact.updated":
            if let contact = payload(YuvaContact.self) {
                updateSession(contact)
                broadcast(.contactUpdated(contact))
            }
        default:
            break
        }
        return false
    }
}
