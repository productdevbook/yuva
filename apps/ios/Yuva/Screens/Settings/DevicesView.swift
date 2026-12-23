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
                    ForEach(apps) { AppRow(settings: settings, app: $0) }
                } header: {
                    Text("Signed-In Apps")
                } footer: {
                    Text("The apps signed in as you, in all your workspaces. Sign out one you lost or do not know.")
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
    @Bindable var settings: MemberSettings
    let app: MemberApp

    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var isAsking = false
    @State private var isSigningOut = false

    private var name: String { app.deviceName.isEmpty ? app.clientName : app.deviceName }

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            description.frame(maxWidth: .infinity, alignment: .leading)
            if !app.current {
                Button("Sign Out", role: .destructive) { isAsking = true }
                    .buttonStyle(.borderless)
                    .disabled(isSigningOut)
                    .accessibilityHint(Text(verbatim: "\(name), \(app.workspaceName)"))
                    .confirmationDialog("Sign Out of \(name)?", isPresented: $isAsking, titleVisibility: .visible) {
                        Button("Sign Out", role: .destructive, action: signOut)
                    } message: {
                        Text("\(app.clientName) in \(app.workspaceName) is signed out at once. To use it there again, sign in again.")
                    }
            }
        }
    }

    private func signOut() {
        isSigningOut = true
        $settings.refusal.run {
            defer { isSigningOut = false }
            try await settings.signOut(app)
        }
    }

    private var description: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: name)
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
