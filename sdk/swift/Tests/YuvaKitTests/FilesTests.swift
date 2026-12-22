import Foundation
import Testing
import UniformTypeIdentifiers
@testable import YuvaKit

@Suite struct FilesTests {
    private let root = FileManager.default.temporaryDirectory.appending(path: "yuva-files-" + UUID().uuidString)

    private func limits(_ types: [String], maxBytes: Int64 = 1000) -> YuvaAttachmentLimits {
        YuvaAttachmentLimits(maxBytes: maxBytes, types: types)
    }

    private func file(_ name: String, bytes: Int) throws -> URL {
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let url = root.appending(path: name)
        try Data(count: 0).write(to: url)
        let handle = try FileHandle(forWritingTo: url)
        try handle.truncate(atOffset: UInt64(bytes))
        try handle.close()
        return url
    }

    private func client(
        _ server: FakeServer, store: MemoryStore = MemoryStore(), maxAttachmentSize: Int = 1000,
        identity: (@Sendable () async throws -> String?)? = nil
    ) -> YuvaClient {
        YuvaClient(
            configuration: YuvaConfiguration(
                serverURL: URL(string: "https://yuva.test")!, channelKey: "pk", identityToken: identity,
                maxAttachmentSize: maxAttachmentSize),
            urlSession: StubProtocol.session(for: server), store: store, appId: "dev.test",
            files: AttachmentStore(channelKey: "pk", root: root),
            outbox: OutboxStore(channelKey: "pk", root: root.appending(path: "support")))
    }

    private func attachment(_ id: String, name: String = "invoice.pdf") -> YuvaAttachment {
        YuvaAttachment(id: id, filename: name, contentType: "application/pdf", size: 4, contentId: nil, inline: false)
    }

    private func exists(_ url: URL?) -> Bool { url.map { FileManager.default.fileExists(atPath: $0.path) } ?? false }

    @Test func offersOnlyWhatTheChannelAllows() {
        #expect(AttachSource.offered(nil) == [.photos])
        #expect(AttachSource.offered(limits(["*/*"])) == [.photos, .files])
        #expect(AttachSource.offered(limits(["image/*", "application/pdf"])) == [.photos, .files])
        #expect(AttachSource.offered(limits(["image/*", "IMAGE/PNG"])) == [.photos])
        #expect(AttachSource.offered(limits(["application/pdf"])) == [.files])
        #expect(AttachSource.offered(limits([])) == [])
    }

    @Test func thePickerIsRestrictedToTheChannelsTypes() {
        let types = limits(["image/*", "Application/PDF"]).pickerTypes
        #expect(types.contains(.image))
        #expect(types.contains(.pdf))
        #expect(!types.contains { UTType.zip.conforms(to: $0) })
        #expect(limits(["*/*"]).pickerTypes == [.data])
    }

    @Test func readsAFileWithItsNameAndType() async throws {
        defer { try? FileManager.default.removeItem(at: root) }
        let upload = try await client(FakeServer()).upload(contentsOf: file("invoice.pdf", bytes: 12))
        #expect(upload.filename == "invoice.pdf")
        #expect(upload.contentType == "application/pdf")
        #expect(upload.data.count == 12)
    }

    @Test func refusesByTypeAndSizeWithTheServersCodes() async throws {
        defer { try? FileManager.default.removeItem(at: root) }
        let server = FakeServer()
        server.inboxExtra = #","attachments":{"max_bytes":10,"types":["application/pdf"]}"#
        let client = client(server)
        try await client.start()
        let large = try file("large.pdf", bytes: 11)
        let archive = try file("archive.zip", bytes: 1)

        await #expect { try await client.upload(contentsOf: large) } throws: {
            let error = $0 as? YuvaError
            return error?.status == 413 && error?.code == "attachment_too_large" && error?.refusal == .tooLarge(maxBytes: 10)
        }
        await #expect { try await client.upload(contentsOf: archive) } throws: {
            let error = $0 as? YuvaError
            return error?.status == 415 && error?.code == "attachment_type_not_allowed"
        }
    }

    @Test func refusesALargeFileFromItsSizeWithoutReadingIt() throws {
        defer { try? FileManager.default.removeItem(at: root) }
        let url = try file("large.pdf", bytes: 5000)
        try FileManager.default.setAttributes([.posixPermissions: 0], ofItemAtPath: url.path)
        #expect { try YuvaUpload.read(url, limits: limits(["*/*"])) } throws: { ($0 as? YuvaError)?.status == 413 }
    }

    @Test func theConfiguredLimitHoldsWithoutASession() async throws {
        defer { try? FileManager.default.removeItem(at: root) }
        let url = try file("large.pdf", bytes: 6)
        let client = client(FakeServer(), maxAttachmentSize: 5)
        await #expect { try await client.upload(contentsOf: url) } throws: { ($0 as? YuvaError)?.status == 413 }
    }

    @Test func aPDFGoesWithAMessageAndWithFeedback() async throws {
        let server = FakeServer()
        let client = client(server)
        let pdf = YuvaUpload(filename: "in\r\nvoice\".pdf", contentType: "application/pdf", data: Data("%PDF-".utf8))

        _ = try? await client.sendMessage(conversationId: "c1", body: "", attachments: [pdf])
        _ = try? await client.sendFeedback(YuvaFeedback(category: .bug, body: "", screenshots: [pdf]))

        for path in ["/client/v1/conversations/c1/messages", "/client/v1/feedback"] {
            let raw = try #require(server.requests.first { $0.path == path }?.raw)
            #expect(raw.contains("name=\"files\"; filename=\"invoice.pdf\"\r\nContent-Type: application/pdf\r\n\r\n%PDF-"))
        }
    }

    @Test func signOutDeletesDownloadedFilesAndImages() async throws {
        defer { try? FileManager.default.removeItem(at: root) }
        let client = client(FakeServer())
        let url = try await client.download(attachment("a1"))
        #expect(exists(url))
        #expect(client.files.keep(PlatformImage(), id: "a2", generation: client.files.generation))

        await client.signOut()

        #expect(!exists(client.files.directory))
        #expect(client.files.image("a2") == nil)
    }

    @Test func aDownloadThatEndsAfterSignOutIsNotKept() async throws {
        defer { try? FileManager.default.removeItem(at: root) }
        let client = client(FakeServer())
        let generation = client.files.generation
        await client.signOut()

        #expect(try client.files.write(Data("x".utf8), for: attachment("a1"), generation: generation) == nil)
        #expect(!client.files.keep(PlatformImage(), id: "a2", generation: generation))
        #expect(!exists(client.files.directory))
    }

    @Test func identifyDeletesThemOnlyForAnotherUser() async throws {
        defer { try? FileManager.default.removeItem(at: root) }
        for (previous, kept) in [("u1", true), ("u2", false), (nil, true)] {
            let store = MemoryStore(StoredSession(subject: previous))
            let client = client(FakeServer(), store: store, identity: { identityToken })
            let url = try client.files.write(
                Data("x".utf8), for: attachment("a1"), generation: client.files.generation)

            try await client.identify()

            #expect(exists(url) == kept)
        }
    }

    @Test func everyLocaleHasEveryFileString() throws {
        let catalog = URL(filePath: #filePath).deletingLastPathComponent()
            .appending(path: "../../Sources/YuvaKit/Resources/Localizable.xcstrings").standardizedFileURL
        let root = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: catalog)) as? [String: Any])
        let strings = try #require(root["strings"] as? [String: [String: Any]])
        let keys = [
            "attach.photos", "attach.files", "thread.attachFiles", "attachment.remove", "attachment.tooMany",
            "feedback.attachment", "error.attachmentType",
        ]
        for key in keys {
            #expect((strings[key]?["localizations"] as? [String: Any])?.count == 47, "\(key)")
        }
    }

    @Test func aFileNameCannotLeaveTheDirectory() throws {
        defer { try? FileManager.default.removeItem(at: root) }
        let files = AttachmentStore(channelKey: "pk", root: root)
        for name in ["../../evil.pdf", "..", ""] {
            let url = try #require(try files.write(Data("x".utf8), for: attachment("a1", name: name), generation: 0))
            #expect(url.deletingLastPathComponent().standardizedFileURL.path == files.directory.appending(path: "a1").standardizedFileURL.path)
        }
    }
}
