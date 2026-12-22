import SwiftUI

/// Who is signed in to a workspace, and signing out.
struct AccountView: View {
    let account: Account

    @Environment(Accounts.self) private var accounts
    @Environment(\.dismiss) private var dismiss
    @State private var signingOut: Account?

    var body: some View {
        List {
            Section {
                LabeledContent("Server", value: account.server.name)
                if !account.personName.isEmpty { LabeledContent("Name", value: account.personName) }
                LabeledContent("Email", value: account.email)
                if let role { LabeledContent("Role") { Text(role) } }
            } header: {
                Text("Signed In As")
            } footer: {
                TroubleFooter(trouble: accounts.troubles[account.id], updatedAt: account.updatedAt)
            }

            NotificationSection(account: account)

            Section {
                Button("Sign Out", role: .destructive) { signingOut = account }
            }
        }
        .refreshable { await accounts.refresh(account.id) }
        .navigationTitle(Text(verbatim: account.workspaceName))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark", role: .close) { dismiss() } }
        }
        .signOutDialog($signingOut)
    }

    private var role: LocalizedStringKey? {
        switch account.role {
        case .owner: "Owner"
        case .admin: "Admin"
        case .agent: "Agent"
        case .unknown: nil
        }
    }
}

private struct TroubleFooter: View {
    let trouble: Accounts.Trouble?
    let updatedAt: Date

    var body: some View {
        let time = updatedAt.formatted(date: .abbreviated, time: .shortened)
        switch trouble {
        case nil:
            EmptyView()
        case .offline:
            Label("Offline. Last updated \(time).", systemImage: "wifi.slash")
        case .failed(let detail?):
            Label("\(detail) Last updated \(time).", systemImage: "exclamationmark.triangle")
        case .failed(nil):
            Label("Unable to update. Last updated \(time).", systemImage: "exclamationmark.triangle")
        }
    }
}
