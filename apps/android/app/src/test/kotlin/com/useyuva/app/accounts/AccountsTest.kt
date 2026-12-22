package com.useyuva.app.accounts

import com.useyuva.app.FakeYuva
import com.useyuva.app.MemoryStore
import com.useyuva.app.TestClock
import com.useyuva.app.accounts.Account.State
import com.useyuva.app.api.Role
import com.useyuva.app.api.Server
import com.useyuva.app.session.SecretStoreException
import com.useyuva.app.session.Tokens
import com.useyuva.app.session.value
import com.useyuva.app.signin.SignInError
import com.useyuva.app.signin.SignInException
import com.useyuva.app.until
import java.io.File
import java.util.concurrent.Executors
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class AccountsTest {
    @get:Rule val folder = TemporaryFolder()

    private val yuva = FakeYuva()
    private val tokens = MemoryStore()
    private val revocations = MemoryStore()
    private val clock = TestClock()
    private val file get() = File(folder.root, "accounts.json")
    private val main = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + main)

    @After
    fun stop() {
        scope.cancel()
        main.close()
    }

    private fun test(body: suspend () -> Unit) = runBlocking { withContext(main) { body() } }

    private fun accounts() =
        Accounts(
            Accounts.Dependencies(
                yuva, tokens, revocations, AccountFile(file), File(folder.root, "attachments"), File(folder.root, "data"), scope, clock.session,
            ),
        )

    private suspend fun Accounts.signIn(member: String = "m1") {
        val request = begin("support.example.com", null, "Pixel")
        complete(request, yuva.approve(request.url, member))
    }

    private fun id(member: String) = "https://support.example.com#$member"
    private fun saved(member: String = "m1") = tokens.value(Tokens.serializer(), id(member))?.refresh
    private fun revoked() = yuva.forms("/oauth/revoke").map { it["token"] }
    private val Accounts.states get() = items.map { it.state }

    @Test
    fun signInAddsTheWorkspaceAndSurvivesARestart() = test {
        val first = accounts()
        first.signIn()
        first.signIn("m2")
        val again = accounts()
        assertEquals(listOf("Acme", "Globex"), again.items.map { it.workspaceName })
        assertEquals(listOf(3, 0), again.items.map { it.unread })
        assertEquals(Role.UNKNOWN, again.items.first().role)
        assertEquals(id("m2"), again.selection)
        assertEquals(1, again.servers.size)
        again.refreshAll()
        assertEquals(listOf(State.Active, State.Active), again.states)
        assertTrue(again.troubles.isEmpty())
    }

    @Test
    fun theSavedListHoldsNoToken() = test {
        accounts().signIn()
        val text = file.readText()
        assertFalse("rt1" in text || "at1" in text)
    }

    @Test
    fun everyStateSurvivesARestart() {
        val account = Account(
            "a", Server("https://support.example.com"), "w1", "m1", "Acme", "Ada", "ada@example.com", Role.OWNER, 1, 2,
        )
        val states = listOf(State.Active, State.SignedOut, State.SsoRequired, State.Refused("off"), State.Refused(null))
        AccountFile(file).save(SavedAccounts(states.map { account.copy(state = it) }))
        assertEquals(states.map { account.copy(state = it) }, AccountFile(file).load()?.accounts)
    }

    @Test
    fun signingInAgainReplacesTheGrant() = test {
        val accounts = accounts()
        accounts.signIn()
        accounts.signIn()
        assertEquals(1, accounts.items.size)
        assertEquals(listOf("rt1"), revoked())
        assertEquals(1, yuva.liveGrants)
        accounts.refresh(id("m1"))
        assertEquals(listOf(State.Active), accounts.states)
    }

    @Test
    fun aSignInThatCannotReadThePersonLeavesNothingBehind() = test {
        val accounts = accounts()
        yuva.meProblem = 403 to "forbidden"
        try {
            accounts.signIn()
            fail("expected a refusal")
        } catch (refusal: SignInException) {
            assertEquals(SignInError.Refused("no"), refusal.error)
        }
        assertTrue(accounts.items.isEmpty())
        assertTrue(tokens.keys().isEmpty())
        assertEquals(0, yuva.liveGrants)
    }

    @Test
    fun signOutRevokesOnlyThatWorkspace() = test {
        val accounts = accounts()
        accounts.signIn()
        accounts.signIn("m2")
        accounts.signOut(id("m2"))
        assertEquals(listOf("m1"), accounts.items.map { it.memberId })
        assertNull(accounts.selection)
        assertEquals(listOf(id("m1")), tokens.keys())
        assertEquals(listOf("rt2"), revoked())
        assertTrue(revocations.keys().isEmpty())
    }

    @Test
    fun signOutOfflineReachesTheServerLater() = test {
        val first = accounts()
        first.signIn()
        yuva.offline = true
        first.signOut(id("m1"))
        assertTrue(first.items.isEmpty())
        assertTrue(tokens.keys().isEmpty())
        assertEquals(1, yuva.liveGrants)
        yuva.offline = false
        accounts().refreshAll()
        assertEquals(0, yuva.liveGrants)
        assertTrue(revocations.keys().isEmpty())
    }

    @Test
    fun aSignOutThatCannotBeSavedReachesTheServerAfterARestart() = test {
        val first = accounts()
        first.signIn()
        yuva.offline = true
        revocations.refusedWrites = 2
        first.signOut(id("m1"))
        assertTrue(first.items.isEmpty())
        assertTrue(revocations.keys().isEmpty())
        yuva.offline = false
        val again = accounts()
        assertTrue(again.items.isEmpty())
        assertTrue(tokens.keys().isEmpty())
        again.refreshAll()
        assertEquals(0, yuva.liveGrants)
        assertTrue(revocations.keys().isEmpty())
    }

    @Test
    fun aSignOutThatCannotBeSavedReachesTheServerWithoutARestart() = test {
        val accounts = accounts()
        accounts.signIn()
        yuva.offline = true
        revocations.refusedWrites = 2
        accounts.signOut(id("m1"))
        yuva.offline = false
        accounts.refreshAll()
        assertEquals(0, yuva.liveGrants)
        assertTrue(tokens.keys().isEmpty())
        assertTrue(revocations.keys().isEmpty())
    }

    @Test
    fun aSignInCutShortByTheEndOfTheAppIsRevoked() = test {
        yuva.meDelay = 300.milliseconds
        val first = accounts()
        val signIn = scope.launch { first.signIn() }
        until { yuva.count("/v1/me") > 0 }
        accounts().refreshAll()
        assertEquals(0, yuva.liveGrants)
        signIn.join()
    }

    @Test
    fun comingBackToTheAppDuringASignInDoesNotRevokeIt() = test {
        yuva.meDelay = 300.milliseconds
        val accounts = accounts()
        val signIn = scope.launch { accounts.signIn() }
        until { yuva.count("/v1/me") > 0 }
        accounts.refreshAll()
        signIn.join()
        assertTrue(revoked().isEmpty())
        assertEquals(1, yuva.liveGrants)
        assertTrue(revocations.keys().isEmpty())
    }

    @Test
    fun aSignInThatIsNotInTheListIsRevokedAtTheNextStart() = test {
        accounts().signIn()
        file.delete()
        val again = accounts()
        assertTrue(again.items.isEmpty())
        assertTrue(tokens.keys().isEmpty())
        again.refreshAll()
        assertEquals(listOf("rt1"), revoked())
        assertEquals(0, yuva.liveGrants)
    }

    @Test
    fun signOutGoesOnWhenItsScreenIsGone() = test {
        val accounts = accounts()
        accounts.signIn()
        val refresh = slowRefresh(accounts)
        val screen = scope.launch { accounts.signOut(id("m1")) }
        until { accounts.items.isEmpty() }
        screen.cancel()
        until { yuva.liveGrants == 0 && revocations.keys().isEmpty() }
        refresh.join()
        assertTrue(tokens.keys().isEmpty())
    }

    /** Starts a refresh whose answer takes a while; what is sent after it is answered at once. */
    private suspend fun slowRefresh(accounts: Accounts): Job {
        yuva.expireAccess()
        yuva.refreshDelay = 300.milliseconds
        val sent = yuva.count("/oauth/token")
        val refresh = scope.launch { accounts.refresh(id("m1")) }
        until { yuva.count("/oauth/token") > sent }
        yuva.refreshDelay = Duration.ZERO
        return refresh
    }

    @Test
    fun signingInAgainDuringASignOutKeepsTheNewSignIn() = test {
        val accounts = accounts()
        accounts.signIn()
        val refresh = slowRefresh(accounts)
        val signOut = scope.launch { accounts.signOut(id("m1")) }
        until { accounts.items.isEmpty() }
        accounts.signIn()
        refresh.join()
        signOut.join()
        assertEquals("rt2", saved())
        assertEquals(1, yuva.liveGrants)
        val again = accounts()
        again.refreshAll()
        assertEquals(listOf(State.Active), again.states)
    }

    @Test
    fun aSignOutCutShortByTheEndOfTheAppReachesTheServerLater() = test {
        val first = accounts()
        first.signIn()
        val refresh = slowRefresh(first)
        val signOut = scope.launch { first.signOut(id("m1")) }
        until { first.items.isEmpty() }
        assertEquals(1, revocations.keys().size)
        accounts().refreshAll()
        assertEquals(0, yuva.liveGrants)
        refresh.join()
        signOut.join()
    }

    @Test
    fun aNewSignInThatCannotBeSavedLeavesTheOldOne() = test {
        val accounts = accounts()
        accounts.signIn()
        tokens.refusedWrites = 1
        try {
            accounts.signIn()
            fail("expected a failure")
        } catch (_: SecretStoreException) {
        }
        assertEquals(listOf("rt2"), revoked())
        assertTrue(revocations.keys().isEmpty())
        assertEquals("rt1", saved())
        accounts.refresh(id("m1"))
        assertEquals(listOf(State.Active), accounts.states)
    }

    @Test
    fun aLateAnswerDoesNotUndoASignOut() = test {
        val accounts = accounts()
        accounts.signIn()
        yuva.meDelay = 300.milliseconds
        val sent = yuva.count("/v1/me")
        val late = scope.launch { accounts.refresh(id("m1")) }
        until { yuva.count("/v1/me") > sent }
        yuva.meDelay = Duration.ZERO
        yuva.endGrants("m1")
        accounts.refresh(id("m1"))
        assertEquals(listOf(State.SignedOut), accounts.states)
        late.join()
        assertEquals(listOf(State.SignedOut), accounts.states)
    }

    @Test
    fun invalidGrantSignsOutThatWorkspaceOnly() = test {
        val accounts = accounts()
        accounts.signIn()
        accounts.signIn("m2")
        yuva.endGrants("m1")
        accounts.refreshAll()
        assertEquals(listOf(State.SignedOut, State.Active), accounts.states)
        accounts.signIn()
        assertEquals(listOf(State.Active, State.Active), accounts.states)
    }

    @Test
    fun aFormerMemberLosesTheWorkspace() = test {
        val accounts = accounts()
        accounts.signIn()
        yuva.meProblem = 403 to "not_a_member"
        accounts.refreshAll()
        assertTrue(accounts.items.isEmpty())
        assertEquals("Acme", accounts.removed?.workspaceName)
        assertTrue(tokens.keys().isEmpty())
    }

    @Test
    fun aMissingMembershipCountsAsNotAMember() = test {
        val accounts = accounts()
        accounts.signIn()
        yuva.members = listOf(FakeYuva.Member("w2", "m2", "Globex"))
        accounts.refreshAll()
        assertTrue(accounts.items.isEmpty())
        assertEquals("Acme", accounts.removed?.workspaceName)
    }

    @Test
    fun singleSignOnIsAskedForAndClears() = test {
        val accounts = accounts()
        accounts.signIn()
        yuva.meProblem = 403 to "sso_required"
        accounts.refreshAll()
        assertEquals(listOf(State.SsoRequired), accounts.states)
        yuva.meProblem = null
        accounts.refreshAll()
        assertEquals(listOf(State.Active), accounts.states)
    }

    @Test
    fun appsTurnedOffKeepTheWorkspace() = test {
        val accounts = accounts()
        accounts.signIn()
        yuva.meProblem = 403 to "member_apps_disabled"
        accounts.refreshAll()
        assertEquals(listOf(State.Refused("no")), accounts.states)
        assertEquals("rt1", saved())
    }

    @Test
    fun offlineKeepsWhatWasLoaded() = test {
        val accounts = accounts()
        accounts.signIn()
        yuva.offline = true
        accounts.refreshAll()
        assertEquals(3, accounts.items.first().unread)
        assertEquals(listOf(State.Active), accounts.states)
        assertEquals(Accounts.Trouble.Offline, accounts.troubles[id("m1")])
    }}
