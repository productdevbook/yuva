import SwiftUI

struct DayRow: View {
    let date: Date

    var body: some View {
        Group {
            if Calendar.current.isDateInToday(date) {
                Text("Today")
            } else if Calendar.current.isDateInYesterday(date) {
                Text("Yesterday")
            } else {
                Text(date, format: .dateTime.weekday(.wide).day().month(.wide).year(isThisYear ? .omitted : .defaultDigits))
            }
        }
        .font(.footnote.weight(.semibold))
        .foregroundStyle(.secondary)
        .frame(maxWidth: .infinity)
        .padding(.top, 16)
        .padding(.bottom, 4)
        .accessibilityAddTraits(.isHeader)
    }

    private var isThisYear: Bool { Calendar.current.isDate(date, equalTo: .now, toGranularity: .year) }
}

struct EventRow: View {
    let message: Message
    let context: ThreadContext

    var body: some View {
        VStack(spacing: 2) {
            Text(verbatim: context.text(of: message))
            if message.event?.type == .rated, !message.body.isEmpty { Text(verbatim: "“\(message.body)”").foregroundStyle(.primary) }
        }
        .font(.footnote)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 6)
        .padding(.horizontal, 24)
        .accessibilityElement(children: .combine)
        .accessibilityValue(Text(message.createdAt, format: .dateTime.hour().minute()))
    }
}

struct TypingRow: View {
    let name: String

    var body: some View {
        Label("\(name) is typing…", systemImage: "ellipsis.bubble")
            .font(.footnote)
            .foregroundStyle(.secondary)
            .padding(.top, 8)
            .transition(.opacity)
    }
}

struct MessageRow: View {
    let message: Message
    let starts: Bool
    let ends: Bool
    let context: ThreadContext
    @State private var refusal: RefusedChange?
    @State private var isEditing = false

    private var isOurs: Bool { message.kind == .note || message.kind == .forward || message.direction == .out }

    var body: some View {
        VStack(alignment: isOurs ? .trailing : .leading, spacing: 4) {
            if starts { byline }
            if message.redactedAt != nil {
                removed
            } else if message.isLetter {
                Letter(message: message, context: context)
            } else {
                bubble
            }
            AttachmentList(attachments: listed, message: message, timeline: context.timeline, alignment: isOurs ? .trailing : .leading)
            if ends || state != nil { footer }
            if context.composer != nil { actions }
        }
        .refusalAlert($refusal)
        .sheet(isPresented: $isEditing) { DraftEditor(draft: message, timeline: context.timeline) }
        .frame(maxWidth: .infinity, alignment: isOurs ? .trailing : .leading)
        .padding(.leading, isOurs && !message.isLetter ? 48 : 0)
        .padding(.trailing, isOurs || message.isLetter ? 0 : 48)
        .padding(.top, starts ? 12 : 2)
    }

    private var byline: some View {
        HStack(spacing: 4) {
            if message.kind == .note {
                Image(systemName: "lock.fill").imageScale(.small)
                Text("Note by \(author)")
            } else if let forward = message.forward {
                Image(systemName: "arrowshape.turn.up.right.fill").imageScale(.small)
                Text("\(author) forwarded to \(forward.to.formatted(.list(type: .and)))")
            } else {
                if message.author.ai == true { Image(systemName: "sparkles").imageScale(.small) }
                Text(verbatim: author)
            }
        }
        .font(.footnote.weight(.medium))
        .foregroundStyle(.secondary)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var actions: some View {
        let isMine = message.author.memberId == context.workspace.account.memberID
        if message.delivery?.state == .failed, message.redactedAt == nil {
            Button("Try Again") { $refusal.run { try await context.timeline.retry(message) } }.buttonStyle(StateButton())
        } else if message.draft, isMine, message.kind == .message {
            HStack(spacing: 16) {
                if message.scheduledAt != nil {
                    Button("Do Not Send") { $refusal.run { try await context.timeline.unschedule(message) } }
                } else {
                    Button("Send") { $refusal.run { try await context.timeline.sendDraft(message) } }
                    if message.isEditable { Button("Edit") { isEditing = true } }
                }
            }
            .buttonStyle(StateButton())
        }
    }

    private var author: String { context.name(of: message.author, rule: message.rule?.name) }

    @ViewBuilder private var bubble: some View {
        if !message.body.isEmpty {
            Text(message.body.linked)
                .textSelection(.enabled)
                .padding(.horizontal, 14)
                .padding(.vertical, 9)
                .foregroundStyle(isFilled ? .white : .primary)
                .tint(isFilled ? .white : .accentColor)
                .background(background, in: .rect(cornerRadius: 20, style: .continuous))
                .overlay {
                    if message.draft {
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .strokeBorder(.secondary, style: StrokeStyle(lineWidth: 1, dash: [5, 4]))
                    }
                }
        }
    }

    private var isFilled: Bool { isOurs && message.kind == .message && !message.draft }

    private var background: AnyShapeStyle {
        if message.kind == .note { return AnyShapeStyle(.yellow.opacity(0.22)) }
        if message.draft { return AnyShapeStyle(.clear) }
        return isFilled ? AnyShapeStyle(.tint) : AnyShapeStyle(Color(.secondarySystemBackground))
    }

    private var removed: some View {
        let who = message.redactedBy?.memberId.flatMap { context.workspace.directory.member($0)?.displayName }
        return Label { who.map { Text("Removed by \($0)") } ?? Text("Message removed") } icon: { Image(systemName: "trash") }
            .font(.subheadline.italic())
            .foregroundStyle(.secondary)
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
            .overlay { RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(.quaternary) }
    }

    /// Pictures the letter shows in its text are not listed again.
    private var listed: [Attachment] {
        guard let html = message.html else { return message.attachments }
        return message.attachments.filter { file in !(file.inline && file.contentId.map { html.contains("cid:\($0)") } == true) }
    }

    private var footer: some View {
        VStack(alignment: isOurs ? .trailing : .leading, spacing: 2) {
            HStack(spacing: 4) {
                if message.scheduledAt == nil { Text(message.createdAt, format: .dateTime.hour().minute()) }
                if let state { Text(state).multilineTextAlignment(message.direction == .out ? .trailing : .leading) }
            }
            .foregroundStyle(.secondary)
            if let error = message.delivery?.error ?? message.sendError?.detail {
                Label { Text(verbatim: error) } icon: { Image(systemName: "exclamationmark.circle.fill") }.foregroundStyle(.red)
            }
        }
        .font(.caption)
        .accessibilityElement(children: .combine)
    }

    private var state: LocalizedStringKey? {
        if let time = message.scheduledAt { return "Scheduled for \(time.formatted(date: .abbreviated, time: .shortened))" }
        if message.draft { return "Draft, not sent" }
        switch message.delivery?.state {
        case .queued: return "Sending…"
        case .failed: return "Not Delivered"
        default: break
        }
        guard message.direction == .out, ends, let read = context.timeline.conversation?.lastReadByContactAt, read >= message.createdAt,
              context.timeline.messages.last(where: { $0.direction == .out && !$0.draft })?.id == message.id
        else { return nil }
        return "Seen"
    }
}

/// An e-mail as its sender wrote it.
private struct Letter: View {
    let message: Message
    let context: ThreadContext

    @State private var showsImages = false
    @State private var full: FullEmail?
    @State private var isLoadingFull = false
    @State private var refusal: RefusedChange?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let email = message.email {
                VStack(alignment: .leading, spacing: 2) {
                    Text("From: \(email.from)")
                    Text("To: \((email.to + (email.cc ?? [])).joined(separator: ", "))")
                }
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(2)
                .textSelection(.enabled)
                if email.unverifiedSender {
                    Label("This address is not one of the customer’s confirmed addresses.", systemImage: "exclamationmark.triangle.fill")
                        .font(.caption)
                        .foregroundStyle(.orange)
                }
            }
            MailView(html: full?.fullHtml ?? message.html ?? "", showsImages: showsImages, pictures: pictures)
            buttons
        }
        .padding(14)
        .background(Color(.secondarySystemBackground), in: .rect(cornerRadius: 20, style: .continuous))
        .refusalAlert($refusal)
    }

    @ViewBuilder private var buttons: some View {
        let hasRemote = (full?.hasRemoteImages ?? message.email?.hasRemoteImages) == true && !showsImages
        let hasQuoted = message.email?.quoted == true && full == nil
        if hasRemote || hasQuoted {
            ViewThatFits(in: .horizontal) {
                HStack { buttonRow(hasRemote, hasQuoted) }
                VStack(alignment: .leading) { buttonRow(hasRemote, hasQuoted) }
            }
            .buttonStyle(.bordered)
            .buttonBorderShape(.capsule)
            .font(.subheadline)
        }
    }

    @ViewBuilder private func buttonRow(_ hasRemote: Bool, _ hasQuoted: Bool) -> some View {
        if hasRemote {
            Button("Load Images", systemImage: "photo") {
                context.willGrow()
                showsImages = true
            }
                .accessibilityHint("Remote images can tell the sender that you opened the e-mail.")
        }
        if hasQuoted {
            Button("Show Quoted Text", systemImage: "text.quote") {
                context.willGrow()
                isLoadingFull = true
                $refusal.run {
                    defer { isLoadingFull = false }
                    full = try await context.timeline.fullEmail(of: message)
                }
            }
            .disabled(isLoadingFull)
        }
    }

    private var pictures: MailPictures {
        MailPictures(
            attachments: message.attachments.filter { $0.isPicture && $0.contentId != nil },
            load: { [workspace = context.workspace] in try await workspace.data(for: .attachment($0.id)) }
        )
    }
}

extension String {
    /// Web, mail and phone addresses in the text open when they are tapped; nothing else in it is active.
    var linked: AttributedString {
        var text = AttributedString(self)
        let types: NSTextCheckingResult.CheckingType = [.link, .phoneNumber]
        guard utf16.count < 20_000, let detector = try? NSDataDetector(types: types.rawValue) else { return text }
        for match in detector.matches(in: self, range: NSRange(startIndex..., in: self)) {
            guard let range = Range(match.range, in: self), let part = Range(range, in: text) else { continue }
            let link = match.url ?? match.phoneNumber.flatMap { number in
                URL(string: "tel:" + number.filter { $0.isNumber || $0 == "+" })
            }
            guard let link, link.opensOutside else { continue }
            text[part].link = link
            text[part].underlineStyle = .single
        }
        return text
    }
}

extension URL {
    /// Addresses a customer's text may lead to.
    var opensOutside: Bool { ["https", "http", "mailto", "tel"].contains(scheme?.lowercased() ?? "") }
}
