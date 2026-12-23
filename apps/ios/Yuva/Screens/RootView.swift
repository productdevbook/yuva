import SwiftUI

struct RootView: View {
    @Environment(Accounts.self) private var accounts
    @Environment(Pushes.self) private var pushes
    @Environment(\.scenePhase) private var scenePhase
    @State private var workspace: Workspace?
    @State private var conversation: Conversation.ID?
    @State private var timeline: Timeline?
    @State private var column = NavigationSplitViewColumn.content
    @State private var isExplainingPushes = false

    var body: some View {
        @Bindable var accounts = accounts
        Group {
            if accounts.items.isEmpty {
                NavigationStack { ServerView() }
            } else {
                NavigationSplitView(preferredCompactColumn: $column) {
                    WorkspaceList(selection: selection)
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
        .sheet(isPresented: $isExplainingPushes) { NotificationReason() }
        .task(id: pushes.hasToExplain) {
            guard pushes.hasToExplain else { return }
            // Nothing else can be presented while the browser of the sign-in is still closing.
            try? await Task.sleep(for: .seconds(1))
            if !Task.isCancelled { isExplainingPushes = true }
        }
        .onChange(of: scenePhase, initial: true) {
            workspace?.isOnScreen = scenePhase == .active
            if scenePhase == .background { accounts.saveDrafts() }
            if scenePhase == .active {
                accounts.sendWaiting()
                Task { await accounts.refreshAll() }
                Task { await pushes.update() }
                Task { await timeline?.markRead() }
            }
        }
        .onChange(of: open, initial: true) { openSelected() }
        .onChange(of: pushes.route, initial: true) { follow() }
        .onChange(of: accounts.unread) { pushes.showBadge() }
        .onChange(of: conversation) {
            timeline = conversation.flatMap { id in workspace.map { Timeline(id, known: $0.known[id], workspace: $0) } }
            pushes.shown = conversation.flatMap { id in workspace.map { Pushes.Route(account: $0.account.id, conversation: id) } }
        }
        .task(id: timeline.map(ObjectIdentifier.init)) { await timeline?.run() }
        .task(id: Live(workspace: workspace?.account.id, isOn: scenePhase != .background)) {
            if scenePhase != .background { await workspace?.stayLive() }
        }
    }

    /// Opens a tapped workspace at once: the column is pushed right away, and an inbox that comes into it an update later
    /// has no search field.
    private var selection: Binding<Account.ID?> {
        Binding { accounts.selection } set: {
            accounts.selection = $0
            openSelected()
        }
    }

    private func openSelected() {
        guard workspace?.account.id != open else { return }
        conversation = nil
        workspace = open.flatMap { accounts.workspace($0) }
        follow()
    }

    /// Goes where a notification leads, once its workspace is the one on the screen.
    private func follow() {
        guard let route = pushes.route else { return }
        if let account = accounts.account(route.account), account.state == .active {
            if accounts.selection != account.id { return accounts.selection = account.id }
            guard let workspace, workspace.account.id == account.id else { return }
            if let id = route.conversation {
                conversation = id
                column = .detail
            }
        } else if accounts.account(route.account) != nil {
            accounts.selection = route.account
        }
        pushes.route = nil
    }

    private struct Live: Equatable {
        let workspace: Account.ID?
        let isOn: Bool
    }

    private var open: Account.ID? {
        accounts.account(accounts.selection).flatMap { $0.state == .active ? $0.id : nil }
    }
}
