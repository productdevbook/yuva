import Foundation
import Testing
@testable import YuvaKit

private final class FakeUpdates: @unchecked Sendable {
    private let lock = NSLock()
    private var calls = 0
    private var failing = false
    private var elapsed: Duration = .zero
    private let start = ContinuousClock.now

    var count: Int { lock.withLock { calls } }
    func fail(_ value: Bool) { lock.withLock { failing = value } }
    func advance(_ duration: Duration) { lock.withLock { elapsed += duration } }
    func now() -> ContinuousClock.Instant { lock.withLock { start + elapsed } }

    func fetch() throws -> YuvaAppUpdate? {
        try lock.withLock {
            calls += 1
            if failing { throw URLError(.timedOut) }
            return YuvaAppUpdate(prompt: true, ios: store(latest: "2.\(calls)"))
        }
    }
}

private func store(
    latest: String = "2.4.0", minimum: String? = nil, os: String? = nil,
    url: String = "https://apps.apple.com/us/app/acme/id1"
) -> YuvaStoreVersion {
    YuvaStoreVersion(latestVersion: latest, minimumVersion: minimum, minimumOsVersion: os, storeUrl: url)
}

private enum Kind { case none, available, required }

private func kind(
    _ store: YuvaStoreVersion?, installed: String? = "2.3.9", prompt: Bool = true, os: String? = "18.1.0",
    dismissed: String? = nil
) -> Kind {
    switch YuvaUpdateState.of(
        YuvaAppUpdate(prompt: prompt, ios: store), installed: installed, os: os, dismissed: dismissed)
    {
    case .none: .none
    case .available: .available
    case .required: .required
    }
}

@Suite struct UpdateTests {
    @Test func versionsCompareNumberByNumber() throws {
        func version(_ text: String) throws -> AppVersion { try #require(AppVersion(text)) }

        #expect(try version("1.9") < version("1.10"))
        #expect(try version("1.2") == version("1.2.0"))
        #expect(try version("1.2") < version("1.2.0.1"))
        #expect(try version("2") > version("1.99.99"))
        #expect(try version("0") == version("0.0.0"))
    }

    @Test(arguments: ["", "1.", ".1", "1..2", "v1.2", "1.2-beta", "1.2 (3)", "-1", "+1", "١.٢", "99999999999999999999"])
    func anythingButNumbersIsUnreadable(_ text: String) {
        #expect(AppVersion(text) == nil)
    }

    @Test func offersANewerVersion() {
        #expect(kind(store()) == .available)
        #expect(kind(store(), installed: "2.4") == .none)
        #expect(kind(store(), installed: "2.5.0") == .none)
        #expect(kind(store(), prompt: false) == .none)
        #expect(kind(nil) == .none)
        #expect(YuvaUpdateState.of(nil, installed: "1.0", os: "18.0", dismissed: nil) == .none)
    }

    @Test func aVersionBelowTheMinimumIsRequiredWhateverElseIsSet() {
        let blocked = store(minimum: "2.4.0", os: "99.0")
        #expect(kind(blocked, prompt: false, dismissed: "2.4.0") == .required)
        #expect(kind(blocked, installed: "2.4.0") == .none)
        #expect(kind(store(minimum: "2.0"), installed: "2.0.0") == .available)
    }

    @Test func aDismissedVersionStaysQuietUntilANewerOne() {
        #expect(kind(store(), dismissed: "2.4") == .none)
        #expect(kind(store(), dismissed: "2.3.0") == .available)
        #expect(kind(store(latest: "2.4.1"), dismissed: "2.4.0") == .available)
    }

    @Test func aDeviceThatCannotRunTheLatestVersionIsNotAsked() {
        #expect(kind(store(os: "18.1")) == .available)
        #expect(kind(store(os: "18.2")) == .none)
        #expect(kind(store(os: "soon")) == .none)
        #expect(kind(store(os: "18.0"), os: nil) == .none)
    }

    @Test func unreadableVersionsNeverPrompt() {
        #expect(kind(store(minimum: "9.0"), installed: nil) == .none)
        #expect(kind(store(minimum: "9.0"), installed: "dev") == .none)
        #expect(kind(store(latest: "next")) == .none)
        #expect(kind(store(minimum: "next")) == .available)
    }

    @Test(arguments: [
        "http://apps.apple.com/app/id1", "https://apps.apple.com.evil.example/app/id1", "https://evil.example/id1",
        "itms-apps://apps.apple.com/app/id1", "",
    ])
    func onlyAppStoreLinksAreOpened(_ url: String) {
        #expect(AppStoreLink.url(url) == nil)
        #expect(kind(store(minimum: "9.0", url: url)) == .none)
    }

    @Test func theMessageReplacesTheTextUnlessItIsBlank() {
        func message(_ text: String?) -> String? {
            let state = YuvaUpdateState.of(
                YuvaAppUpdate(prompt: true, message: text, ios: store()), installed: "1.0", os: "18.0", dismissed: nil)
            guard case .available(let update) = state else { return "not available" }
            return update.message
        }
        #expect(message("Better maps") == "Better maps")
        #expect(message(" \n") == nil)
        #expect(message(nil) == nil)
    }

    @Test func anInboxDecodesWhateverTheUpdateLooksLike() throws {
        func decode(_ update: String) throws -> YuvaInbox {
            try YuvaJSON.decoder.decode(
                YuvaInbox.self,
                from: Data(
                    """
                    {"id":"i1","name":"Acme","branding":{},"default_locale":"en","timezone":"UTC","mode":"live",\
                    "open_now":true\(update)}
                    """.utf8))
        }
        let full = try decode(
            #","app_update":{"prompt":true,"message":"Hi","ios":{"latest_version":"2.4.0","minimum_version":"2.0.0","#
                + #""minimum_os_version":"17.0","store_url":"https://apps.apple.com/app/id1"},"android":{"latest_version":"9"}}"#)
        #expect(full.appUpdate?.prompt == true)
        #expect(full.appUpdate?.message == "Hi")
        #expect(full.appUpdate?.ios == store(minimum: "2.0.0", os: "17.0", url: "https://apps.apple.com/app/id1"))
        #expect(try decode("").appUpdate == nil)
        #expect(try decode(#","app_update":{"prompt":true}"#).appUpdate?.ios == nil)
        #expect(try decode(#","app_update":{"prompt":"yes","ios":[]}"#).appUpdate == YuvaAppUpdate(prompt: false))
        #expect(try decode(#","app_update":"soon""#).appUpdate == YuvaAppUpdate(prompt: false))
    }

    @Test @MainActor func aDismissalSurvivesARestart() {
        let defaults = UserDefaults(suiteName: "yuva.test.\(UUID().uuidString)")!
        UpdateDismissals(defaults: defaults, key: "u").dismiss("2.4.0")

        #expect(UpdateDismissals(defaults: defaults, key: "u").version == "2.4.0")
    }

    @Test @MainActor func checksAtMostOnceAnHour() async {
        let server = FakeUpdates()
        let updates = YuvaUpdates(installed: "1.0", now: { server.now() }, fetch: { try server.fetch() })

        async let first: Void = updates.check()
        async let second: Void = updates.check()
        _ = await (first, second)
        #expect(server.count == 1)

        server.advance(.seconds(3599))
        await updates.check()
        #expect(server.count == 1)

        server.advance(.seconds(1))
        await updates.check()
        #expect(server.count == 2)
        #expect(updates.settings?.ios?.latestVersion == "2.2")
    }

    @Test @MainActor func aFailedCheckShowsNothingAndKeepsAnEarlierAnswer() async {
        let server = FakeUpdates()
        server.fail(true)
        let updates = YuvaUpdates(installed: "1.0", now: { server.now() }, fetch: { try server.fetch() })

        await updates.check()
        #expect(updates.state == .none)
        #expect(updates.settings == nil)

        server.fail(false)
        server.advance(.seconds(3600))
        await updates.check()
        server.fail(true)
        server.advance(.seconds(3600))
        await updates.check()
        #expect(server.count == 3)
        #expect(updates.settings?.ios?.latestVersion == "2.2")
    }

    @Test @MainActor func theCheckNeedsNoSessionAndCreatesNone() async {
        let server = FakeServer()
        server.inboxExtra =
            #","app_update":{"prompt":true,"ios":{"latest_version":"2.4.0","store_url":"https://apps.apple.com/app/id1"}}"#
        let store = MemoryStore()
        let client = makeClient(server, store: store, identity: { throw URLError(.userAuthenticationRequired) })

        await client.updates.check()

        #expect(server.requests.map(\.method) == ["GET"])
        #expect(server.requests.map(\.path) == ["/client/v1/channels/pk"])
        #expect(server.requests.first?.bearer == nil)
        #expect(server.requests.first?.language == Locale.preferredLanguages.first)
        #expect(client.updates.settings?.ios?.latestVersion == "2.4.0")
        #expect(await client.session == nil)
        #expect(store.load().token == nil)
    }

    @Test @MainActor func anInboxUpdateBringsTheNewAnswer() async throws {
        let client = makeClient(FakeServer(), store: MemoryStore())
        let frame = """
            {"type":"inbox.updated","data":{"id":"i1","name":"Acme","branding":{},"default_locale":"en",\
            "timezone":"UTC","mode":"live","open_now":true,"app_update":{"prompt":false,\
            "ios":{"latest_version":"3.0","store_url":"https://apps.apple.com/app/id1"}}}}
            """

        _ = await client.handle(Data(frame.utf8))

        #expect(await until { client.updates.settings?.prompt == false })
        #expect(client.updates.settings?.ios?.latestVersion == "3.0")
    }

    @Test func theSocketHandshakeCarriesTheTokenAndTheLanguage() async throws {
        let client = makeClient(FakeServer(), store: MemoryStore())
        let request = await client.realtimeRequest(token: "t1")
        let components = try #require(request.url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) })

        #expect(request.value(forHTTPHeaderField: "Sec-WebSocket-Protocol") == "yuva, yuva.token.t1")
        #expect(request.value(forHTTPHeaderField: "Accept-Language") == Locale.preferredLanguages.first)
        #expect(components.scheme == "wss")
        #expect(components.path == "/client/v1/realtime")
        #expect(components.queryItems == [URLQueryItem(name: "locale", value: Locale.preferredLanguages.first)])
    }

    @Test func aLanguageTheServerWouldRefuseIsLeftOutOfTheSocket() {
        for tag in ["tr", "en-US", "zh-Hans-CN", "en-US-u-hc-h12"] { #expect(YuvaClient.realtimeLocale(tag) == tag) }
        for tag in [nil, "", "en_US", "english", "en-US@calendar=x", "en-" + String(repeating: "abcdefgh-", count: 4) + "ab"] {
            #expect(YuvaClient.realtimeLocale(tag) == nil)
        }
    }

    @Test func theGreetingIsReadInTheAppsLanguage() async throws {
        let server = FakeServer()
        server.greetings = { $0 == Locale.preferredLanguages.first ? "Hi there" : nil }
        let session = try await makeClient(server, store: MemoryStore()).start()
        #expect(session.inbox.branding.greeting == "Hi there")
        #expect(server.requests.allSatisfy { $0.language == Locale.preferredLanguages.first })
    }

    private func offer(_ version: String) -> YuvaUpdateState { .available(update(version)) }

    private func update(_ version: String) -> YuvaUpdate {
        YuvaUpdate(latestVersion: version, message: nil, storeURL: URL(string: "https://apps.apple.com/app/id1")!)
    }

    @MainActor private func dismissals() -> UpdateDismissals {
        UpdateDismissals(defaults: UserDefaults(suiteName: "yuva.test.\(UUID().uuidString)")!, key: "u")
    }

    @Test @MainActor func theButtonsActOnTheVersionShownNow() {
        let dismissals = dismissals()
        let first = YuvaUpdates(installed: "1.0", dismissals: dismissals, fetch: { nil })
        let second = YuvaUpdates(installed: "1.0", dismissals: dismissals, fetch: { nil })
        var opened: [String] = []
        let prompt = ShownPrompt(updates: first, state: offer("2.4"))
        prompt.show(offer("2.5"), of: second)

        prompt.open { opened.append($0.latestVersion) }
        #expect(opened == ["2.5"])
        #expect(dismissals.prompt(offer("2.5")) == .none)

        prompt.show(offer("2.6"), of: second)
        prompt.later()
        #expect(dismissals.version == "2.6")
        #expect(dismissals.prompt(offer("2.6")) == .none)
        #expect(dismissals.prompt(offer("2.7")) == offer("2.7"))
    }

    @Test @MainActor func aRequiredPromptOpensTheStoreEveryTimeAndHasNoLater() {
        let dismissals = dismissals()
        let updates = YuvaUpdates(installed: "1.0", dismissals: dismissals, fetch: { nil })
        var opened = 0
        updates.onUpdate = { _ in opened += 1 }
        let prompt = ShownPrompt(updates: updates, state: .required(update("2.4")))

        prompt.later()
        prompt.open(with: nil)
        prompt.open(with: nil)

        #expect(opened == 2)
        #expect(dismissals.version == nil)
        #expect(dismissals.openedVersion == nil)
    }

    @Test func aPromptWithNothingPresentedIsTakenDown() {
        let required = YuvaUpdateState.required(update("2.4"))
        #expect(UpdatePromptPlan.keeps(offer("2.4"), presenting: true, wanted: offer("2.5")))
        #expect(!UpdatePromptPlan.keeps(offer("2.4"), presenting: false, wanted: offer("2.5")))
        #expect(!UpdatePromptPlan.keeps(offer("2.4"), presenting: true, wanted: nil))
        #expect(!UpdatePromptPlan.keeps(offer("2.4"), presenting: true, wanted: required))
        #expect(UpdatePromptPlan.keeps(required, presenting: false, wanted: required))
        #expect(!UpdatePromptPlan.keeps(required, presenting: false, wanted: YuvaUpdateState.none))
    }

    @Test func theRootLineCountsUnderACoverAndAScreenOnlyInAWindow() {
        func wanted(_ kind: AnchorKind, now: String?, last: String?) -> [Int] {
            let scene = kind.scene(now: now, last: last)
            return UpdatePromptPlan.wanted(
                [PromptAnchor(scene: scene, active: true, state: .required(update("2.4")))], offering: [])
        }
        #expect(wanted(.root, now: "a", last: "a") == [0])
        #expect(wanted(.root, now: nil, last: "a") == [0])
        #expect(wanted(.root, now: nil, last: nil) == [])
        #expect(AnchorKind.root.scene(now: "b", last: "a") == "b")
        #expect(wanted(.screen, now: "a", last: "a") == [0])
        #expect(wanted(.screen, now: nil, last: "a") == [])
    }

    @Test func onlyAnchorsInAWindowAskForAPrompt() {
        func anchor(_ scene: String?, _ state: YuvaUpdateState, active: Bool = true) -> PromptAnchor<String> {
            PromptAnchor(scene: scene, active: active, state: state)
        }
        let required = YuvaUpdateState.required(update("2.4"))

        #expect(UpdatePromptPlan.wanted([anchor(nil, required), anchor(nil, offer("2.4"))], offering: []) == [])
        #expect(UpdatePromptPlan.wanted([anchor(nil, required), anchor("a", offer("2.4"))], offering: []) == [1])
        #expect(UpdatePromptPlan.wanted([anchor("a", .none), anchor("a", offer("2.4"))], offering: []) == [1])
        #expect(UpdatePromptPlan.wanted([anchor("a", offer("2.4")), anchor("a", offer("2.4"))], offering: []) == [0])
        #expect(UpdatePromptPlan.wanted([anchor("a", offer("2.4")), anchor("a", required)], offering: []) == [1])
        #expect(UpdatePromptPlan.wanted([anchor("a", required), anchor("b", required)], offering: []) == [0, 1])
        let scenes = [anchor("a", offer("2.4"), active: false), anchor("b", offer("2.4"))]
        #expect(UpdatePromptPlan.wanted(scenes, offering: []) == [1])
        #expect(UpdatePromptPlan.wanted(scenes, offering: ["a"]) == [0])
    }
}
