package com.useyuva.app.signin

import com.useyuva.app.FakeYuva
import com.useyuva.app.MemoryStore
import com.useyuva.app.accounts.AccountFile
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.until
import java.io.File
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class SignInTest {
    @get:Rule val folder = TemporaryFolder()

    private val yuva = FakeYuva()
    private val tokens = MemoryStore()
    private val pending = MemoryStore()
    private val main = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + main)

    @After
    fun stop() {
        scope.cancel()
        main.close()
    }

    private class App(val accounts: Accounts, val signIn: SignIn)

    private fun app(): App {
        val file = AccountFile(File(folder.root, "accounts.json"))
        val accounts = Accounts(Accounts.Dependencies(yuva, tokens, MemoryStore(), file, File(folder.root, "attachments"), File(folder.root, "data"), scope))
        return App(accounts, SignIn(accounts, pending, scope) { "Pixel" })
    }

    private suspend fun App.openBrowser(): String {
        signIn.start("support.example.com")
        until { signIn.phase is SignIn.Phase.Opening }
        return (signIn.phase as SignIn.Phase.Opening).url.also { signIn.opened() }
    }

    private fun test(body: suspend () -> Unit) = runBlocking { withContext(main) { body() } }

    @Test
    fun theBrowsersAnswerAddsTheWorkspace() = test {
        val app = app()
        val callback = yuva.approve(app.openBrowser())
        app.signIn.finish(callback)
        app.signIn.returned()
        assertTrue(app.signIn.isRunning)
        until { app.signIn.isDone }
        assertFalse(app.signIn.isRunning)
        assertEquals(listOf("Acme"), app.accounts.items.map { it.workspaceName })
        assertTrue(pending.keys().isEmpty())
    }

    @Test
    fun aSignInFinishesAfterTheAppWasEnded() = test {
        val callback = yuva.approve(app().openBrowser())
        val again = app()
        again.signIn.finish(callback)
        until { again.signIn.isDone }
        assertEquals(listOf("Acme"), again.accounts.items.map { it.workspaceName })
    }

    @Test
    fun closingTheBrowserEndsTheWait() = test {
        val app = app()
        app.openBrowser()
        app.signIn.returned()
        assertFalse(app.signIn.isRunning)
        assertNull(app.signIn.error)
    }

    @Test
    fun aCallbackOfAnotherAppChangesNothing() = test {
        val app = app()
        val callback = yuva.approve(app.openBrowser())
        app.signIn.finish("yuva://oauth/callback?code=evil&state=guess&iss=https://support.example.com")
        app.signIn.finish("yuva://oauth/callback?%zz")
        assertEquals(SignIn.Phase.InBrowser, app.signIn.phase)
        assertEquals(0, yuva.count("/oauth/token"))
        app.signIn.finish(callback)
        until { app.signIn.isDone }
        app.signIn.finish(callback)
        assertEquals(1, yuva.count("/oauth/token"))
    }

    @Test
    fun aCallbackKeptBackDoesNotUndoASignOut() = test {
        val app = app()
        app.signIn.finish(yuva.approve(app.openBrowser()))
        until { app.signIn.isDone }
        val late = yuva.approve(app.openBrowser())
        app.signIn.returned()
        app.accounts.signOut(app.accounts.items.single().id)
        app.signIn.finish(late)
        assertFalse(app.signIn.isRunning)
        assertTrue(app.accounts.items.isEmpty())
        assertEquals(1, yuva.count("/oauth/token"))
    }

    @Test
    fun aRefusalIsShown() = test {
        val app = app()
        val state = OAuthClient.parameters(app.openBrowser())["state"]
        app.signIn.finish("yuva://oauth/callback?error=access_denied&state=$state&iss=https://support.example.com")
        until { app.signIn.error != null }
        assertEquals(SignInError.Denied, app.signIn.error)
        assertFalse(app.signIn.isRunning)
        yuva.offline = true
        app.signIn.start("support.example.com")
        until { !app.signIn.isRunning }
        assertEquals(SignInError.Unreachable("support.example.com"), app.signIn.error)
    }
}
