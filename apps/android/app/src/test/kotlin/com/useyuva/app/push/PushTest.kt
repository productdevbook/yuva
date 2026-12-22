package com.useyuva.app.push

import com.useyuva.app.Desk
import com.useyuva.app.FakeYuva
import com.useyuva.app.Fixture
import com.useyuva.app.MemoryStore
import com.useyuva.app.TestClock
import com.useyuva.app.accounts.Account
import com.useyuva.app.api.AppJson
import com.useyuva.app.push.Pushes.Permission
import com.useyuva.app.push.Pushes.Registration
import com.useyuva.app.until
import com.useyuva.app.writing.Outgoing
import com.useyuva.app.writing.Reply
import java.io.File
import java.io.IOException
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.time.Duration
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.async
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class PushTest {
    @get:Rule val folder = TemporaryFolder()

    private val store = MemoryStore()
    private val devices = PushDevices(store)
    private val service = FakeService()
    private val system = FakeNotifications()

    private class FakeService : PushService {
        override var isOffered = true
        var token: String? = "fcm-token"
        var isRegistered = false

        override suspend fun token(): String = (token ?: throw IOException("no Play services")).also { isRegistered = true }

        override suspend fun deleteToken() {
            isRegistered = false
        }
    }

    private class FakeNotifications : Notifications {
        override var isAllowed = true
        override val texts = NoticeTexts("New activity", "Not sent", "Not sent yet")
        val shown = linkedMapOf<String, Notice>()
        val notices get() = shown.values.toList()

        override fun show(notice: Notice) {
            shown[notice.tag] = notice
        }

        override fun cancel(matches: (String) -> Boolean) {
            shown.keys.filter(matches).forEach(shown::remove)
        }

        val closed = mutableListOf<String>()

        override fun close(reply: QuickReply) {
            closed += reply.notice
            shown.remove(reply.tag)
        }
    }

    // The payload

    @Serializable
    private class PushFixture(val key: String, @SerialName("device_id") val device: String, val payload: String)

    private val fixture = AppJson.decodeFromString<PushFixture>(File(System.getProperty("yuva.pushFixture")!!).readText())

    private fun save(account: String, key: String, vararg ids: String) =
        store.write(account, """{"key":"$key","ids":[${ids.joinToString(",") { "\"$it\"" }}]}""".toByteArray())

    private fun seal(text: String, key: String, device: String): PushEnvelope {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(Base64.getDecoder().decode(key), "AES"), GCMParameterSpec(128, ByteArray(12)))
        cipher.updateAAD(device.toByteArray())
        return PushEnvelope(Base64.getEncoder().encodeToString(ByteArray(12) + cipher.doFinal(text.toByteArray())), device)
    }

    @Test
    fun readsWhatTheServerSealed() {
        save("a", fixture.key, fixture.device)
        val opened = devices.open(PushEnvelope(fixture.payload, fixture.device), listOf("a"))
        assertEquals("a", opened?.account)
        val message = opened!!.message!!
        assertEquals("Support · Ayşe Yılmaz", message.title)
        assertEquals("Merhaba 👋 <my> order & the \"blue\" one\nis late", message.body)
        assertEquals("message_in_my_conversation", message.event)
        assertEquals("conversation-0199a3f0-7c1e-7b4a-9d2e-3f1c2b4a5d6e", message.tag)
        assertEquals("0199a3f0-7c1e-7b4a-9d2e-3f1c2b4a5d6e", message.conversationId)
        assertEquals(7, message.badge)
        assertTrue(message.takesReply)
    }

    @Test
    fun whatDoesNotOpenIsKnownAsUnreadable() {
        val other = Base64.getEncoder().encodeToString(ByteArray(32))
        save("a", fixture.key, fixture.device, "other")
        listOf(
            PushEnvelope(fixture.payload, "other"),
            PushEnvelope("", fixture.device),
            PushEnvelope("not base64", fixture.device),
            PushEnvelope(fixture.payload.dropLast(8), fixture.device),
            seal("""{"unexpected":true}""", fixture.key, fixture.device),
            seal("""{"title":"t","body":"b"}""", other, fixture.device),
        ).forEach {
            val opened = devices.open(it, listOf("a"))
            assertEquals("a", opened?.account)
            assertNull(opened?.message)
        }
    }

    @Test
    fun aPushOfNoSignedInWorkspaceIsNotOpened() {
        save("a", fixture.key, fixture.device)
        assertNull(devices.open(PushEnvelope(fixture.payload, fixture.device), emptyList()))
        assertNull(devices.open(PushEnvelope(fixture.payload, "unknown"), listOf("a")))
        assertNull(PushEnvelope.from(mapOf("y" to fixture.payload)))
    }

    @Test
    fun onlyWhatACustomerWroteTakesAReply() {
        fun takesReply(event: String?, conversation: String? = "c") = PushMessage("", "", event, conversationId = conversation).takesReply
        assertTrue(takesReply("new_live_conversation"))
        assertFalse(takesReply("new_live_conversation", null))
        listOf("mentioned", "followed_activity", "assigned_to_me", "reply_failed", "test", "of_a_later_server", null).forEach {
            assertFalse(takesReply(it))
        }
    }

    // Registering

    private fun test(clock: TestClock? = null, body: suspend Desk.() -> Unit) =
        Desk(folder.root, (clock ?: TestClock()).run { if (clock == null) session else still }).run(body)

    private fun Desk.pushes(patience: Duration = Duration.INFINITE) =
        Pushes(accounts, Pushes.Dependencies(service, system, devices, File(folder.root, "asked"), scope, patience))

    private suspend fun Desk.signIn(member: String) {
        val request = accounts.begin("support.example.com", null, "Pixel")
        accounts.complete(request, yuva.approve(request.url, member))
    }

    private suspend fun Desk.registered(patience: Duration = Duration.INFINITE): Pushes = pushes(patience).also { pushes ->
        pushes.update()
        until { accounts.items.all { pushes.registrations[it.id] == Registration.Registered } }
    }

    private fun Desk.push(
        event: String = "message_in_my_conversation", text: String = "Hi", member: String = "m1", badge: Int = 1, conversation: String = "c",
        device: String = "device-$member",
    ): PushEnvelope {
        val account = accounts.items.first { it.memberId == member }.id
        val message = buildJsonObject {
            put("title", "Support · Grace")
            put("body", text)
            put("event", event)
            put("tag", "conversation-$conversation")
            put("conversation_id", conversation)
            put("badge", badge)
        }
        return seal(message.toString(), devices.key(account), device)
    }

    private val Desk.bodies get() = yuva.bodies(POSTED).map { it.jsonObject }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    @Test
    fun everyWorkspaceGetsItsOwnKey() = test {
        signIn("m2")
        registered()
        assertEquals(2, bodies.size)
        bodies.forEach {
            assertEquals("android", it.text("platform"))
            assertEquals("production", it.text("environment"))
            assertEquals("fcm-token", it.text("token"))
            assertEquals("com.useyuva.app", it.text("app_id"))
            assertEquals(32, Base64.getDecoder().decode(it.text("key")).size)
        }
        assertEquals(2, bodies.map { it.text("key") }.toSet().size)
    }

    @Test
    fun openingTheAppAgainRegistersWithTheSameKey() = test {
        registered()
        reopened()
        registered()
        assertEquals(2, bodies.size)
        assertEquals(1, bodies.map { it.text("key") }.toSet().size)
    }

    @Test
    fun aLostAnswerLosesNoPush() = test {
        val pushes = pushes()
        yuva.lostAnswers = 1
        pushes.update()
        until { pushes.registrations.values.singleOrNull() == Registration.Failed }
        pushes.receive(push(text = "Hello"))
        assertEquals("Hello", system.notices.single().text)
    }

    @Test
    fun aServerWithoutPushIsNotAFailure() = test {
        yuva.answer(POSTED, """{"status":404,"code":"push_disabled","detail":"off"}""", 404)
        val pushes = pushes()
        pushes.update()
        until { pushes.registrations.values.singleOrNull() == Registration.NotOffered }
        yuva.answer(POSTED, "", 503)
        pushes.update()
        until { pushes.registrations.values.singleOrNull() == Registration.Failed }
        service.token = null
        yuva.answers.clear()
        assertFalse(pushes.renew())
        assertEquals(Registration.Failed, pushes.registrations.values.single())
    }

    @Test
    fun oneMemberOfAWorkspaceGetsItsPushes() = test {
        yuva.members += FakeYuva.Member("w1", "m3", "Acme")
        val first = accounts.items.single().id
        signIn("m3")
        val second = accounts.items.last().id
        val pushes = pushes()
        pushes.update()
        until { pushes.registrations.size == 2 }
        assertEquals(mapOf(first to Registration.Elsewhere, second to Registration.Registered), pushes.registrations)
        assertEquals(1, bodies.size)
        accounts.signOut(second)
        until { pushes.registrations == mapOf(first to Registration.Registered) }
        assertEquals(devices.key(first), bodies.last().text("key"))
    }

    @Test
    fun aSignOutWhileRegisteringLeavesThePushesToTheOther() = test {
        yuva.members += FakeYuva.Member("w1", "m3", "Acme")
        val first = accounts.items.single().id
        signIn("m3")
        val pushes = pushes()
        val answer = yuva.hold("/v1/me/devices")
        pushes.update()
        answer.reached()
        accounts.signOut(accounts.items.last().id)
        answer.open()
        until { pushes.registrations == mapOf(first to Registration.Registered) }
        assertEquals(devices.key(first), bodies.last().text("key"))
    }

    @Test
    fun aRemovedDeviceComesBackWithTheApp() = test {
        val pushes = registered()
        val id = accounts.items.single().id
        pushes.removed(id)
        assertEquals(Registration.Removed, pushes.registrations[id])
        pushes.update()
        until { pushes.registrations[id] == Registration.Registered }
    }

    @Test
    fun aNewTokenIsToldAgainUntilTheServerHasIt() = test {
        val pushes = registered()
        service.token = "new-token"
        yuva.offline = true
        assertFalse(pushes.renew())
        yuva.offline = false
        yuva.answer(POSTED, "", 503)
        assertFalse(pushes.renew())
        yuva.answer(POSTED, """{"status":404,"code":"push_disabled","detail":"off"}""", 404)
        assertTrue(pushes.renew())
        yuva.answers.clear()
        assertTrue(pushes.renew())
        assertEquals("new-token", bodies.last().text("token"))
        service.token = null
        assertFalse(pushes.renew())
        system.isAllowed = false
        assertTrue(pushes.renew())
    }

    @Test
    fun theReasonIsShownOnceBeforeTheSystemAsks() = test {
        system.isAllowed = false
        val pushes = pushes()
        pushes.update()
        assertTrue(pushes.hasToExplain)
        assertFalse(service.isRegistered)
        pushes.explained()
        assertFalse(pushes.hasToExplain || pushes().hasToExplain)
        assertEquals(Permission.NotAsked, pushes.permission)
        pushes.asked()
        assertEquals(Permission.Denied, pushes.permission)
        assertEquals(Permission.Denied, pushes().permission)
        system.isAllowed = true
        pushes.update()
        until { service.isRegistered }
    }

    @Test
    fun aBuildWithoutAProjectAsksForNothing() = test {
        service.isOffered = false
        system.isAllowed = false
        assertFalse(pushes().hasToExplain)
        system.isAllowed = true
        val pushes = pushes()
        pushes.renew()
        assertTrue(bodies.isEmpty() && !service.isRegistered)
    }

    // Signing out

    @Test
    fun signingOutTakesTheKeyAndWhatWasShown() = test {
        signIn("m2")
        val (first, second) = accounts.items.map { it.id }
        val pushes = registered()
        // It came while the server knew this device by another id.
        pushes.receive(push(device = "device-earlier"))
        pushes.receive(push(conversation = "d"))
        pushes.receive(push(member = "m2"))
        val late = push()
        accounts.signOut(first)
        assertEquals(listOf(second), store.keys())
        assertEquals(listOf(second), system.notices.map { it.route?.account })
        pushes.receive(late)
        assertEquals(1, system.notices.size)
        assertTrue(service.isRegistered)
        accounts.signOut(second)
        assertTrue(store.keys().isEmpty() && system.notices.isEmpty() && pushes.registrations.isEmpty())
        until { !service.isRegistered }
    }

    @Test
    fun aSignInTheServerEndedTakesThemToo() = test {
        val pushes = registered()
        pushes.receive(push())
        yuva.endGrants("m1")
        yuva.expireAccess()
        accounts.refreshAll()
        assertEquals(Account.State.SignedOut, accounts.items.single().state)
        assertTrue(store.keys().isEmpty() && system.notices.isEmpty())
    }

    @Test
    fun aKeyThatCannotBeDeletedOpensNothingAndGoesLater() = test {
        val pushes = registered()
        val late = push()
        store.refusedDeletes = 1
        accounts.signOut(accounts.items.single().id)
        assertEquals(1, store.keys().size)
        pushes.receive(late)
        assertTrue(system.notices.isEmpty())
        pushes.update()
        assertTrue(store.keys().isEmpty())
    }

    // Notifications

    @Test
    fun aConversationReplacesItsEarlierNotification() = test {
        val pushes = registered()
        pushes.receive(push(text = "One"))
        pushes.receive(push(text = "Two"))
        pushes.receive(push(text = "Other", conversation = "d", event = "mentioned"))
        assertEquals(listOf("Two", "Other"), system.notices.map { it.text })
        assertEquals(listOf(Notice.Kind.Message, Notice.Kind.Other), system.notices.map { it.kind })
        assertEquals(listOf(true, false), system.notices.map { it.takesReply })
        assertNull(system.notices[0].about)
    }

    @Test
    fun theSameConversationIdInTwoWorkspacesIsTwoNotifications() = test {
        signIn("m2")
        val pushes = registered()
        pushes.receive(push(badge = 4))
        pushes.receive(push(member = "m2", badge = 2))
        assertEquals(listOf("Acme", "Globex"), system.notices.map { it.about })
        assertEquals(listOf(4, 2), accounts.items.map { it.unread })
    }

    @Test
    fun whatCannotBeReadShowsTheFallbackOnly() = test {
        val pushes = registered()
        pushes.receive(PushEnvelope("unreadable", "device-m1"))
        val notice = system.notices.single()
        assertEquals("New activity", notice.title)
        assertEquals("", notice.text)
        assertFalse(notice.takesReply)
        assertEquals(Route(accounts.items.single().id), notice.route)
    }

    @Test
    fun nothingIsAnnouncedAboutWhatIsOpen() = test {
        val pushes = registered()
        val route = Route(accounts.items.single().id, "c")
        pushes.receive(push())
        pushes.opened(route)
        assertTrue(system.notices.isEmpty())
        pushes.receive(push())
        assertTrue(system.notices.isEmpty())
        pushes.receive(push(conversation = "d"))
        pushes.closed(route)
        pushes.receive(push())
        assertEquals(2, system.notices.size)
        pushes.open(Route("gone", "c"))
        assertNull(pushes.route)
        pushes.open(route)
        assertEquals(route, pushes.route)
    }

    // Answering

    private fun Notice.reply() = QuickReply(id, tag, route!!.account, route.conversation!!, title)

    @Test
    fun aQuickReplyIsSentOnce() = test {
        val pushes = registered()
        yuva.answer(SEND, Fixture.message("r", "c"), 201)
        yuva.lostAnswers = 1
        pushes.receive(push())
        val reply = system.notices.single().reply()
        listOf(scope.async { pushes.reply(" On its way ", reply) }, scope.async { pushes.reply(" On its way ", reply) }).awaitAll()
        val sent = yuva.sent(SEND)
        assertEquals(2, sent.size)
        assertEquals(1, sent.map { it.header("Idempotency-Key") }.toSet().size)
        val body = yuva.bodies(SEND).first().jsonObject
        assertEquals("On its way", body.text("body"))
        assertEquals("message", body.text("kind"))
        assertEquals("out", body.text("direction"))
        assertTrue(workspace.outbox.items.isEmpty() && system.notices.isEmpty())
    }

    @Test
    fun aQuickReplyThatCannotLeaveKeepsItsText() = test(TestClock()) {
        val pushes = registered(patience = Duration.ZERO)
        yuva.answer(SEND, Fixture.message("r", "c"), 201)
        pushes.receive(push())
        yuva.offline = true
        pushes.reply("On its way", system.notices.single().reply())
        val notice = system.notices.single()
        assertEquals(Notice.Kind.Unsent, notice.kind)
        assertEquals("Not sent yet" to "On its way", notice.title to notice.text)
        assertEquals("Support · Grace", notice.about)
        assertEquals(Route(workspace.account.id, "c"), notice.route)
        assertEquals("On its way", workspace.outbox.items.single().reply.text)
        until { workspace.outbox.isInterrupted }
        yuva.offline = false
        workspace.outbox.start()
        until { workspace.outbox.items.isEmpty() }
        assertTrue(system.notices.isEmpty())
        assertEquals(1, yuva.sent(SEND).size)
    }

    @Test
    fun aRefusedQuickReplyKeepsItsText() = test {
        val pushes = registered()
        yuva.answer(SEND, """{"status":422,"code":"no","detail":"The contact is blocked."}""", 422)
        pushes.receive(push())
        pushes.reply("On its way", system.notices.single().reply())
        assertEquals("Not sent" to "On its way", system.notices.single().run { title to text })
        assertEquals(Outgoing.State.Refused("The contact is blocked."), workspace.outbox.items.single().state)
        workspace.outbox.edit(workspace.outbox.items.single().id)
        assertTrue(system.notices.isEmpty())
    }

    @Test
    fun aQuickReplyIsNeverSentAsAnotherMember() = test {
        val pushes = registered()
        yuva.answer(SEND, Fixture.message("r", "c"), 201)
        pushes.receive(push())
        val reply = system.notices.single().reply()
        accounts.signOut(workspace.account.id)
        signIn("m2")
        pushes.reply("On its way", reply)
        assertTrue(yuva.sent(SEND).isEmpty() && system.notices.isEmpty())
    }

    @Test
    fun aQuickReplyRefusedWithTheMembershipKeepsItsText() = test {
        val pushes = registered()
        yuva.answer(SEND, """{"status":403,"code":"not_a_member","detail":"no"}""", 403)
        pushes.receive(push())
        pushes.receive(push(conversation = "d"))
        val late = system.notices.last().reply()
        pushes.reply("On its way", system.notices.first().reply())
        assertTrue(accounts.items.isEmpty())
        val notice = system.notices.single()
        assertEquals("Not sent" to "On its way", notice.title to notice.text)
        assertNull(notice.route)
        pushes.reply("Later", late)
        assertEquals(listOf("On its way", "Later"), system.notices.map { it.text })
    }

    @Test
    fun signingOutWhileAnsweringShowsNothingMore() = test(TestClock()) {
        val pushes = registered()
        yuva.answer(SEND, Fixture.message("r", "c"), 201)
        pushes.receive(push())
        val reply = system.notices.single().reply()
        yuva.offline = true
        val sending = scope.async { pushes.reply("On its way", reply) }
        until { workspace.outbox.isInterrupted }
        accounts.signOut(workspace.account.id)
        assertEquals(listOf(reply.notice), system.closed)
        sending.await()
        assertEquals(1, system.closed.size)
        assertTrue(system.notices.isEmpty())
    }

    @Test
    fun aMessageThatCameWhileAnsweringStays() = test {
        val pushes = registered()
        yuva.answer(SEND, Fixture.message("r", "c"), 201)
        pushes.receive(push(text = "One"))
        val reply = system.notices.single().reply()
        pushes.receive(push(text = "Two"))
        pushes.reply("On its way", reply)
        assertEquals("Two", system.notices.single().text)
        assertNotEquals(reply.notice, system.notices.single().id)
    }

    @Test
    fun aQuickReplyDoesNotWaitForUndo() = test(TestClock()) {
        val pushes = registered()
        yuva.answer(SEND, Fixture.message("r", "c"), 201)
        pushes.receive(push())
        pushes.reply("On its way", system.notices.single().reply())
        assertEquals(1, yuva.sent(SEND).size)
        assertEquals(emptyList<Reply>(), workspace.outbox.items.map { it.reply })
    }

    private companion object {
        const val POSTED = "POST /v1/me/devices"
        const val SEND = "POST /v1/conversations/c/messages"
    }
}
