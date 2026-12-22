package dev.yuva.ui

import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.yuva.AttachSource
import dev.yuva.MAX_FILES
import dev.yuva.R
import dev.yuva.YuvaAttachmentLimits
import dev.yuva.YuvaClient
import dev.yuva.YuvaException
import dev.yuva.YuvaUpload
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun rememberAttach(
    client: YuvaClient,
    limits: YuvaAttachmentLimits?,
    uploads: MutableList<YuvaUpload>,
    onNotice: (String?) -> Unit,
    imageName: String = "image",
): (AttachSource) -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val tooMany = stringResource(R.string.yuva_attachment_too_many, MAX_FILES)

    fun add(uris: List<Uri>, read: suspend (Uri) -> YuvaUpload?) {
        if (uris.isEmpty()) return
        onNotice(null)
        scope.launch {
            for (uri in uris) {
                if (uploads.size >= MAX_FILES) {
                    onNotice(tooMany)
                    break
                }
                try {
                    read(uri)?.let { uploads.add(it) }
                } catch (error: CancellationException) {
                    throw error
                } catch (error: Exception) {
                    onNotice(attachMessage(context, error))
                }
            }
        }
    }

    val photos = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(MAX_FILES)) { uris ->
        add(uris) { uri ->
            val upload = withContext(Dispatchers.IO) { imageUpload(context, uri, imageName) }
            upload?.let(client.attachmentLimits::refusal)?.let { throw it.error }
            upload
        }
    }
    val files = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        add(uris) { uri -> client.upload(uri) }
    }
    return { source ->
        when {
            uploads.size >= MAX_FILES -> onNotice(tooMany)
            source == AttachSource.PHOTOS ->
                photos.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            else -> files.launch(limits?.types.orEmpty().map { it.lowercase() }.ifEmpty { listOf("*/*") }.toTypedArray())
        }
    }
}

internal fun attachMessage(context: Context, error: Exception): String {
    if (error !is YuvaException) return context.getString(R.string.yuva_error_generic)
    return error.refusal?.let { refusalMessage(context, it) } ?: context.getString(errorMessage(error))
}

@Composable
internal fun AttachMenu(
    sources: List<AttachSource>,
    onAttach: (AttachSource) -> Unit,
    modifier: Modifier = Modifier,
    button: @Composable (onClick: () -> Unit) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    Box(modifier) {
        button { if (sources.size > 1) expanded = true else sources.firstOrNull()?.let(onAttach) }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }, shape = RoundedCornerShape(20.dp)) {
            sources.forEach { source ->
                val photos = source == AttachSource.PHOTOS
                DropdownMenuItem(
                    text = { Text(stringResource(if (photos) R.string.yuva_attach_photos else R.string.yuva_attach_files)) },
                    leadingIcon = { Icon(if (photos) YuvaIcons.Photo else YuvaIcons.File, contentDescription = null) },
                    onClick = {
                        expanded = false
                        onAttach(source)
                    },
                    modifier = Modifier.testTag(if (photos) "yuva.attach.photos" else "yuva.attach.files"),
                )
            }
        }
    }
}

@Composable
internal fun FileChip(name: String, size: Long, modifier: Modifier = Modifier, onRemove: (() -> Unit)? = null) {
    val content = MaterialTheme.colorScheme.onSecondaryContainer
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.widthIn(max = 280.dp).heightIn(min = 40.dp).clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.secondaryContainer).then(modifier)
            .padding(start = 14.dp, end = if (onRemove == null) 14.dp else 0.dp),
    ) {
        Icon(YuvaIcons.File, contentDescription = null, modifier = Modifier.size(18.dp), tint = content)
        Spacer(Modifier.size(8.dp))
        Text(
            name,
            style = MaterialTheme.typography.labelLarge,
            color = content,
            maxLines = 1,
            overflow = TextOverflow.MiddleEllipsis,
            modifier = Modifier.weight(1f, fill = false),
        )
        Spacer(Modifier.size(8.dp))
        Text(
            fileSize(LocalContext.current, size),
            style = MaterialTheme.typography.labelMedium,
            color = content.copy(alpha = 0.75f),
            maxLines = 1,
        )
        if (onRemove != null) {
            IconButton(onClick = onRemove) {
                Icon(
                    Icons.Default.Close,
                    contentDescription = stringResource(R.string.yuva_attachment_remove, name),
                    tint = content,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }
}
