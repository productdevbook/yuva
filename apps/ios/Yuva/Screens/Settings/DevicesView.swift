import SwiftUI

/// The devices that get notifications and the apps signed in as the member.
struct DevicesView: View {
    @Bindable var settings: MemberSettings
    let account: Account

    var body: some View {
        SettingsForm(source: settings.devices, load: load) { devices in
            Section {
                ForEach(devices) { device in
                    NavigationLink { DeviceView(settings: settings, account: account, device: device) } label: { DeviceRow(device: device) }
                }
                if devices.isEmpty { Text("No Devices").foregroundStyle(.secondary) }
            } header: {
                Text("Push Notifications")
            }
            if let apps = settings.apps.value {
                Section {
                    ForEach(apps) { AppRow(app: $0) }
                    Link(destination: settings.appsPage) { BrowserLabel(title: "Sign Out Other Apps") }
                } header: {
                    Text("Signed-In Apps")
                } footer: {
                    Text("The apps signed in as you, in all your workspaces. This app can sign out only itself; you sign out the others in the panel.")
                }
            } else if let failure = settings.apps.failure {
                Section("Signed-In Apps") { StaleNotice(failure: failure, updatedAt: nil) }
            }
        }
        .navigationTitle("Devices and Apps")
    }

    private func load() async {
        async let devices: Void = settings.loadDevices()
        async let apps: Void = settings.loadApps()
        _ = await (devices, apps)
    }
}

private struct DeviceRow: View {
    let device: MemberDevice

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: device.shownName)
            if device.current { Text("This Device").font(.subheadline).foregroundStyle(.tint) }
            if device.failure != nil { Text("Last Push Failed").font(.subheadline).foregroundStyle(.red) }
        }
    }
}

private struct AppRow: View {
    let app: MemberApp

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: app.deviceName.isEmpty ? app.clientName : app.deviceName)
            if app.current { Text("This App").font(.subheadline).foregroundStyle(.tint) }
            Group {
                Text(verbatim: "\(app.clientName) · \(app.workspaceName)")
                Text("Signed in \(app.createdAt.formatted(date: .abbreviated, time: .omitted))")
                if let used = app.lastUsedAt { Text("Last used \(used.settingsTime)") } else { Text("Never used") }
            }
            .font(.subheadline)
            .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct DeviceView: View {
    @Bindable var settings: MemberSettings
    let account: Account
    let device: MemberDevice

    @Environment(Pushes.self) private var pushes
    @Environment(\.dismiss) private var dismiss
    @State private var isTesting = false
    @State private var isTested = false
    @State private var isRemoving = false

    private var now: MemberDevice { settings.devices.value?.first { $0.id == device.id } ?? device }

    var body: some View {
        Form {
            Section {
                LabeledContent("Added", value: now.createdAt.formatted(date: .abbreviated, time: .omitted))
                if let delivered = now.lastSuccessAt { LabeledContent("Last Delivered", value: delivered.settingsTime) }
            } header: {
                if now.current { Text("This Device") }
            } footer: {
                if let failure = now.failure { Text("Last push failed: \(failure)") }
            }
            Section {
                Button("Send Test Notification", action: test).disabled(isTesting)
            } footer: {
                if isTested { Text("Test sent. It should arrive in a few seconds.") }
            }
            Section {
                Button("Remove Device", role: .destructive) { isRemoving = true }
                    .confirmationDialog("Remove \(now.shownName)?", isPresented: $isRemoving, titleVisibility: .visible) {
                        Button("Remove", role: .destructive, action: remove)
                    } message: {
                        Text("It stops getting notifications until the app is opened again. To stop it for good, sign the app out.")
                    }
            }
        }
        .navigationTitle(Text(verbatim: now.shownName))
        .navigationBarTitleDisplayMode(.inline)
    }

    private func test() {
        isTesting = true
        isTested = false
        $settings.refusal.run {
            defer { isTesting = false }
            do {
                try await settings.test(device)
            } catch {
                if settings.devices.value?.contains(where: { $0.id == device.id }) == false { dismiss() }
                throw error
            }
            isTested = true
            // By then the server knows whether it was delivered.
            try await Task.sleep(for: .seconds(4))
            await settings.loadDevices()
        }
    }

    private func remove() {
        $settings.refusal.run {
            try await settings.remove(device)
            if device.current { pushes.removed(account.id) }
            dismiss()
        }
    }
}

private extension MemberDevice {
    var shownName: String { name.isEmpty ? String(localized: "Unknown Device") : name }
}
