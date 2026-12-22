import SwiftUI

@main
struct YuvaApp: App {
    @UIApplicationDelegateAdaptor private var delegate: AppDelegate

    init() { AttachmentFiles.deleteAll() }

    var body: some Scene {
        WindowGroup {
            RootView().environment(delegate.accounts).environment(delegate.pushes)
        }
    }
}
