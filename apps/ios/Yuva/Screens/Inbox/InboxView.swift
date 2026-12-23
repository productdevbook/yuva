import SwiftUI

struct InboxView: View {
    let workspace: Workspace
    @Binding var conversation: Conversation.ID?
    @Binding var column: NavigationSplitViewColumn

    @Environment(Accounts.self) private var accounts
    @State private var list: ConversationList
    @State private var filter = ConversationList.Filter()
    @State private var search = ""
    @State private var sheet: Sheet?
    @State private var refusal: RefusedChange?
    @State private var triage: TriageSheet?
    @State private var snoozing: Conversation?

    private enum Sheet: String, Identifiable {
        case activity, account, outbox
        var id: Self { self }
    }

    init(workspace: Workspace, conversation: Binding<Conversation.ID?>, column: Binding<NavigationSplitViewColumn>) {
        self.workspace = workspace
        _conversation = conversation
        _column = column
        _list = State(initialValue: ConversationList(workspace: workspace))
    }

    var body: some View {
        List(selection: $conversation) {
            Section {
                if let failure = list.failure, !list.items.isEmpty {
                    StaleNotice(failure: failure, updatedAt: list.updatedAt).listRowSeparator(.hidden)
                }
                if !workspace.outbox.stopped.isEmpty || workspace.outbox.isInterrupted {
                    OutboxNotice(outbox: workspace.outbox) { sheet = .outbox }.listRowSeparator(.hidden)
                }
                ForEach(list.items) { item in
                    ConversationRow(conversation: item, directory: workspace.directory, filter: filter)
                        .tag(item.id)
                        .listRowSeparator(item.id == list.items.first?.id ? .hidden : .automatic, edges: .top)
                        .swipeActions(edge: .leading) { readButton(item) }
                        .swipeActions(edge: .trailing) { swipes(item) }
                        .contextMenu {
                            TriageMenu(conversation: item, workspace: workspace, sheet: $triage, snoozing: $snoozing, refusal: $refusal)
                        }
                }
                if list.nextCursor != nil {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .listRowSeparator(.hidden)
                        .id(list.items.count)
                        .task { await list.loadMore() }
                }
            } header: {
                // In a bar over the list, this scroll view can get the inset of the navigation bar too, which moves the views out of sight.
                if search.isEmpty {
                    ViewBar(view: $filter.view, counts: workspace.counts).listRowInsets(EdgeInsets())
                }
            }
            .listSectionMargins(.top, 0)
        }
        .listStyle(.plain)
        .overlay { placeholder }
        .navigationTitle(Text(verbatim: accounts.account(workspace.account.id)?.workspaceName ?? workspace.account.workspaceName))
        .navigationSubtitle(subtitle)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { toolbar }
        .searchable(text: $search, prompt: "Search Conversations")
        .refreshable { await list.load() }
        .triage(workspace, sheet: $triage, snoozing: $snoozing, refusal: $refusal) { show($0) }
        .sheet(item: $sheet) { sheet in
            switch sheet {
            case .activity:
                NavigationStack { ActivityView(workspace: workspace) { show($0) } }
            case .outbox:
                NavigationStack { OutboxView(workspace: workspace) { show($0) } }
            case .account:
                if let account = accounts.account(workspace.account.id) { SettingsView(account: account, workspace: workspace) }
            }
        }
        .onChange(of: conversation) { if conversation != nil { sheet = nil } }
        .task { await list.follow() }
        .task(id: filter) { await list.show(filter) }
        .task(id: search) {
            if !search.isEmpty { try? await Task.sleep(for: .milliseconds(350)) }
            if !Task.isCancelled { filter.search = search.trimmingCharacters(in: .whitespacesAndNewlines) }
        }
        .task { await workspace.loadDirectory() }
        .task { await workspace.loadUnreadActivity() }
    }

    private var subtitle: Text {
        if workspace.connection == .interrupted { return Text("Connecting…") }
        return workspace.directory.inbox(filter.inboxID).map { Text(verbatim: $0.name) } ?? Text("All Inboxes")
    }

    @ViewBuilder private var placeholder: some View {
        if list.items.isEmpty {
            if let failure = list.failure {
                FailureView(failure: failure) { await list.load() }
            } else if list.isLoading || list.filter != filter {
                ProgressView()
            } else if !filter.search.isEmpty {
                ContentUnavailableView.search(text: filter.search)
            } else {
                ContentUnavailableView {
                    Label(filter.view.emptyTitle, systemImage: filter.view.symbol)
                } description: {
                    if filter.inboxID != nil { Text("Only one inbox is shown.") }
                } actions: {
                    if filter.inboxID != nil { Button("Show All Inboxes") { filter.inboxID = nil } }
                }
            }
        }
    }

    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .topBarTrailing) {
            Menu {
                Picker("Inbox", selection: $filter.inboxID) {
                    Text("All Inboxes").tag(String?.none)
                    ForEach(workspace.directory.inboxes.filter(\.isReadable)) { inbox in
                        Text(verbatim: inbox.name).tag(Optional(inbox.id))
                    }
                }
            } label: {
                Label("Filter by Inbox", systemImage: "line.3.horizontal.decrease")
                    .symbolVariant(filter.inboxID == nil ? .none : .fill)
            }
            Button { sheet = .activity } label: {
                Label("Activity", systemImage: "bell")
            }
            .badge(workspace.unreadActivity)
            .accessibilityValue(workspace.unreadActivity > 0 ? Text("\(workspace.unreadActivity) unread") : Text(verbatim: ""))
            Button("Account", systemImage: "person.crop.circle") { sheet = .account }
        }
    }

    private func show(_ id: Conversation.ID) {
        sheet = nil
        conversation = id
        column = .detail
    }

    @ViewBuilder private func swipes(_ item: Conversation) -> some View {
        if workspace.directory.inbox(item.inboxId)?.isWritable == true {
            if item.status == .closed {
                Button("Reopen", systemImage: "tray") { change(item, "open") }.tint(.green)
            } else {
                Button("Close", systemImage: "checkmark") { change(item, "closed") }.tint(.green)
            }
            Button("Snooze", systemImage: "clock") { snoozing = item }.tint(.indigo)
            Button("Assign", systemImage: "person.badge.plus") { triage = .assign(item) }.tint(.orange)
        }
    }

    private func change(_ item: Conversation, _ status: JSONValue) {
        $refusal.run { try await workspace.change(item.id, ["status": status]) }
    }

    private func readButton(_ item: Conversation) -> some View {
        let unread = item.unread == true
        return Button(unread ? "Mark as Read" : "Mark as Unread", systemImage: unread ? "envelope.open" : "envelope.badge") {
            $refusal.run { try await workspace.setUnread(!unread, item.id) }
        }
        .tint(.blue)
    }
}

/// Says that something the member wrote has not left the device.
private struct OutboxNotice: View {
    let outbox: Outbox
    let action: () -> Void

    var body: some View {
        let stopped = outbox.stopped.count
        Button(action: action) {
            HStack {
                if stopped > 0 {
                    Label("\(stopped) not sent", systemImage: "exclamationmark.circle.fill").foregroundStyle(.red)
                } else {
                    Label("\(outbox.items.count) waiting for a connection", systemImage: "tray.and.arrow.up").foregroundStyle(.secondary)
                }
                Spacer()
                Image(systemName: "chevron.forward").imageScale(.small).foregroundStyle(.tertiary)
            }
            .font(.subheadline.weight(.medium))
            .frame(minHeight: 32)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}

/// The views of the inbox, one tap apart.
private struct ViewBar: View {
    @Binding var view: ConversationList.View
    let counts: ConversationCounts?

    var body: some View {
        ScrollViewReader { scroll in
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ForEach(ConversationList.View.allCases) { item in
                        let isSelected = item == view
                        Button { view = item } label: {
                            HStack(spacing: 6) {
                                Text(item.title)
                                if let count = count(item), count > 0 {
                                    Text(count, format: .number).foregroundStyle(isSelected ? .white.opacity(0.85) : .secondary)
                                }
                            }
                            .font(.subheadline.weight(isSelected ? .semibold : .medium))
                            .foregroundStyle(isSelected ? .white : .primary)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 36)
                        }
                        .buttonStyle(.plain)
                        .glassEffect(isSelected ? .regular.tint(.accentColor).interactive() : .regular.interactive(), in: .capsule)
                        .contentShape(.capsule.inset(by: -4))
                        .accessibilityAddTraits(isSelected ? .isSelected : [])
                        .id(item)
                    }
                }
                .padding(.horizontal)
                .padding(.vertical, 6)
            }
            .scrollIndicators(.hidden)
            .onChange(of: view) { withAnimation { scroll.scrollTo(view, anchor: .center) } }
        }
    }

    private func count(_ item: ConversationList.View) -> Int? {
        switch item {
        case .mine: counts?.mine
        case .unassigned: counts?.unassigned
        default: nil
        }
    }
}

extension ConversationList.View {
    var title: LocalizedStringKey {
        switch self {
        case .mine: "Mine"
        case .unassigned: "Unassigned"
        case .all: "All"
        case .starred: "Starred"
        case .snoozed: "Snoozed"
        case .closed: "Closed"
        }
    }

    var emptyTitle: LocalizedStringKey {
        switch self {
        case .mine: "Nothing Waits for You"
        case .unassigned: "Everything Is Assigned"
        case .all: "No Open Conversations"
        case .starred: "No Starred Conversations"
        case .snoozed: "No Snoozed Conversations"
        case .closed: "No Closed Conversations"
        }
    }

    var symbol: String {
        switch self {
        case .mine: "checkmark.circle"
        case .unassigned: "person.crop.circle.badge.checkmark"
        case .all: "tray"
        case .starred: "star"
        case .snoozed: "clock"
        case .closed: "archivebox"
        }
    }
}
