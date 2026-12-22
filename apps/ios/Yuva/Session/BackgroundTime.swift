import UIKit

/// Lets work the server may already have acted on finish when the person leaves the app.
func withBackgroundTime<T: Sendable>(_ work: @Sendable () async throws -> T) async rethrows -> T {
    let time = await BackgroundTime()
    do {
        let value = try await work()
        await time.end()
        return value
    } catch {
        await time.end()
        throw error
    }
}

@MainActor private final class BackgroundTime {
    private var id = UIBackgroundTaskIdentifier.invalid

    init() {
        id = UIApplication.shared.beginBackgroundTask(withName: "refresh") { [weak self] in self?.end() }
    }

    func end() {
        guard id != .invalid else { return }
        UIApplication.shared.endBackgroundTask(id)
        id = .invalid
    }
}
