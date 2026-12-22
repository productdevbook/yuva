package com.useyuva.app.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Inbox(
    val id: String,
    val name: String,
    val mailbox: Mailbox? = null,
    val mode: Mode = Mode.UNKNOWN,
    /** What replies end with when the member has no signature of their own. */
    val signature: String = "",
) {
    @Serializable
    enum class Mode {
        @SerialName("live") LIVE,
        @SerialName("async") ASYNC,
        @SerialName("unknown") UNKNOWN,
    }

    @Serializable
    enum class Access {
        @SerialName("owner") OWNER,
        @SerialName("send") SEND,
        @SerialName("read") READ,
        @SerialName("unknown") UNKNOWN,
    }

    /** A personal mailbox. Owners and admins get other people's listed, without access to what is in them. */
    @Serializable
    data class Mailbox(val access: Access? = null)

    val isReadable get() = mailbox == null || mailbox.access != null

    /** A delegate who only reads may not write in it. */
    val isWritable get() = mailbox == null || mailbox.access == Access.OWNER || mailbox.access == Access.SEND
}

@Serializable
data class Member(val id: String, val name: String, val email: String, val role: Role = Role.UNKNOWN) {
    val displayName get() = name.ifEmpty { email }

    /** Owners and admins see every shared inbox, also those they were not added to. */
    val seesEveryInbox get() = role == Role.OWNER || role == Role.ADMIN
}

@Serializable
data class Team(
    val id: String,
    val name: String,
    val handle: String? = null,
    @SerialName("member_ids") val memberIds: List<String>,
    @SerialName("inbox_ids") val inboxIds: List<String>,
)

@Serializable
data class Label(val id: String, val name: String, val color: String)

/** What conversations refer to by id. */
@Serializable
data class Directory(
    val inboxes: List<Inbox> = emptyList(),
    val members: List<Member> = emptyList(),
    val teams: List<Team> = emptyList(),
    val labels: List<Label> = emptyList(),
) {
    fun inbox(id: String?): Inbox? = inboxes.firstOrNull { it.id == id }
    fun member(id: String?): Member? = members.firstOrNull { it.id == id }
    fun team(id: String?): Team? = teams.firstOrNull { it.id == id }
}
