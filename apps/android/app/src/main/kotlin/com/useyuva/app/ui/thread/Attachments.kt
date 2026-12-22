package com.useyuva.app.ui.thread

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.ImageDecoder
import android.text.format.Formatter
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.useyuva.app.api.Attachment
import com.useyuva.app.api.Requests
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.Icons
import com.useyuva.app.workspace.Workspace
import com.useyuva.app.workspace.quietly
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import kotlin.math.max
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Small copies of the pictures in a thread, so that they are not loaded again when they are scrolled to. */
class Pictures(private val workspace: Workspace) {
    private val cache = object : LruCache<String, ImageBitmap>(32 shl 20) {
        override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4
    }

    fun known(attachment: Attachment): ImageBitmap? = cache[attachment.id]

    suspend fun load(attachment: Attachment): ImageBitmap? {
        if (!attachment.isPicture || attachment.size > LARGEST) return null
        val data = quietly { workspace.send(Requests.attachment(attachment.id)) } ?: return null
        return withContext(Dispatchers.Default) { small(data) }?.also { cache.put(attachment.id, it) }
    }

    private fun small(data: ByteArray): ImageBitmap? = try {
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(data))) { decoder, info, _ ->
            val scale = max(1f, max(info.size.width, info.size.height) / SIDE)
            decoder.setTargetSize(max(1, (info.size.width / scale).toInt()), max(1, (info.size.height / scale).toInt()))
        }.asImageBitmap()
    } catch (_: IOException) {
        null
    }

    private companion object {
        const val LARGEST = 10L shl 20
        const val SIDE = 780f
    }
}

@Composable
fun AttachmentList(
    attachments: List<Attachment>, workspace: Workspace, pictures: Pictures, changes: Changes, alignment: Alignment.Horizontal,
) {
    if (attachments.isEmpty()) return
    Column(horizontalAlignment = alignment, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        attachments.forEach { AttachmentView(it, workspace, pictures, changes) }
    }
}

@Composable
private fun AttachmentView(attachment: Attachment, workspace: Workspace, pictures: Pictures, changes: Changes) {
    val context = LocalContext.current
    var picture by remember(attachment.id) { mutableStateOf(pictures.known(attachment)) }
    var isLoading by remember { mutableStateOf(false) }
    LaunchedEffect(attachment.id) { if (picture == null) picture = pictures.load(attachment) }
    val open = {
        isLoading = true
        changes.run {
            try {
                val data = workspace.send(Requests.attachment(attachment.id))
                context.show(withContext(Dispatchers.IO) { workspace.files.keep(attachment, data) }, attachment)
            } finally {
                isLoading = false
            }
        }
    }
    val image = picture
    if (image != null) {
        Box(contentAlignment = Alignment.Center) {
            Image(
                image, attachment.filename,
                Modifier.widthIn(max = 280.dp).heightIn(max = 280.dp).clip(MaterialTheme.shapes.large).clickable(!isLoading, onClick = open),
            )
            if (isLoading) CircularProgressIndicator()
        }
    } else {
        Surface(open, enabled = !isLoading, shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surfaceContainerHighest) {
            Row(
                Modifier.widthIn(max = 320.dp).heightIn(min = 56.dp).padding(horizontal = 14.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (isLoading) {
                    CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 3.dp)
                } else {
                    Icon(attachment.icon, null, tint = MaterialTheme.colorScheme.primary)
                }
                Column {
                    Text(
                        attachment.filename,
                        style = MaterialTheme.typography.bodyMediumEmphasized, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        Formatter.formatShortFileSize(context, attachment.size),
                        color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
    }
}

private val Attachment.icon get() = when (contentType.substringBefore('/')) {
    "image" -> Icons.Picture
    "audio" -> Icons.Sound
    "video" -> Icons.Film
    else -> Icons.File
}

/** A page or a drawing can load or run something when it is shown, so the member decides where it goes. */
private fun Context.show(file: File, attachment: Attachment) {
    val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
    val share = Intent.createChooser(
        Intent(Intent.ACTION_SEND).setType(attachment.contentType).putExtra(Intent.EXTRA_STREAM, uri)
            .apply { clipData = ClipData.newRawUri(null, uri) }
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
        null,
    )
    if (!attachment.canBeShown) return startActivity(share)
    try {
        startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, attachment.contentType).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    } catch (_: ActivityNotFoundException) {
        startActivity(share)
    }
}
