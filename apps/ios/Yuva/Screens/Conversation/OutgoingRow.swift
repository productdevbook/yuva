import SwiftUI

extension Outgoing {
    /// Why it waits for the member.
    var problem: Text? {
        switch state {
        case .waiting: nil
        case .refused(let detail?): Text(verbatim: detail)
        case .refused(nil): Text("The server did not accept it.")
        case .expired: Text("Not sent. Check the conversation, then send again.")
        }
    }
}

/// A reply or note the server does not have yet, at the end of the thread.
struct OutgoingRow: View {
    let item: Outgoing
    let outbox: Outbox
    let isWritable: Bool
    let edit: () -> Void

    private var isNote: Bool { item.reply.kind == .note }

    var body: some View {
        VStack(alignment: .trailing, spacing: 6) {
            if !item.reply.text.isEmpty {
                Text(verbatim: item.reply.text)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .foregroundStyle(isNote ? AnyShapeStyle(.primary) : AnyShapeStyle(.white))
                    .background(isNote ? AnyShapeStyle(.yellow.opacity(0.22)) : AnyShapeStyle(.tint), in: .rect(cornerRadius: 20, style: .continuous))
                    .opacity(item.state == .waiting ? 0.7 : 1)
            }
            let files = item.reply.files.map(\.name) + item.reply.savedFiles.map(\.filename)
            if !files.isEmpty {
                Label { Text(verbatim: files.joined(separator: ", ")).lineLimit(2) } icon: { Image(systemName: "paperclip") }
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            OutgoingState(item: item, outbox: outbox, isWritable: isWritable, edit: edit)
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(.leading, 48)
        .padding(.top, 12)
    }
}

/// How far it is, and what the member can do about it.
struct OutgoingState: View {
    let item: Outgoing
    let outbox: Outbox
    /// Whether the member may still write where it goes.
    let isWritable: Bool
    var alignment = HorizontalAlignment.trailing
    let edit: () -> Void

    var body: some View {
        if let problem = item.problem {
            VStack(alignment: alignment, spacing: 2) {
                Label { problem } icon: { Image(systemName: "exclamationmark.circle.fill") }
                    .font(.footnote)
                    .foregroundStyle(.red)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 16) { actions }
                    VStack(alignment: alignment) { actions }
                }
            }
        } else {
            HStack(spacing: 12) {
                if outbox.isInterrupted, item.id != outbox.sending {
                    Label("Waiting for a connection", systemImage: "wifi.slash")
                } else if let time = item.sendAt {
                    Text("Scheduling for \(time.formatted(date: .abbreviated, time: .shortened))…")
                } else {
                    Text("Sending…")
                }
                if isWritable, outbox.canTakeBack(item) {
                    Button(outbox.isInterrupted ? "Edit" : "Undo", action: edit).buttonStyle(StateButton())
                }
            }
            .font(.footnote)
            .foregroundStyle(.secondary)
        }
    }

    @ViewBuilder private var actions: some View {
        if isWritable { Button("Send Again") { outbox.sendAgain(item.id) }.buttonStyle(StateButton()) }
        if isWritable, outbox.canTakeBack(item) { Button("Edit", action: edit).buttonStyle(StateButton()) }
        Button("Delete", role: .destructive) { outbox.delete(item.id) }.buttonStyle(StateButton())
    }
}

struct StateButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.footnote.weight(.semibold))
            .foregroundStyle(configuration.role == .destructive ? AnyShapeStyle(.red) : AnyShapeStyle(.tint))
            .frame(minHeight: 44)
            .contentShape(.rect)
            .opacity(configuration.isPressed ? 0.5 : 1)
    }
}
