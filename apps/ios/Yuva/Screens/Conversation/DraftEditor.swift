import SwiftUI

/// The text of a draft the server keeps.
struct DraftEditor: View {
    let draft: Message
    let timeline: Timeline

    @Environment(\.dismiss) private var dismiss
    @State private var text: String
    @State private var isSaving = false
    @State private var refusal: RefusedChange?

    init(draft: Message, timeline: Timeline) {
        self.draft = draft
        self.timeline = timeline
        _text = State(initialValue: draft.body)
    }

    var body: some View {
        NavigationStack {
            TextEditor(text: $text)
                .disabled(isSaving)
                .padding(.horizontal, 12)
                .navigationTitle("Edit Draft")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel", role: .cancel) { dismiss() } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Save", action: save)
                            .disabled(isSaving || !timeline.isWritable || text == draft.body || text.allSatisfy(\.isWhitespace))
                    }
                }
                .refusalAlert($refusal)
        }
        .interactiveDismissDisabled(text != draft.body)
    }

    private func save() {
        isSaving = true
        $refusal.run {
            defer { isSaving = false }
            try await timeline.edit(draft, text: text)
            dismiss()
        }
    }
}
