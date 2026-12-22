import SwiftUI

@main
struct YuvaApp: App {
    @State private var accounts = Accounts()

    init() { AttachmentFiles.deleteAll() }

    var body: some Scene {
        WindowGroup {
            RootView().environment(accounts)
        }
    }
}
