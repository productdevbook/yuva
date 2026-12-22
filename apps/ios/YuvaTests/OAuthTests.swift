import Foundation
import Testing
@testable import Yuva

struct OAuthTests {
    private let client = OAuthClient(server: Server(issuer: "https://support.example.com"), transport: FakeYuva())

    @Test func pkceMatchesTheRFCExample() {
        #expect(PKCE(verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk").challenge == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
        #expect(PKCE().verifier.count == 43)
        #expect(PKCE().verifier != PKCE().verifier)
    }

    @Test func authorizationRequest() {
        let url = client.authorizationURL(pkce: PKCE(verifier: "v"), state: "s", deviceName: "Ada + Bob's iPhone", workspaceID: "w1")
        let query = FakeYuva.items(url.query(percentEncoded: true)!)
        #expect(url.absoluteString.hasPrefix("https://support.example.com/oauth/authorize?"))
        #expect(url.absoluteString.contains("Ada%20%2B%20Bob%27s%20iPhone"))
        #expect(query == [
            "response_type": "code", "client_id": "yuva_client_ios", "redirect_uri": "yuva://oauth/callback",
            "code_challenge": PKCE(verifier: "v").challenge, "code_challenge_method": "S256",
            "resource": "https://support.example.com", "state": "s", "device_name": "Ada + Bob's iPhone", "workspace_id": "w1",
        ])
    }

    @Test func callback() throws {
        func code(_ query: String) throws -> String {
            try client.code(from: URL(string: "yuva://oauth/callback?\(query)")!, state: "s")
        }
        let iss = "iss=https%3A%2F%2Fsupport.example.com"
        #expect(try code("code=c&state=s&\(iss)") == "c")
        #expect(throws: SignInError.failed) { try code("code=c&state=other&\(iss)") }
        #expect(throws: SignInError.failed) { try code("code=c&state=s&iss=https%3A%2F%2Fevil.example.com") }
        #expect(throws: SignInError.failed) { try code("code=c&state=s") }
        #expect(throws: SignInError.denied) { try code("error=access_denied&state=s&\(iss)") }
        #expect(throws: SignInError.refused("no")) { try code("error=invalid_request&error_description=no&state=s&\(iss)") }
    }

    @Test func tokensStayOutOfText() {
        let tokens = Tokens(access: "yuva_at_secret", refresh: "yuva_rt_secret", expiresAt: .now)
        var dumped = ""
        dump(tokens, to: &dumped)
        for text in ["\(tokens)", String(reflecting: tokens), "\(Optional(tokens) as Any)", dumped] { #expect(!text.contains("secret")) }
    }
}
