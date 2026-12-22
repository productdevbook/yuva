package com.useyuva.app.signin

import com.useyuva.app.FakeYuva
import com.useyuva.app.api.Server
import com.useyuva.app.session.Tokens
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class OAuthTest {
    private val client = OAuthClient(Server("https://support.example.com"), FakeYuva())

    @Test
    fun pkceMatchesTheRfcExample() {
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", Pkce("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk").challenge)
        assertEquals(43, Pkce().verifier.length)
        assertNotEquals(Pkce().verifier, Pkce().verifier)
    }

    @Test
    fun authorizationRequest() {
        val url = client.authorizationUrl(Pkce("v"), "s", "Ada + Bob's Pixel", "w1")
        assertTrue(url.startsWith("https://support.example.com/oauth/authorize?"))
        assertTrue(url.contains("Ada%20%2B%20Bob"))
        assertEquals(
            mapOf(
                "response_type" to "code", "client_id" to "yuva_client_android", "redirect_uri" to "yuva://oauth/callback",
                "code_challenge" to Pkce("v").challenge, "code_challenge_method" to "S256",
                "resource" to "https://support.example.com", "state" to "s", "device_name" to "Ada + Bob's Pixel",
                "workspace_id" to "w1",
            ),
            OAuthClient.parameters(url),
        )
    }

    @Test
    fun callback() {
        fun code(query: String) = client.codeFrom("yuva://oauth/callback?$query", "s")
        fun refusal(query: String) = assertThrows(SignInException::class.java) { code(query) }.error
        val iss = "iss=https%3A%2F%2Fsupport.example.com"
        assertEquals("c", code("code=c&state=s&$iss"))
        assertEquals(SignInError.Failed, refusal("code=c&state=other&$iss"))
        assertEquals(SignInError.Failed, refusal("code=c&state=s&iss=https%3A%2F%2Fevil.example.com"))
        assertEquals(SignInError.Failed, refusal("code=c&state=s"))
        assertEquals(SignInError.Failed, refusal("state=s&$iss"))
        assertEquals(SignInError.Denied, refusal("error=access_denied&state=s&$iss"))
        assertEquals(SignInError.Refused("not now"), refusal("error=invalid_request&error_description=not+now&state=s&$iss"))
    }

    @Test
    fun secretsStayOutOfText() {
        val request = SignInRequest(Server("https://support.example.com"), "secret", "secret", "https://support.example.com/?secret")
        listOf(Tokens("yuva_at_secret", "yuva_rt_secret", 1), request).forEach { assertFalse(it.toString().contains("secret")) }
    }
}
