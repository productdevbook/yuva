import SwiftUI

/// What the member sets for themselves, who is signed in, and signing out.
struct SettingsView: View {
    let account: Account

    @Environment(Pushes.self) private var pushes
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var settings: MemberSettings
    @State private var signingOut: Account?

    init(account: Account, workspace: Workspace) {
        self.account = account
        _settings = State(initialValue: MemberSettings(workspace: workspace))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    NavigationLink { ProfileView(settings: settings) } label: { profile }
                } footer: {
                    if let failure = settings.person.failure { StaleNotice(failure: failure, updatedAt: account.updatedAt) }
                }
                Section {
                    link("Your Status", "circle.dotted.circle", value: status) { StatusView(settings: settings) }
                    link("Notifications", "bell", value: notifications) { NotificationSettingsView(settings: settings, account: account) }
                    link("Signature", "pencil.line") { SignaturesView(settings: settings) }
                    link("Language", "globe", value: settings.person.value?.locale.map(Self.name)) { LanguageView(settings: settings) }
                    link("Devices and Apps", "iphone") { DevicesView(settings: settings, account: account) }
                }
                CacheSection(settings: settings)
                Section("Workspace") {
                    LabeledContent("Name", value: account.workspaceName)
                    LabeledContent("Server", value: account.server.name)
                    if let role { LabeledContent("Role") { Text(role) } }
                }
                Section {
                    Button("Sign Out", role: .destructive) { signingOut = account }
                }
                Section {
                    Link(destination: settings.accountPage) { BrowserLabel(title: "Delete Account") }
                } footer: {
                    Text("You delete your account on your server’s page in the browser.")
                }
            }
            .refreshable { await settings.loadPerson() }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark", role: .close) { dismiss() } }
            }
            .signOutDialog($signingOut)
        }
        .refusalAlert($settings.refusal)
        .task { await settings.loadPerson() }
        .task(id: settings.person.saved?.avatarUrl) { await settings.loadPicture() }
    }

    private var profile: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
        return layout {
            PersonPhoto(name: name, picture: settings.picture, size: 52)
            VStack(alignment: .leading, spacing: 2) {
                if !name.isEmpty { Text(verbatim: name).font(.headline) }
                Text(verbatim: account.email).font(.subheadline).foregroundStyle(.secondary)
            }
        }
    }

    private var name: String { settings.person.value?.name ?? account.personName }

    private func link(
        _ title: LocalizedStringKey, _ symbol: String, value: String? = nil, @ViewBuilder to destination: @escaping () -> some View
    ) -> some View {
        NavigationLink(destination: destination) {
            LabeledContent { if let value { Text(verbatim: value) } } label: { Label(title, systemImage: symbol) }
        }
    }

    private var status: String? {
        switch settings.person.value?.availability {
        case .auto: String(localized: "Automatic")
        case .away: String(localized: "Away")
        case .unknown, nil: nil
        }
    }

    private var notifications: String? {
        if settings.person.value?.pausedUntil() != nil { return String(localized: "Paused") }
        return pushes.permission == .denied ? String(localized: "Off") : nil
    }

    private var role: LocalizedStringKey? {
        switch account.role {
        case .owner: "Owner"
        case .admin: "Admin"
        case .agent: "Agent"
        case .unknown: nil
        }
    }

    static func name(of language: String) -> String {
        let locale = Locale(identifier: language)
        return (locale.localizedString(forIdentifier: language) ?? language).capitalized(with: locale)
    }
}

/// Opens a page of the server's outside the app.
struct BrowserLabel: View {
    let title: LocalizedStringKey

    var body: some View {
        HStack {
            Text(title)
            Spacer()
            Image(systemName: "arrow.up.forward").imageScale(.small).foregroundStyle(.secondary)
        }
    }
}

private struct CacheSection: View {
    let settings: MemberSettings

    var body: some View {
        Section {
            LabeledContent("Cache", value: settings.cacheSize.map { Int64($0).formatted(.byteCount(style: .file)) } ?? "")
            Button("Clear Cache") { Task { await settings.clearCache() } }.disabled((settings.cacheSize ?? 0) == 0)
        } footer: {
            Text("Conversations and attachments kept on this device. Replies, notes and drafts that were not sent stay.")
        }
        .task { await settings.measureCache() }
    }
}

private struct LanguageView: View {
    @Bindable var settings: MemberSettings

    var body: some View {
        ChoiceList(
            title: "Language",
            choices: MemberSettings.languages.map {
                .init(id: $0, title: SettingsView.name(of: $0), detail: Locale.current.localizedString(forIdentifier: $0) ?? $0)
            },
            chosen: settings.person.value?.locale,
            footer: "For the panel, notifications and e-mails, in all your workspaces and on all your devices. This app uses the language of your device."
        ) { language in
            $settings.refusal.run { try await settings.setLanguage(language) }
        }
    }
}
