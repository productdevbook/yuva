import SwiftUI

struct ConversationRow: View {
    let conversation: Conversation
    let directory: Directory
    let filter: ConversationList.Filter
    @Environment(\.dynamicTypeSize) private var typeSize

    private var isUnread: Bool { conversation.unread == true }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Circle()
                .fill(isUnread ? AnyShapeStyle(.tint) : AnyShapeStyle(.clear))
                .frame(width: 10, height: 10)
                .alignmentGuide(.firstTextBaseline) { $0[.bottom] }
                .accessibilityLabel(isUnread ? Text("Unread") : Text(verbatim: ""))
                .accessibilityHidden(!isUnread)
            VStack(alignment: .leading, spacing: 2) {
                heading
                if !conversation.subject.isEmpty {
                    Text(verbatim: conversation.subject).font(.subheadline).lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
                }
                preview
                if !facts.isEmpty || conversation.ai?.state == .handling { footer }
            }
        }
        .padding(.vertical, 4)
        .alignmentGuide(.listRowSeparatorLeading) { _ in 18 }
        .accessibilityElement(children: .combine)
    }

    private var heading: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 6))
        return layout {
            Text(verbatim: conversation.contact.displayName)
                .font(isUnread ? .headline : .body)
                .lineLimit(1)
            if !typeSize.isAccessibilitySize { Spacer(minLength: 4) }
            HStack(spacing: 4) {
                switch conversation.priority {
                case .urgent: Image(systemName: "exclamationmark.2").foregroundStyle(.red).accessibilityLabel("Urgent")
                case .high: Image(systemName: "exclamationmark").foregroundStyle(.orange).accessibilityLabel("High Priority")
                default: EmptyView()
                }
                if conversation.starred == true { Image(systemName: "star.fill").foregroundStyle(.yellow).accessibilityLabel("Starred") }
                if conversation.hasAttachments == true { Image(systemName: "paperclip").accessibilityLabel("Has Attachments") }
                Text(conversation.lastActivityAt.inList)
            }
            .font(.footnote.weight(.medium))
            .foregroundStyle(.secondary)
            .imageScale(.small)
        }
    }

    @ViewBuilder private var preview: some View {
        if let message = conversation.lastMessage {
            Group {
                if message.redacted == true {
                    Text("Message removed").italic()
                } else if message.authorType == .contact {
                    Text(verbatim: message.text)
                } else {
                    Text("\(Image(systemName: "arrowshape.turn.up.left.fill")) \(message.text)")
                }
            }
            .font(.subheadline)
            .foregroundStyle(.secondary)
            .lineLimit(2)
        }
    }

    private var footer: some View {
        HStack(spacing: 6) {
            if conversation.ai?.state == .handling {
                Label("AI agent answering", systemImage: "sparkles").labelIconToTitleSpacing(3).foregroundStyle(.tint)
            }
            if !facts.isEmpty { Text(verbatim: facts.joined(separator: " · ")) }
        }
        .font(.caption)
        .foregroundStyle(.secondary)
        .lineLimit(1)
        .padding(.top, 1)
    }

    /// Only what the view and the filter do not already say.
    private var facts: [String] {
        var facts: [String] = []
        if filter.inboxID == nil, directory.inboxes.count > 1, let inbox = directory.inbox(conversation.inboxId) { facts.append(inbox.name) }
        if filter.view != .mine || !filter.search.isEmpty {
            if let member = directory.member(conversation.assigneeId) { facts.append(member.displayName) }
        }
        if let team = directory.team(conversation.teamId) { facts.append(team.name) }
        if conversation.status == .snoozed, let until = conversation.snoozeUntil {
            facts.append(String(localized: "Until \(until.formatted(date: .abbreviated, time: .shortened))"))
        } else if filter.view == .all || !filter.search.isEmpty, conversation.status != .open, let status = conversation.status.name {
            facts.append(status)
        }
        return facts
    }
}

extension Optional where Wrapped == Conversation.Person {
    var displayName: String {
        guard let self else { return String(localized: "Customer") }
        return self.name.isEmpty ? self.email ?? String(localized: "Customer") : self.name
    }
}

extension Conversation.Status {
    var name: String? {
        switch self {
        case .open: String(localized: "Open")
        case .pending: String(localized: "Pending")
        case .snoozed: String(localized: "Snoozed")
        case .closed: String(localized: "Closed")
        case .unknown: nil
        }
    }
}

extension Date {
    /// The time today, the weekday within a week, else the date.
    var inList: String {
        let calendar = Calendar.current
        if calendar.isDateInToday(self) { return formatted(date: .omitted, time: .shortened) }
        if let week = calendar.date(byAdding: .day, value: -6, to: .now), self > week, self < .now {
            return formatted(.dateTime.weekday(.abbreviated))
        }
        return formatted(.dateTime.day().month(.abbreviated))
    }
}
