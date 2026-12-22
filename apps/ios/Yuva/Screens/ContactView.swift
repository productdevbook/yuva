import SwiftUI

struct ContactView: View {
    let conversation: Conversation
    let open: (Conversation.ID) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var card: ContactCard
    @State private var isEditing = false
    @State private var note = ""
    @State private var isAdding = false
    @State private var refusal: RefusedChange?

    init(conversation: Conversation, workspace: Workspace, open: @escaping (Conversation.ID) -> Void) {
        self.conversation = conversation
        self.open = open
        _card = State(initialValue: ContactCard(conversation.contactId, workspace: workspace))
    }

    var body: some View {
        NavigationStack {
            Group {
                if let contact = card.contact {
                    details(contact)
                } else if let failure = card.failure {
                    FailureView(failure: failure) { await card.load() }
                } else {
                    ProgressView()
                }
            }
            .navigationTitle("Contact")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark", role: .close) { dismiss() } }
                if card.contact != nil { ToolbarItem(placement: .primaryAction) { Button("Edit") { isEditing = true } } }
            }
            .refusalAlert($refusal)
            .task { await card.load() }
            .sheet(isPresented: $isEditing) { if let contact = card.contact { ContactEditor(card: card, contact: contact) } }
        }
    }

    private func details(_ contact: Contact) -> some View {
        List {
            Section {
                VStack(spacing: 4) {
                    Text(verbatim: Optional(contact.person).displayName).font(.title2.weight(.semibold))
                    if contact.blocked == true { Label("Blocked", systemImage: "nosign").font(.subheadline).foregroundStyle(.red) }
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .listRowBackground(Color.clear)
            }
            if !contact.emails.isEmpty || contact.attributes?.isEmpty == false {
                Section("Details") {
                    ForEach(contact.emails, id: \.self) { value("Email", $0) }
                    ForEach((contact.attributes ?? [:]).sorted { $0.key < $1.key }, id: \.key) { value(Text(verbatim: $0.key), $0.value.shown) }
                }
            }
            Section("Notes") {
                HStack(alignment: .bottom) {
                    TextField("Note about this contact", text: $note, axis: .vertical).lineLimit(1...6).disabled(isAdding)
                    Button("Add", action: addNote).disabled(isAdding || note.allSatisfy(\.isWhitespace))
                }
                ForEach(card.notes) { note in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(note.body.linked).textSelection(.enabled)
                        Text("\(card.author(of: note)), \(note.createdAt.formatted(date: .abbreviated, time: .shortened))")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .swipeActions {
                        if card.canDelete(note) {
                            Button("Delete", systemImage: "trash", role: .destructive) { $refusal.run { try await card.delete(note) } }
                        }
                    }
                }
                if card.moreNotes != nil { Button("Show More") { $refusal.run { try await card.loadMoreNotes() } } }
            }
            Section("Conversations") {
                ForEach(card.conversations) { item in
                    Button { open(item.id) } label: { row(item) }.buttonStyle(.plain).disabled(item.id == conversation.id)
                }
                if card.moreConversations != nil { Button("Show More") { $refusal.run { try await card.loadMoreConversations() } } }
            }
        }
        .refreshable { await card.load() }
    }

    private func value(_ name: LocalizedStringKey, _ text: String) -> some View { value(Text(name), text) }

    private func value(_ name: Text, _ text: String) -> some View {
        LabeledContent { Text(verbatim: text).textSelection(.enabled) } label: { name }
    }

    private func row(_ item: Conversation) -> some View {
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: item.subject.isEmpty ? item.lastMessage?.text ?? "#\(item.number)" : item.subject).lineLimit(2)
                if item.id == conversation.id {
                    Text("This conversation").font(.caption).foregroundStyle(.secondary)
                } else if let status = item.status.name {
                    Text(verbatim: status).font(.caption).foregroundStyle(.secondary)
                }
            }
            Spacer()
            Text(item.lastActivityAt.inList).font(.footnote).foregroundStyle(.secondary)
        }
        .contentShape(.rect)
    }

    private func addNote() {
        isAdding = true
        $refusal.run {
            defer { isAdding = false }
            try await card.addNote(note.trimmingCharacters(in: .whitespacesAndNewlines))
            note = ""
        }
    }
}

private struct ContactEditor: View {
    let card: ContactCard
    let contact: Contact

    @Environment(\.dismiss) private var dismiss
    @State private var name: String
    @State private var fields: [AttributeField]
    @State private var isSaving = false
    @State private var refusal: RefusedChange?

    init(card: ContactCard, contact: Contact) {
        self.card = card
        self.contact = contact
        _name = State(initialValue: contact.name)
        _fields = State(initialValue: (contact.attributes ?? [:]).sorted { $0.key < $1.key }.map { AttributeField(key: $0.key, value: $0.value) })
    }

    private var hasChanges: Bool { name != contact.name || !AttributeField.changes(fields, from: contact.attributes ?? [:]).isEmpty }

    var body: some View {
        NavigationStack {
            Form {
                Section("Name") { TextField("Name", text: $name).textContentType(.name) }
                Section("Attributes") {
                    ForEach($fields) { $field in
                        VStack(alignment: .leading, spacing: 2) {
                            if field.original == nil {
                                TextField("Attribute", text: $field.key).textInputAutocapitalization(.never).autocorrectionDisabled()
                            } else {
                                Text(verbatim: field.key).font(.footnote).foregroundStyle(.secondary)
                            }
                            TextField("Value", text: $field.text, axis: .vertical).disabled(!field.isEditable)
                        }
                    }
                    .onDelete { fields.remove(atOffsets: $0) }
                    Button("Add Attribute", systemImage: "plus") { fields.append(AttributeField()) }
                }
            }
            .disabled(isSaving)
            .navigationTitle("Edit Contact")
            .navigationBarTitleDisplayMode(.inline)
            .interactiveDismissDisabled(hasChanges)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", role: .cancel) { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save", action: save).disabled(isSaving || !hasChanges) }
            }
            .refusalAlert($refusal)
        }
    }

    private func save() {
        isSaving = true
        $refusal.run {
            defer { isSaving = false }
            try await card.save(name: name, attributes: AttributeField.changes(fields, from: contact.attributes ?? [:]))
            dismiss()
        }
    }
}
