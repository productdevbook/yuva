package dev.yuva

import java.io.IOException
import java.util.Locale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private const val HOUR = 60L * 60 * 1000

class UpdateTest {
    private var calls = 0
    private var failing = false
    private var time = 0L

    private fun updates(installed: String = "1.0") = YuvaUpdates(
        null,
        CoroutineScope(SupervisorJob() + Dispatchers.IO),
        { time },
        installed,
    ) {
        calls++
        if (failing) throw IOException("offline")
        YuvaAppUpdate(prompt = true, android = YuvaStoreVersion("2.$calls"))
    }

    private fun state(
        latest: String = "2.4.0",
        minimum: String? = null,
        installed: String? = "2.3.9",
        prompt: Boolean = true,
        dismissed: String? = null,
        message: String? = null,
    ) = YuvaUpdateState.of(YuvaAppUpdate(prompt, message, YuvaStoreVersion(latest, minimum)), installed, dismissed)

    private fun version(text: String) = AppVersion.of(text)!!

    @Test
    fun versionsCompareNumberByNumber() {
        assertTrue(version("1.9") < version("1.10"))
        assertEquals(0, version("1.2").compareTo(version("1.2.0")))
        assertTrue(version("1.2") < version("1.2.0.1"))
        assertTrue(version("2") > version("1.99.99"))
    }

    @Test
    fun anythingButNumbersIsUnreadable() {
        listOf("", "1.", ".1", "1..2", "v1.2", "1.2-beta", "1.2 (3)", "-1", "+1", "١.٢", "99999999999999999999")
            .forEach { assertNull(it, AppVersion.of(it)) }
    }

    @Test
    fun aSuffixOfTheInstalledVersionIsIgnored() {
        assertEquals(YuvaUpdateState.None, state(installed = "2.4.0-debug"))
        assertEquals(YuvaUpdateState.None, state(installed = "2.4.0+build-7"))
        assertEquals(YuvaUpdateState.Required(YuvaUpdate("2.4.0")), state(minimum = "2.4", installed = "2.3-beta.1"))
    }

    @Test
    fun offersANewerVersion() {
        assertEquals(YuvaUpdateState.Available(YuvaUpdate("2.4.0")), state())
        assertEquals(YuvaUpdateState.None, state(installed = "2.4"))
        assertEquals(YuvaUpdateState.None, state(installed = "2.5.0"))
        assertEquals(YuvaUpdateState.None, state(prompt = false))
        assertEquals(YuvaUpdateState.None, YuvaUpdateState.of(null, "1.0", null))
        assertEquals(YuvaUpdateState.None, YuvaUpdateState.of(YuvaAppUpdate(prompt = true), "1.0", null))
    }

    @Test
    fun aVersionBelowTheMinimumIsRequiredWhateverElseIsSet() {
        val required = YuvaUpdateState.Required(YuvaUpdate("2.4.0"))
        assertEquals(required, state(minimum = "2.4.0", prompt = false, dismissed = "2.4.0"))
        assertEquals(YuvaUpdateState.None, state(minimum = "2.4.0", installed = "2.4.0"))
        assertEquals(YuvaUpdateState.Available(YuvaUpdate("2.4.0")), state(minimum = "2.0", installed = "2.0.0"))
    }

    @Test
    fun aDismissedVersionStaysQuietUntilANewerOne() {
        assertEquals(YuvaUpdateState.None, state(dismissed = "2.4"))
        assertTrue(state(dismissed = "2.3.0") is YuvaUpdateState.Available)
        assertTrue(state(latest = "2.4.1", dismissed = "2.4.0") is YuvaUpdateState.Available)
    }

    @Test
    fun unreadableVersionsNeverPrompt() {
        assertEquals(YuvaUpdateState.None, state(minimum = "9.0", installed = null))
        assertEquals(YuvaUpdateState.None, state(minimum = "9.0", installed = "dev"))
        assertEquals(YuvaUpdateState.None, state(latest = "next"))
        assertTrue(state(minimum = "next") is YuvaUpdateState.Available)
    }

    @Test
    fun theMessageReplacesTheTextUnlessItIsBlank() {
        assertEquals(YuvaUpdateState.Available(YuvaUpdate("2.4.0", "Better maps")), state(message = "Better maps"))
        assertEquals(YuvaUpdateState.Available(YuvaUpdate("2.4.0")), state(message = " \n"))
    }

    @Test
    fun anInboxDecodesWhateverTheUpdateLooksLike() {
        fun decode(update: String) =
            YuvaClient.json.decodeFromString<YuvaInbox>("""{"id":"i1","name":"Acme"$update}""").appUpdate

        assertEquals(
            YuvaAppUpdate(true, "Hi", YuvaStoreVersion("2.4.0", "2.0.0")),
            decode(
                ""","app_update":{"prompt":true,"message":"Hi","ios":{"latest_version":"9"},""" +
                    """"android":{"latest_version":"2.4.0","minimum_version":"2.0.0","later":1}}""",
            ),
        )
        assertEquals(YuvaAppUpdate(prompt = true), decode(""","app_update":{"prompt":true}"""))
        assertNull(decode(""))
        assertNull(decode(""","app_update":null"""))
        assertNull(decode(""","app_update":["soon"]"""))
        assertNull(decode(""","app_update":{"prompt":true,"android":[]}"""))
    }

    @Test
    fun laterHidesThisVersionAndIsSaved() = runBlocking {
        val updates = updates()
        updates.check()
        assertEquals(YuvaUpdateState.Available(YuvaUpdate("2.1")), updates.state.value)

        updates.dismiss()
        assertEquals(YuvaUpdateState.None, updates.state.value)

        time = HOUR
        updates.check()
        assertEquals(YuvaUpdateState.Available(YuvaUpdate("2.2")), updates.state.value)

        val saved = mutableListOf<String>()
        UpdateDismissals({ saved.add(it) }, null).dismiss("2.4.0")
        assertEquals(listOf("2.4.0"), saved)
    }

    @Test
    fun aRequiredUpdateCannotBeDismissed() {
        val updates = updates()
        updates.apply(YuvaAppUpdate(android = YuvaStoreVersion("2.0", "2.0")))
        updates.dismiss()
        assertEquals(YuvaUpdateState.Required(YuvaUpdate("2.0")), updates.state.value)
        assertEquals(updates.state.value, updates.dismissals.prompt(updates.state.value))

        updates.apply(YuvaAppUpdate(android = YuvaStoreVersion("2.0")))
        assertEquals(YuvaUpdateState.None, updates.state.value)
    }

    @Test
    fun anOpenedStorePageIsNotOfferedAgainUntilANewerVersion() {
        val dismissals = UpdateDismissals({}, null)
        val offer = YuvaUpdateState.Available(YuvaUpdate("2.0"))
        assertEquals(offer, dismissals.prompt(offer))

        dismissals.openedVersion = "2.0"
        assertEquals(YuvaUpdateState.None, dismissals.prompt(offer))
        assertTrue(dismissals.prompt(YuvaUpdateState.Available(YuvaUpdate("2.1"))) is YuvaUpdateState.Available)
    }

    @Test
    fun checksAtMostOnceAnHour() = runBlocking {
        val updates = updates()
        List(5) { async(Dispatchers.IO) { updates.check() } }.awaitAll()
        assertEquals(1, calls)

        time = HOUR - 1
        updates.check()
        assertEquals(1, calls)

        time = HOUR
        updates.check()
        assertEquals(2, calls)
    }

    @Test
    fun aFailedCheckShowsNothingAndKeepsAnEarlierAnswer() = runBlocking {
        failing = true
        val updates = updates()
        updates.check()
        assertEquals(YuvaUpdateState.None, updates.state.value)

        failing = false
        time = HOUR
        updates.check()
        failing = true
        time = 2 * HOUR
        updates.check()
        assertEquals(3, calls)
        assertEquals(YuvaUpdateState.Available(YuvaUpdate("2.2")), updates.state.value)
    }

    @Test
    fun theCheckNeedsNoSessionAndCreatesNone() = runBlocking {
        val server = FakeServer()
        server.inboxExtra = ""","app_update":{"prompt":true,"android":{"latest_version":"2.4.0"}}"""
        val store = MemoryStore()
        var asked = false
        val client = client(server, store) {
            asked = true
            IDENTITY_TOKEN
        }

        client.updates.check()

        assertEquals(listOf(Recorded("GET", "/client/v1/channels/pk", null, null)), server.requests)
        assertEquals(listOf<String?>(Locale.getDefault().toLanguageTag()), server.languages)
        assertFalse(asked)
        assertNull(client.session)
        assertNull(store.load().token)
    }

    @Test
    fun anInboxUpdateBringsTheNewAnswer() {
        val updates = updates()
        val inbox = YuvaClient.json.decodeFromString<YuvaInbox>(
            """{"id":"i1","name":"Acme","app_update":{"prompt":true,"android":{"latest_version":"3.0"}}}""",
        )
        updates.apply(inbox.appUpdate)
        assertEquals(YuvaUpdateState.Available(YuvaUpdate("3.0")), updates.state.value)

        updates.apply(null)
        assertEquals(YuvaUpdateState.None, updates.state.value)
    }
}
