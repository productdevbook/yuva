package com.useyuva.app.api

import com.useyuva.app.BuildConfig
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody

fun fields(vararg fields: Pair<String, JsonElement>) = JsonObject(mapOf(*fields))

fun json(vararg fields: Pair<String, JsonElement>): RequestBody = fields(*fields).body()

fun JsonObject.body(): RequestBody = toString().toByteArray().toRequestBody("application/json".toMediaType())

fun strings(values: List<String>) = JsonArray(values.map(::JsonPrimitive))

fun time(time: Instant) = JsonPrimitive(time.truncatedTo(ChronoUnit.SECONDS).toString())

@Serializable
class RegisteredDevice(val id: String)

/** What the app asks of `/v1`. */
object Requests {
    private val nothing: (ByteArray) -> Unit = {}

    fun <T> page(path: String, item: KSerializer<T>, cursor: String?, limit: Int, query: Map<String, String> = emptyMap()) =
        ApiRequest(
            path,
            query = query + buildMap {
                cursor?.let { put("cursor", it) }
                put("limit", limit.toString())
            },
            read = Page.serializer(item).reader(),
        )

    // Directory

    val inboxes = ApiRequest("/v1/inboxes", Page.serializer(Inbox.serializer()))
    val members = ApiRequest("/v1/members", Page.serializer(Member.serializer()))
    val teams = ApiRequest("/v1/teams", Page.serializer(Team.serializer()))
    val labels = ApiRequest("/v1/labels", Page.serializer(Label.serializer()))

    // Conversations

    val conversationCounts = ApiRequest("/v1/conversations/counts", ConversationCounts.serializer())

    fun conversations(query: Map<String, String>, cursor: String?, limit: Int) =
        page("/v1/conversations", Conversation.serializer(), cursor, limit, query)

    fun conversation(id: String) = ApiRequest("/v1/conversations/$id", Conversation.serializer())

    fun messages(id: String, cursor: String?, limit: Int) =
        page("/v1/conversations/$id/messages", Message.serializer(), cursor, limit, mapOf("order" to "desc"))

    fun markRead(id: String, message: String?) = ApiRequest(
        "/v1/conversations/$id/read", "POST",
        body = if (message == null) json() else json("message_id" to JsonPrimitive(message)),
        read = ConversationRead.serializer().reader(),
    )

    fun markUnread(id: String) =
        ApiRequest("/v1/conversations/$id/unread", "POST", body = json(), read = ConversationRead.serializer().reader())

    fun update(id: String, fields: JsonObject) =
        ApiRequest("/v1/conversations/$id", "PATCH", body = fields.body(), read = Conversation.serializer().reader())

    fun star(id: String, on: Boolean) = ApiRequest("/v1/conversations/$id/star", if (on) "PUT" else "DELETE", body = json(), read = nothing)

    fun inboxMembers(inbox: String) = ApiRequest("/v1/inboxes/$inbox/members", Page.serializer(Member.serializer()))

    fun fullEmail(message: String) = ApiRequest("/v1/messages/$message/email", FullEmail.serializer())

    /** Android has one push service, so there is no sandbox. */
    fun registerDevice(token: String, key: String) = ApiRequest(
        "/v1/me/devices", "POST",
        body = json(
            "platform" to JsonPrimitive("android"), "environment" to JsonPrimitive("production"), "token" to JsonPrimitive(token),
            "app_id" to JsonPrimitive(BuildConfig.APPLICATION_ID), "key" to JsonPrimitive(key),
        ),
        read = RegisteredDevice.serializer().reader(),
    )

    fun attachment(id: String) = ApiRequest("/v1/attachments/$id", read = { it })

    // Writing

    val signatures = ApiRequest("/v1/me/signatures", Page.serializer(MemberSignature.serializer()))

    fun cannedReplies(inbox: String) =
        ApiRequest("/v1/canned-replies", query = mapOf("inbox_id" to inbox), read = Page.serializer(CannedReply.serializer()).reader())

    fun typing(id: String, on: Boolean) =
        ApiRequest("/v1/conversations/$id/typing", "POST", body = json("typing" to JsonPrimitive(on)), read = nothing)

    fun retry(message: String) = once("/v1/messages/$message/retry")

    fun sendDraft(message: String) = once("/v1/messages/$message/send")

    private fun once(path: String) = ApiRequest(
        path, "POST", body = json(), headers = mapOf("Idempotency-Key" to UUID.randomUUID().toString()), read = Message.serializer().reader(),
    )

    fun editDraft(message: String, text: String) =
        ApiRequest("/v1/messages/$message", "PATCH", body = json("body" to JsonPrimitive(text)), read = Message.serializer().reader())

    fun unschedule(message: String) = ApiRequest("/v1/messages/$message/schedule", "DELETE", read = Message.serializer().reader())

    // The member's settings

    fun updateMe(fields: JsonObject) = ApiRequest("/v1/me", "PATCH", body = fields.body(), read = Me.serializer().reader())

    /** Null for anything but a path of the server's own. */
    fun picture(address: String): ApiRequest<ByteArray>? {
        val url = "https://server$address".takeIf { address.startsWith("/v1/people/") }?.toHttpUrlOrNull() ?: return null
        return ApiRequest(url.encodedPath, query = url.queryParameterNames.associateWith { url.queryParameter(it).orEmpty() }, read = { it })
    }

    fun setPicture(jpeg: ByteArray) = ApiRequest(
        "/v1/me/avatar", "PUT",
        body = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("file", "photo.jpg", jpeg.toRequestBody("image/jpeg".toMediaType())).build(),
        read = Me.serializer().reader(),
    )

    val deletePicture = ApiRequest("/v1/me/avatar", "DELETE", read = nothing)

    val notificationSettings = ApiRequest("/v1/me/notifications", NotificationSettings.serializer())

    fun updateNotifications(fields: JsonObject) =
        ApiRequest("/v1/me/notifications", "PATCH", body = fields.body(), read = NotificationSettings.serializer().reader())

    fun setNotifications(inbox: String, events: EventChoices) =
        ApiRequest("/v1/me/notifications/inboxes/$inbox", "PUT", body = json("events" to events.json()), read = nothing)

    fun deleteNotifications(inbox: String) = ApiRequest("/v1/me/notifications/inboxes/$inbox", "DELETE", read = nothing)

    val devices = ApiRequest("/v1/me/devices", Page.serializer(MemberDevice.serializer()))

    fun deleteDevice(id: String) = ApiRequest("/v1/me/devices/$id", "DELETE", read = nothing)

    fun testDevice(id: String) = ApiRequest("/v1/me/devices/$id/test", "POST", body = json(), read = nothing)

    val apps = ApiRequest("/v1/me/apps", Page.serializer(MemberApp.serializer()))

    fun deleteApp(id: String) = ApiRequest("/v1/me/apps/$id", "DELETE", read = nothing)

    fun setSignature(inbox: String, text: String) = ApiRequest(
        "/v1/me/signatures/$inbox", "PUT", body = json("body" to JsonPrimitive(text)), read = MemberSignature.serializer().reader(),
    )

    fun deleteSignature(inbox: String) = ApiRequest("/v1/me/signatures/$inbox", "DELETE", read = nothing)

    // Contacts

    fun contact(id: String) = ApiRequest("/v1/contacts/$id", Contact.serializer())

    fun updateContact(id: String, fields: JsonObject) =
        ApiRequest("/v1/contacts/$id", "PATCH", body = fields.body(), read = Contact.serializer().reader())

    fun contactNotes(id: String, cursor: String?, limit: Int) = page("/v1/contacts/$id/notes", ContactNote.serializer(), cursor, limit)

    fun addContactNote(id: String, text: String) =
        ApiRequest("/v1/contacts/$id/notes", "POST", body = json("body" to JsonPrimitive(text)), read = ContactNote.serializer().reader())

    fun deleteContactNote(contact: String, note: String) = ApiRequest("/v1/contacts/$contact/notes/$note", "DELETE", read = nothing)

    // Live

    fun realtime(after: Long?) = ApiRequest(
        "/v1/realtime", query = if (after == null) emptyMap() else mapOf("last_event_id" to after.toString()), read = nothing,
    )

    // Activity

    val feedCounts = ApiRequest("/v1/me/feed/counts", FeedCounts.serializer())

    fun feed(state: FeedItem.State, cursor: String?, limit: Int) =
        page("/v1/me/feed", FeedItem.serializer(), cursor, limit, mapOf("state" to state.value))

    fun markFeedRead(ids: List<String>?) = ApiRequest(
        "/v1/me/feed/read", "POST",
        body = if (ids == null) json("all" to JsonPrimitive(true)) else json("ids" to strings(ids)), read = nothing,
    )

    fun markFeedDone(id: String, done: Boolean) = ApiRequest(
        "/v1/me/feed/done", "POST", body = json("ids" to strings(listOf(id)), "done" to JsonPrimitive(done)), read = nothing,
    )

    /** Until a time, or until the contact writes. */
    fun snoozeFeed(id: String, until: Instant?) = ApiRequest(
        "/v1/me/feed/snooze", "POST",
        body = json("ids" to strings(listOf(id)), if (until == null) "until_reply" to JsonPrimitive(true) else "until" to time(until)),
        read = nothing,
    )

    fun mentions(cursor: String?, limit: Int) = page("/v1/me/mentions", Mention.serializer(), cursor, limit)

    fun markMentionSeen(note: String) = ApiRequest("/v1/me/mentions/$note/seen", "POST", body = json(), read = nothing)

    val markMentionsSeen = ApiRequest("/v1/me/mentions/seen", "POST", body = json(), read = nothing)
}
