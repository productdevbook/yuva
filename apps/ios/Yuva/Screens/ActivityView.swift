import SwiftUI

struct ActivityView: View {
    let open: (Conversation.ID) -> Void

    @State private var activity: Activity
    @State private var shown = Activity.Shown()
    @State private var refusal: RefusedChange?
    @State private var snoozing: FeedItem?
    @Environment(\.dismiss) private var dismiss

    init(workspace: Workspace, open: @escaping (Conversation.ID) -> Void) {
        self.open = open
        _activity = State(initialValue: Activity(workspace: workspace))
    }

    var body: some View {
        List {
            if let failure = activity.failure, !activity.isEmpty {
                StaleNotice(failure: failure, updatedAt: activity.updatedAt).listRowSeparator(.hidden)
            }
            switch shown.tab {
            case .feed: ForEach(activity.items) { feedRow($0) }
            case .mentions: ForEach(activity.mentions) { mentionRow($0) }
            }
            if activity.nextCursor != nil, !activity.isEmpty {
                ProgressView()
                    .frame(maxWidth: .infinity)
                    .listRowSeparator(.hidden)
                    .id(activity.items.count + activity.mentions.count)
                    .task { await activity.loadMore() }
            }
        }
        .listStyle(.plain)
        .overlay { placeholder }
        .safeAreaBar(edge: .top) {
            Picker("Activity", selection: $shown.tab) {
                Text("For You").tag(Activity.Tab.feed)
                Text("Mentions").tag(Activity.Tab.mentions)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal)
            .padding(.bottom, 8)
        }
        .navigationTitle("Activity")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark", role: .close) { dismiss() } }
            ToolbarItem(placement: .primaryAction) { menu }
        }
        .refreshable { await activity.load() }
        .refusalAlert($refusal)
        .snoozeDialog(item: $snoozing, untilReply: \.canWaitForReply) { item, until in
            $refusal.run { try await activity.snooze(item, until: until) }
        }
        .task { await activity.follow() }
        .task(id: shown) { await activity.show(shown) }
    }

    private var menu: some View {
        Menu("More", systemImage: "ellipsis") {
            Button("Mark All as Read", systemImage: "envelope.open") { $refusal.run { try await activity.markAllRead() } }
                .disabled(!activity.hasUnread)
            if shown.tab == .feed {
                Picker("Show", selection: $shown.state) {
                    Label("New", systemImage: "tray").tag(FeedItem.State.inbox)
                    Label("Snoozed", systemImage: "clock").tag(FeedItem.State.snoozed)
                    Label("Done", systemImage: "checkmark").tag(FeedItem.State.done)
                }
            }
        }
    }

    @ViewBuilder private var placeholder: some View {
        if activity.isEmpty {
            if let failure = activity.failure {
                FailureView(failure: failure) { await activity.load() }
            } else if activity.isLoading || activity.shown != shown {
                ProgressView()
            } else if shown.tab == .mentions {
                ContentUnavailableView("No Mentions", systemImage: "at", description: Text("Notes that mention you appear here."))
            } else {
                switch shown.state {
                case .snoozed: ContentUnavailableView("Nothing Snoozed", systemImage: "clock")
                case .done: ContentUnavailableView("Nothing Done Yet", systemImage: "checkmark")
                default:
                    ContentUnavailableView(
                        "All Caught Up", systemImage: "checkmark.circle", description: Text("What concerns you appears here.")
                    )
                }
            }
        }
    }

    // MARK: Rows

    private func feedRow(_ item: FeedItem) -> some View {
        Button {
            $refusal.run { try await activity.markRead(item) }
            if let conversation = item.conversation { open(conversation.id) }
        } label: {
            ActivityRow(
                symbol: item.event.symbol, title: item.title, about: item.about, text: item.text,
                time: item.returnedAt ?? item.createdAt, isUnread: !item.read
            )
        }
        .swipeActions {
            if item.state == .done {
                Button("Move Back", systemImage: "tray") { $refusal.run { try await activity.setDone(item, false) } }.tint(.blue)
            } else {
                Button("Done", systemImage: "checkmark") { $refusal.run { try await activity.setDone(item, true) } }.tint(.green)
                Button("Snooze", systemImage: "clock") { snoozing = item }.tint(.indigo)
            }
        }
        .swipeActions(edge: .leading) {
            if !item.read {
                Button("Mark as Read", systemImage: "envelope.open") { $refusal.run { try await activity.markRead(item) } }.tint(.blue)
            }
        }
    }

    private func mentionRow(_ mention: Mention) -> some View {
        Button {
            $refusal.run { try await activity.markSeen(mention) }
            open(mention.conversation.id)
        } label: {
            ActivityRow(
                symbol: "at", title: String(localized: "You were mentioned"), about: mention.conversation.title, text: mention.note.text,
                time: mention.note.createdAt, isUnread: !mention.seen
            )
        }
        .swipeActions(edge: .leading) {
            if !mention.seen {
                Button("Mark as Read", systemImage: "envelope.open") { $refusal.run { try await activity.markSeen(mention) } }.tint(.blue)
            }
        }
    }
}

private struct ActivityRow: View {
    let symbol: String
    let title: String
    let about: String
    let text: String?
    let time: Date
    let isUnread: Bool
    @ScaledMetric private var iconWidth: CGFloat = 28

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Image(systemName: symbol)
                .foregroundStyle(isUnread ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
                .frame(width: iconWidth)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline) { heading; Spacer(minLength: 8); when }
                    VStack(alignment: .leading) { heading; when }
                }
                if !about.isEmpty { Text(verbatim: about).font(.subheadline).lineLimit(2) }
                if let text, !text.isEmpty { Text(verbatim: text).font(.subheadline).foregroundStyle(.secondary).lineLimit(3) }
            }
        }
        .foregroundStyle(.primary)
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
        .accessibilityValue(isUnread ? Text("Unread") : Text(verbatim: ""))
    }

    private var heading: some View { Text(verbatim: title).font(isUnread ? .headline : .body) }
    private var when: some View { Text(time.inList).font(.footnote).foregroundStyle(.secondary) }
}

extension ConversationSummary {
    var title: String { subject.isEmpty ? Optional(contact).displayName : subject }
}

extension FeedItem {
    var canWaitForReply: Bool { conversation != nil }
    var about: String { conversation?.title ?? broadcast?.name ?? discussion?.title ?? "" }

    var title: String {
        let who = actor ?? String(localized: "Someone")
        return switch event {
        case .assignedToMe: actor == nil ? String(localized: "Assigned to you") : String(localized: "\(who) assigned this to you")
        case .assignedToMyTeam: String(localized: "Assigned to your team")
        case .mentioned: String(localized: "\(who) mentioned you")
        case .forwardAnswer: String(localized: "\(who) answered a forward")
        case .slaBreached: String(localized: "A reply is overdue")
        case .scheduledSendFailed: String(localized: "A scheduled message was not sent")
        case .mailForwarded: String(localized: "An e-mail was forwarded to you")
        case .broadcastApprovalRequested: String(localized: "\(who) asks you to approve a broadcast")
        case .broadcastChangesRequested: String(localized: "\(who) asks for changes to your broadcast")
        case .broadcastApproved: String(localized: "\(who) approved your broadcast")
        case .discussionPost: String(localized: "New post in a discussion")
        case .snoozeReturned: String(localized: "Back from snooze")
        case .followedActivity: String(localized: "New in a conversation you follow")
        case .replyFailed: String(localized: "Your reply was not delivered")
        case .ratedBad: String(localized: "A customer was not satisfied")
        case .unknown: String(localized: "Something happened")
        }
    }
}

extension FeedItem.Event {
    var symbol: String {
        switch self {
        case .assignedToMe: "person.crop.circle.badge.plus"
        case .assignedToMyTeam: "person.2"
        case .mentioned: "at"
        case .forwardAnswer, .mailForwarded: "arrowshape.turn.up.right"
        case .slaBreached: "clock.badge.exclamationmark"
        case .scheduledSendFailed, .replyFailed: "exclamationmark.bubble"
        case .broadcastApprovalRequested, .broadcastChangesRequested, .broadcastApproved: "megaphone"
        case .discussionPost: "text.bubble"
        case .snoozeReturned: "clock.arrow.circlepath"
        case .followedActivity: "bell"
        case .ratedBad: "hand.thumbsdown"
        case .unknown: "circle"
        }
    }
}
