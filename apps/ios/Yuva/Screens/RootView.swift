import SwiftUI

struct RootView: View {
    @Environment(Accounts.self) private var accounts
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        @Bindable var accounts = accounts
        Group {
            if accounts.items.isEmpty {
                NavigationStack { ServerView() }
            } else {
                NavigationSplitView {
                    WorkspaceList()
                } detail: {
                    if let account = accounts.account(accounts.selection) {
                        NavigationStack { WorkspaceView(account: account) }.id(account.id)
                    } else {
                        ContentUnavailableView("Choose a Workspace", systemImage: "tray.2")
                    }
                }
            }
        }
        .alert("Removed from Workspace", item: $accounts.removed) { _ in
            Button("OK") {}
        } message: { account in
            Text("You are no longer a member of \(account.workspaceName).")
        }
        .onChange(of: scenePhase, initial: true) {
            if scenePhase == .active { Task { await accounts.refreshAll() } }
        }
    }
}
