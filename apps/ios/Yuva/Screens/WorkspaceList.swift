import AuthenticationServices
import SwiftUI

/// The switcher: every signed-in workspace, by server.
struct WorkspaceList: View {
    @Environment(Accounts.self) private var accounts
    @Environment(\.webAuthenticationSession) private var browser
    @State private var isAddingServer = false
    @State private var signingOut: Account?
    @State private var attempt = SignInAttempt()

    var body: some View {
        @Bindable var accounts = accounts
        List(selection: $accounts.selection) {
            ForEach(accounts.servers) { group in
                Section {
                    ForEach(group.accounts) { account in
                        NavigationLink(value: account.id) {
                            WorkspaceRow(
                                account: account,
                                trouble: accounts.troubles[account.id],
                                showsPerson: Set(group.accounts.map(\.email)).count > 1
                            )
                        }
                        .swipeActions {
                            Button("Sign Out", systemImage: "rectangle.portrait.and.arrow.right") { signingOut = account }
                                .tint(.red)
                        }
                        .contextMenu {
                            Button("Sign Out", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) {
                                signingOut = account
                            }
                        }
                    }
                    Button { addWorkspace(on: group.server) } label: { AddLabel(title: "Add Workspace", symbol: "plus") }
                        .disabled(attempt.isRunning)
                } header: {
                    Text(verbatim: group.server.name).textCase(nil)
                }
            }
            Section {
                Button { isAddingServer = true } label: { AddLabel(title: "Add Server", symbol: "server.rack") }
            }
        }
        .refreshable { await accounts.refreshAll() }
        .navigationTitle("Workspaces")
        .sheet(isPresented: $isAddingServer) {
            NavigationStack { ServerView(isSheet: true) }
        }
        .signOutDialog($signingOut)
        .signInAlert(attempt)
    }

    private func addWorkspace(on server: Server) {
        Task { _ = await attempt.run(accounts, at: server.issuer, browser: browser) }
    }
}

private struct AddLabel: View {
    let title: LocalizedStringKey
    let symbol: String
    @ScaledMetric private var width: CGFloat = 36

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: symbol).font(.body.weight(.medium)).frame(width: width)
            Text(title)
        }
        .foregroundStyle(.tint)
        .alignmentGuide(.listRowSeparatorLeading) { [width] in $0[.leading] + width + 12 }
    }
}

private struct WorkspaceRow: View {
    let account: Account
    let trouble: Accounts.Trouble?
    let showsPerson: Bool
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let stacks = typeSize.isAccessibilitySize
        let layout = stacks ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            HStack {
                WorkspaceTile(name: account.workspaceName, id: account.workspaceID, size: 36)
                if stacks, unread > 0 { UnreadCapsule(count: unread) }
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: account.workspaceName)
                    .font(unread > 0 ? .body.weight(.semibold) : .body)
                if let status {
                    Label(status, systemImage: "exclamationmark.circle.fill")
                        .labelStyle(.titleAndIcon)
                        .labelIconToTitleSpacing(4)
                        .font(.subheadline)
                        .foregroundStyle(.red)
                } else if trouble != nil {
                    Text("Not Updated").font(.subheadline).foregroundStyle(.secondary)
                } else if showsPerson {
                    Text(verbatim: account.email).font(.subheadline).foregroundStyle(.secondary)
                }
            }
        }
        .padding(.vertical, 4)
        .badge(stacks ? 0 : unread)
        .badgeProminence(.increased)
        .accessibilityElement(children: .combine)
    }

    private var unread: Int { account.state == .active ? account.unread : 0 }

    private var status: LocalizedStringKey? {
        switch account.state {
        case .active: nil
        case .signedOut: "Signed Out"
        case .ssoRequired: "Single Sign-On Required"
        case .refused: "App Not Accepted"
        }
    }
}

private struct UnreadCapsule: View {
    let count: Int

    var body: some View {
        Text(count, format: .number)
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .background(.red, in: .capsule)
    }
}
