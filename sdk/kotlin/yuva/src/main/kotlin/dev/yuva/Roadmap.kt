package dev.yuva

import java.time.Instant
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable(YuvaRoadmapSuggestionsSerializer::class)
enum class YuvaRoadmapSuggestions(internal val wire: String) {
    OFF("off"),
    MODERATED("moderated"),
    OPEN("open"),
}

internal object YuvaRoadmapSuggestionsSerializer : WireEnumSerializer<YuvaRoadmapSuggestions>(
    "YuvaRoadmapSuggestions",
    YuvaRoadmapSuggestions.entries,
    { it.wire },
    YuvaRoadmapSuggestions.OFF,
)

@Serializable
data class YuvaInboxRoadmap(
    val url: String = "",
    val suggestions: YuvaRoadmapSuggestions = YuvaRoadmapSuggestions.OFF,
)

internal object LossyInboxRoadmapSerializer :
    LossySerializer<YuvaInboxRoadmap>(YuvaInboxRoadmap.serializer(), YuvaInboxRoadmap())

@Serializable(YuvaIdeaStageSerializer::class)
enum class YuvaIdeaStage(internal val wire: String) {
    IDEAS("ideas"),
    PLANNED("planned"),
    IN_PROGRESS("in_progress"),
    SHIPPED("shipped"),
    CLOSED("closed"),
}

internal object YuvaIdeaStageSerializer :
    WireEnumSerializer<YuvaIdeaStage>("YuvaIdeaStage", YuvaIdeaStage.entries, { it.wire }, YuvaIdeaStage.CLOSED)

enum class YuvaIdeaSort(internal val wire: String) {
    TOP("top"),
    NEW("new"),
}

@Serializable(YuvaIdeaStateSerializer::class)
enum class YuvaIdeaState(internal val wire: String) {
    PUBLISHED("published"),
    PENDING("pending"),
    HIDDEN("hidden"),
}

internal object YuvaIdeaStateSerializer :
    WireEnumSerializer<YuvaIdeaState>("YuvaIdeaState", YuvaIdeaState.entries, { it.wire }, YuvaIdeaState.PUBLISHED)

@Serializable(YuvaIdeaAuthorKindSerializer::class)
enum class YuvaIdeaAuthorKind(internal val wire: String) {
    MEMBER("member"),
    READER("reader"),
    ANONYMOUS("anonymous"),
}

internal object YuvaIdeaAuthorKindSerializer : WireEnumSerializer<YuvaIdeaAuthorKind>(
    "YuvaIdeaAuthorKind",
    YuvaIdeaAuthorKind.entries,
    { it.wire },
    YuvaIdeaAuthorKind.ANONYMOUS,
)

@Serializable
data class YuvaIdeaAuthor(
    val kind: YuvaIdeaAuthorKind = YuvaIdeaAuthorKind.ANONYMOUS,
    val name: String? = null,
    val initials: String = "",
    val deleted: Boolean = false,
)

@Serializable
data class YuvaRoadmapStages(
    val ideas: Int = 0,
    val planned: Int = 0,
    val inProgress: Int = 0,
    val shipped: Int = 0,
) {
    operator fun get(stage: YuvaIdeaStage): Int = when (stage) {
        YuvaIdeaStage.IDEAS -> ideas
        YuvaIdeaStage.PLANNED -> planned
        YuvaIdeaStage.IN_PROGRESS -> inProgress
        YuvaIdeaStage.SHIPPED -> shipped
        YuvaIdeaStage.CLOSED -> 0
    }
}

@Serializable
data class YuvaRoadmap(
    val name: String = "",
    val description: String = "",
    val url: String = "",
    val suggestions: YuvaRoadmapSuggestions = YuvaRoadmapSuggestions.OFF,
    val stages: YuvaRoadmapStages = YuvaRoadmapStages(),
)

@Serializable
data class YuvaIdea(
    val id: String,
    val stage: YuvaIdeaStage = YuvaIdeaStage.CLOSED,
    val title: String,
    val openingPostId: String,
    val body: String = "",
    val bodyHtml: String = "",
    val author: YuvaIdeaAuthor = YuvaIdeaAuthor(),
    val state: YuvaIdeaState = YuvaIdeaState.PUBLISHED,
    val locked: Boolean = false,
    val votes: Int = 0,
    val replyCount: Int = 0,
    val mine: Boolean = false,
    val voted: Boolean = false,
    @Serializable(InstantSerializer::class) val createdAt: Instant,
) {
    val canVote: Boolean
        get() = !mine && state == YuvaIdeaState.PUBLISHED && stage != YuvaIdeaStage.SHIPPED && stage != YuvaIdeaStage.CLOSED
}

@Serializable
data class YuvaIdeaPost(
    val id: String,
    val body: String = "",
    val bodyHtml: String = "",
    val author: YuvaIdeaAuthor = YuvaIdeaAuthor(),
    val state: YuvaIdeaState = YuvaIdeaState.PUBLISHED,
    val votes: Int = 0,
    val deleted: Boolean = false,
    val mine: Boolean = false,
    val voted: Boolean = false,
    @Serializable(InstantSerializer::class) val createdAt: Instant,
)

@Serializable
data class YuvaIdeaDetail(
    @SerialName("discussion") val idea: YuvaIdea,
    val posts: List<YuvaIdeaPost> = emptyList(),
)

internal fun signInRequired() = YuvaException(403, "sign_in_required", "only signed-in users")
