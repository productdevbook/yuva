package com.useyuva.app.api

import com.useyuva.app.FakeYuva
import com.useyuva.app.signin.ServerCheck
import com.useyuva.app.signin.SignInError
import com.useyuva.app.signin.SignInException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class ServerTest {
    private val yuva = FakeYuva()

    private fun refusal(entered: String) = assertThrows(SignInException::class.java) { Server.originOf(entered) }.error

    private fun checked(entered: String = "support.example.com") = assertThrows(SignInException::class.java) {
        runBlocking { ServerCheck(yuva).run(entered) }
    }.error

    @Test
    fun addressAsTyped() {
        mapOf(
            "support.example.com" to "https://support.example.com",
            "  https://Support.Example.com/inbox?x=1#y " to "https://support.example.com",
            "https://support.example.com:443/" to "https://support.example.com",
            "support.example.com:8443" to "https://support.example.com:8443",
        ).forEach { (entered, origin) -> assertEquals(origin, Server.originOf(entered)) }
    }

    @Test
    fun onlyHttps() {
        assertEquals(SignInError.NotSecure, refusal("http://support.example.com"))
        assertEquals(SignInError.NotAnAddress, refusal("https://"))
        assertEquals(SignInError.NotAnAddress, refusal("not an address"))
        assertEquals(SignInError.NotAnAddress, refusal("https://ada:secret@support.example.com"))
    }

    @Test
    fun nameAndEndpoint() {
        assertEquals("useyuva.com", Server(Server.HOSTED).name)
        assertEquals("support.example.com", Server("https://support.example.com").name)
        assertEquals("support.example.com:8443", Server("https://support.example.com:8443").name)
        assertEquals("https://support.example.com/yuva/v1/me", Server("https://support.example.com/yuva/").endpoint("/v1/me").toString())
    }

    @Test
    fun acceptsAServerWithMemberApps() = runBlocking {
        assertEquals("https://support.example.com", ServerCheck(yuva).run("support.example.com/").issuer)
    }

    @Test
    fun unreachable() {
        yuva.offline = true
        assertEquals(SignInError.Unreachable("support.example.com"), checked())
    }

    @Test
    fun notYuva() {
        for (body in listOf("<html>", """{"version":"2.1"}""")) {
            yuva.versionBody = body
            assertEquals(SignInError.NotYuva("support.example.com"), checked())
        }
    }

    @Test
    fun memberAppsOff() {
        yuva.versionBody = """{"version":"0.7.0","signup":"open"}"""
        assertEquals(SignInError.AppsNotAccepted, checked())
    }

    @Test
    fun otherAddress() {
        yuva.metadataIssuer = "https://desk.example.com"
        assertEquals(SignInError.OtherAddress("https://desk.example.com"), checked())
    }
}
