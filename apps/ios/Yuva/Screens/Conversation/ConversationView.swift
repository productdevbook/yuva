import SwiftUI

struct ConversationView: View {
    let timeline: Timeline
    /// Opens another conversation in place of this one.
    let open: (Conversation.ID) -> Void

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
                ThreadView(timeline: timeline).id(timeline.id)
            }
        }
        .navigationTitle(Text(verbatim: timeline.conversation == nil ? "" : timeline.contact.displayName))
        .navigationSubtitle(Text(verbatim: timeline.conversation?.subject ?? ""))
        .navigationBarTitleDisplayMode(.inline)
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
    @State private var position = ScrollPosition(edge: .bottom)
    @State private var isAtEnd = true

    private var workspace: Workspace { timeline.workspace }

    var body: some View {
        let context = ThreadContext(timeline: timeline)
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
                ForEach(workspace.typists(in: timeline.id), id: \.self) { typist in
                    TypingRow(name: typist.type == .contact ? timeline.contact.displayName : typist.name ?? String(localized: "A teammate"))
                        .column()
                }
            }
            .scrollTargetLayout()
        }
        .contentMargins(.vertical, 8, for: .scrollContent)
        .scrollPosition($position)
        .defaultScrollAnchor(.bottom)
        .defaultScrollAnchor(.top, for: .alignment)
        .onScrollGeometryChange(for: Bool.self) { $0.visibleRect.maxY > $0.contentSize.height - 80 } action: { isAtEnd = $1 }
        .onChange(of: timeline.newest) { if isAtEnd { withAnimation { position.scrollTo(edge: .bottom) } } }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaBar(edge: .top) {
            if let failure = timeline.failure {
                StaleNotice(failure: failure, updatedAt: timeline.updatedAt).padding(.horizontal).padding(.vertical, 6)
            }
        }
        .safeAreaBar(edge: .bottom) { ConversationStatus(timeline: timeline) }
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

private extension View {
    // On the rows and not around them: scrolling to a row aligns its leading edge with the screen's.
    func column() -> some View { frame(maxWidth: 760, alignment: .leading).padding(.horizontal).frame(maxWidth: .infinity) }
}

/// Who else is here and who answers, at the end of the thread.
private struct ConversationStatus: View {
    let timeline: Timeline

    var body: some View {
        let viewers = timeline.workspace.viewers(of: timeline.id)
        let isHandling = timeline.conversation?.ai?.state == .handling
        VStack(alignment: .leading, spacing: 8) {
            if isHandling { Label("The AI agent is answering.", systemImage: "sparkles").foregroundStyle(.tint) }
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
