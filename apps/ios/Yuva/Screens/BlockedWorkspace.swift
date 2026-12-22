import AuthenticationServices
import SwiftUI

/// What it takes to use a workspace again.
struct BlockedWorkspace: View {
    let account: Account

    @Environment(Accounts.self) private var accounts
    @Environment(\.webAuthenticationSession) private var browser
    @State private var signingOut: Account?
    @State private var attempt = SignInAttempt()

    var body: some View {
        Group {
            switch account.state {
            case .active:
                EmptyView()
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
            Button("Remove from This Device", role: .destructive) {
                if accounts.outbox(account.id)?.unsent ?? 0 > 0 { signingOut = account } else { Task { await accounts.signOut(account.id) } }
            }
                .controlSize(.large)
                .padding(.top, 8)
        }
    }

    private func signIn() {
        Task { _ = await attempt.run(accounts, at: account.server.issuer, workspaceID: account.workspaceID, browser: browser) }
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
