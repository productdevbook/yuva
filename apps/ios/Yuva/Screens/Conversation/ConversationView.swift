import SwiftUI

struct ConversationView: View {
    let timeline: Timeline
    /// Opens another conversation in place of this one, or none.
    let open: (Conversation.ID?) -> Void

    @State private var sheet: TriageSheet?
    @State private var snoozing: Conversation?
    @State private var refusal: RefusedChange?

    var body: some View {
        Group {
            switch timeline.state {
            case .loading:
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            case .failed(let failure):
                FailureView(failure: failure) { await timeline.load() }
            case .gone(let target):
                gone(mergedInto: target)
            case .ready:
                ThreadView(timeline: timeline, refusal: $refusal).id(timeline.id)
            }
        }
        .navigationTitle(Text(verbatim: timeline.conversation == nil ? "" : timeline.contact.displayName))
        .navigationSubtitle(Text(verbatim: timeline.conversation?.subject ?? ""))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { if timeline.state == .ready, let conversation = timeline.conversation { toolbar(conversation) } }
        .onChange(of: timeline.conversation == nil) { if $1 { (sheet, snoozing) = (nil, nil) } }
        .triage(timeline.workspace, sheet: $sheet, snoozing: $snoozing, refusal: $refusal, open: open)
    }

    @ToolbarContentBuilder private func toolbar(_ conversation: Conversation) -> some ToolbarContent {
        ToolbarItemGroup(placement: .topBarTrailing) {
            if timeline.isWritable {
                let isClosed = conversation.status == .closed
                Button(isClosed ? "Reopen" : "Close", systemImage: isClosed ? "tray" : "checkmark") {
                    $refusal.run { try await timeline.change(["status": isClosed ? "open" : "closed"]) }
                }
            }
            Menu("Actions", systemImage: "ellipsis") {
                TriageMenu(conversation: conversation, workspace: timeline.workspace, sheet: $sheet, snoozing: $snoozing, refusal: $refusal) {
                    open(nil)
                }
            }
        }
    }

    private func gone(mergedInto target: Conversation.ID?) -> some View {
        ContentUnavailableView {
            Label("This Conversation Is Gone", systemImage: "bubble.left.and.exclamationmark.bubble.right")
        } description: {
            if target == nil {
                Text("It was deleted, or you no longer have access to its inbox.")
            } else {
                Text("It was merged into another conversation.")
            }
        } actions: {
            if let target {
                Button("Open the Other Conversation") { open(target) }.buttonStyle(.glassProminent).controlSize(.large)
            }
        }
    }
}

private struct ThreadView: View {
    let timeline: Timeline
    @Binding var refusal: RefusedChange?
    @State private var composer: Composer
    @State private var position = ScrollPosition(idType: String.self)
    @State private var isAtEnd = true
    @State private var isScrolling = false
    @State private var moved: ThreadEnd?
    @State private var isOpening = true

    init(timeline: Timeline, refusal: Binding<RefusedChange?>) {
        self.timeline = timeline
        _refusal = refusal
        _composer = State(initialValue: Composer(timeline: timeline))
    }

    private var workspace: Workspace { timeline.workspace }

    var body: some View {
        let context = ThreadContext(timeline: timeline, composer: timeline.isWritable ? composer : nil) { isOpening = false }
        let waiting = self.waiting
        return ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if timeline.earlier != nil { earlier.column() }
                ForEach(TimelineRow.rows(timeline.messages)) { row in
                    Group {
                        switch row {
                        case .day(let date): DayRow(date: date)
                        case .event(let message): EventRow(message: message, context: context)
                        case .message(let message, let starts, let ends):
                            MessageRow(message: message, starts: starts, ends: ends, context: context)
                        }
                    }
                    .column()
                }
                ForEach(waiting) { item in
                    OutgoingRow(item: item, outbox: workspace.outbox, isWritable: timeline.isWritable) { workspace.outbox.edit(item.id) }
                        .column()
                }
                ForEach(workspace.typists(in: timeline.id), id: \.self) { typist in
                    TypingRow(name: typist.type == .contact ? timeline.contact.displayName : typist.name ?? String(localized: "A teammate"))
                        .column()
                }
                Color.clear.frame(height: 1).id(Self.end)
            }
            .scrollTargetLayout()
        }
        .contentMargins(.vertical, 8, for: .scrollContent)
        .scrollPosition($position)
        .defaultScrollAnchor(.bottom)
        .defaultScrollAnchor(.top, for: .alignment)
        .onScrollGeometryChange(for: ThreadEnd.self, of: ThreadEnd.init) { before, now in
            if now.room != before.room || (isOpening && now.length != before.length) { moved = now }
            if now.isVisible { isAtEnd = true } else if isScrolling { isAtEnd = false }
        }
        .onScrollPhaseChange {
            isScrolling = $1 == .interacting || $1 == .decelerating
            if isScrolling { isOpening = false }
        }
        .task(id: moved) {
            // The keyboard and the composer take room from the end of what is read, and letters get their height late.
            // Scrolling while they still move ends beside it.
            guard moved != nil, isAtEnd, (try? await Task.sleep(for: .milliseconds(150))) != nil else { return }
            withAnimation { scrollToEnd() }
        }
        .onChange(of: timeline.newest) { if isAtEnd { withAnimation { scrollToEnd() } } }
        .onChange(of: waiting.last?.id) { if waiting.last != nil { withAnimation { scrollToEnd() } } }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaBar(edge: .top) {
            if let failure = timeline.failure {
                StaleNotice(failure: failure, updatedAt: timeline.updatedAt).padding(.horizontal).padding(.vertical, 6)
            }
        }
        .safeAreaBar(edge: .bottom) {
            VStack(spacing: 0) {
                ConversationStatus(timeline: timeline, refusal: $refusal)
                if timeline.isWritable { ComposerView(composer: composer) }
            }
        }
    }

    private static let end = "end"

    // To a row and not to the edge: the edge is a guess while rows above were never shown.
    private func scrollToEnd() { position.scrollTo(id: Self.end, anchor: .bottom) }

    /// What the server stored is in the thread already, whether its answer came or not.
    private var waiting: [Outgoing] {
        let items = workspace.outbox.items(of: timeline.id)
        guard !items.isEmpty else { return [] }
        let stored = Set(timeline.messages.compactMap(\.clientId))
        return items.filter { !stored.contains($0.id) }
    }

    private var earlier: some View {
        Button {
            let first = timeline.messages.first?.id
            Task {
                await timeline.loadEarlier()
                if let first { position.scrollTo(id: first, anchor: .top) }
            }
        } label: {
            ZStack {
                Text("Load Earlier Messages").opacity(timeline.isLoadingEarlier ? 0 : 1)
                if timeline.isLoadingEarlier { ProgressView() }
            }
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
        .disabled(timeline.isLoadingEarlier)
        .frame(maxWidth: .infinity)
        .padding(.bottom, 8)
    }
}

private struct ThreadEnd: Equatable {
    let room: CGFloat
    let length: CGFloat
    let isVisible: Bool

    init(_ geometry: ScrollGeometry) {
        room = geometry.containerSize.height - geometry.contentInsets.top - geometry.contentInsets.bottom
        length = geometry.contentSize.height
        isVisible = geometry.contentOffset.y + geometry.containerSize.height > geometry.contentSize.height + geometry.contentInsets.bottom - 80
    }
}

private extension View {
    // On the rows and not around them: scrolling to a row aligns its leading edge with the screen's.
    func column() -> some View { frame(maxWidth: 760, alignment: .leading).padding(.horizontal).frame(maxWidth: .infinity) }
}

/// Who else is here and who answers, at the end of the thread.
private struct ConversationStatus: View {
    let timeline: Timeline
    @Binding var refusal: RefusedChange?

    var body: some View {
        let viewers = timeline.workspace.viewers(of: timeline.id)
        let isHandling = timeline.conversation?.ai?.state == .handling
        VStack(alignment: .leading, spacing: 8) {
            if isHandling {
                HStack {
                    Label("The AI agent is answering.", systemImage: "sparkles").foregroundStyle(.tint)
                    Spacer()
                    if timeline.isWritable {
                        Button("Take Over") {
                            $refusal.run { try await timeline.change(["assignee_id": .string(timeline.workspace.account.memberID)]) }
                        }
                        .buttonStyle(StateButton())
                    }
                }
            }
            if !viewers.isEmpty {
                Label("Also here: \(viewers.formatted(.list(type: .and)))", systemImage: "eye").foregroundStyle(.secondary)
            }
        }
        .font(.footnote)
        .frame(maxWidth: 760, alignment: .leading)
        .padding(.horizontal)
        .padding(.vertical, isHandling || !viewers.isEmpty ? 8 : 0)
        .animation(.default, value: viewers)
    }
}

enum TimelineRow: Identifiable, Equatable {
    case day(Date)
    case event(Message)
    /// `starts` and `ends`: the first and the last of what one person wrote in a row.
    case message(Message, starts: Bool, ends: Bool)

    var id: String {
        switch self {
        case .day(let date): "day-\(date.timeIntervalSinceReferenceDate)"
        case .event(let message), .message(let message, _, _): message.id
        }
    }

    static func rows(_ messages: [Message], calendar: Calendar = .current) -> [TimelineRow] {
        var rows: [TimelineRow] = []
        var day: Date?
        for (index, message) in messages.enumerated() {
            let start = calendar.startOfDay(for: message.createdAt)
            if start != day { rows.append(.day(start)) }
            day = start
            if message.kind == .event {
                rows.append(.event(message))
            } else {
                let before = index > 0 ? messages[index - 1] : nil
                let after = index + 1 < messages.count ? messages[index + 1] : nil
                rows.append(.message(message, starts: !follows(before, message, calendar), ends: !follows(message, after, calendar)))
            }
        }
        return rows
    }

    private static func follows(_ first: Message?, _ second: Message?, _ calendar: Calendar) -> Bool {
        guard let first, let second, first.kind == .message, second.kind == .message, first.author == second.author,
              !first.isLetter, !second.isLetter, first.draft == second.draft
        else { return false }
        return second.createdAt.timeIntervalSince(first.createdAt) < 300
            && calendar.isDate(first.createdAt, inSameDayAs: second.createdAt)
    }
}

extension Message {
    /// Shown as sent, over the full width, instead of in a bubble.
    var isLetter: Bool { html != nil && email != nil && redactedAt == nil }
}
