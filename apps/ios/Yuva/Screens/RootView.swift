import SwiftUI

struct RootView: View {
    @Environment(Accounts.self) private var accounts
    @Environment(\.scenePhase) private var scenePhase
    @State private var workspace: Workspace?
    @State private var conversation: Conversation.ID?
    @State private var timeline: Timeline?
    @State private var column = NavigationSplitViewColumn.content

    var body: some View {
        @Bindable var accounts = accounts
        Group {
            if accounts.items.isEmpty {
                NavigationStack { ServerView() }
            } else {
                NavigationSplitView(preferredCompactColumn: $column) {
                    WorkspaceList()
                } content: {
                    if let workspace {
                        InboxView(workspace: workspace, conversation: $conversation, column: $column).id(workspace.account.id)
                    } else if let account = accounts.account(accounts.selection), account.state != .active {
                        BlockedWorkspace(account: account).id(account.id)
                    } else {
                        ContentUnavailableView("Choose a Workspace", systemImage: "tray.2")
                    }
                } detail: {
                    if let timeline {
                        ConversationView(timeline: timeline) { conversation = $0 }
                    } else {
                        ContentUnavailableView("No Conversation Selected", systemImage: "bubble.left.and.bubble.right")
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
            workspace?.isOnScreen = scenePhase == .active
            if scenePhase == .background { accounts.saveDrafts() }
            if scenePhase == .active {
                accounts.sendWaiting()
                Task { await accounts.refreshAll() }
                Task { await timeline?.markRead() }
            }
        }
        .onChange(of: open, initial: true) {
            conversation = nil
            workspace = open.flatMap { accounts.workspace($0) }
        }
        .onChange(of: conversation) {
            timeline = conversation.flatMap { id in workspace.map { Timeline(id, known: $0.known[id], workspace: $0) } }
        }
        .task(id: timeline.map(ObjectIdentifier.init)) { await timeline?.run() }
        .task(id: Live(workspace: workspace?.account.id, isOn: scenePhase != .background)) {
            if scenePhase != .background { await workspace?.stayLive() }
        }
    }

    private struct Live: Equatable {
        let workspace: Account.ID?
        let isOn: Bool
    }

    private var open: Account.ID? {
        accounts.account(accounts.selection).flatMap { $0.state == .active ? $0.id : nil }
    }
}
