import SwiftUI

struct SignaturesView: View {
    let settings: MemberSettings

    private var inboxes: [Inbox] { settings.workspace.directory.inboxes.filter(\.isWritable) }

    var body: some View {
        SettingsForm(source: settings.signatures, load: settings.loadSignatures) { signatures in
            Section {
                ForEach(inboxes) { inbox in
                    let kind = SignatureKind(signatures.first { $0.inboxId == inbox.id }?.body)
                    NavigationLink { SignatureView(settings: settings, inbox: inbox) } label: {
                        LabeledContent { Text(kind.summary) } label: { Text(verbatim: inbox.name) }
                    }
                }
                if inboxes.isEmpty { Text("No Inboxes").foregroundStyle(.secondary) }
            } footer: {
                Text("Added to the end of your e-mailed replies, per inbox. Chat replies and notes carry none.")
            }
        }
        .navigationTitle("Signature")
        .task { await settings.workspace.loadDirectory() }
    }
}

private enum SignatureKind {
    case standard, own, none

    init(_ body: String?) { self = body.map { $0.isEmpty ? .none : .own } ?? .standard }

    var summary: LocalizedStringKey {
        switch self {
        case .standard: "Default"
        case .own: "Your Own"
        case .none: "None"
        }
    }
}

private struct SignatureView: View {
    @Bindable var settings: MemberSettings
    let inbox: Inbox

    @State private var text: String
    @State private var isWriting: Bool
    @State private var isSaving = false

    init(settings: MemberSettings, inbox: Inbox) {
        self.settings = settings
        self.inbox = inbox
        let body = settings.signatures.value?.first { $0.inboxId == inbox.id }?.body
        let draft = settings.signatureDraft(in: inbox.id)
        _text = State(initialValue: draft ?? Self.start(body, inbox))
        _isWriting = State(initialValue: draft != nil || body?.isEmpty == false)
    }

    private var saved: String? { settings.signatures.value?.first { $0.inboxId == inbox.id }?.body }
    private static func start(_ body: String?, _ inbox: Inbox) -> String {
        body.flatMap { $0.isEmpty ? nil : $0 } ?? inbox.signature ?? ""
    }
    private var kind: SignatureKind { isWriting ? .own : SignatureKind(saved) }
    private var canSave: Bool {
        isWriting && !isSaving && text != saved && text.count <= MemberSettings.longestSignature && !text.allSatisfy(\.isWhitespace)
    }

    var body: some View {
        Form {
            Section {
                ChoiceRow(title: Text("Use the Inbox’s Default"), isChosen: kind == .standard) { choose(nil) }
                ChoiceRow(title: Text("Your Own"), isChosen: kind == .own) { isWriting = true }
                ChoiceRow(title: Text("No Signature"), isChosen: kind == .none) { choose("") }
            }
            if isWriting {
                Section {
                    TextField("Signature", text: $text, axis: .vertical).lineLimit(4...)
                } footer: {
                    Text(verbatim: String(localized: "Markdown. \("{{member.name}}") and \("{{member.title}}") are replaced with your name and title."))
                }
            }
        }
        .disabled(isSaving)
        .navigationTitle(Text(verbatim: inbox.name))
        .navigationBarTitleDisplayMode(.inline)
        .onDisappear(perform: leave)
        .toolbar {
            if isWriting {
                ToolbarItem(placement: .confirmationAction) { Button("Save") { save(text) }.disabled(!canSave) }
            }
        }
    }

    private func leave() {
        let isChanged = isWriting && text != Self.start(saved, inbox)
        settings.keepSignatureDraft(isChanged ? text : nil, in: inbox.id)
        if isChanged, canSave { save(text) }
    }

    private func choose(_ choice: String?) {
        guard isWriting || saved != choice else { return }
        save(choice)
    }

    private func save(_ new: String?) {
        isSaving = true
        $settings.refusal.run {
            defer { isSaving = false }
            try await settings.setSignature(new, in: inbox.id)
            isWriting = new?.isEmpty == false
        }
    }
}
