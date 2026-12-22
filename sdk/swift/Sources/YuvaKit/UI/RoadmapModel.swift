import Foundation
import Observation

enum RoadmapFailure {
    static func text(_ error: Error) -> String {
        if error is URLError { return L.t("roadmap.offline") }
        guard let error = error as? YuvaError else { return L.t("roadmap.sendFailed") }
        switch error.code {
        case "sign_in_required": return L.t("roadmap.signIn")
        case "discussion_locked": return L.t("roadmap.locked")
        case "not_found": return L.t("roadmap.gone")
        default: return L.t(error.status == 429 ? "email.tooMany" : "roadmap.sendFailed")
        }
    }
}

// A retry of the same text must carry the same key, or a lost answer would post it twice.
struct RetryKey {
    private var text: [String] = []
    private var key = ""

    mutating func value(for text: String...) -> String {
        if text != self.text || key.isEmpty {
            self.text = text
            key = UUID().uuidString
        }
        return key
    }
}

@MainActor
@Observable
final class RoadmapModel {
    static let pageSize = 20
    static let stages: [YuvaIdeaStage] = [.ideas, .planned, .inProgress, .shipped]

    struct Column: Hashable {
        let stage: YuvaIdeaStage
        let sort: YuvaIdeaSort
    }

    struct Listing {
        var items: [YuvaIdea] = []
        var cursor: String?
        var notice: HelpNotice? = .loading
        var loadingMore = false
        var moreFailed = false
    }

    let client: YuvaClient
    var stage: YuvaIdeaStage = .ideas
    var sort: YuvaIdeaSort = .top
    var message: String?
    private(set) var board: YuvaRoadmap?
    private var reader: String?
    private(set) var listings: [Column: Listing] = [:]
    private(set) var details: [String: YuvaIdeaDetail] = [:]
    private(set) var detailNotices: [String: HelpNotice] = [:]
    private(set) var changed: [String: YuvaIdea] = [:]
    private(set) var voting: Set<String> = []
    private(set) var replying: Set<String> = []
    private var replyKey = RetryKey()
    private let onSignInRequired: (@MainActor () -> Void)?
    private var epoch = 0

    init(client: YuvaClient, onSignInRequired: (@MainActor () -> Void)? = nil) {
        self.client = client
        self.onSignInRequired = onSignInRequired
    }

    var identified: Bool { reader != nil }

    var column: Column { Column(stage: stage, sort: sort) }

    var listing: Listing { listings[column] ?? Listing() }

    var canSuggest: Bool { board.map { $0.suggestions != .off } ?? false }

    func load() async {
        guard listings[column].map({ $0.items.isEmpty && $0.notice != nil }) ?? true else { return }
        await reload()
    }

    func reload() async {
        let column = column
        let epoch = epoch
        if listings[column]?.items.isEmpty ?? true { listings[column] = Listing() }
        do {
            async let settings = client.roadmap()
            let page = try await client.ideas(stage: column.stage, sort: column.sort, limit: Self.pageSize)
            let board = try await settings
            let reader = await client.roadmapReader
            guard epoch == self.epoch else { return }
            let changed = reader != self.reader
            if changed {
                self.reader = reader
                forget()
            }
            self.board = board
            listings[column] = Listing(items: page.items, cursor: page.nextCursor, notice: page.items.isEmpty ? .off : nil)
            if changed, column != self.column { await reload() }
        } catch {
            guard epoch == self.epoch, !Task.isCancelled else { return }
            if await wentOff(error) { return }
            if listings[column]?.items.isEmpty ?? true {
                listings[column] = Listing(notice: .failed)
            } else {
                message = L.t("help.failed")
            }
        }
    }

    func loadMore() async {
        let column = column
        let epoch = epoch
        guard let cursor = listings[column]?.cursor, listings[column]?.loadingMore == false else { return }
        listings[column]?.loadingMore = true
        listings[column]?.moreFailed = false
        do {
            let page = try await client.ideas(stage: column.stage, sort: column.sort, cursor: cursor, limit: Self.pageSize)
            guard epoch == self.epoch else { return }
            let known = Set(listings[column]?.items.map(\.id) ?? [])
            listings[column]?.items += page.items.filter { !known.contains($0.id) }
            listings[column]?.cursor = page.nextCursor
        } catch {
            guard epoch == self.epoch else { return }
            listings[column]?.moreFailed = !Task.isCancelled
        }
        listings[column]?.loadingMore = false
    }

    func loadIdea(_ id: String) async {
        if details[id] == nil { detailNotices[id] = .loading }
        do {
            let detail = try await client.idea(id: id)
            let changed = await identityChanged()
            if !voting.contains(id) {
                details[id] = detail
                detailNotices[id] = nil
                patch(detail.idea)
            }
            if changed { await reloadListing() }
        } catch {
            if Task.isCancelled { return }
            let notice = HelpNotice(error as? YuvaError)
            if details[id] == nil || notice != .failed {
                details[id] = nil
                detailNotices[id] = notice
            }
            _ = await wentOff(error)
        }
    }

    func vote(_ idea: YuvaIdea) async {
        var idea = idea
        let known = reader
        guard idea.canVote, !voting.contains(idea.id), await mayWrite() else { return }
        if reader != known {
            if details[idea.id] != nil { await loadIdea(idea.id) }
            if let fresh = details[idea.id]?.idea ?? listing.items.first(where: { $0.id == idea.id }) {
                guard fresh.canVote, fresh.voted == idea.voted else { return }
                idea = fresh
            }
        }
        guard !voting.contains(idea.id) else { return }
        voting.insert(idea.id)
        var changed = idea
        changed.voted.toggle()
        changed.votes = max(0, idea.votes + (changed.voted ? 1 : -1))
        patch(changed)
        do {
            let post = try await client.voteIdea(idea, voted: changed.voted)
            changed.votes = post.votes
            changed.voted = post.voted
            patch(changed)
            voting.remove(idea.id)
        } catch {
            patch(idea)
            voting.remove(idea.id)
            await failed(error, idea: idea.id)
        }
    }

    func reply(to id: String, _ text: String) async -> Bool {
        let body = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !body.isEmpty, !replying.contains(id) else { return false }
        replying.insert(id)
        defer { replying.remove(id) }
        guard await mayWrite() else { return false }
        do {
            let post = try await client.replyToIdea(id: id, body: body, idempotencyKey: replyKey.value(for: id, body))
            replyKey = RetryKey()
            if post.state == .pending { message = L.t("roadmap.waiting") }
            await loadIdea(id)
            return true
        } catch {
            await failed(error, idea: id)
            return false
        }
    }

    func mayWrite() async -> Bool {
        let changed = await identityChanged()
        let allowed = identified
        if !allowed { askToSignIn() }
        if changed { await reloadListing() }
        return allowed
    }

    private func identityChanged() async -> Bool {
        let now = await client.roadmapReader
        guard now != reader else { return false }
        reader = now
        forget()
        return true
    }

    private func reloadListing() async {
        if listings[column] != nil { await reload() }
    }

    func suggested(_ idea: YuvaIdea) async {
        details[idea.id] = nil
        forget()
        await reload()
    }

    func failed(_ error: Error, idea: String? = nil) async {
        let code = (error as? YuvaError)?.code
        if code == "sign_in_required" { return askToSignIn() }
        if await wentOff(error) { return }
        message = RoadmapFailure.text(error)
        switch code {
        case "idea_closed", "discussion_locked", "not_found":
            if let idea { await loadIdea(idea) }
        case "suggestions_off":
            await reload()
        default:
            break
        }
    }

    private func askToSignIn() {
        reader = nil
        message = L.t("roadmap.signIn")
        onSignInRequired?()
    }

    private func forget() {
        epoch += 1
        listings = listings.filter { $0.key == column }
    }

    private func wentOff(_ error: Error) async -> Bool {
        guard (error as? YuvaError)?.isOff == true else { return false }
        board = nil
        epoch += 1
        listings = [column: Listing(notice: .off)]
        await client.refreshAfterPageWentOff()
        return true
    }

    func forgetChanges(_ ideas: [YuvaIdea]) {
        for idea in ideas { changed[idea.id] = nil }
    }

    private func patch(_ idea: YuvaIdea) {
        changed[idea.id] = idea
        for key in listings.keys {
            if let index = listings[key]?.items.firstIndex(where: { $0.id == idea.id }) { listings[key]?.items[index] = idea }
        }
        details[idea.id]?.idea = idea
    }
}

extension RoadmapModel: Hashable {
    nonisolated static func == (left: RoadmapModel, right: RoadmapModel) -> Bool { left === right }
    nonisolated func hash(into hasher: inout Hasher) { hasher.combine(ObjectIdentifier(self)) }
}

@MainActor
@Observable
final class SuggestModel {
    static let minimumTitle = 3
    static let maximumTitle = 200
    static let maximumBody = 20_000
    static let similarCount = 3

    var title = ""
    var body = ""
    private var found: [YuvaIdea] = []
    private(set) var sending = false
    private(set) var failure: String?
    private(set) var sent: YuvaIdea?
    private let roadmap: RoadmapModel
    private let pause: Duration
    private var key = RetryKey()
    private var search: Task<Void, Never>?

    init(roadmap: RoadmapModel, pause: Duration = .milliseconds(300)) {
        self.roadmap = roadmap
        self.pause = pause
    }

    var similar: [YuvaIdea] { found.map { roadmap.changed[$0.id] ?? $0 } }

    private var trimmedTitle: String { title.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var trimmedBody: String { body.trimmingCharacters(in: .whitespacesAndNewlines) }

    var canSend: Bool {
        !sending && trimmedTitle.unicodeScalars.count >= Self.minimumTitle
            && trimmedTitle.unicodeScalars.count <= Self.maximumTitle
            && !trimmedBody.isEmpty && trimmedBody.unicodeScalars.count <= Self.maximumBody
    }

    func titleChanged() {
        search?.cancel()
        let term = String(String.UnicodeScalarView(trimmedTitle.unicodeScalars.prefix(Self.maximumTitle)))
        guard term.unicodeScalars.count >= Self.minimumTitle else {
            found = []
            return
        }
        search = Task { [weak self, pause, client = roadmap.client] in
            try? await Task.sleep(for: pause)
            guard !Task.isCancelled else { return }
            let found = try? await client.ideas(query: term, sort: .top, limit: Self.similarCount)
            guard !Task.isCancelled, let found else { return }
            let ideas = Array(found.items.prefix(Self.similarCount))
            self?.roadmap.forgetChanges(ideas)
            self?.found = ideas
        }
    }

    func send() async {
        guard canSend else { return }
        sending = true
        failure = nil
        defer { sending = false }
        do {
            let (title, body) = (trimmedTitle, trimmedBody)
            let idea = try await roadmap.client.suggestIdea(
                title: title, body: body, idempotencyKey: key.value(for: title, body))
            sent = idea
            await roadmap.suggested(idea)
        } catch {
            failure = RoadmapFailure.text(error)
            await roadmap.failed(error)
            roadmap.message = nil
        }
    }
}
