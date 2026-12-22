import Foundation
import Testing
@testable import Yuva

struct ServerTests {
    @Test(arguments: [
        ("support.example.com", "https://support.example.com"),
        ("  https://Support.Example.com/inbox?x=1#y ", "https://support.example.com"),
        ("https://support.example.com:443/", "https://support.example.com"),
        ("support.example.com:8443", "https://support.example.com:8443"),
    ])
    func addressAsTyped(entered: String, origin: String) throws {
        #expect(try Server.origin(of: entered) == origin)
    }

    @Test func onlyHttps() {
        #expect(throws: SignInError.notSecure) { try Server.origin(of: "http://support.example.com") }
        #expect(throws: SignInError.notAnAddress) { try Server.origin(of: "https://") }
        #expect(throws: SignInError.notAnAddress) { try Server.origin(of: "https://ada:secret@support.example.com") }
    }

    @Test func acceptsAServerWithMemberApps() async throws {
        let server = try await ServerCheck(transport: FakeYuva()).run("support.example.com/")
        #expect(server.issuer == "https://support.example.com")
    }

    @Test func unreachable() async {
        let yuva = FakeYuva()
        await yuva.change { $0.offline = true }
        await #expect(throws: SignInError.unreachable("support.example.com")) {
            try await ServerCheck(transport: yuva).run("support.example.com")
        }
    }

    @Test(arguments: ["<html>", #"{"version":"2.1"}"#])
    func notYuva(body: String) async {
        let yuva = FakeYuva()
        await yuva.change { $0.versionBody = body }
        await #expect(throws: SignInError.notYuva("support.example.com")) {
            try await ServerCheck(transport: yuva).run("support.example.com")
        }
    }

    @Test func memberAppsOff() async {
        let yuva = FakeYuva()
        await yuva.change { $0.versionBody = #"{"version":"0.7.0","signup":"open"}"# }
        await #expect(throws: SignInError.appsNotAccepted) {
            try await ServerCheck(transport: yuva).run("support.example.com")
        }
    }

    @Test func otherAddress() async {
        let yuva = FakeYuva()
        await yuva.change { $0.metadataIssuer = "https://desk.example.com" }
        await #expect(throws: SignInError.otherAddress("https://desk.example.com")) {
            try await ServerCheck(transport: yuva).run("support.example.com")
        }
    }
}
