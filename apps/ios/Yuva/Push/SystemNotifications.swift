import UIKit
import UserNotifications

/// What the system does for pushes.
struct SystemNotifications {
    enum Permission { case notAsked, denied, allowed }

    var permission: @MainActor () async -> Permission
    var ask: @MainActor () async -> Void
    /// Its answer, the token, comes to the app delegate.
    var register: @MainActor () -> Void
    var unregister: @MainActor () -> Void
    var show: @MainActor (UNNotificationRequest) async -> Void
    /// Takes away what is still shown, by its id and what it carries.
    var remove: @MainActor (@escaping @Sendable (String, [AnyHashable: Any]) -> Bool) -> Void
    var setBadge: @MainActor (Int) -> Void
}

extension SystemNotifications {
    private static var center: UNUserNotificationCenter { .current() }

    @MainActor static let standard = SystemNotifications(
        permission: {
            switch await center.notificationSettings().authorizationStatus {
            case .notDetermined: .notAsked
            case .denied: .denied
            default: .allowed
            }
        },
        ask: { _ = try? await center.requestAuthorization(options: [.alert, .badge, .sound]) },
        register: { UIApplication.shared.registerForRemoteNotifications() },
        unregister: { UIApplication.shared.unregisterForRemoteNotifications() },
        show: { try? await center.add($0) },
        remove: { matches in
            Task {
                let ids = await center.deliveredNotifications().map(\.request)
                    .filter { matches($0.identifier, $0.content.userInfo) }.map(\.identifier)
                center.removeDeliveredNotifications(withIdentifiers: ids)
            }
        },
        setBadge: { count in Task { try? await center.setBadgeCount(count) } }
    )
}
