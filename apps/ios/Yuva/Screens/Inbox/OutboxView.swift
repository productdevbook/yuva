import SwiftUI

/// Everything of this workspace that was not sent, also when its conversation is gone.
struct OutboxView: View {
    let workspace: Workspace
    let open: (Conversation.ID) -> Void
    @Environment(\.dismiss) private var dismiss

    private var outbox: Outbox { workspace.outbox }

    var body: some View {
        List(outbox.items) { item in
            VStack(alignment: .leading, spacing: 6) {
                Label {
                    Text(verbatim: item.recipient)
                } icon: {
                    Image(systemName: item.reply.kind == .note ? "lock.fill" : "arrowshape.turn.up.left.fill").foregroundStyle(.secondary)
                }
                .font(.headline)
                if !item.reply.text.isEmpty { Text(verbatim: item.reply.text).lineLimit(6).textSelection(.enabled) }
                OutgoingState(item: item, outbox: outbox, isWritable: workspace.canWrite(item), alignment: .leading) {
                    outbox.edit(item.id)
                    open(item.conversationID)
                }
                Button("Open Conversation") { open(item.conversationID) }.buttonStyle(StateButton())
            }
            .padding(.vertical, 4)
        }
        .listStyle(.plain)
        .overlay { if outbox.items.isEmpty { ContentUnavailableView("Everything Is Sent", systemImage: "checkmark.circle") } }
        .navigationTitle("Not Sent Yet")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark", role: .close) { dismiss() } }
        }
    }
}
