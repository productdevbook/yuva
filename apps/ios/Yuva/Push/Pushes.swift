import Foundation
import Observation
import os
import UserNotifications

/// Pushes of all workspaces: the permission, the registration with each server, and what a notification opens or sends.
@MainActor @Observable
final class Pushes {
    @MainActor struct Dependencies {
        var center = SystemNotifications.standard
        var devices = PushDevices.standard
        var defaults = UserDefaults.standard
        var environment = PushEnvironment.current
        var patience = Duration.seconds(20)
    }

    enum Registration {
        case registered, notOffered, failed, removed
        /// The server sends a phone the pushes of one member of a workspace: another account registered it after this one.
        case taken
    }

    /// What a notification is about.
    struct Route: Hashable {
        let account: Account.ID
        var conversation: Conversation.ID?
    }

    private(set) var permission: SystemNotifications.Permission?
    private(set) var registrations: [Account.ID: Registration] = [:]
    private var isExplained: Bool
    /// Where the person wants to go; the screens take it.
    var route: Route?
    /// What is on the screen now: nothing is announced about it.
    @ObservationIgnored var shown: Route?

    @ObservationIgnored private let accounts: Accounts
    @ObservationIgnored private let center: SystemNotifications
    @ObservationIgnored private let devices: PushDevices
    @ObservationIgnored private let dependencies: Dependencies
    @ObservationIgnored private var token: String?
    @ObservationIgnored private var work: Task<Void, Never>?
    @ObservationIgnored private var isOutdated = false
    @ObservationIgnored private let log = Logger(subsystem: "Yuva", category: "push")
    private static let explained = "notificationsExplained"

    init(accounts: Accounts, _ dependencies: Dependencies = Dependencies()) {
        self.accounts = accounts
        self.dependencies = dependencies
        center = dependencies.center
        devices = dependencies.devices
        isExplained = dependencies.defaults.bool(forKey: Self.explained)
        sweep()
        accounts.onSignIn = { [weak self] in self?.signInChanged($0, $1) }
        accounts.onGone = { [weak self] id in self?.removeUnsent(id) }
    }

    // MARK: Permission

    /// The app came to the front: the person may have been to Settings, and a phone removed in the panel is added anew.
    func update() async {
        permission = await center.permission()
        sweep()
        showBadge()
        askForToken()
    }

    /// Keys outlive the app's own files when it is deleted, and a sign-out that could not delete them.
    private func sweep() {
        for (id, device) in devices.all() {
            guard let account = accounts.account(device.account), account.state != .signedOut else {
                devices.remove(id)
                continue
            }
        }
    }

    /// The app says why, once, before the system asks.
    var hasToExplain: Bool { permission == .notAsked && !accounts.items.isEmpty && !isExplained }

    func explained() {
        isExplained = true
        dependencies.defaults.set(true, forKey: Self.explained)
    }

    func ask() async {
        await center.ask()
        await update()
    }

    private func askForToken() {
        if permission == .allowed, !accounts.items.isEmpty { center.register() }
    }

    // MARK: Registering

    func received(_ token: Data) {
        self.token = token.map { String(format: "%02x", $0) }.joined()
        registerAll()
    }

    func gotNoToken(_ error: any Error) {
        log.error("No push token: \(String(describing: error), privacy: .public)")
        for account in accounts.items { registrations[account.id] = .failed }
    }

    private func signInChanged(_ id: Account.ID, _ isSignedIn: Bool) {
        if isSignedIn { return token == nil ? askForToken() : registerAll() }
        let ids = Set(devices.all().filter { $0.device.account == id }.map(\.id))
        ids.forEach(devices.remove)
        registrations[id] = nil
        center.remove { _, info in
            info["account"] as? String == id || PushEnvelope(info).map { ids.contains($0.device) } == true
        }
        if accounts.items.isEmpty {
            token = nil
            center.unregister()
        } else {
            // It may have had the pushes of this phone for another member of the same workspace.
            registerAll()
        }
        showBadge()
    }

    /// The member removed this device. It is registered again when the app comes to the front.
    func removed(_ id: Account.ID) { registrations[id] = .removed }

    private func registerAll() {
        isOutdated = true
        guard work == nil else { return }
        work = Task {
            while isOutdated {
                isOutdated = false
                for account in accounts.items where account.state == .active { await register(account.id) }
            }
            work = nil
        }
    }

    private struct Registered: Decodable { let id: String }

    private func register(_ id: Account.ID) async {
        guard let token, let session = accounts.session(id) else { return }
        let change = accounts.change(of: id)
        let old = devices.all().filter { $0.device.account == id }
        // Kept as long as the sign-in, also under an id the server no longer has: a push on its way or already shown
        // still opens, and signing out takes it away.
        let key = old.first?.device.key ?? Data((0..<32).map { _ in .random(in: .min ... .max) })
        do {
            let registered: Registered = try await session.send(.registerDevice(
                token: token, key: key, app: Bundle.main.bundleIdentifier!, environment: dependencies.environment
            ))
            guard accounts.change(of: id) == change else { return }
            try devices.devices.set(PushDevice(account: id, key: key), for: registered.id)
            registrations[id] = .registered
            let account = accounts.account(id)
            for other in accounts.items where other.id != id && other.server == account?.server && other.workspaceID == account?.workspaceID {
                registrations[other.id] = .taken
            }
            showBadge()
        } catch {
            guard accounts.change(of: id) == change else { return }
            registrations[id] = (error as? APIError)?.status == 404 ? .notOffered : .failed
            if Accounts.concernsTheSignIn(error) { await accounts.handle(error, of: id) }
        }
    }

    /// The unread of all workspaces, as far as the app knows; the extension goes on from there.
    func showBadge() {
        guard permission == .allowed || accounts.items.isEmpty else { return }
        let active = accounts.items.filter { $0.state == .active }
        for id in (try? devices.badges.keys()) ?? [] where !active.contains(where: { $0.id == id }) { try? devices.badges.delete(id) }
        for account in active { devices.count(account.unread, of: account.id) }
        center.setBadge(accounts.unread)
    }

    // MARK: Notifications

    /// Whether to announce a push that came while the app is open.
    func announces(_ push: PushEnvelope?) -> Bool {
        guard let shown, let push, let (message, account) = try? devices.open(push) else { return true }
        return Route(account: account, conversation: message.conversationId) != shown
    }

    func open(_ push: PushEnvelope?, _ local: Route?) {
        if let push, let device = try? devices.devices.value(PushDevice.self, for: push.device) {
            route = Route(account: device.account, conversation: (try? devices.open(push))?.message.conversationId)
        } else if let local {
            route = local
        }
    }

    /// Sends what was written into the notification. It waits in the outbox like any other reply, so a failure loses
    /// nothing; the notification then only says so.
    func reply(_ text: String, to push: PushEnvelope) async {
        guard let (message, account) = try? devices.open(push), let conversation = message.conversationId,
              let outbox = accounts.outbox(account)
        else {
            return await center.show(unsent(text, id: UUID().uuidString, title: String(localized: "Reply Not Sent"), about: "", nil))
        }
        let reply = Reply(text: text)
        guard !reply.isEmpty else { return }
        let id = outbox.add(reply, to: conversation, recipient: message.title, undo: 0)
        guard let left = await outbox.outcome(of: id, within: dependencies.patience) else {
            // The outbox goes with the membership. Who signs out was told what that deletes.
            if accounts.account(account) == nil, accounts.removed?.id == account {
                await center.show(unsent(text, id: UUID().uuidString, title: String(localized: "Reply Not Sent"), about: "", nil))
            }
            return
        }
        let title = left.state == .waiting ? String(localized: "Reply Not Sent Yet") : String(localized: "Reply Not Sent")
        await center.show(unsent(text, id: id, title: title, about: message.title, Route(account: account, conversation: conversation)))
        // It may have been sent while the notification was on its way to the screen.
        if !outbox.items.contains(where: { $0.id == id }) { removeUnsent(id) }
    }

    private func removeUnsent(_ id: Outgoing.ID) { center.remove { shown, _ in shown == Self.unsent(id) } }

    nonisolated private static func unsent(_ id: Outgoing.ID) -> String { "unsent-\(id)" }

    private func unsent(_ text: String, id: Outgoing.ID, title: String, about: String, _ route: Route?) -> UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = title
        content.subtitle = about
        content.body = text
        content.sound = .default
        if let route { content.userInfo = ["account": route.account, "conversation": route.conversation ?? ""] }
        return UNNotificationRequest(identifier: Self.unsent(id), content: content, trigger: nil)
    }
}
