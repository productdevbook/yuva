import Foundation
import Testing
@testable import Yuva

@MainActor
struct AccountsTests {
    private let yuva = FakeYuva()
    private let tokens = MemoryStore()
    private let revocations = MemoryStore()
    private let clock = TestClock()
    private let file = AccountFile(folder: .temporaryDirectory.appending(path: UUID().uuidString))

    private func accounts() -> Accounts {
        Accounts(.init(transport: yuva, tokens: tokens, revocations: revocations, file: file, clock: clock.session))
    }

    private func signIn(_ accounts: Accounts, as member: String = "m1") async throws {
        try await accounts.signIn(at: "support.example.com", deviceName: "iPhone") { try await yuva.approve($0, member: member) }
    }

    private func id(_ member: String) -> String { "https://support.example.com#\(member)" }

    @Test func signInAddsTheWorkspaceAndSurvivesARestart() async throws {
        let first = accounts()
        try await signIn(first)
        try await signIn(first, as: "m2")
        let again = accounts()
        #expect(again.items.map(\.workspaceName) == ["Acme", "Globex"])
        #expect(again.items.map(\.unread) == [3, 0])
        #expect(again.items.first?.role == .unknown)
        #expect(again.selection == id("m2"))
        #expect(again.servers.count == 1)
        await again.refreshAll()
        #expect(again.items.allSatisfy { $0.state == .active })
        #expect(again.troubles.isEmpty)
    }

    @Test func savedListHoldsNoTokenAndStaysOutOfBackups() async throws {
        try await signIn(accounts())
        let text = try String(contentsOf: file.folder.appending(path: "accounts.json"), encoding: .utf8)
        #expect(!text.contains("rt1") && !text.contains("at1"))
        #expect(try file.folder.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup == true)
    }

    @Test func signingInAgainReplacesTheGrant() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        try await signIn(accounts)
        #expect(accounts.items.count == 1)
        #expect(await yuva.forms("/oauth/revoke").map { $0["token"] } == ["rt1"])
        #expect(await yuva.liveGrants == 1)
        await accounts.refresh(id("m1"))
        #expect(accounts.items.first?.state == .active)
    }

    @Test func aSignInThatCannotReadThePersonLeavesNothingBehind() async throws {
        let accounts = accounts()
        await yuva.change { $0.meProblem = (403, "forbidden") }
        await #expect(throws: SignInError.refused("no")) { try await signIn(accounts) }
        #expect(accounts.items.isEmpty)
        #expect(try tokens.keys().isEmpty)
        #expect(await yuva.liveGrants == 0)
    }

    @Test func signOutRevokesOnlyThatWorkspace() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        try await signIn(accounts, as: "m2")
        await accounts.signOut(id("m2"))
        #expect(accounts.items.map(\.memberID) == ["m1"])
        #expect(accounts.selection == nil)
        #expect(try tokens.keys() == [id("m1")])
        #expect(await yuva.forms("/oauth/revoke").map { $0["token"] } == ["rt2"])
        #expect(try revocations.keys().isEmpty)
    }

    @Test func signOutOfflineReachesTheServerLater() async throws {
        let first = accounts()
        try await signIn(first)
        await yuva.change { $0.offline = true }
        await first.signOut(id("m1"))
        #expect(first.items.isEmpty)
        #expect(try tokens.keys().isEmpty)
        #expect(await yuva.liveGrants == 1)
        await yuva.change { $0.offline = false }
        await accounts().refreshAll()
        #expect(await yuva.liveGrants == 0)
        #expect(try revocations.keys().isEmpty)
    }

    @Test func invalidGrantSignsOutThatWorkspaceOnly() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        try await signIn(accounts, as: "m2")
        await yuva.endGrants(of: "m1")
        await accounts.refreshAll()
        #expect(accounts.items.map(\.state) == [.signedOut, .active])
        try await signIn(accounts)
        #expect(accounts.items.map(\.state) == [.active, .active])
    }

    @Test func aFormerMemberLosesTheWorkspace() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        await yuva.change { $0.meProblem = (403, "not_a_member") }
        await accounts.refreshAll()
        #expect(accounts.items.isEmpty)
        #expect(accounts.removed?.workspaceName == "Acme")
        #expect(try tokens.keys().isEmpty)
    }

    @Test func aMissingMembershipCountsAsNotAMember() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        await yuva.change { $0.members = [FakeYuva.Member(workspace: "w2", id: "m2", name: "Globex")] }
        await accounts.refreshAll()
        #expect(accounts.items.isEmpty)
        #expect(accounts.removed?.workspaceName == "Acme")
    }

    @Test func singleSignOnIsAskedForAndClears() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        await yuva.change { $0.meProblem = (403, "sso_required") }
        await accounts.refreshAll()
        #expect(accounts.items.first?.state == .ssoRequired)
        await yuva.change { $0.meProblem = nil }
        await accounts.refreshAll()
        #expect(accounts.items.first?.state == .active)
    }

    @Test func offlineKeepsWhatWasLoaded() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        await yuva.change { $0.offline = true }
        await accounts.refreshAll()
        #expect(accounts.items.first?.unread == 3)
        #expect(accounts.items.first?.state == .active)
        #expect(accounts.troubles[id("m1")] == .offline)
    }

    @Test func tokensWithoutAListAreDeleted() throws {
        try tokens.set(Tokens(access: "a", refresh: "r", expiresAt: .now), for: "old")
        _ = accounts()
        #expect(try tokens.keys().isEmpty)
    }
}
