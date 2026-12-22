import AuthenticationServices
import SwiftUI

/// One workspace: who is signed in to it, or what it takes to use it again.
struct WorkspaceView: View {
    let account: Account

    @Environment(Accounts.self) private var accounts
    @Environment(\.webAuthenticationSession) private var browser
    @State private var signingOut: Account?
    @State private var attempt = SignInAttempt()

    var body: some View {
        Group {
            switch account.state {
            case .active:
                WorkspaceDetails(account: account, trouble: accounts.troubles[account.id]) { signingOut = account }
                    .refreshable { await accounts.refresh(account.id) }
            case .signedOut:
                blocked("You Were Signed Out", "Sign in again to keep working in \(account.workspaceName).")
            case .ssoRequired:
                blocked("Single Sign-On Required", "\(account.workspaceName) asks its members to sign in with their company account.")
            case .refused(let detail):
                WorkspaceRefused(account: account, detail: detail) { await accounts.refresh(account.id) } signOut: { signingOut = account }
            }
        }
        .navigationTitle(Text(verbatim: account.workspaceName))
        .navigationSubtitle(Text(verbatim: account.server.name))
        .navigationBarTitleDisplayMode(.inline)
        .signOutDialog($signingOut)
        .signInAlert(attempt)
    }

    private func blocked(_ title: LocalizedStringKey, _ message: LocalizedStringKey) -> some View {
        ContentUnavailableView {
            Label(title, systemImage: "person.badge.key")
        } description: {
            Text(message)
        } actions: {
            Button("Sign In") { signIn() }
                .buttonStyle(.glassProminent)
                .controlSize(.large)
                .disabled(attempt.isRunning)
            Button("Remove from This Device", role: .destructive) { Task { await accounts.signOut(account.id) } }
                .controlSize(.large)
                .padding(.top, 8)
        }
    }

    private func signIn() {
        Task { _ = await attempt.run(accounts, at: account.server.issuer, workspaceID: account.workspaceID, browser: browser) }
    }
}

private struct WorkspaceDetails: View {
    let account: Account
    let trouble: Accounts.Trouble?
    let signOut: () -> Void

    var body: some View {
        List {
            Section {
                LabeledContent("Unread", value: account.unread, format: .number)
            } footer: {
                TroubleFooter(trouble: trouble, updatedAt: account.updatedAt)
            }

            Section("Signed In As") {
                if !account.personName.isEmpty { LabeledContent("Name", value: account.personName) }
                LabeledContent("Email", value: account.email)
                if let role { LabeledContent("Role") { Text(role) } }
            }

            Section {
                Button("Sign Out", role: .destructive, action: signOut)
            }
        }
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

private struct WorkspaceRefused: View {
    let account: Account
    let detail: String?
    let retry: () async -> Void
    let signOut: () -> Void
    @State private var isRetrying = false

    var body: some View {
        ContentUnavailableView {
            Label("App Not Accepted", systemImage: "iphone.slash")
        } description: {
            Text("\(account.server.name) does not accept the Yuva app at the moment.")
            if let detail { Text(verbatim: detail).font(.footnote) }
        } actions: {
            Button("Try Again") {
                Task {
                    isRetrying = true
                    await retry()
                    isRetrying = false
                }
            }
            .buttonStyle(.glassProminent)
            .controlSize(.large)
            .disabled(isRetrying)
            Button("Sign Out", role: .destructive, action: signOut)
                .controlSize(.large)
                .padding(.top, 8)
        }
    }
}
