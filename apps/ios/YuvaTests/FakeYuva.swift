import Foundation
@testable import Yuva

/// A Yuva server as the app sees it: sign-in, one-time refresh tokens with the 60-second repeat, /v1/me and sign-out.
actor FakeYuva: Transport {
    struct Grant {
        let workspace: String
        let member: String
        var access: String
        var used: [String: String] = [:]
        var refresh: String
    }

    struct Answer: Sendable {
        var status = 200
        var body: String
    }

    struct Member: Sendable {
        var workspace: String
        var id: String
        var name: String
        var unread = 0
    }

    let issuer: String
    private(set) var requests: [URLRequest] = []
    private var grants: [Grant] = []
    private var issued = 0
    private var code: (challenge: String, member: Member)?

    var members: [Member] = [Member(workspace: "w1", id: "m1", name: "Acme", unread: 3), Member(workspace: "w2", id: "m2", name: "Globex")]
    var versionBody = #"{"version":"0.8.0","signup":"invite","member_apps":{"api":1,"push":false}}"#
    var metadataIssuer: String?
    var offline = false
    /// What the rest of `/v1` answers, by method and path.
    var answers: [String: Answer] = [:]
    /// Takes the next requests to the rest of `/v1`, but no answer reaches the app.
    var lostAnswers = 0
    private(set) var sockets: [FakeSocket] = []
    var lostRefreshAnswers = 0
    var refreshStatus = 200
    var appsOff = false
    var meProblem: (status: Int, code: String)?
    private var gates: [String: Gate] = [:]

    init(issuer: String = "https://support.example.com") { self.issuer = issuer }

    func change(_ edit: @Sendable (isolated FakeYuva) -> Void) { edit(self) }

    /// Keeps back the answers of one path until the gate is opened.
    func hold(_ path: String) -> Gate {
        let gate = Gate()
        gates[path] = gate
        return gate
    }

    /// Answers what is asked from now on at once; what is held already stays held.
    func holdNoMore(_ path: String) { gates[path] = nil }

    func count(_ path: String) -> Int { requests.count { $0.url?.path() == path } }

    func forms(_ path: String) -> [[String: String]] {
        requests.filter { $0.url?.path() == path }.map(Self.form)
    }

    var liveGrants: Int { grants.count }

    func expireAccess() {
        for index in grants.indices { grants[index].access = "expired-\(index)" }
    }

    func endGrants(of member: String) { grants.removeAll { $0.member == member } }

    /// What the server's page does when the person allows the app.
    func approve(_ url: URL, member id: String = "m1") throws -> URL {
        let query = Self.items(url.query(percentEncoded: true) ?? "")
        code = (query["code_challenge"]!, members.first { $0.id == id }!)
        return URL(string: "yuva://oauth/callback?code=c1&state=\(query["state"]!)&iss=\(issuer)")!
    }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        if offline { throw URLError(.notConnectedToInternet) }
        requests.append(request)
        switch request.url!.path() {
        case "/v1/version":
            return answer(request, 200, versionBody)
        case "/.well-known/oauth-authorization-server":
            return answer(request, 200, #"{"issuer":"\#(metadataIssuer ?? issuer)"}"#)
        case "/oauth/token":
            await gates["/oauth/token"]?.pass()
            return try token(request)
        case "/oauth/revoke":
            let token = Self.form(request)["token"]!
            grants.removeAll { $0.refresh == token || $0.used[token] != nil }
            return answer(request, 200, "")
        case "/v1/me" where answers["\(request.httpMethod!) /v1/me"] == nil:
            let answer = me(request)
            await gates["/v1/me"]?.pass()
            return answer
        case "/v1/me/devices" where request.httpMethod == "POST" && answers["POST /v1/me/devices"] == nil:
            guard let grant = grants.first(where: { $0.access == access(of: request) }) else { return expired(request) }
            return answer(request, 201, #"{"id":"device-\#(grant.member)","platform":"ios"}"#)
        case let path:
            guard let known = answers["\(request.httpMethod!) \(path)"] else { return answer(request, 404, "<html>") }
            guard isSignedIn(request) else { return expired(request) }
            if lostAnswers > 0 {
                lostAnswers -= 1
                throw URLError(.networkConnectionLost)
            }
            await gates[path]?.pass()
            return answer(request, known.status, known.body)
        }
    }

    func connect(_ request: URLRequest) async throws -> any Socket {
        if offline { throw URLError(.notConnectedToInternet) }
        requests.append(request)
        guard isSignedIn(request) else { throw APIError.unreadable(status: 401) }
        let socket = FakeSocket()
        sockets.append(socket)
        return socket
    }

    private func access(of request: URLRequest) -> String? {
        request.value(forHTTPHeaderField: "Authorization")?.replacing("Bearer ", with: "")
    }

    private func isSignedIn(_ request: URLRequest) -> Bool { grants.contains { $0.access == access(of: request) } }

    private func expired(_ request: URLRequest) -> (Data, HTTPURLResponse) {
        answer(request, 401, #"{"status":401,"code":"token_expired","detail":"the access token has expired; refresh it"}"#)
    }

    func sent(_ call: String) -> [URLRequest] { requests.filter { "\($0.httpMethod!) \($0.url!.path())" == call } }

    /// The bodies sent to one path, in order.
    func bodies(_ call: String) -> [[String: JSONValue]] {
        sent(call).map {
            (try? JSONDecoder().decode([String: JSONValue].self, from: $0.httpBody ?? Data())) ?? [:]
        }
    }

    private func token(_ request: URLRequest) throws -> (Data, HTTPURLResponse) {
        let form = Self.form(request)
        if appsOff {
            return answer(request, 400, #"{"error":"invalid_client","error_description":"member apps are turned off on this server"}"#)
        }
        if form["grant_type"] == "authorization_code" {
            guard form["code"] == "c1", let code, PKCE(verifier: form["code_verifier"]!).challenge == code.challenge else {
                return answer(request, 400, #"{"error":"invalid_grant"}"#)
            }
            self.code = nil
            issued += 1
            let grant = Grant(workspace: code.member.workspace, member: code.member.id, access: "at\(issued)", refresh: "rt\(issued)")
            grants.append(grant)
            return answer(request, 200, body(grant))
        }
        if refreshStatus != 200 { return answer(request, refreshStatus, "") }
        let sent = form["refresh_token"]!
        guard let index = grants.firstIndex(where: { $0.refresh == sent || $0.used[sent] == $0.refresh }) else {
            grants.removeAll { $0.used[sent] != nil }
            return answer(request, 400, #"{"error":"invalid_grant","error_description":"the refresh token is not valid"}"#)
        }
        issued += 1
        grants[index].used[grants[index].refresh] = ""
        grants[index].access = "at\(issued)"
        grants[index].refresh = "rt\(issued)"
        grants[index].used[sent] = grants[index].refresh
        if lostRefreshAnswers > 0 {
            lostRefreshAnswers -= 1
            throw URLError(.networkConnectionLost)
        }
        return answer(request, 200, body(grants[index]))
    }

    private func me(_ request: URLRequest) -> (Data, HTTPURLResponse) {
        guard isSignedIn(request) else { return expired(request) }
        if let meProblem {
            return answer(request, meProblem.status, #"{"status":\#(meProblem.status),"code":"\#(meProblem.code)","detail":"no"}"#)
        }
        let memberships = members.map {
            #"{"workspace":{"id":"\#($0.workspace)","name":"\#($0.name)"},"member_id":"\#($0.id)","role":"auditor","unread":\#($0.unread)}"#
        }
        return answer(request, 200, #"{"person":{"id":"p1","email":"ada@example.com","name":"Ada"},"memberships":[\#(memberships.joined(separator: ","))]}"#)
    }

    private func body(_ grant: Grant) -> String {
        #"{"access_token":"\#(grant.access)","token_type":"Bearer","expires_in":3600,"refresh_token":"\#(grant.refresh)","scope":"","workspace_id":"\#(grant.workspace)","member_id":"\#(grant.member)"}"#
    }

    private func answer(_ request: URLRequest, _ status: Int, _ body: String) -> (Data, HTTPURLResponse) {
        (Data(body.utf8), HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!)
    }

    static func form(_ request: URLRequest) -> [String: String] {
        items(String(decoding: request.httpBody ?? Data(), as: UTF8.self))
    }

    static func items(_ encoded: String) -> [String: String] {
        let pairs = encoded.split(separator: "&").map { $0.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false) }
        return Dictionary(uniqueKeysWithValues: pairs.map { (String($0[0]), String($0[1]).removingPercentEncoding!) })
    }
}

/// Holds back whoever comes to it until the test opens it.
actor Gate {
    private var isOpen = false
    private var waiting: [CheckedContinuation<Void, Never>] = []

    func pass() async {
        if !isOpen { await withCheckedContinuation { waiting.append($0) } }
    }

    func open() {
        isOpen = true
        waiting.forEach { $0.resume() }
        waiting = []
    }
}

/// The server's end of a live connection.
final class FakeSocket: Socket, @unchecked Sendable {
    private let frames: AsyncStream<String>
    private let feed: AsyncStream<String>.Continuation
    private let lock = NSLock()
    private var texts: [String] = []

    init() { (frames, feed) = AsyncStream.makeStream() }

    var sent: [String] { lock.withLock { texts } }

    func push(_ frame: String) { feed.yield(frame) }
    func drop() { feed.finish() }

    func receive() async throws -> String {
        for await frame in frames { return frame }
        throw URLError(.networkConnectionLost)
    }

    func send(_ text: String) async throws { lock.withLock { texts.append(text) } }

    func close(saying text: String?) {
        if let text { lock.withLock { texts.append(text) } }
        feed.finish()
    }
}

final class MemoryStore: SecretStore, @unchecked Sendable {
    private let lock = NSLock()
    private var items: [String: Data] = [:]
    private var refusals = 0
    private var deleteRefusals = 0

    /// Fails the next writes, as a Keychain in trouble does.
    func refuseWrites(_ count: Int) { lock.withLock { refusals = count } }
    func refuseDeletes(_ count: Int) { lock.withLock { deleteRefusals = count } }

    func read(_ key: String) throws -> Data? { lock.withLock { items[key] } }
    func write(_ data: Data, for key: String) throws {
        try lock.withLock {
            if refusals > 0 {
                refusals -= 1
                throw KeychainError(status: errSecNotAvailable)
            }
            items[key] = data
        }
    }
    func delete(_ key: String) throws {
        try lock.withLock {
            if deleteRefusals > 0 {
                deleteRefusals -= 1
                throw KeychainError(status: errSecNotAvailable)
            }
            items[key] = nil
        }
    }
    func keys() throws -> [String] { lock.withLock { Array(items.keys) } }
}

final class TestClock: @unchecked Sendable {
    private let lock = NSLock()
    private var time = Date(timeIntervalSince1970: 1_800_000_000)

    var now: Date { lock.withLock { time } }
    func advance(_ seconds: TimeInterval) { lock.withLock { time += seconds } }

    var session: Session.Clock { Session.Clock(now: { self.now }, pause: { _ in }) }
    /// Pauses end only when they are cancelled.
    var still: Session.Clock { Session.Clock(now: { self.now }, pause: { _ in try await Task.sleep(for: .seconds(3600)) }) }
}
