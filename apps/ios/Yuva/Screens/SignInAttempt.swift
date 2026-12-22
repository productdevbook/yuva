import AuthenticationServices
import SwiftUI

/// A sign-in as a screen sees it: running, done or failed with a message.
@MainActor @Observable
final class SignInAttempt {
    private(set) var isRunning = false
    var error: SignInError?

    func run(
        _ accounts: Accounts, at address: String, workspaceID: String? = nil, browser: WebAuthenticationSession
    ) async -> Bool {
        guard !isRunning else { return false }
        isRunning = true
        error = nil
        defer { isRunning = false }
        do {
            try await accounts.signIn(at: address, workspaceID: workspaceID, deviceName: Self.deviceName) { url in
                try await browser.authenticate(
                    using: url, callback: .customScheme(OAuthClient.scheme), preferredBrowserSession: .shared, additionalHeaderFields: [:]
                )
            }
            return true
        } catch is CancellationError {
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
        } catch let error as SignInError {
            self.error = error
        } catch {
            self.error = .failed
        }
        return false
    }

    private static var deviceName: String {
        let name = UIDevice.current.name.components(separatedBy: .controlCharacters).joined()
            .trimmingCharacters(in: .whitespaces)
        return name.isEmpty ? UIDevice.current.model : String(String.UnicodeScalarView(name.unicodeScalars.prefix(100)))
    }
}

extension View {
    func signInAlert(_ attempt: SignInAttempt) -> some View {
        @Bindable var attempt = attempt
        return alert("Unable to Sign In", item: $attempt.error) { _ in
            Button("OK") {}
        } message: { error in
            Text(error.message)
        }
    }
}
