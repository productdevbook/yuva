import Foundation
@testable import YuvaKit

@MainActor
func until(_ condition: @MainActor () async -> Bool) async -> Bool {
    for _ in 0..<1000 {
        if await condition() { return true }
        try? await Task.sleep(for: .milliseconds(10))
    }
    return false
}

func subscribed(_ client: YuvaClient) async -> Bool {
    await until { await !client.subscribers.isEmpty }
}
