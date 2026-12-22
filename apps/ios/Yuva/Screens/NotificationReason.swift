import SwiftUI

/// Why the app wants to notify, before the system asks.
struct NotificationReason: View {
    @Environment(Pushes.self) private var pushes
    @Environment(\.dismiss) private var dismiss
    @ScaledMetric(relativeTo: .largeTitle) private var symbolSize: CGFloat = 56

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Image(systemName: "bell.badge.fill")
                    .symbolRenderingMode(.multicolor)
                    .font(.system(size: symbolSize))
                    .foregroundStyle(.tint)
                    .accessibilityHidden(true)
                Text("Know When Customers Write").font(.title2.bold())
                Text("Yuva can tell you about new messages and about conversations that need you. Only this device can read what your server sends.")
                    .foregroundStyle(.secondary)
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, 24)
            .padding(.top, 40)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaBar(edge: .bottom) {
            VStack(spacing: 8) {
                Button {
                    Task {
                        await pushes.ask()
                        dismiss()
                    }
                } label: {
                    Text("Turn On Notifications").frame(maxWidth: .infinity)
                }
                .buttonStyle(.glassProminent)
                Button { dismiss() } label: { Text("Not Now").frame(maxWidth: .infinity) }
                    .buttonStyle(.borderless)
            }
            .controlSize(.large)
            .padding(.horizontal, 24)
            .padding(.vertical, 12)
        }
        .presentationDetents([.medium, .large])
        .onAppear { pushes.explained() }
    }
}

/// Whether the workspace can notify, and the way to change it.
struct NotificationSection: View {
    let account: Account

    @Environment(Pushes.self) private var pushes
    @Environment(\.openURL) private var openURL

    var body: some View {
        Section {
            switch pushes.permission {
            case nil:
                EmptyView()
            case .notAsked:
                Button("Turn On Notifications") { Task { await pushes.ask() } }
            case .denied:
                LabeledContent("Notifications", value: String(localized: "Off"))
                Button("Open Settings") { openURL(URL(string: UIApplication.openNotificationSettingsURLString)!) }
            case .allowed:
                LabeledContent("Notifications") { Text(state) }
            }
        } footer: {
            if let hint { Text(hint) }
        }
    }

    private var state: LocalizedStringKey {
        switch pushes.registrations[account.id] {
        case nil: "Turning On…"
        case .registered: "On"
        case .notOffered: "Not Available"
        case .failed: "Not Turned On"
        }
    }

    private var hint: LocalizedStringKey? {
        switch (pushes.permission, pushes.registrations[account.id]) {
        case (.denied, _): "Allow notifications in Settings to hear about new messages."
        case (.allowed, .notOffered): "\(account.server.name) does not send notifications to the app."
        case (.allowed, .failed): "Yuva tries again when you open it with a connection."
        default: nil
        }
    }
}
