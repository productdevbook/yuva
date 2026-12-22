package com.useyuva.app.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Me(val person: Person, val memberships: List<Membership>) {
    @Serializable
    data class Person(val id: String, val email: String, val name: String)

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
