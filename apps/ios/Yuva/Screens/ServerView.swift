import AuthenticationServices
import SwiftUI

/// The first screen, and the sheet that adds another server.
struct ServerView: View {
    enum Choice: Hashable { case hosted, own }

    var isSheet = false

    @Environment(Accounts.self) private var accounts
    @Environment(\.webAuthenticationSession) private var browser
    @Environment(\.dismiss) private var dismiss
    @State private var choice = Choice.hosted
    @State private var address = ""
    @State private var attempt = SignInAttempt()
    @FocusState private var addressIsFocused: Bool

    private var target: String { choice == .hosted ? Server.hosted : address }

    private var canContinue: Bool {
        choice == .hosted || !address.trimmingCharacters(in: .whitespaces).isEmpty
    }

    var body: some View {
        Form {
            if !isSheet {
                Section { WelcomeHeader(showsLogo: !addressIsFocused) }
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
            }

            Section {
                Picker("Server", selection: $choice) {
                    Text(verbatim: "useyuva.com").tag(Choice.hosted)
                    Text("Your Own Server").tag(Choice.own)
                }
                .pickerStyle(.inline)
                .labelsHidden()
                if choice == .own {
                    TextField("Server Address", text: $address, prompt: Text(verbatim: "support.example.com"))
                        .accessibilityLabel("Server Address")
                        .keyboardType(.URL)
                        .textContentType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .submitLabel(.continue)
                        .focused($addressIsFocused)
                        .onSubmit(signIn)
                }
            } footer: {
                if let error = attempt.error {
                    ServerErrorView(error: error, use: use)
                } else if choice == .own {
                    Text("The address you open Yuva at in a browser.")
                }
            }
            .disabled(attempt.isRunning)
        }
        .animation(.snappy, value: choice)
        .animation(.snappy, value: addressIsFocused)
        .animation(.snappy, value: attempt.error)
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(isSheet ? Text("Add Server") : Text(verbatim: ""))
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaBar(edge: .bottom) {
            ContinueButton(isRunning: attempt.isRunning, action: signIn)
                .disabled(!canContinue || attempt.isRunning)
        }
        .toolbar {
            if isSheet {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark", role: .cancel) { dismiss() }
                }
            }
        }
        .onChange(of: choice) {
            attempt.error = nil
            addressIsFocused = choice == .own
        }
        .onChange(of: address) { attempt.error = nil }
        .sensoryFeedback(.error, trigger: attempt.error) { $1 != nil }
    }

    private func use(_ address: String) {
        choice = .own
        self.address = address
        signIn()
    }

    private func signIn() {
        guard canContinue else { return }
        addressIsFocused = false
        let target = target
        Task {
            if await attempt.run(accounts, at: target, browser: browser), isSheet { dismiss() }
        }
    }
}

private struct WelcomeHeader: View {
    /// The keyboard leaves room for the field and its message only without the logo.
    let showsLogo: Bool

    @ScaledMetric(relativeTo: .largeTitle) private var logoSize = 72

    var body: some View {
        VStack(spacing: 8) {
            if showsLogo {
                Image(.logo)
                    .resizable()
                    .scaledToFit()
                    .frame(width: min(logoSize, 112))
                    .padding(.bottom, 8)
                    .accessibilityHidden(true)
            }
            Text("Sign In to Yuva")
                .font(.largeTitle.bold())
                .accessibilityAddTraits(.isHeader)
            Text("Answer your team’s conversations. Choose where your workspace is.")
                .foregroundStyle(.secondary)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 16)
    }
}

private struct ServerErrorView: View {
    let error: SignInError
    let use: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(error.message, systemImage: "exclamationmark.circle.fill")
                .foregroundStyle(.red)
            if case .otherAddress(let address) = error, (try? Server.origin(of: address)) != nil {
                Button("Use This Address") { use(address) }
                    .font(.footnote.weight(.semibold))
            }
        }
    }
}

private struct ContinueButton: View {
    let isRunning: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text("Continue")
                .font(.headline)
                .opacity(isRunning ? 0 : 1)
                .overlay { if isRunning { ProgressView().controlSize(.regular) } }
                .frame(maxWidth: 420)
        }
        .buttonStyle(.glassProminent)
        .controlSize(.extraLarge)
        .buttonSizing(.flexible)
        .padding(.horizontal, 20)
        .padding(.bottom, 8)
        .accessibilityLabel(isRunning ? Text("Signing In") : Text("Continue"))
    }
}
