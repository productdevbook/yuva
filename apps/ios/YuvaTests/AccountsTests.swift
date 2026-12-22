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

    /// Starts a refresh that is answered when the gate is opened; what is sent after it is answered at once.
    private func heldRefresh(_ accounts: Accounts) async -> (refresh: Task<Void, Never>, gate: Gate) {
        await yuva.expireAccess()
        let gate = await yuva.hold("/oauth/token")
        let sent = await yuva.count("/oauth/token")
        let refresh = Task { await accounts.refresh(id("m1")) }
        while await yuva.count("/oauth/token") == sent { await Task.yield() }
        await yuva.holdNoMore("/oauth/token")
        return (refresh, gate)
    }

    @Test func signingInAgainDuringASignOutKeepsTheNewSignIn() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        let (refresh, gate) = await heldRefresh(accounts)
        let signOut = Task { await accounts.signOut(id("m1")) }
        while !accounts.items.isEmpty { await Task.yield() }
        let asked = await yuva.count("/v1/me")
        let signIn = Task { try await self.signIn(accounts) }
        while await yuva.count("/v1/me") == asked { await Task.yield() }
        await gate.open()
        try await signIn.value
        await refresh.value
        await signOut.value
        #expect(try tokens.value(Tokens.self, for: id("m1"))?.refresh == "rt2")
        #expect(await yuva.liveGrants == 1)
        let again = self.accounts()
        await again.refreshAll()
        #expect(again.items.map(\.state) == [.active])
    }

    @Test func aSignOutCutShortByTheEndOfTheAppReachesTheServerLater() async throws {
        let first = accounts()
        try await signIn(first)
        let (refresh, gate) = await heldRefresh(first)
        let signOut = Task { await first.signOut(id("m1")) }
        while !first.items.isEmpty { await Task.yield() }
        #expect(try revocations.keys().count == 1)
        await accounts().refreshAll()
        #expect(await yuva.liveGrants == 0)
        await gate.open()
        await refresh.value
        await signOut.value
    }

    @Test func aNewSignInThatCannotBeSavedLeavesTheOldOne() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        tokens.refuseWrites(1)
        await #expect(throws: KeychainError.self) { try await signIn(accounts) }
        #expect(await yuva.forms("/oauth/revoke").map { $0["token"] } == ["rt2"])
        #expect(try revocations.keys().isEmpty)
        #expect(try tokens.value(Tokens.self, for: id("m1"))?.refresh == "rt1")
        await accounts.refresh(id("m1"))
        #expect(accounts.items.map(\.state) == [.active])
    }

    @Test func aLateAnswerDoesNotUndoASignOut() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        let gate = await yuva.hold("/v1/me")
        let sent = await yuva.count("/v1/me")
        let late = Task { await accounts.refresh(id("m1")) }
        while await yuva.count("/v1/me") == sent { await Task.yield() }
        await yuva.holdNoMore("/v1/me")
        await yuva.endGrants(of: "m1")
        await accounts.refresh(id("m1"))
        #expect(accounts.items.map(\.state) == [.signedOut])
        await gate.open()
        await late.value
        #expect(accounts.items.map(\.state) == [.signedOut])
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

    @Test func tokensWithoutAListAreRevoked() async throws {
        try await signIn(accounts())
        try FileManager.default.removeItem(at: file.folder)
        let again = accounts()
        #expect(try tokens.keys().isEmpty)
        await again.refreshAll()
        #expect(await yuva.liveGrants == 0)
        #expect(try revocations.keys().isEmpty)
    }

    @Test func aSignOutThatCannotBeSavedReachesTheServerLater() async throws {
        let first = accounts()
        try await signIn(first)
        await yuva.change { $0.offline = true }
        revocations.refuseWrites(2)
        await first.signOut(id("m1"))
        #expect(first.items.isEmpty)
        #expect(try tokens.keys() == [id("m1")])
        await yuva.change { $0.offline = false }
        await first.refreshAll()
        #expect(await yuva.liveGrants == 0)
        #expect(try tokens.keys().isEmpty)
    }

    @Test func aSignOutThatCannotBeSavedSurvivesARestart() async throws {
        let first = accounts()
        try await signIn(first)
        await yuva.change { $0.offline = true }
        revocations.refuseWrites(3)
        await first.signOut(id("m1"))
        _ = accounts()
        #expect(try tokens.keys() == [id("m1")])
        await yuva.change { $0.offline = false }
        let again = accounts()
        #expect(again.items.isEmpty)
        await again.refreshAll()
        #expect(await yuva.liveGrants == 0)
        #expect(try tokens.keys().isEmpty)
    }

    @Test func aSignInCutShortByTheEndOfTheAppIsRevoked() async throws {
        let first = accounts()
        let gate = await yuva.hold("/v1/me")
        let signIn = Task { try await self.signIn(first) }
        while await yuva.count("/v1/me") == 0 { await Task.yield() }
        await first.refreshAll()
        #expect(await yuva.liveGrants == 1)
        await accounts().refreshAll()
        #expect(await yuva.liveGrants == 0)
        await gate.open()
        _ = await signIn.result
    }

    @Test func aSignInThatCannotBeNotedIsEndedAtOnce() async throws {
        let accounts = accounts()
        revocations.refuseWrites(1)
        await #expect(throws: SignInError.self) { try await signIn(accounts) }
        #expect(await yuva.count("/v1/me") == 0)
        #expect(await yuva.liveGrants == 0)
        #expect(accounts.items.isEmpty)
    }

    @Test func aNoteThatCannotBeDeletedDoesNotEndTheSignIn() async throws {
        let first = accounts()
        revocations.refuseDeletes(1)
        try await signIn(first)
        #expect(try revocations.keys().count == 1)
        await yuva.expireAccess()
        await first.refreshAll()
        await first.refreshAll()
        let again = accounts()
        await again.refreshAll()
        #expect(again.items.map(\.state) == [.active])
        #expect(await yuva.liveGrants == 1)
        await again.signOut(id("m1"))
        await again.refreshAll()
        #expect(await yuva.liveGrants == 0)
        #expect(try revocations.keys().isEmpty)
    }

    @Test func aFinishedSignInLeavesNoRevocation() async throws {
        let accounts = accounts()
        try await signIn(accounts)
        #expect(try revocations.keys().isEmpty)
        await accounts.refreshAll()
        #expect(accounts.items.map(\.state) == [.active])
        #expect(await yuva.liveGrants == 1)
    }
}
