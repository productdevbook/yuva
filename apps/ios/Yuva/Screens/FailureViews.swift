import SwiftUI

extension Failure {
    var title: LocalizedStringKey { self == .offline ? "You Are Offline" : "Unable to Load" }
    var symbol: String { self == .offline ? "wifi.slash" : "exclamationmark.triangle" }

    var message: Text {
        switch self {
        case .offline: Text("Check your connection, then try again.")
        case .notFound: Text("This is no longer here.")
        case .refused(let detail?): Text(verbatim: detail)
        case .refused(nil): Text("Try again in a moment.")
        }
    }
}

/// In place of a screen that has nothing to show.
struct FailureView: View {
    let failure: Failure
    let retry: () async -> Void
    @State private var isRetrying = false

    var body: some View {
        ContentUnavailableView {
            Label(failure.title, systemImage: failure.symbol)
        } description: {
            failure.message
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
        }
    }
}

/// Above content that is shown although it could not be brought up to date.
struct StaleNotice: View {
    let failure: Failure
    let updatedAt: Date?

    var body: some View {
        Label { text } icon: { Image(systemName: failure.symbol) }
            .font(.footnote)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var text: Text {
        guard let time = updatedAt?.formatted(date: .abbreviated, time: .shortened) else { return failure.message }
        return switch failure {
        case .offline: Text("Offline. Last updated \(time).")
        case .refused(let detail?): Text("\(detail) Last updated \(time).")
        default: Text("Unable to update. Last updated \(time).")
        }
    }
}

/// A change that was refused, as an alert.
struct RefusedChange: Identifiable {
    let id = UUID()
    let failure: Failure
}

extension View {
    func refusalAlert(_ refusal: Binding<RefusedChange?>) -> some View {
        alert("Not Done", item: refusal) { _ in
            Button("OK") {}
        } message: { $0.failure.message }
    }
}

extension Binding where Value == RefusedChange? {
    /// What a control shows, and the change it makes when the member picks something else.
    @MainActor func saving<T: Sendable>(_ value: T, _ change: @escaping @MainActor (T) async throws -> Void) -> Binding<T> {
        Binding<T>(get: { value }, set: { new in run { try await change(new) } })
    }

    /// Runs a change of the member's and shows why it did not happen.
    @MainActor func run(_ change: @escaping @MainActor () async throws -> Void) {
        Task {
            do {
                try await change()
            } catch {
                if let failure = Failure(error) { wrappedValue = RefusedChange(failure: failure) }
            }
        }
    }
}
