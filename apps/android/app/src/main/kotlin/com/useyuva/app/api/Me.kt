package com.useyuva.app.api

import java.time.Instant
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Me(val person: Person, val memberships: List<Membership>) {
    @Serializable
    enum class Availability {
        @SerialName("auto") AUTO,
        @SerialName("away") AWAY,
        @SerialName("unknown") UNKNOWN,
    }

    @Serializable
    data class Person(
        val id: String,
        val email: String,
        val name: String,
        val locale: String? = null,
        val availability: Availability = Availability.UNKNOWN,
        /** When away ends by itself. */
        @SerialName("availability_until") val availabilityUntil: ServerTime? = null,
        @SerialName("time_zone") val timeZone: String? = null,
        @SerialName("notifications_paused_until") val notificationsPausedUntil: ServerTime? = null,
        @SerialName("quiet_hours") val quietHours: QuietHours? = null,
        /** A path on the server, another one for every picture. */
        @SerialName("avatar_url") val avatarUrl: String? = null,
    ) {
        fun pausedUntil(now: Instant = Instant.now()): Instant? = notificationsPausedUntil?.takeIf { it > now }
    }

    @Serializable
    data class Workspace(val id: String, val name: String)

    @Serializable
    data class Membership(
        val workspace: Workspace,
        @SerialName("member_id") val memberId: String,
        val role: Role = Role.UNKNOWN,
        val unread: Int,
    )

    companion object {
        val request = ApiRequest("/v1/me", serializer())
    }
}

@Serializable
enum class Role {
    @SerialName("owner") OWNER,
    @SerialName("admin") ADMIN,
    @SerialName("agent") AGENT,
    @SerialName("unknown") UNKNOWN,
}
