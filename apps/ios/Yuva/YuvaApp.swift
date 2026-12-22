import SwiftUI

@main
struct YuvaApp: App {
    @State private var accounts = Accounts()

    var body: some Scene {
        WindowGroup {
            RootView().environment(accounts)
        }
    }
}
