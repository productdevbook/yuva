package com.useyuva.app.workspace

import com.useyuva.app.Desk
import com.useyuva.app.Fixture
import com.useyuva.app.TestClock
import com.useyuva.app.accounts.Account
import com.useyuva.app.api.Directory
import com.useyuva.app.api.Inbox
import com.useyuva.app.api.Me
import com.useyuva.app.api.NotificationChannels
import com.useyuva.app.api.NotificationEvent
import com.useyuva.app.api.QuietHours
import com.useyuva.app.api.Requests
import com.useyuva.app.text
import com.useyuva.app.writing.Draft
import com.useyuva.app.writing.Reply
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.async
import kotlinx.serialization.json.JsonElement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class SettingsTest {
    @get:Rule val folder = TemporaryFolder()

    private fun test(body: suspend Desk.() -> Unit) = Desk(folder.root, TestClock().session).run(body)

    private val Desk.settings get() = workspace.settings

    /** The profile and the notification settings are on the screen. */
    private fun opened(body: suspend Desk.() -> Unit) = test {
        yuva.answer("GET $NOTIFICATIONS", notifications())
        settings.loadPerson()
        settings.loadNotifications()
        body()
    }

    private fun Desk.me(name: String = "Ada", extra: String = "") =
        """{"person":${yuva.person(name, extra)},"memberships":[{"workspace":{"id":"w1","name":"Acme"},"member_id":"m1","role":"agent","unread":0}]}"""

    private fun notifications(overrides: String = "") = """{"events":{"mentioned":{"push":true,"email":true},"from_the_future":{"push":true,"email":false}},""" +
        """"defaults":{},"email_delay_minutes":15,"follow_on_reply":true,"follow_on_mention":true,"inboxes":[$overrides]}"""

    private fun Desk.refuse(call: String, status: Int = 422) = yuva.answer(call, """{"status":$status,"code":"no","detail":"Not like this."}""", status)

    private suspend fun refused(change: suspend () -> Unit): Failure {
        try {
            change()
        } catch (error: Exception) {
            return Failure.of(error)
        }
        fail("it was not refused")
        throw AssertionError()
    }

    private fun json(text: String): JsonElement = Fixture.read(text)

    // The person

    @Test
    fun theNameIsShownEverywhere() = opened {
        yuva.answer(ME, me("Ada Lovelace"))
        settings.setName("  Ada Lovelace ")
        assertEquals(listOf(json("""{"name":"Ada Lovelace"}""")), yuva.bodies(ME))
        assertEquals("Ada Lovelace", settings.person.value?.name)
        assertEquals("Ada Lovelace", accounts.items.single().personName)
    }

    @Test
    fun aRefusedChangeGoesBackWithTheReason() = opened {
        refuse(ME)
        val answer = yuva.hold("/v1/me")
        val change = scope.async { refused { settings.setName("Grace") } }
        answer.reached()
        assertEquals("Grace", settings.person.value?.name)
        answer.open()
        assertEquals(Failure.Refused("Not like this."), change.await())
        assertEquals("Ada", settings.person.value?.name)
        assertEquals("Ada", accounts.items.single().personName)
    }

    @Test
    fun withoutAConnectionNothingChanges() = opened {
        yuva.offline = true
        assertEquals(Failure.Offline, refused { settings.setAway(null) })
        assertEquals(Failure.Offline, refused { settings.keepQuietHours(true) })
        assertEquals(Failure.Offline, refused { settings.setFollowOnReply(false) })
        assertEquals(Me.Availability.UNKNOWN, settings.person.value?.availability)
        assertNull(settings.person.value?.quietHours)
        assertEquals(true, settings.notifications.value?.followOnReply)
        settings.loadPerson()
        assertEquals(Failure.Offline, settings.person.failure)
        assertEquals("Ada", settings.person.value?.name)
    }

    @Test
    fun awayAndPauseSayWhenTheyEnd() = opened {
        val end = Instant.ofEpochSecond(1_800_003_600)
        yuva.answer(ME, me())
        settings.setAway(end)
        settings.setAway(null)
        settings.setAvailable()
        settings.pause(end)
        settings.pause(null)
        assertEquals(
            listOf(
                """{"availability":"away","availability_until":"$end"}""", """{"availability":"away","availability_until":null}""",
                """{"availability":"auto"}""", """{"notifications_paused_until":"$end"}""", """{"notifications_paused_until":null}""",
            ).map(::json),
            yuva.bodies(ME),
        )
    }

    private val usual = """{"days":[0,1,2,3,4,5,6],"start":"22:00","end":"08:00"}"""

    @Test
    fun theFirstQuietHoursBringTheTimeZoneOfTheDevice() = opened {
        yuva.answer(ME, me(extra = ""","time_zone":"Europe/Berlin","quiet_hours":$usual"""))
        settings.keepQuietHours(true)
        assertEquals(listOf(json("""{"quiet_hours":$usual,"time_zone":"${ZoneId.systemDefault().id}"}""")), yuva.bodies(ME))
        assertEquals(QuietHours.usual, settings.person.value?.quietHours)
    }

    @Test
    fun oneEndOfTheQuietHoursLeavesWhatWasChangedElsewhere() = opened {
        yuva.person = yuva.person(extra = ""","time_zone":"Asia/Tokyo","quiet_hours":$usual""")
        settings.loadPerson()
        yuva.person = yuva.person(extra = ""","time_zone":"Asia/Tokyo","quiet_hours":{"days":[1,2],"start":"22:00","end":"07:00"}""")
        yuva.answer(ME, me())
        settings.setQuietStart("21:30")
        settings.setQuietDay(2, false)
        assertEquals(
            listOf(
                """{"quiet_hours":{"days":[1,2],"start":"21:30","end":"07:00"}}""", """{"quiet_hours":{"days":[1],"start":"22:00","end":"07:00"}}""",
            ).map(::json),
            yuva.bodies(ME),
        )
        yuva.person = yuva.person()
        settings.setQuietEnd("06:00")
        assertEquals(2, yuva.bodies(ME).size)
        assertNull(settings.person.value?.quietHours)
    }

    @Test
    fun aPictureIsSentAndReadFromTheServerItself() = opened {
        yuva.answer("PUT /v1/me/avatar", me(extra = ""","avatar_url":"/v1/people/p1/avatar?v=2""""))
        yuva.answer("GET /v1/people/p1/avatar", "picture")
        settings.setPicture("jpeg".toByteArray())
        val sent = yuva.sent("PUT /v1/me/avatar").single()
        assertTrue(sent.text.contains("name=\"file\"; filename=\"photo.jpg\"") && sent.text.contains("jpeg"))
        settings.loadPicture()
        assertEquals("picture", settings.picture?.decodeToString())
        assertEquals("v=2", yuva.sent("GET /v1/people/p1/avatar").single().url.query)
        yuva.answer("DELETE /v1/me/avatar", "", 204)
        settings.deletePicture()
        settings.loadPicture()
        assertNull(settings.picture)
        listOf("https://example.net/v1/people/p1/avatar", "//example.net/v1/people/p1/avatar").forEach { assertNull(Requests.picture(it)) }
    }

    // Notifications

    @Test
    fun oneEventIsSentAloneAndTheOthersStay() = opened {
        refuse("PATCH $NOTIFICATIONS")
        assertEquals(Failure.Refused("Not like this."), refused { settings.set(NotificationEvent.Mentioned, NotificationChannels.Nothing) })
        assertEquals(NotificationChannels(push = true, email = true), settings.notifications.value?.events?.get("mentioned"))
        assertEquals(NotificationChannels(push = true, email = false), settings.notifications.value?.events?.get("from_the_future"))
        assertEquals(listOf(json("""{"events":{"mentioned":{"push":false,"email":false}}}""")), yuva.bodies("PATCH $NOTIFICATIONS"))
    }

    private val push = NotificationChannels(push = true, email = false)

    @Test
    fun anInboxKeepsWhatWasChosenElsewhere() = opened {
        yuva.answer("GET $NOTIFICATIONS", notifications("""{"inbox_id":"i1","events":{"rated_bad":{"push":false,"email":true}}}"""))
        yuva.answer("PUT $INBOX", "{}")
        settings.set(NotificationEvent.Mentioned, push, "i1")
        assertEquals(
            listOf(json("""{"events":{"rated_bad":{"push":false,"email":true},"mentioned":{"push":true,"email":false}}}""")), yuva.bodies("PUT $INBOX"),
        )
        assertEquals(setOf("rated_bad", "mentioned"), settings.notifications.value?.of("i1")?.keys)
    }

    @Test
    fun theLastChoiceOfAnInboxIsDeleted() = opened {
        yuva.answer("GET $NOTIFICATIONS", notifications("""{"inbox_id":"i1","events":{"mentioned":{"push":false,"email":true}}}"""))
        refuse("DELETE $INBOX", 404)
        assertEquals(Failure.NotFound, refused { settings.set(NotificationEvent.Mentioned, null, "i1") })
        assertEquals(1, settings.notifications.value?.of("i1")?.size)
        yuva.answer("DELETE $INBOX", "", 204)
        settings.set(NotificationEvent.Mentioned, null, "i1")
        assertEquals(0, settings.notifications.value?.of("i1")?.size)
        yuva.answer("GET $NOTIFICATIONS", notifications())
        settings.resetEvents("i1")
        assertEquals(2, yuva.sent("DELETE $INBOX").size)
    }

    @Test
    fun anInboxListsOnlyWhatHappensInIt() {
        val live = Fixture.read<Inbox>("""{"id":"i1","name":"Chat","mode":"live"}""")
        val mail = Fixture.read<Inbox>("""{"id":"i2","name":"Mail","mode":"async"}""")
        val later = Fixture.read<Inbox>("""{"id":"i3","name":"Later","mode":"telepathic"}""")
        assertFalse(NotificationEvent.NewAsyncConversation in NotificationEvent.of(live))
        assertFalse(NotificationEvent.NewLiveConversation in NotificationEvent.of(mail))
        assertEquals(NotificationEvent.entries, NotificationEvent.of(later))
    }

    // Devices and apps

    private val phone = """{"id":"d1","platform":"android","name":"Pixel","current":true,"created_at":"2026-12-01T10:00:00Z",""" +
        """"last_success_at":"2026-12-02T10:00:00Z","last_failure_at":"2026-12-03T10:00:00Z","last_error":"Unregistered"}"""
    private val watch = """{"id":"d2","platform":"watch","name":"Watch","current":false,"created_at":"2026-12-01T10:00:00Z"}"""

    @Test
    fun devicesAreListedTestedAndRemoved() = test {
        yuva.answer("GET /v1/me/devices", Fixture.page(phone, watch))
        settings.loadDevices()
        val devices = checkNotNull(settings.devices.value)
        assertEquals(listOf(true, false), devices.map { it.current })
        assertEquals(listOf("Unregistered", null), devices.map { it.failure })

        yuva.answer("POST /v1/me/devices/d1/test", "{}", 202)
        settings.test(devices[0])
        yuva.answer("POST /v1/me/devices/d1/test", """{"status":404,"code":"push_disabled","detail":"off"}""", 404)
        assertEquals(Failure.PushOff, refused { settings.test(devices[0]) })
        assertEquals(2, settings.devices.value?.size)

        refuse("DELETE /v1/me/devices/d2")
        assertEquals(Failure.Refused("Not like this."), refused { settings.remove(devices[1]) })
        assertEquals(2, settings.devices.value?.size)
        yuva.answer("DELETE /v1/me/devices/d2", "", 204)
        settings.remove(devices[1])
        assertEquals(listOf("d1"), settings.devices.value?.map { it.id })
    }

    @Test
    fun aDeviceThatIsGoneLeavesTheList() = test {
        yuva.answer("GET /v1/me/devices", Fixture.page(phone))
        settings.loadDevices()
        val device = checkNotNull(settings.devices.value).single()
        yuva.answer("GET /v1/me/devices", Fixture.page())
        refuse("POST /v1/me/devices/d1/test", 404)
        assertEquals(Failure.NotFound, refused { settings.test(device) })
        assertEquals(0, settings.devices.value?.size)
    }

    private fun app(id: String, isCurrent: Boolean = false) =
        """{"id":"$id","client_name":"Yuva","device_name":"Pixel","workspace_name":"Acme","created_at":"2026-12-01T10:00:00Z","current":$isCurrent}"""

    /** This app and two others are on the screen. */
    private fun withApps(body: suspend Desk.() -> Unit) = test {
        yuva.answer("GET /v1/me/apps", Fixture.page(app("g1", isCurrent = true), app("g2"), app("g3")))
        settings.loadApps()
        body()
    }

    private val Desk.apps get() = settings.apps.value.orEmpty()

    @Test
    fun anotherAppLeavesTheListWhenItIsSignedOut() = withApps {
        assertEquals(listOf(true, false, false), apps.map { it.current })
        yuva.answer("DELETE /v1/me/apps/g2", "", 204)
        val answer = yuva.hold("/v1/me/apps/g2")
        val signOut = scope.async { settings.signOut(apps[1]) }
        answer.reached()
        assertEquals(listOf("g1", "g2", "g3"), apps.map { it.id })
        answer.open()
        signOut.await()
        assertEquals(listOf("g1", "g3"), apps.map { it.id })
        assertEquals(Account.State.Active, accounts.items.single().state)
    }

    @Test
    fun anAppThatIsSignedOutAlreadyLeavesTheList() = withApps {
        yuva.answer("DELETE /v1/me/apps/g2", """{"status":404,"code":"not_found","detail":"Gone."}""", 404)
        settings.signOut(apps[1])
        assertEquals(listOf("g1", "g3"), apps.map { it.id })
    }

    @Test
    fun anAppThatWasNotSignedOutStaysWithTheReason() = withApps {
        refuse("DELETE /v1/me/apps/g2", 403)
        assertEquals(Failure.Refused("Not like this."), refused { settings.signOut(apps[1]) })
        refuse("DELETE /v1/me/apps/g2", 404)
        assertEquals(Failure.NotFound, refused { settings.signOut(apps[1]) })
        yuva.offline = true
        assertEquals(Failure.Offline, refused { settings.signOut(apps[1]) })
        assertEquals(listOf("g1", "g2", "g3"), apps.map { it.id })
    }

    @Test
    fun whenTheAccountIsRefusedTheOtherAppStays() = withApps {
        yuva.answer("DELETE /v1/me/apps/g2", """{"status":403,"code":"member_apps_disabled","detail":"Off."}""", 403)
        assertEquals(Failure.Refused("Off."), refused { settings.signOut(apps[1]) })
        assertEquals(3, apps.size)
        assertEquals(Account.State.Refused("Off."), accounts.items.single().state)
    }

    @Test
    fun theAccountIsDeletedOnTheServersPage() = test {
        assertEquals("https://support.example.com/account?tab=settings", settings.accountPage.toString())
    }

    // Signatures

    @Test
    fun aSignatureIsTheMembersOwnNoneOrTheDefault() = test {
        val standard = """{"inbox_id":"i1","html":"","text":"Acme"}"""
        fun own(text: String) = """{"inbox_id":"i1","body":"$text","html":"","text":"$text"}"""
        fun body() = settings.signatures.value?.single()?.body
        yuva.answer("GET /v1/me/signatures", Fixture.page(standard))
        settings.loadSignatures()
        assertNull(body())
        yuva.answer("PUT $SIGNATURE", own("Ada"))
        settings.setSignature("i1", "Ada")
        assertEquals("Ada", body())

        yuva.answer("GET /v1/me/signatures", Fixture.page(own("Ada")))
        refuse("PUT $SIGNATURE")
        assertEquals(Failure.Refused("Not like this."), refused { settings.setSignature("i1", "") })
        assertEquals("Ada", body())
        refuse("DELETE $SIGNATURE", 404)
        assertEquals(Failure.NotFound, refused { settings.setSignature("i1", null) })
        assertEquals("Ada", body())
        yuva.answer("GET /v1/me/signatures", Fixture.page())
        assertEquals(Failure.NotFound, refused { settings.setSignature("i1", null) })
        assertEquals(listOf("""{"body":"Ada"}""", """{"body":""}""").map(::json), yuva.bodies("PUT $SIGNATURE"))
        assertEquals(1, yuva.sent("DELETE $SIGNATURE").size)
    }

    @Test
    fun lengthIsCountedAsTheServerDoes() {
        assertEquals(MemberSettings.LONGEST_SIGNATURE, MemberSettings.length("a".repeat(3998) + "👋👋"))
    }

    // On this device

    @Test
    fun clearingTheCacheLeavesWhatWasNotSent() = test {
        yuva.offline = true
        workspace.outbox.setDraft("a", Draft(Reply(text = "Half a reply")))
        workspace.outbox.add(Reply(text = "On its way"), "b", "Grace")
        workspace.outbox.save()
        workspace.cache.save(Directory())
        settings.measureCache()
        assertTrue(checkNotNull(settings.cacheSize) > 0)
        settings.clearCache()
        assertEquals(0L, settings.cacheSize)
        assertNull(workspace.cache.directory())
        val outbox = reopened().outbox
        assertEquals("Half a reply", outbox.draft("a").replies.first().text)
        assertEquals("On its way", outbox.items.single().reply.text)
    }

    private companion object {
        const val ME = "PATCH /v1/me"
        const val NOTIFICATIONS = "/v1/me/notifications"
        const val INBOX = "$NOTIFICATIONS/inboxes/i1"
        const val SIGNATURE = "/v1/me/signatures/i1"
    }
}
