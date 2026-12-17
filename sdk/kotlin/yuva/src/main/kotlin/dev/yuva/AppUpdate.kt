package dev.yuva

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder

@Serializable
data class YuvaStoreVersion(val latestVersion: String, val minimumVersion: String? = null)

@Serializable
data class YuvaAppUpdate(
    val prompt: Boolean = false,
    val message: String? = null,
    val android: YuvaStoreVersion? = null,
)

internal object LossyAppUpdateSerializer : KSerializer<YuvaAppUpdate?> {
    private val inner = YuvaAppUpdate.serializer()
    override val descriptor: SerialDescriptor = inner.descriptor

    override fun serialize(encoder: Encoder, value: YuvaAppUpdate?) {
        if (value != null) encoder.encodeSerializableValue(inner, value)
    }

    override fun deserialize(decoder: Decoder): YuvaAppUpdate? {
        val input = decoder as? JsonDecoder ?: return decoder.decodeSerializableValue(inner)
        val element = input.decodeJsonElement()
        return runCatching { input.json.decodeFromJsonElement(inner, element) }.getOrNull()
    }
}

@Serializable
internal data class ChannelSettings(
    @Serializable(LossyAppUpdateSerializer::class) val appUpdate: YuvaAppUpdate? = null,
)

data class YuvaUpdate(val latestVersion: String, val message: String? = null)

sealed interface YuvaUpdateState {
    data object None : YuvaUpdateState
    data class Available(val update: YuvaUpdate) : YuvaUpdateState
    data class Required(val update: YuvaUpdate) : YuvaUpdateState

    companion object {
        internal fun of(settings: YuvaAppUpdate?, installed: String?, dismissed: String?): YuvaUpdateState {
            val store = settings?.android ?: return None
            val current = AppVersion.installed(installed) ?: return None
            val update = YuvaUpdate(store.latestVersion, settings.message?.trim()?.ifEmpty { null })
            val minimum = AppVersion.of(store.minimumVersion)
            if (minimum != null && current < minimum) return Required(update)
            val latest = AppVersion.of(store.latestVersion) ?: return None
            if (!settings.prompt || current >= latest) return None
            val skipped = AppVersion.of(dismissed)
            return if (skipped != null && latest <= skipped) None else Available(update)
        }
    }
}

internal class AppVersion private constructor(private val parts: List<Long>) : Comparable<AppVersion> {
    override fun compareTo(other: AppVersion): Int {
        for (index in 0 until maxOf(parts.size, other.parts.size)) {
            val order = (parts.getOrNull(index) ?: 0L).compareTo(other.parts.getOrNull(index) ?: 0L)
            if (order != 0) return order
        }
        return 0
    }

    companion object {
        fun of(text: String?): AppVersion? {
            val parts = text?.split('.') ?: return null
            return AppVersion(parts.map { part -> part.takeIf { it.all { c -> c in '0'..'9' } }?.toLongOrNull() ?: return null })
        }

        fun installed(versionName: String?): AppVersion? = of(versionName?.substringBefore('-')?.substringBefore('+'))
    }
}

internal class UpdateDismissals(private val save: (String) -> Unit, initial: String?) {
    var version by mutableStateOf(initial)
        private set
    var openedVersion by mutableStateOf<String?>(null)

    fun dismiss(version: String) {
        this.version = version
        save(version)
    }

    fun prompt(state: YuvaUpdateState): YuvaUpdateState {
        val latest = (state as? YuvaUpdateState.Available)?.update?.latestVersion ?: return state
        return if (latest == openedVersion || latest == version) YuvaUpdateState.None else state
    }

    companion object {
        @Volatile private var shared: UpdateDismissals? = null

        fun of(context: Context): UpdateDismissals = shared ?: synchronized(this) {
            shared ?: run {
                val prefs = context.applicationContext.getSharedPreferences("yuva.update", Context.MODE_PRIVATE)
                UpdateDismissals({ prefs.edit().putString("dismissed", it).apply() }, prefs.getString("dismissed", null))
            }.also { shared = it }
        }
    }
}

class YuvaUpdates internal constructor(
    private val context: Context?,
    private val scope: CoroutineScope,
    private val clock: () -> Long,
    installedVersion: String? = null,
    private val fetch: suspend () -> YuvaAppUpdate?,
) {
    private val installed: String? by lazy {
        installedVersion ?: context?.let { app ->
            runCatching { app.packageManager.getPackageInfo(app.packageName, 0).versionName }.getOrNull()
        }
    }
    internal val dismissals: UpdateDismissals by lazy { context?.let(UpdateDismissals::of) ?: UpdateDismissals({}, null) }
    private val current = MutableStateFlow<YuvaUpdateState>(YuvaUpdateState.None)
    private var settings: YuvaAppUpdate? = null
    private var revision = 0
    private var checkedAt: Long? = null
    private var running: Job? = null

    val state: StateFlow<YuvaUpdateState> = current.asStateFlow()

    @Volatile var onUpdate: ((YuvaUpdate) -> Unit)? = null

    suspend fun check() {
        requestCheck()?.join()
    }

    @Synchronized
    internal fun requestCheck(): Job? {
        running?.takeIf { it.isActive }?.let { return it }
        val time = clock()
        checkedAt?.let { if (time - it < CHECK_INTERVAL_MS) return null }
        checkedAt = time
        val before = revision
        return scope.launch {
            val fetched = try {
                fetch()
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                return@launch
            }
            answer(fetched, before)
        }.also { running = it }
    }

    @Synchronized
    private fun answer(fetched: YuvaAppUpdate?, before: Int) {
        if (revision == before) apply(fetched)
    }

    @Synchronized
    internal fun apply(settings: YuvaAppUpdate?) {
        revision++
        this.settings = settings
        refresh()
    }

    @Synchronized
    fun dismiss() {
        val offered = current.value as? YuvaUpdateState.Available ?: return
        dismissals.dismiss(offered.update.latestVersion)
        refresh()
    }

    fun openStore() {
        val app = context ?: return
        val page = "details?id=${app.packageName}"
        for (url in listOf("market://$page", "https://play.google.com/store/apps/$page")) {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (runCatching { app.startActivity(intent) }.isSuccess) return
        }
    }

    private fun refresh() {
        current.value = YuvaUpdateState.of(settings, installed, dismissals.version)
    }

    private companion object {
        const val CHECK_INTERVAL_MS = 60L * 60 * 1000
    }
}
