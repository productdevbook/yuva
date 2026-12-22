import UIKit
@preconcurrency import UserNotifications

/// Owns what a notification needs when the system starts the app without a screen.
final class AppDelegate: NSObject, UIApplicationDelegate, @preconcurrency UNUserNotificationCenterDelegate {
    let accounts: Accounts
    let pushes: Pushes

    override init() {
        accounts = Accounts()
        pushes = Pushes(accounts: accounts)
    }

    func application(
        _ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        // It writes to a customer, so a locked phone asks who is there.
        let reply = UNTextInputNotificationAction(
            identifier: PushMessage.replyCategory, title: String(localized: "Reply"), options: .authenticationRequired,
            textInputButtonTitle: String(localized: "Send"), textInputPlaceholder: String(localized: "Reply")
        )
        center.setNotificationCategories([
            UNNotificationCategory(identifier: PushMessage.replyCategory, actions: [reply], intentIdentifiers: []),
        ])
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        pushes.received(deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error) {
        pushes.gotNoToken(error)
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        done(pushes.announces(PushEnvelope(notification.request.content.userInfo)) ? [.banner, .list, .sound, .badge] : [])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
        withCompletionHandler done: @escaping () -> Void
    ) {
        let info = response.notification.request.content.userInfo
        let push = PushEnvelope(info)
        if let response = response as? UNTextInputNotificationResponse, let push {
            // The system wants it called on the main thread, where this task stays.
            nonisolated(unsafe) let done = done
            Task { [text = response.userText] in
                await pushes.reply(text, to: push)
                done()
            }
            return
        }
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier {
            let local = (info["account"] as? String).map { Pushes.Route(account: $0, conversation: info["conversation"] as? String) }
            pushes.open(push, local)
        }
        done()
    }
}
