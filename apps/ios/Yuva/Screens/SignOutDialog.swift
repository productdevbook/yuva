import SwiftUI

extension View {
    func signOutDialog(_ account: Binding<Account?>) -> some View { modifier(SignOutDialog(account: account)) }
}

private struct SignOutDialog: ViewModifier {
    @Environment(Accounts.self) private var accounts
    @Binding var account: Account?

    func body(content: Content) -> some View {
        content.alert("Sign Out?", item: $account) { account in
            Button("Sign Out", role: .destructive) { Task { await accounts.signOut(account.id) } }
            Button("Cancel", role: .cancel) {}
        } message: { account in
            Text("This device is signed out of \(account.workspaceName). Other devices stay signed in.")
        }
    }
}
