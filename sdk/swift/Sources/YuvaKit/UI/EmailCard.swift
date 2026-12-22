import SwiftUI

enum EmailCardState: Equatable {
    case ask, sent, limited, undeliverable, confirmed, saved, editing
}

@MainActor
@Observable
final class EmailCapture {
    var draft = ""
    private(set) var editing = false
    private(set) var sending = false
    private(set) var resent = false
    private(set) var error: String?
    private(set) var contact: YuvaContact?
    private let client: YuvaClient
    private var refused = false
    private var saved = false
    private var now = Date()
    private var expiry: Task<Void, Never>?
    private var resentClear: Task<Void, Never>?

    init(client: YuvaClient) {
        self.client = client
    }

    var address: String { contact?.emailConfirmation?.email ?? contact?.typedEmail ?? "" }

    var canSave: Bool { !sending && !typed.isEmpty }

    private var typed: String { draft.trimmingCharacters(in: .whitespacesAndNewlines) }

    func state(started: Bool, inbox: YuvaInbox?) -> EmailCardState? {
        guard started, !refused, let inbox, inbox.askEmailOffline, let contact, !contact.identified else { return nil }
        let confirmation = contact.emailConfirmation
        if confirmation?.state == .confirmed { return .confirmed }
        guard contact.email == nil else { return nil }
        if editing { return .editing }
        switch confirmation?.state {
        case .undeliverable:
            return .undeliverable
        case .limited:
            return .limited
        case .sent:
            if confirmation?.expiresAt.map({ $0 > now }) ?? true { return .sent }
        default:
            if saved, contact.typedEmail != nil { return .saved }
        }
        let available = inbox.openNow && inbox.mode == .live && inbox.presence?.available == true
        return available ? nil : .ask
    }

    func update(_ contact: YuvaContact) {
        if let known = self.contact, known.id != contact.id {
            editing = false
            saved = false
            refused = false
            draft = ""
        }
        if contact.emailConfirmation != nil { saved = false }
        if contact.emailConfirmation != self.contact?.emailConfirmation { error = nil }
        let previous = address
        self.contact = contact
        if draft.isEmpty || draft == previous { draft = address }
        now = Date()
        expiry?.cancel()
        guard let confirmation = contact.emailConfirmation, confirmation.state == .sent,
              let expiresAt = confirmation.expiresAt, expiresAt > now
        else { return }
        expiry = Task { [weak self] in
            try? await Task.sleep(for: .seconds(expiresAt.timeIntervalSinceNow + 0.1))
            if !Task.isCancelled { self?.now = Date() }
        }
    }

    func edit() {
        draft = address
        error = nil
        editing = true
    }

    func cancel() {
        draft = address
        error = nil
        editing = false
    }

    func save() async {
        guard canSave else { return }
        await submit(typed)
    }

    func resend() async {
        guard !sending, !address.isEmpty else { return }
        guard await submit(address), contact?.emailConfirmation?.state == .sent else { return }
        resent = true
        resentClear = Task { [weak self] in
            try? await Task.sleep(for: .seconds(4))
            if !Task.isCancelled { self?.resent = false }
        }
    }

    @discardableResult
    private func submit(_ email: String) async -> Bool {
        sending = true
        error = nil
        resentClear?.cancel()
        resent = false
        defer { sending = false }
        do {
            let contact = try await client.setContactEmail(email)
            editing = false
            draft = ""
            update(contact)
            saved = contact.emailConfirmation == nil
            return true
        } catch let failure as YuvaError {
            switch failure.status {
            case 400: error = L.t("email.invalid")
            case 403: refused = true
            case 429: error = L.t("email.tooMany")
            default: error = L.t("email.failed")
            }
        } catch {
            self.error = error is URLError ? L.message(for: error) : L.t("email.failed")
        }
        return false
    }
}

struct EmailCard: View {
    @Bindable var email: EmailCapture
    let state: EmailCardState
    @FocusState private var focused: Bool
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            switch state {
            case .ask:
                header("envelope.fill", L.t("email.ask"))
                form
            case .editing:
                form
                Button(L.t("email.cancel")) { email.cancel() }
                    .buttonStyle(.bordered)
                    .disabled(email.sending)
                    .accessibilityIdentifier("yuva.email.cancel")
            case .undeliverable:
                header(
                    "exclamationmark.triangle.fill", L.f("email.undeliverableTitle", email.address),
                    detail: Text(L.t("email.undeliverable")), tint: .orange)
                form
            case .sent:
                header("envelope.fill", L.t("email.sentTitle"), detail: Text(sentTo))
                actions
            case .limited:
                header("envelope.fill", L.t("email.limited"))
                actions
            case .confirmed:
                note(L.f("email.confirmed", email.address))
            case .saved:
                note(L.f("email.saved", email.address))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 16).fill(.quaternary.opacity(0.5)))
        .padding(.horizontal)
        .padding(.top, 8)
    }

    private var sentTo: AttributedString {
        var text = AttributedString(L.f("email.sent", email.address))
        if let range = text.range(of: email.address) { text[range].inlinePresentationIntent = .stronglyEmphasized }
        return text
    }

    private func header(_ symbol: String, _ title: String, detail: Text? = nil, tint: Color = .accentColor) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Image(systemName: symbol).foregroundStyle(tint).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.callout.weight(.medium))
                    .accessibilityIdentifier("yuva.email.title")
                if let detail { detail.font(.subheadline).foregroundStyle(.secondary) }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func note(_ text: String) -> some View {
        Label(text, systemImage: "checkmark.circle.fill")
            .font(.footnote).foregroundStyle(.secondary)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityIdentifier("yuva.email.note")
    }

    @ViewBuilder
    private var failure: some View {
        if let error = email.error {
            Text(error).font(.caption).foregroundStyle(.red)
                .accessibilityIdentifier("yuva.email.error")
        }
    }

    private var form: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
        return VStack(alignment: .leading, spacing: 6) {
            layout {
                TextField(L.t("email.label"), text: $email.draft, prompt: Text(L.t("email.placeholder")))
                    .textContentType(.emailAddress)
                    #if os(iOS)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    #endif
                    .autocorrectionDisabled()
                    .textFieldStyle(.plain)
                    .focused($focused)
                    .submitLabel(.done)
                    .onSubmit { Task { await email.save() } }
                    .padding(.horizontal, 12).padding(.vertical, 8)
                    .background(RoundedRectangle(cornerRadius: 12).fill(.background))
                    .accessibilityIdentifier("yuva.email.field")
                Button(L.t("email.save")) { Task { await email.save() } }
                    .buttonStyle(.borderedProminent)
                    .disabled(!email.canSave)
                    .accessibilityIdentifier("yuva.email.save")
            }
            failure
        }
        .onAppear { if state == .editing { focused = true } }
    }

    private var actions: some View {
        VStack(alignment: .leading, spacing: 6) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { actionButtons }
                VStack(alignment: .leading, spacing: 8) { actionButtons }
            }
            if email.resent {
                Text(L.t("email.resent")).font(.caption).foregroundStyle(.secondary)
                    .accessibilityIdentifier("yuva.email.resent")
            }
            failure
        }
    }

    @ViewBuilder
    private var actionButtons: some View {
        Button(L.t("email.change")) { email.edit() }
            .buttonStyle(.bordered)
            .disabled(email.sending)
            .accessibilityIdentifier("yuva.email.change")
        Button(L.t("email.resend")) { Task { await email.resend() } }
            .buttonStyle(.bordered)
            .disabled(email.sending)
            .accessibilityIdentifier("yuva.email.resend")
    }
}
