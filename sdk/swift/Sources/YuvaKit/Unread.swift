import Foundation

@MainActor
@Observable
public final class YuvaUnread {
    public private(set) var messages = 0
    public private(set) var whatsNew = 0

    @ObservationIgnored nonisolated(unsafe) weak var client: YuvaClient?
    @ObservationIgnored private var generation = 0

    nonisolated init() {}

    public func refresh() async {
        await client?.refreshUnread()
    }

    func show(messages: Int, generation: Int) {
        guard generation >= self.generation else { return }
        self.generation = generation
        if self.messages != messages { self.messages = messages }
    }

    func show(whatsNew: Int, generation: Int) {
        guard generation >= self.generation else { return }
        self.generation = generation
        if self.whatsNew != whatsNew { self.whatsNew = whatsNew }
    }

    func clear(generation: Int) {
        guard generation > self.generation else { return }
        self.generation = generation
        messages = 0
        whatsNew = 0
    }
}

struct UnreadRuntime {
    static let pause: Duration = .milliseconds(300)

    var generation = 0
    var scheduled: Task<Void, Never>?
    var next: Task<Void, Never>?
    var running: Task<Void, Never>?
}

private struct UnreadCount: Decodable {
    let conversations: Int
}

extension YuvaClient {
    func scheduleUnread() {
        guard unreadRuntime.scheduled == nil else { return }
        unreadRuntime.scheduled = Task { [weak self] in
            try? await Task.sleep(for: UnreadRuntime.pause)
            await self?.runScheduledUnread()
        }
    }

    private func runScheduledUnread() async {
        unreadRuntime.scheduled = nil
        await refreshUnread()
    }

    func refreshUnread() async {
        if let next = unreadRuntime.next { return await next.value }
        let running = unreadRuntime.running
        let task = Task {
            await running?.value
            unreadRuntime.running = unreadRuntime.next
            unreadRuntime.next = nil
            await countUnread()
            await countWhatsNew()
        }
        unreadRuntime.next = task
        await task.value
    }

    private func countUnread() async {
        do {
            let (count, generation): (UnreadCount, Int) = try await storedRequest("client/v1/unread")
            await unread.show(messages: count.conversations, generation: generation)
        } catch is NothingStored {
            await unread.show(messages: 0, generation: unreadRuntime.generation)
        } catch let error as YuvaError where error.status == 404 {
            await unread.show(messages: 0, generation: unreadRuntime.generation)
        } catch {}
    }

    func forgetUnread() -> Int {
        unreadRuntime.generation += 1
        whatsNewCounted = nil
        return unreadRuntime.generation
    }

    func clearUnread() {
        let generation = forgetUnread()
        Task { @MainActor [unread] in unread.clear(generation: generation) }
    }
}
