import CryptoKit
import Foundation
import UserNotifications

/// This device as one workspace knows it, and the key its pushes are encrypted with.
struct PushDevice: Codable, Sendable {
    let account: String
    let key: Data
}

/// The devices of the signed-in workspaces by the id their server gave them. The app writes them and the notification
/// extension reads them; the tokens of the workspaces stay with the app.
struct PushDevices: Sendable {
    struct Unreadable: Error {}

    let devices: any SecretStore
    /// The unread count of each workspace, also of one without pushes: the badge is one number for all.
    let badges: any SecretStore

    static let standard = {
        let group = Bundle.main.object(forInfoDictionaryKey: "PushKeychainGroup") as? String
        return PushDevices(devices: Keychain(service: "devices", group: group), badges: Keychain(service: "badges", group: group))
    }()

    func open(_ envelope: PushEnvelope) throws -> (message: PushMessage, account: String) {
        guard let device = try devices.value(PushDevice.self, for: envelope.device), let sealed = Data(base64Encoded: envelope.payload)
        else { throw Unreadable() }
        let plain = try AES.GCM.open(
            AES.GCM.SealedBox(combined: sealed), using: SymmetricKey(data: device.key), authenticating: Data(envelope.device.utf8)
        )
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return (try decoder.decode(PushMessage.self, from: plain), device.account)
    }

    /// The notification with its text, or as it came when it does not open.
    func shown(_ content: UNNotificationContent) -> UNNotificationContent {
        guard let envelope = PushEnvelope(content.userInfo), let (message, account) = try? open(envelope),
              let result = content.mutableCopy() as? UNMutableNotificationContent
        else { return content }
        result.title = message.title
        result.body = message.body
        result.threadIdentifier = message.tag ?? ""
        result.categoryIdentifier = message.takesReply ? PushMessage.replyCategory : ""
        if let badge = message.badge {
            count(badge, of: account)
            result.badge = NSNumber(value: total)
        }
        return result
    }

    func count(_ unread: Int, of account: String) { try? badges.set(unread, for: account) }

    var total: Int {
        ((try? badges.keys()) ?? []).reduce(0) { sum, account in sum + ((try? badges.value(Int.self, for: account)) ?? 0) }
    }

    func all() -> [(id: String, device: PushDevice)] {
        ((try? devices.keys()) ?? []).compactMap { id in (try? devices.value(PushDevice.self, for: id)).map { (id, $0) } }
    }

    func remove(_ id: String) {
        do {
            try devices.delete(id)
        } catch {
            // Nothing opens with it until the app deletes it.
            try? devices.set(PushDevice(account: "", key: Data()), for: id)
        }
    }
}
