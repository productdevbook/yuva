package dev.yuva

import java.util.Locale
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GreetingTest {
    private val locale = Locale.getDefault()
    private val server = FakeServer().apply { greetings = mapOf("de" to "Hallo", "tr" to "Merhaba") }

    @After
    fun restore() = Locale.setDefault(locale)

    private fun use(tag: String) = Locale.setDefault(Locale.forLanguageTag(tag))

    @Test
    fun theGreetingFollowsTheAppsLanguage() = runBlocking {
        val client = client(server, MemoryStore())
        use("de")
        assertEquals("Hallo", client.start().inbox.branding.greeting)
        use("tr")
        assertEquals("Merhaba", client.start().inbox.branding.greeting)
        assertEquals("Merhaba", client.publicInbox().branding.greeting)
        use("fr")
        assertNull(client.start().inbox.branding.greeting)
    }

    @Test
    fun withoutANetworkTheFormerGreetingStays() = runBlocking {
        val client = client(server, MemoryStore())
        use("de")
        client.start()
        use("tr")
        server.offline = true
        assertEquals("Hallo", client.start().inbox.branding.greeting)
    }

    @Test
    fun theSocketAsksForTheAppsLanguage() {
        val client = client(server, MemoryStore())
        use("pt-BR")
        val request = client.realtimeRequest("t1")
        assertEquals("pt-BR", request.url.queryParameter("locale"))
        assertEquals("pt-BR", request.header("Accept-Language"))
        assertEquals("yuva, yuva.token.t1", request.header("Sec-WebSocket-Protocol"))

        use("en-US-x-a-very-long-private-extension")
        assertNull(client.realtimeRequest("t1").url.queryParameter("locale"))
    }
}
