import Foundation
#if os(iOS)
import UIKit
#endif

public struct YuvaStoreVersion: Codable, Sendable, Hashable {
    public let latestVersion: String
    public let minimumVersion: String?
    public let minimumOsVersion: String?
    public let storeUrl: String?
}

public struct YuvaAppUpdate: Codable, Sendable, Hashable {
    public let prompt: Bool
    public let message: String?
    public let ios: YuvaStoreVersion?

    init(prompt: Bool, message: String? = nil, ios: YuvaStoreVersion? = nil) {
        self.prompt = prompt
        self.message = message
        self.ios = ios
    }

    public init(from decoder: any Decoder) throws {
        let container = try? decoder.container(keyedBy: CodingKeys.self)
        prompt = (try? container?.decode(Bool.self, forKey: .prompt)) ?? false
        message = try? container?.decode(String.self, forKey: .message)
        ios = try? container?.decode(YuvaStoreVersion.self, forKey: .ios)
    }

    enum CodingKeys: String, CodingKey { case prompt, message, ios }
}

public struct YuvaUpdate: Sendable, Hashable {
    public let latestVersion: String
    public let message: String?
    public let storeURL: URL
}

public enum YuvaUpdateState: Sendable, Hashable {
    case none
    case available(YuvaUpdate)
    case required(YuvaUpdate)

    var isRequired: Bool {
        if case .required = self { return true }
        return false
    }

    static func of(_ settings: YuvaAppUpdate?, installed: String?, os: String?, dismissed: String?) -> YuvaUpdateState {
        guard let settings, let store = settings.ios, let storeURL = AppStoreLink.url(store.storeUrl),
              let installed = AppVersion(installed)
        else { return .none }
        let message = settings.message?.trimmingCharacters(in: .whitespacesAndNewlines)
        let update = YuvaUpdate(
            latestVersion: store.latestVersion, message: message?.isEmpty == false ? message : nil, storeURL: storeURL)
        if let minimum = AppVersion(store.minimumVersion), installed < minimum { return .required(update) }
        guard settings.prompt, let latest = AppVersion(store.latestVersion), installed < latest else { return .none }
        if let needed = store.minimumOsVersion {
            guard let needed = AppVersion(needed), let os = AppVersion(os), os >= needed else { return .none }
        }
        if let dismissed = AppVersion(dismissed), latest <= dismissed { return .none }
        return .available(update)
    }
}

struct AppVersion: Comparable {
    private let parts: [Int]

    init?(_ text: String?) {
        guard let text else { return nil }
        var parts: [Int] = []
        for piece in text.split(separator: ".", omittingEmptySubsequences: false) {
            guard piece.allSatisfy({ $0.isASCII && $0.isNumber }), let number = Int(piece) else { return nil }
            parts.append(number)
        }
        while parts.last == 0 { parts.removeLast() }
        self.parts = parts
    }

    static func < (lhs: Self, rhs: Self) -> Bool { lhs.parts.lexicographicallyPrecedes(rhs.parts) }
}

enum AppStoreLink {
    static func url(_ text: String?) -> URL? {
        guard let text, let url = URL(string: text), url.scheme?.lowercased() == "https",
              let host = url.host()?.lowercased(), ["apps.apple.com", "itunes.apple.com"].contains(host)
        else { return nil }
        return url
    }
}

@MainActor
@Observable
final class UpdateDismissals {
    static let shared = UpdateDismissals()

    private let defaults: UserDefaults
    private let key: String
    private(set) var version: String?
    var openedVersion: String?

    init(defaults: UserDefaults = .standard, key: String = "yuva.update.dismissed") {
        self.defaults = defaults
        self.key = key
        version = defaults.string(forKey: key)
    }

    func dismiss(_ version: String) {
        self.version = version
        defaults.set(version, forKey: key)
    }

    func prompt(_ state: YuvaUpdateState) -> YuvaUpdateState {
        guard case .available(let update) = state, [version, openedVersion].contains(update.latestVersion) else {
            return state
        }
        return .none
    }
}

@MainActor
@Observable
public final class YuvaUpdates {
    private static let interval: Duration = .seconds(3600)

    private(set) var settings: YuvaAppUpdate?
    @ObservationIgnored public var onUpdate: (@MainActor (YuvaUpdate) -> Void)?
    @ObservationIgnored private var revision = 0
    @ObservationIgnored private var checkedAt: ContinuousClock.Instant?
    @ObservationIgnored private var running: Task<Void, Never>?
    private let installed: String?
    private let ownDismissals: UpdateDismissals?
    private let now: @Sendable () -> ContinuousClock.Instant
    private let fetch: @Sendable () async throws -> YuvaAppUpdate?

    nonisolated init(
        installed: String? = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
        dismissals: UpdateDismissals? = nil, now: @escaping @Sendable () -> ContinuousClock.Instant = { ContinuousClock.now },
        fetch: @escaping @Sendable () async throws -> YuvaAppUpdate?
    ) {
        self.installed = installed
        ownDismissals = dismissals
        self.now = now
        self.fetch = fetch
    }

    public var state: YuvaUpdateState {
        #if os(iOS)
        YuvaUpdateState.of(settings, installed: installed, os: Self.osVersion, dismissed: dismissals.version)
        #else
        .none
        #endif
    }

    public func check() async {
        if let running { return await running.value }
        let time = now()
        if let checkedAt, time - checkedAt < Self.interval { return }
        checkedAt = time
        let before = revision
        let task = Task {
            do {
                let fetched = try await fetch()
                if revision == before { apply(fetched) }
            } catch {}
            running = nil
        }
        running = task
        await task.value
    }

    public func dismiss() {
        guard case .available(let update) = state else { return }
        dismiss(update)
    }

    public func openStore() {
        #if os(iOS)
        guard let url = AppStoreLink.url(settings?.ios?.storeUrl) else { return }
        UIApplication.shared.open(url)
        #endif
    }

    var dismissals: UpdateDismissals { ownDismissals ?? .shared }

    var prompt: YuvaUpdateState { dismissals.prompt(state) }

    func dismiss(_ update: YuvaUpdate) {
        dismissals.dismiss(update.latestVersion)
        changed()
    }

    func opened(_ update: YuvaUpdate) {
        dismissals.openedVersion = update.latestVersion
        changed()
    }

    func apply(_ settings: YuvaAppUpdate?) {
        revision += 1
        self.settings = settings
        changed()
    }

    private func changed() {
        #if os(iOS)
        UpdatePresenter.shared.setNeedsRefresh()
        #endif
    }

    private static var osVersion: String {
        let version = ProcessInfo.processInfo.operatingSystemVersion
        return "\(version.majorVersion).\(version.minorVersion).\(version.patchVersion)"
    }
}
