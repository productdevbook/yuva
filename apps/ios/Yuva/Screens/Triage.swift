import SwiftUI

extension Conversation.Priority {
    static let choices: [Self] = [.urgent, .high, .normal, .low]

    var title: LocalizedStringKey {
        switch self {
        case .urgent: "Urgent"
        case .high: "High"
        case .normal, .unknown: "Normal"
        case .low: "Low"
        }
    }

    var symbol: String {
        switch self {
        case .urgent: "exclamationmark.2"
        case .high: "exclamationmark"
        case .normal, .unknown: "minus"
        case .low: "arrow.down"
        }
    }
}

/// What a member can do with a conversation, in the list and in the open conversation.
enum TriageSheet: Identifiable, Equatable {
    case assign(Conversation), labels(Conversation), contact(Conversation)

    var id: String {
        switch self {
        case .assign(let conversation): "assign-\(conversation.id)"
        case .labels(let conversation): "labels-\(conversation.id)"
        case .contact(let conversation): "contact-\(conversation.id)"
        }
    }
}

struct TriageMenu: View {
    let conversation: Conversation
    let workspace: Workspace
    @Binding var sheet: TriageSheet?
    @Binding var snoozing: Conversation?
    @Binding var refusal: RefusedChange?
    /// Called after a change that puts the conversation away.
    var leave: () -> Void = {}

    private var me: Member.ID { workspace.account.memberID }
    private var isWritable: Bool { workspace.directory.inbox(conversation.inboxId)?.isWritable == true }

    var body: some View {
        Button("Contact", systemImage: "person.crop.circle") { sheet = .contact(conversation) }
        if isWritable {
            Section {
                if conversation.assigneeId != me {
                    Button(conversation.ai?.state == .handling ? "Take Over" : "Assign to Me", systemImage: "hand.raised") {
                        change(["assignee_id": .string(me)])
                    }
                }
                Button("Assign…", systemImage: "person.badge.plus") { sheet = .assign(conversation) }
                Button("Labels…", systemImage: "tag") { sheet = .labels(conversation) }
                Picker(selection: priority) {
                    ForEach(Conversation.Priority.choices, id: \.self) { Label($0.title, systemImage: $0.symbol).tag($0) }
                } label: {
                    Label("Priority", systemImage: "flag")
                }
                .pickerStyle(.menu)
            }
            Section {
                if conversation.status != .open { Button("Reopen", systemImage: "tray") { change(["status": "open"]) } }
                if conversation.status != .pending { Button("Set to Pending", systemImage: "hourglass") { change(["status": "pending"]) } }
                Button("Snooze…", systemImage: "clock") { snoozing = conversation }
                if conversation.status != .closed { Button("Close", systemImage: "checkmark.circle") { change(["status": "closed"]) } }
            }
        }
        Section {
            let isStarred = conversation.starred == true
            Button(isStarred ? "Remove Star" : "Star", systemImage: isStarred ? "star.slash" : "star") {
                $refusal.run { try await workspace.setStarred(!isStarred, conversation) }
            }
            let isUnread = conversation.unread == true
            Button(isUnread ? "Mark as Read" : "Mark as Unread", systemImage: isUnread ? "envelope.open" : "envelope.badge") {
                $refusal.run {
                    try await workspace.setUnread(!isUnread, conversation.id)
                    if !isUnread { leave() }
                }
            }
            if isWritable {
                if conversation.spam {
                    Button("Not Spam", systemImage: "checkmark.shield") { change(["spam": false]) }
                } else {
                    Button("Mark as Spam", systemImage: "xmark.shield", role: .destructive) { change(["spam": true], leaves: true) }
                }
            }
        }
    }

    private var priority: Binding<Conversation.Priority> {
        Binding { conversation.priority } set: { change(["priority": .string($0.rawValue)]) }
    }

    private func change(_ fields: [String: JSONValue], leaves: Bool = false) {
        $refusal.run {
            try await workspace.change(conversation.id, fields)
            if leaves { leave() }
        }
    }
}

extension View {
    /// The sheets and questions the triage menu and the swipes lead to.
    func triage(
        _ workspace: Workspace, sheet: Binding<TriageSheet?>, snoozing: Binding<Conversation?>, refusal: Binding<RefusedChange?>,
        open: @escaping (Conversation.ID) -> Void
    ) -> some View {
        self
            .snoozeDialog(item: snoozing, untilReply: { _ in false }) { conversation, until in
                guard let until else { return }
                refusal.run { try await workspace.change(conversation.id, ["status": "snoozed", "snooze_until": .date(until)]) }
            }
            .sheet(item: sheet) { shown in
                switch shown {
                case .assign(let conversation): AssignView(conversation: conversation, workspace: workspace, refusal: refusal)
                case .labels(let conversation): LabelsView(conversation: conversation, workspace: workspace, refusal: refusal)
                case .contact(let conversation):
                    ContactView(conversation: conversation, workspace: workspace) { id in
                        sheet.wrappedValue = nil
                        open(id)
                    }
                }
            }
            .refusalAlert(refusal)
    }
}

/// Who works on a conversation: a member, a team, both or nobody.
struct AssignView: View {
    let conversation: Conversation
    let workspace: Workspace
    @Binding var refusal: RefusedChange?

    @Environment(\.dismiss) private var dismiss
    @State private var members: [Member] = []
    @State private var failure: Failure?
    @State private var isLoading = true
    @State private var search = ""

    private var me: Member.ID { workspace.account.memberID }

    var body: some View {
        NavigationStack {
            List {
                if search.isEmpty {
                    Section {
                        row(Text("Nobody"), symbol: "person.slash", isChosen: conversation.assigneeId == nil) { ["assignee_id": nil] }
                        if members.contains(where: { $0.id == me }) {
                            row(Text("Me"), symbol: "person.fill", isChosen: conversation.assigneeId == me) { ["assignee_id": .string(me)] }
                        }
                    }
                }
                let others = members.filter { $0.id != me && matches($0.displayName) }
                if !others.isEmpty {
                    Section("Members") {
                        ForEach(others) { member in
                            row(Text(verbatim: member.displayName), symbol: "person", isChosen: conversation.assigneeId == member.id) {
                                ["assignee_id": .string(member.id)]
                            }
                        }
                    }
                }
                let teams = workspace.directory.teams.filter { $0.inboxIds.contains(conversation.inboxId) && matches($0.name) }
                if !teams.isEmpty {
                    Section("Teams") {
                        if search.isEmpty {
                            row(Text("No Team"), symbol: "person.2.slash", isChosen: conversation.teamId == nil) { ["team_id": nil] }
                        }
                        ForEach(teams) { team in
                            row(Text(verbatim: team.name), symbol: "person.2", isChosen: conversation.teamId == team.id) { ["team_id": .string(team.id)] }
                        }
                    }
                }
            }
            .overlay {
                if let failure { FailureView(failure: failure) { await load() } } else if isLoading { ProgressView() }
            }
            .searchable(text: $search, prompt: "Search Members and Teams")
            .navigationTitle("Assign")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark", role: .close) { dismiss() } }
            }
            .task { await load() }
        }
        .presentationDetents([.medium, .large])
    }

    private func matches(_ name: String) -> Bool { search.isEmpty || name.localizedStandardContains(search) }

    private func row(_ title: Text, symbol: String, isChosen: Bool, _ change: @escaping () -> [String: JSONValue]) -> some View {
        Button {
            dismiss()
            if !isChosen { $refusal.run { try await workspace.change(conversation.id, change()) } }
        } label: {
            HStack {
                Label { title } icon: { Image(systemName: symbol) }.foregroundStyle(.primary)
                Spacer()
                if isChosen { Image(systemName: "checkmark").foregroundStyle(.tint) }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isChosen ? .isSelected : [])
    }

    private func load() async {
        guard let inbox = workspace.directory.inbox(conversation.inboxId) else { return isLoading = false }
        isLoading = true
        defer { isLoading = false }
        do {
            members = try await workspace.members(of: inbox)
            failure = nil
        } catch {
            failure = Failure(error)
        }
    }
}

struct LabelsView: View {
    let conversation: Conversation
    let workspace: Workspace
    @Binding var refusal: RefusedChange?

    @Environment(\.dismiss) private var dismiss
    @State private var chosen: Set<String>
    @State private var search = ""

    init(conversation: Conversation, workspace: Workspace, refusal: Binding<RefusedChange?>) {
        self.conversation = conversation
        self.workspace = workspace
        _refusal = refusal
        _chosen = State(initialValue: Set(conversation.labels))
    }

    var body: some View {
        let labels = workspace.directory.labels.filter { search.isEmpty || $0.name.localizedStandardContains(search) }
        NavigationStack {
            List(labels) { label in
                let isChosen = chosen.contains(label.id)
                Button { if isChosen { chosen.remove(label.id) } else { chosen.insert(label.id) } } label: {
                    HStack(spacing: 12) {
                        Circle().fill(Color(hex: label.color) ?? .secondary).frame(width: 12, height: 12)
                        Text(verbatim: label.name)
                        Spacer()
                        if isChosen { Image(systemName: "checkmark").foregroundStyle(.tint) }
                    }
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isChosen ? .isSelected : [])
            }
            .overlay {
                if workspace.directory.labels.isEmpty {
                    ContentUnavailableView("No Labels", systemImage: "tag", description: Text("They are created in the panel’s settings."))
                } else if labels.isEmpty {
                    ContentUnavailableView.search(text: search)
                }
            }
            .searchable(text: $search, prompt: "Search Labels")
            .navigationTitle("Labels")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", role: .cancel) { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        dismiss()
                        guard chosen != Set(conversation.labels) else { return }
                        $refusal.run { try await workspace.change(conversation.id, ["labels": .strings(chosen.sorted())]) }
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

extension Color {
    /// A color the server writes as `#rrggbb`.
    init?(hex: String) {
        guard hex.count == 7, hex.hasPrefix("#"), let value = Int(hex.dropFirst(), radix: 16) else { return nil }
        self.init(red: Double(value >> 16) / 255, green: Double(value >> 8 & 255) / 255, blue: Double(value & 255) / 255)
    }
}
