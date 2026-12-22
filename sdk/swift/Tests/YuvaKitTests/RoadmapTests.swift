import Foundation
import Testing
@testable import YuvaKit

private let channel = "/client/v1/channels/pk"
private let vote = "/client/v1/discussion-posts/p1/vote"

private func board(_ suggestions: String = "open") -> String {
    #"{"name":"Acme roadmap","description":"What we build","url":"https://r.example","suggestions":"\#(suggestions)","#
        + #""stages":{"ideas":2,"planned":1,"in_progress":0,"shipped":4}}"#
}

private func idea(_ id: String = "i1", _ extra: String = "", stage: String = "ideas", votes: Int = 3) -> String {
    #"{"id":"\#(id)","kind":"idea","stage":"\#(stage)","page":"","title":"Dark mode","opening_post_id":"p1","body":"Please","#
        + #""body_html":"<p>Please &amp; thanks</p>","author":{"kind":"reader","initials":"A","deleted":false},"state":"published","#
        + #""locked":false,"votes":\#(votes),"reply_count":1,"created_at":"2026-01-01T00:00:00Z","last_activity_at":"2026-01-01T00:00:00Z"\#(extra)}"#
}

private func post(_ extra: String = "", kind: String = "member", votes: Int = 4) -> String {
    #"{"id":"r1","discussion_id":"i1","opening":false,"body":"Soon","body_html":"<p>Soon</p>","author":{"kind":"\#(kind)","name":"Eda","#
        + #""initials":"E","deleted":false},"state":"published","votes":\#(votes),"accepted":false,"deleted":false,"#
        + #""created_at":"2026-01-01T00:00:00Z"\#(extra)}"#
}

private func items(_ ideas: String..., cursor: String? = nil) -> String {
    #"{"items":[\#(ideas.joined(separator: ","))]\#(cursor.map { #","next_cursor":"\#($0)""# } ?? "")}"#
}

private func problem(_ status: Int, _ code: String) -> String { #"{"status":\#(status),"code":"\#(code)"}"# }

private final class SignIn: @unchecked Sendable { var done = false }

@MainActor
@Suite struct RoadmapTests {
    private let server = FakeServer()

    init() {
        server.reply("GET \(channel)/roadmap", 200, board())
        server.reply("GET \(channel)/discussions", 200, items(idea()))
        server.reply("GET \(channel)/discussions/i1", 200, #"{"discussion":\#(idea()),"posts":[\#(post())]}"#)
    }

    private func identified() async throws -> YuvaClient {
        let client = makeClient(server, store: MemoryStore(), identity: { identityToken })
        try await client.start()
        return client
    }

    private func anonymous() -> YuvaClient { makeClient(server, store: MemoryStore()) }

    private func calls(_ method: String, _ suffix: String) -> [Recorded] {
        server.requests.filter { $0.method == method && $0.path.hasSuffix(suffix) }
    }

    private func opened(_ client: YuvaClient, signIn: (@MainActor () -> Void)? = nil) async -> RoadmapModel {
        let model = RoadmapModel(client: client, onSignInRequired: signIn)
        await model.load()
        return model
    }

    @Test func readingCreatesNoVisitor() async throws {
        let model = await opened(anonymous())
        #expect(model.board?.stages[.shipped] == 4)
        #expect(model.listing.items.map(\.id) == ["i1"])
        #expect(!model.identified)
        #expect(!server.requests.contains { $0.method == "POST" || $0.bearer != nil })
        #expect(calls("GET", "/discussions")[0].query == ["kind": "idea", "stage": "ideas", "sort": "top", "limit": "20"])
    }

    @Test func readingCarriesTheSessionOfAnIdentifiedUser() async throws {
        let model = await opened(try await identified())
        #expect(model.identified)
        #expect(calls("GET", "/discussions")[0].bearer == "t1")
    }

    @Test func unknownValuesFallBackToSafeOnes() throws {
        let decoded = try YuvaJSON.decoder.decode(YuvaIdea.self, from: Data(idea("i1", stage: "parked").utf8))
        #expect(decoded.stage == .closed && !decoded.canVote)
        let settings = try YuvaJSON.decoder.decode(YuvaRoadmap.self, from: Data(board("lottery").utf8))
        #expect(settings.suggestions == .off)
        let reply = try YuvaJSON.decoder.decode(YuvaIdeaPost.self, from: Data(post(kind: "robot").utf8))
        #expect(reply.author.kind == .anonymous)
    }

    @Test func stagesAndSortReadTheirOwnList() async throws {
        let model = await opened(anonymous())
        server.reply("GET \(channel)/discussions", 200, items(idea("i2", stage: "in_progress"), cursor: "n"))
        model.stage = .inProgress
        model.sort = .new
        await model.load()
        #expect(calls("GET", "/discussions").last?.query["stage"] == "in_progress")
        #expect(calls("GET", "/discussions").last?.query["sort"] == "new")
        server.reply("GET \(channel)/discussions", 200, items(idea("i2"), idea("i3")))
        await model.loadMore()
        #expect(model.listing.items.map(\.id) == ["i2", "i3"])
        #expect(calls("GET", "/discussions").last?.query["cursor"] == "n")
        model.stage = .ideas
        model.sort = .top
        #expect(model.listing.items.map(\.id) == ["i1"])
    }

    @Test func aVoteMovesTheListAndTheIdea() async throws {
        let model = await opened(try await identified())
        await model.loadIdea("i1")
        server.reply("PUT " + vote, 200, post(#","voted":true"#, votes: 9))
        await model.vote(model.listing.items[0])
        #expect(model.listing.items[0].voted && model.listing.items[0].votes == 9)
        #expect(model.details["i1"]?.idea.votes == 9)
        server.reply("DELETE " + vote, 200, post(votes: 8))
        await model.vote(model.listing.items[0])
        #expect(!model.listing.items[0].voted && model.listing.items[0].votes == 8)
    }

    @Test(arguments: [(500, "internal", "roadmap.sendFailed"), (429, "rate_limited", "email.tooMany"), (409, "idea_closed", "roadmap.sendFailed")])
    func aFailedVoteGoesBack(_ status: Int, _ code: String, _ text: String) async throws {
        let model = await opened(try await identified())
        server.reply("PUT " + vote, status, problem(status, code))
        await model.vote(model.listing.items[0])
        #expect(!model.listing.items[0].voted && model.listing.items[0].votes == 3)
        #expect(model.message == L.t(text))
    }

    @Test func aVoteWithoutANetworkSaysSo() async throws {
        let model = await opened(try await identified())
        server.setOffline(true)
        await model.vote(model.listing.items[0])
        #expect(model.listing.items[0].votes == 3)
        #expect(model.message == L.t("roadmap.offline"))
    }

    @Test func ownShippedAndWaitingIdeasHaveNoVote() async throws {
        let model = await opened(try await identified())
        for json in [idea("i1", #","mine":true"#), idea(stage: "shipped"), idea(stage: "closed")] {
            let decoded = try YuvaJSON.decoder.decode(YuvaIdea.self, from: Data(json.utf8))
            #expect(!decoded.canVote)
            await model.vote(decoded)
        }
        #expect(calls("PUT", "/vote").isEmpty)
    }

    @Test func anAnonymousUserIsAskedToSignIn() async throws {
        var asked = 0
        let model = await opened(anonymous()) { asked += 1 }
        await model.vote(model.listing.items[0])
        #expect(asked == 1)
        #expect(model.message == L.t("roadmap.signIn"))
        #expect(await !model.reply(to: "i1", "Hi"))
        #expect(await !model.mayWrite())
        #expect(asked == 3)
        #expect(!server.requests.contains { $0.method != "GET" })
        await #expect { try await model.client.suggestIdea(title: "Idea", body: "Text") } throws: {
            ($0 as? YuvaError)?.code == "sign_in_required"
        }
    }

    private func signedInAfterwards() async throws -> RoadmapModel {
        let signIn = SignIn()
        let client = makeClient(server, store: MemoryStore(), identity: { signIn.done ? identityToken : nil })
        let model = await opened(client)
        #expect(!model.identified)
        signIn.done = true
        try await client.identify()
        return model
    }

    @Test func signingInReadsTheVisibleColumnAgain() async throws {
        let model = try await signedInAfterwards()
        server.reply("GET \(channel)/discussions", 200, items(idea("i1", #","voted":true"#)))
        #expect(await model.mayWrite())
        #expect(model.identified && model.listing.items[0].voted)
        #expect(calls("GET", "/discussions").last?.bearer != nil)
        let reads = calls("GET", "/discussions").count
        #expect(await model.mayWrite())
        #expect(calls("GET", "/discussions").count == reads)

        let opening = try await signedInAfterwards()
        let before = calls("GET", "/discussions").count
        await opening.loadIdea("i1")
        #expect(calls("GET", "/discussions").count == before + 1)
    }

    @Test func aVoteAfterSigningInStartsFromTheFreshIdea() async throws {
        let model = try await signedInAfterwards()
        server.reply("PUT " + vote, 200, post(#","voted":true"#))
        server.reply("GET \(channel)/discussions", 200, items(idea("i1", #","voted":true"#)))
        await model.vote(model.listing.items[0])
        #expect(model.listing.items[0].voted)
        #expect(calls("PUT", "/vote").isEmpty)

        server.reply("GET \(channel)/discussions", 200, items(idea()))
        let other = try await signedInAfterwards()
        await other.vote(other.listing.items[0])
        #expect(other.listing.items[0].voted && other.listing.items[0].votes == 4)
        #expect(calls("PUT", "/vote").count == 1)
    }

    @Test func theServerAskingForSignInRunsTheCallback() async throws {
        var asked = 0
        let model = await opened(try await identified()) { asked += 1 }
        server.reply("PUT " + vote, 403, problem(403, "sign_in_required"))
        await model.vote(model.listing.items[0])
        #expect(asked == 1 && !model.listing.items[0].voted)
    }

    @Test func aReplyIsSentOnceAndRetriedWithTheSameKey() async throws {
        let model = await opened(try await identified())
        await model.loadIdea("i1")
        server.reply("POST /client/v1/discussions/i1/posts", 500)
        #expect(await !model.reply(to: "i1", " Hi "))
        server.reply("POST /client/v1/discussions/i1/posts", 201, post(#","mine":true"#).replacing("published", with: "pending"))
        #expect(await model.reply(to: "i1", "Hi"))
        #expect(model.message == L.t("roadmap.waiting"))
        #expect(await model.reply(to: "i1", "Hi"))
        let sent = calls("POST", "/posts")
        #expect(sent.map { $0.body["body"] } == ["Hi", "Hi", "Hi"])
        #expect(sent[0].idempotencyKey != nil && sent[0].idempotencyKey == sent[1].idempotencyKey)
        #expect(sent[1].idempotencyKey != sent[2].idempotencyKey)
    }

    @Test func aLockedIdeaIsReadAgain() async throws {
        let model = await opened(try await identified())
        await model.loadIdea("i1")
        server.reply("POST /client/v1/discussions/i1/posts", 403, problem(403, "discussion_locked"))
        let locked = idea().replacing(#""locked":false"#, with: #""locked":true"#)
        server.reply("GET \(channel)/discussions/i1", 200, #"{"discussion":\#(locked),"posts":[]}"#)
        #expect(await !model.reply(to: "i1", "Hi"))
        #expect(model.message == L.t("roadmap.locked"))
        #expect(model.details["i1"]?.idea.locked == true)
    }

    @Test func anIdeaThatIsGoneSaysSo() async throws {
        let model = RoadmapModel(client: anonymous())
        server.reply("GET \(channel)/discussions/i1", 404, problem(404, "not_found"))
        await model.loadIdea("i1")
        #expect(model.detailNotices["i1"] == .gone)
    }

    @Test func suggestionsOffHidesSuggest() async throws {
        server.reply("GET \(channel)/roadmap", 200, board("off"))
        #expect(await !opened(anonymous()).canSuggest)
    }

    @Test func aRoadmapThatWentOffIsEmpty() async throws {
        server.reply("GET \(channel)/roadmap", 404, problem(404, "roadmap_off"))
        let client = try await identified()
        let before = server.requests.count
        let model = await opened(client)
        #expect(model.board == nil && model.listing.notice == .off)
        #expect(server.requests.dropFirst(before).contains { $0.path == "/client/v1/session" })
    }

    @Test func similarIdeasAreAtMostThree() async throws {
        let model = SuggestModel(roadmap: await opened(anonymous()), pause: .milliseconds(10))
        let before = calls("GET", "/discussions").count
        server.reply("GET \(channel)/discussions", 200, items(idea("a"), idea("b"), idea("c"), idea("d")))
        model.title = "Da"
        model.titleChanged()
        for title in ["Dar", "Dark"] {
            model.title = title
            model.titleChanged()
        }
        #expect(await until { !model.similar.isEmpty })
        #expect(model.similar.map(\.id) == ["a", "b", "c"])
        let searches = calls("GET", "/discussions").dropFirst(before)
        #expect(searches.map(\.query) == [["kind": "idea", "sort": "top", "q": "Dark", "limit": "3"]])
        model.title = "D"
        model.titleChanged()
        #expect(model.similar.isEmpty)
    }

    @Test func aVoteShowsInTheSimilarIdeas() async throws {
        let roadmap = await opened(try await identified())
        let model = SuggestModel(roadmap: roadmap, pause: .milliseconds(1))
        server.reply("PUT " + vote, 200, post(#","voted":true"#))
        model.title = "Dark"
        model.titleChanged()
        #expect(await until { !model.similar.isEmpty })
        await roadmap.vote(model.similar[0])
        #expect(model.similar[0].voted && model.similar[0].votes == 4)
    }

    @Test func aSuggestionIsSentAndTheBoardReadAgain() async throws {
        let roadmap = await opened(try await identified())
        let model = SuggestModel(roadmap: roadmap)
        model.title = " Dark mode "
        #expect(!model.canSend)
        model.body = "Please"
        #expect(model.canSend)
        server.reply("POST /client/v1/discussions", 429, problem(429, "suggestions_full"))
        await model.send()
        #expect(model.failure == L.t("email.tooMany") && model.sent == nil)
        server.reply("POST /client/v1/discussions", 201, idea("i9", #","mine":true"#).replacing("published", with: "pending"))
        let boards = calls("GET", "/roadmap").count
        await model.send()
        #expect(model.sent?.state == .pending && model.failure == nil)
        #expect(calls("GET", "/roadmap").count == boards + 1)
        let sent = calls("POST", "/discussions")
        #expect(sent.last?.body == ["kind": "idea", "title": "Dark mode", "body": "Please"])
        #expect(sent[0].idempotencyKey == sent[1].idempotencyKey)
    }

    @Test func suggestionsTurnedOffMeanwhileHideTheButton() async throws {
        let roadmap = await opened(try await identified())
        let model = SuggestModel(roadmap: roadmap)
        (model.title, model.body) = ("Dark mode", "Please")
        server.reply("POST /client/v1/discussions", 403, problem(403, "suggestions_off"))
        server.reply("GET \(channel)/roadmap", 200, board("off"))
        await model.send()
        #expect(model.failure == L.t("roadmap.sendFailed"))
        #expect(!roadmap.canSuggest)
    }

    @Test func postsAreReadAsText() {
        #expect(PostText.isPlain("<p>a<br>b</p>"))
        #expect(!PostText.isPlain("<p><a href=\"https://a.example\">a</a></p>"))
        #expect(PostText.paragraphs("<p>a &lt;b&gt;<br>\nb</p>\n<p>c &amp;lt;</p>") == "a <b>\nb\n\nc &lt;")
        #expect(PostText.plain("<ul><li>one</li><li>two &#39;x&#39;</li></ul>") == "one two 'x'")
    }
}
