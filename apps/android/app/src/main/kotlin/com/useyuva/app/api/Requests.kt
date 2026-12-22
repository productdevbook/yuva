package com.useyuva.app.api

import java.time.Instant
import java.time.temporal.ChronoUnit
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody

fun json(vararg fields: Pair<String, JsonElement>): RequestBody = JsonObject(mapOf(*fields)).body()

fun JsonObject.body(): RequestBody = toString().toByteArray().toRequestBody("application/json".toMediaType())

fun strings(values: List<String>) = JsonArray(values.map(::JsonPrimitive))

fun time(time: Instant) = JsonPrimitive(time.truncatedTo(ChronoUnit.SECONDS).toString())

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

    fun fullEmail(message: String) = ApiRequest("/v1/messages/$message/email", FullEmail.serializer())

    fun attachment(id: String) = ApiRequest("/v1/attachments/$id", read = { it })

    fun contact(id: String) = ApiRequest("/v1/contacts/$id", Contact.serializer())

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
