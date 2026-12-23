package com.useyuva.app.workspace

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.api.ApiException
import com.useyuva.app.api.ApiRequest
import com.useyuva.app.api.EventChoices
import com.useyuva.app.api.Me
import com.useyuva.app.api.MemberApp
import com.useyuva.app.api.MemberDevice
import com.useyuva.app.api.MemberSignature
import com.useyuva.app.api.NotificationChannels
import com.useyuva.app.api.NotificationEvent
import com.useyuva.app.api.NotificationSettings
import com.useyuva.app.api.QuietHours
import com.useyuva.app.api.Requests
import com.useyuva.app.api.fields
import com.useyuva.app.api.json
import com.useyuva.app.api.time
import java.time.Instant
import java.time.ZoneId
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.HttpUrl

/** What the member sets for themselves: in every workspace of the server, in this one, and on this device. */
class MemberSettings(private val workspace: Workspace) {
    val person = Changeable<Me.Person>()
    val notifications = Changeable<NotificationSettings>()
    val signatures = Changeable<List<MemberSignature>>()
    val devices = Changeable<List<MemberDevice>>()
    val apps = Changeable<List<MemberApp>>()
    var picture by mutableStateOf<ByteArray?>(null)
        private set
    var cacheSize by mutableStateOf<Long?>(null)
        private set

    // The person

    suspend fun loadPerson() = person.load { me(Me.request) }

    private suspend fun me(request: ApiRequest<Me>): Me.Person = workspace.send(request).also(workspace::show).person

    private suspend fun update(vararg changes: Pair<String, JsonElement>, make: (Me.Person) -> Me.Person) =
        person.change(make) { me(Requests.updateMe(fields(*changes))) }

    suspend fun setName(name: String) = name.trim().let { new -> update("name" to JsonPrimitive(new)) { it.copy(name = new) } }

    suspend fun setLanguage(language: String) = update("locale" to JsonPrimitive(language)) { it.copy(locale = language) }

    suspend fun setTimeZone(zone: String) = update("time_zone" to JsonPrimitive(zone)) { it.copy(timeZone = zone) }

    suspend fun setAvailable() = update("availability" to JsonPrimitive("auto")) {
        it.copy(availability = Me.Availability.AUTO, availabilityUntil = null)
    }

    /** Away until then, or until the member changes it. */
    suspend fun setAway(until: Instant?) = update("availability" to JsonPrimitive("away"), "availability_until" to timeOrNull(until)) {
        it.copy(availability = Me.Availability.AWAY, availabilityUntil = until)
    }

    suspend fun pause(until: Instant?) =
        update("notifications_paused_until" to timeOrNull(until)) { it.copy(notificationsPausedUntil = until) }

    private fun timeOrNull(time: Instant?) = time?.let(::time) ?: JsonNull

    suspend fun keepQuietHours(on: Boolean) = changeQuietHours { if (on) it ?: QuietHours.usual else null }

    suspend fun setQuietStart(time: String) = changeQuietHours { it?.copy(start = time) }

    suspend fun setQuietEnd(time: String) = changeQuietHours { it?.copy(end = time) }

    suspend fun setQuietDay(day: Int, on: Boolean) =
        changeQuietHours { hours -> hours?.copy(days = if (on) (hours.days + day).distinct().sorted() else hours.days - day) }

    /** The server reads them in the person's time zone and refuses them without one, so the first ones bring the device's. */
    private suspend fun changeQuietHours(change: (QuietHours?) -> QuietHours?) = person.change(
        { person ->
            val hours = change(person.quietHours)
            person.copy(
                quietHours = hours,
                timeZone = if (hours != null && person.timeZone.isNullOrEmpty()) ZoneId.systemDefault().id else person.timeZone,
            )
        },
        latest = { me(Me.request) },
    ) { next ->
        val before = person.saved
        if (next == before) return@change next
        val zone = next.timeZone?.takeIf { it != before?.timeZone }
        me(Requests.updateMe(JsonObject(buildMap {
            put("quiet_hours", json(next.quietHours))
            zone?.let { put("time_zone", JsonPrimitive(it)) }
        })))
    }

    private fun json(hours: QuietHours?): JsonElement = if (hours == null) JsonNull else fields(
        "days" to JsonArray(hours.days.map(::JsonPrimitive)), "start" to JsonPrimitive(hours.start), "end" to JsonPrimitive(hours.end),
    )

    suspend fun loadPicture() {
        val request = person.saved?.avatarUrl?.let(Requests::picture)
        if (request == null) picture = null else quietly { workspace.send(request) }?.let { picture = it }
    }

    suspend fun setPicture(jpeg: ByteArray) = person.change({ it }) { me(Requests.setPicture(jpeg)) }

    suspend fun deletePicture() = person.change({ it.copy(avatarUrl = null) }) {
        workspace.send(Requests.deletePicture)
        it
    }

    // Notifications

    suspend fun loadNotifications() = notifications.load { workspace.send(Requests.notificationSettings) }

    private suspend fun choose(change: Pair<String, JsonElement>, make: (NotificationSettings) -> NotificationSettings) =
        notifications.change(make) { workspace.send(Requests.updateNotifications(fields(change))) }

    private suspend fun setEvents(events: EventChoices) = choose("events" to events.json()) { it.copy(events = it.events + events) }

    suspend fun set(event: NotificationEvent, channels: NotificationChannels) = setEvents(mapOf(event.key to channels))

    suspend fun resetEvents() = setEvents(notifications.value?.defaults.orEmpty())

    suspend fun setEmailDelay(minutes: Int) =
        choose("email_delay_minutes" to JsonPrimitive(minutes)) { it.copy(emailDelayMinutes = minutes) }

    suspend fun setFollowOnReply(on: Boolean) = choose("follow_on_reply" to JsonPrimitive(on)) { it.copy(followOnReply = on) }

    suspend fun setFollowOnMention(on: Boolean) = choose("follow_on_mention" to JsonPrimitive(on)) { it.copy(followOnMention = on) }

    /** For one inbox only; null follows the settings of all inboxes again. */
    suspend fun set(event: NotificationEvent, channels: NotificationChannels?, inbox: String) =
        change(inbox) { if (channels == null) it - event.key else it + (event.key to channels) }

    suspend fun resetEvents(inbox: String) = change(inbox) { emptyMap() }

    private suspend fun change(inbox: String, make: (EventChoices) -> EventChoices) = notifications.change(
        { it.with(inbox, make(it.of(inbox))) },
        latest = { workspace.send(Requests.notificationSettings) },
    ) { next ->
        val events = next.of(inbox)
        if (events != notifications.saved?.of(inbox)) {
            // The server keeps no choices of an inbox without an event.
            workspace.send(if (events.isEmpty()) Requests.deleteNotifications(inbox) else Requests.setNotifications(inbox, events))
        }
        next
    }

    // Devices and apps

    suspend fun loadDevices() = devices.load { workspace.send(Requests.devices).items }

    suspend fun loadApps() = apps.load { workspace.send(Requests.apps).items }

    suspend fun test(device: MemberDevice) = try {
        workspace.send(Requests.testDevice(device.id))
    } catch (error: ApiException) {
        if (error is ApiException.Refused && error.problem.code == "push_disabled") throw FailureException(Failure.PushOff)
        if (error.status == 404) loadDevices()
        throw error
    }

    suspend fun remove(device: MemberDevice) = devices.change({ list -> list.filter { it.id != device.id } }) {
        try {
            workspace.send(Requests.deleteDevice(device.id))
        } catch (error: ApiException.Refused) {
            // Removed already, in the panel or by the server.
            if (error.status != 404) throw error
        }
        it
    }

    /** It stays in the list until the server has ended its sign-in. */
    suspend fun signOut(app: MemberApp) = apps.change({ it }) { list ->
        try {
            workspace.send(Requests.deleteApp(app.id))
        } catch (error: ApiException.Refused) {
            // Signed out already, there or in the panel.
            if (error.status != 404 || error.problem.code != "not_found") throw error
        }
        list.filter { it.id != app.id }
    }

    // Signatures

    suspend fun loadSignatures() = signatures.load { readSignatures() }

    private suspend fun readSignatures() = workspace.send(Requests.signatures).items

    /** An empty one signs with nothing; null signs with the inbox's default again. */
    suspend fun setSignature(inbox: String, text: String?) = signatures.change({ it }, latest = ::readSignatures) { now ->
        val old = now.firstOrNull { it.inboxId == inbox } ?: throw FailureException(Failure.NotFound)
        when {
            old.body == text -> now
            text != null -> workspace.send(Requests.setSignature(inbox, text)).let { new -> now.map { if (it == old) new else it } }
            else -> {
                workspace.send(Requests.deleteSignature(inbox))
                // Only the server knows how the default reads for the member.
                quietly { readSignatures() } ?: now.map { if (it == old) MemberSignature(inbox, "") else it }
            }
        }
    }

    // On this device

    suspend fun measureCache() {
        cacheSize = workspace.cache.size()
    }

    /** What was not sent is in the outbox and stays. */
    suspend fun clearCache() {
        workspace.cache.clear()
        measureCache()
    }

    // On the server's pages

    val accountPage: HttpUrl get() = workspace.account.server.endpoint("/account", mapOf("tab" to "settings"))

    companion object {
        const val LONGEST_NAME = 200
        const val LONGEST_SIGNATURE = 4000

        /** As the server counts: an emoji is one character, not two. */
        fun length(text: String) = text.codePointCount(0, text.length)

        val emailDelays = listOf(5, 15, 30, 60, 120, 240, 1440)

        /** The languages the panel and the server's e-mails have. */
        val languages = listOf(
            "en", "tr", "ar", "bn", "ca", "cs", "da", "de", "el", "es", "es-MX", "fi", "fr", "fr-CA", "gu", "he", "hi", "hr", "hu", "id",
            "it", "ja", "kn", "ko", "ml", "mr", "ms", "nb", "nl", "or", "pa", "pl", "pt-BR", "pt-PT", "ro", "ru", "sk", "sl", "sv", "ta",
            "te", "th", "uk", "ur", "vi", "zh-Hans", "zh-Hant",
        )
    }
}
