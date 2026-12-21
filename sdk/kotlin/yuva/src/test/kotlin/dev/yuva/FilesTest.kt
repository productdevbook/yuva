package dev.yuva

import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class FilesTest {
    @get:Rule val folder = TemporaryFolder()

    private val directory: File get() = folder.root.resolve("yuva/pk")

    private fun limits(vararg types: String, maxBytes: Long = 1000) = YuvaAttachmentLimits(maxBytes, types.toList())

    private fun picked(type: String, size: Long?, bytes: Int, opened: () -> Unit = {}) =
        PickedFile("invoice.pdf", type, size) {
            opened()
            ByteArrayInputStream(ByteArray(bytes))
        }

    private fun refusal(block: () -> Unit): YuvaException {
        try {
            block()
        } catch (error: YuvaException) {
            return error
        }
        throw AssertionError("expected a refusal")
    }

    private fun client(
        server: FakeServer,
        store: MemoryStore = MemoryStore(),
        maxAttachmentSize: Long = 1000,
        identity: (suspend () -> String?)? = null,
    ) = YuvaClient(
        YuvaConfiguration("https://yuva.test", "pk", identity, maxAttachmentSize),
        OkHttpClient.Builder().addInterceptor(server).build(),
        store,
        null,
        "dev.test",
        clock = { 0 },
        files = AttachmentStore(directory),
    )

    private fun attachment(id: String, name: String = "invoice.pdf") = YuvaAttachment(
        id = id,
        filename = name,
        contentType = "application/pdf",
        size = 4,
    )

    @Test
    fun offersOnlyWhatTheChannelAllows() {
        val both = listOf(AttachSource.PHOTOS, AttachSource.FILES)
        assertEquals(listOf(AttachSource.PHOTOS), AttachSource.offered(null))
        assertEquals(both, AttachSource.offered(limits("*/*")))
        assertEquals(both, AttachSource.offered(limits("image/*", "application/pdf")))
        assertEquals(listOf(AttachSource.PHOTOS), AttachSource.offered(limits("image/*", "IMAGE/PNG")))
        assertEquals(listOf(AttachSource.FILES), AttachSource.offered(limits("application/pdf")))
        assertEquals(emptyList<AttachSource>(), AttachSource.offered(limits()))
    }

    @Test
    fun readsAFileWithItsNameAndType() {
        val upload = picked("application/pdf", 12, 12).read(limits("application/pdf"))
        assertEquals("invoice.pdf", upload.filename)
        assertEquals("application/pdf", upload.contentType)
        assertArrayEquals(ByteArray(12), upload.data)
    }

    @Test
    fun refusesByTypeAndSizeWithoutOpeningTheFile() {
        val opened = { fail("the file was opened") }
        val large = refusal { picked("application/pdf", 11, 11, opened).read(limits("application/pdf", maxBytes = 10)) }
        assertEquals(413, large.status)
        assertEquals("attachment_too_large", large.code)
        assertEquals(YuvaAttachmentRefusal.TooLarge(10), large.refusal)

        val type = refusal { picked("application/zip", 1, 1, opened).read(limits("application/pdf")) }
        assertEquals(415, type.status)
        assertEquals("attachment_type_not_allowed", type.code)
        assertSame(YuvaAttachmentRefusal.TypeNotAllowed, type.refusal)
    }

    @Test
    fun stopsReadingAFileOfUnknownSizeAtTheLimit() {
        var served = 0L
        val endless = object : InputStream() {
            override fun read(): Int = 0.also { served++ }
            override fun read(b: ByteArray, off: Int, len: Int): Int = len.also { served += it }
        }
        val error = refusal { PickedFile("a.pdf", "application/pdf", null) { endless }.read(limits("*/*", maxBytes = 100_000)) }
        assertEquals(413, error.status)
        assertTrue(served < 200_000)
    }

    @Test
    fun theSmallerOfTheChannelsAndTheAppsLimitHolds() = runBlocking {
        val server = FakeServer().apply { inboxExtra = ""","attachments":{"max_bytes":10,"types":["application/pdf"]}""" }
        val yuva = client(server, maxAttachmentSize = 5)
        assertEquals(YuvaAttachmentLimits(5), yuva.attachmentLimits)
        yuva.start()
        assertEquals(YuvaAttachmentLimits(5, listOf("application/pdf")), yuva.attachmentLimits)
    }

    @Test
    fun aPdfGoesWithAMessage() = runBlocking {
        val server = FakeServer()
        val pdf = YuvaUpload("invoice.pdf", "application/pdf", "%PDF-".toByteArray())

        runCatching { client(server).sendMessage("c1", "", listOf(pdf)) }

        val (path, body) = server.uploads.single()
        assertEquals("/client/v1/conversations/c1/messages", path)
        assertTrue(body.contains("name=\"files\"; filename=\"invoice.pdf\""))
        assertTrue(body.contains("Content-Type: application/pdf"))
        assertTrue(body.contains("%PDF-"))
    }

    @Test
    fun aPdfGoesWithFeedback() = runBlocking {
        val server = FakeServer()
        val pdf = YuvaUpload("invoice.pdf", "application/pdf", "%PDF-".toByteArray())
        val device = YuvaDeviceInfo(null, null, null, null, null, null, null, null)

        runCatching { client(server).sendFeedback(YuvaFeedback(YuvaFeedbackCategory.BUG, "", screenshots = listOf(pdf)), device) }

        val (path, body) = server.uploads.single()
        assertEquals("/client/v1/feedback", path)
        assertTrue(body.contains("filename=\"invoice.pdf\""))
    }

    @Test
    fun signOutDeletesDownloadedFiles() = runBlocking {
        val yuva = client(FakeServer())
        val file = checkNotNull(yuva.download(attachment("a1")))
        assertEquals("file", file.readText())

        yuva.signOut()

        assertFalse(file.exists())
        assertFalse(directory.exists())
        assertNull(yuva.files.write(ByteArray(1), attachment("a1"), generation = 0))
        assertFalse(directory.exists())
    }

    @Test
    fun aNewClientDeletesFilesOfTheFormerLayout() = runBlocking {
        val former = directory.resolveSibling("0190a6e2-7c1b-7f3a-9d2e-5b8c4f1a6d70")
        val kept = listOf(directory.resolve("a1"), directory.resolveSibling("yuva_pk_other"))
        (kept + former).forEach { folder ->
            folder.mkdirs()
            folder.resolve("invoice.pdf").writeBytes(ByteArray(1))
        }

        client(FakeServer())

        withTimeout(5000) { while (former.exists()) delay(20) }
        kept.forEach { assertTrue(it.resolve("invoice.pdf").exists()) }
    }

    @Test
    fun clearingDropsImagesAndThoseStillLoading() {
        val files = AttachmentStore<String>(directory)
        val before = files.generation
        assertTrue(files.keep("a1", "image", before))
        assertEquals("image", files.image("a1"))

        files.clear()

        assertNull(files.image("a1"))
        assertFalse(files.keep("a1", "image", before))
        assertNull(files.image("a1"))
    }

    @Test
    fun identifyDeletesThemOnlyForAnotherUser() = runBlocking {
        for ((previous, kept) in listOf("u2" to false, null to true)) {
            val yuva = client(FakeServer(), MemoryStore(StoredSession(subject = previous))) { IDENTITY_TOKEN }
            val file = checkNotNull(yuva.files.write(ByteArray(1), attachment("a1"), yuva.files.generation))

            yuva.identify()

            assertEquals(kept, file.exists())
        }
        assertFalse(StoredSession(subject = "u1").isAnotherUser("u1"))
        assertFalse(StoredSession(subject = null).isAnotherUser("u1"))
        assertTrue(StoredSession(subject = "u1").isAnotherUser("u2"))
        assertTrue(StoredSession(subject = "u1").isAnotherUser(null))
    }

    @Test
    fun everyLocaleHasEveryFileString() {
        val files = File("src/main/res").listFiles { file -> file.name.startsWith("values") }.orEmpty()
            .map { File(it, "strings.xml") }.filter { it.exists() }
        assertEquals(47, files.size)
        val names = listOf(
            "yuva_attach_photos",
            "yuva_attach_files",
            "yuva_thread_attach_files",
            "yuva_attachment_remove",
            "yuva_attachment_too_many",
            "yuva_feedback_attachment",
        )
        files.forEach { file ->
            val text = file.readText()
            names.forEach { assertTrue("${file.path} $it", "name=\"$it\"" in text) }
        }
        val english = files.single { it.parentFile?.name == "values" }.readText()
        assertTrue(""">This kind of file can\'t be sent.</string>""" in english)
    }

    @Test
    fun aFileNameCannotLeaveTheDirectory() {
        val files = AttachmentStore<String>(directory)
        for (name in listOf("../../evil.pdf", "..", "")) {
            val file = files.write(ByteArray(1), attachment("a1", name), files.generation)
            assertNotNull(file)
            assertEquals(directory.resolve("a1").canonicalFile, file?.canonicalFile?.parentFile)
        }
    }
}
