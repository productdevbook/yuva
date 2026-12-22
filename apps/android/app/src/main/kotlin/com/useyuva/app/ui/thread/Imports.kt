package com.useyuva.app.ui.thread

import android.content.ContentResolver
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.OpenMultipleDocuments
import androidx.activity.result.contract.ActivityResultContracts.PickMultipleVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.TakePicture
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import com.useyuva.app.ui.Changes
import com.useyuva.app.writing.Composer
import com.useyuva.app.writing.Reply
import java.io.File
import java.io.FileNotFoundException
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Where files for a reply or note come from. */
class Imports(val fromPhotos: () -> Unit, val fromCamera: (() -> Unit)?, val fromFiles: () -> Unit)

/** The files go to what was being written when they were asked for, also when the app was stopped meanwhile. */
@Composable
fun rememberImports(composer: Composer, changes: Changes): Imports {
    val context = LocalContext.current.applicationContext
    var kind by rememberSaveable { mutableStateOf(Reply.Kind.Message) }
    var photo by rememberSaveable { mutableStateOf<String?>(null) }

    val attach = { uris: List<Uri> ->
        val chosenFor = kind
        changes.run {
            // An address of another kind could lead to the app's own files.
            composer.importing { uris.filter { it.scheme == ContentResolver.SCHEME_CONTENT }.forEach { context.attach(it, composer, chosenFor) } }
        }
    }
    val photos = rememberLauncherForActivityResult(PickMultipleVisualMedia(Reply.MOST_FILES)) { attach(it) }
    val files = rememberLauncherForActivityResult(OpenMultipleDocuments()) { attach(it) }
    val camera = rememberLauncherForActivityResult(TakePicture()) { isTaken ->
        val file = photo?.let(::File) ?: return@rememberLauncherForActivityResult
        val chosenFor = kind
        photo = null
        changes.run {
            try {
                if (isTaken) composer.importing { composer.attach("photo.jpg", "image/jpeg", file.length(), chosenFor, file::inputStream) }
            } finally {
                file.delete()
            }
        }
    }
    val ask = { launch: () -> Unit ->
        kind = composer.reply.kind
        // A device may have nothing that answers.
        changes.run { launch() }
    }
    return Imports(
        fromPhotos = { ask { photos.launch(PickVisualMediaRequest(PickVisualMedia.ImageAndVideo)) } },
        fromCamera = if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) null else ({
            ask {
                val file = File(File(context.cacheDir, "camera").apply { mkdirs() }, "${UUID.randomUUID()}.jpg")
                photo = file.path
                camera.launch(FileProvider.getUriForFile(context, "${context.packageName}.files", file))
            }
        }),
        fromFiles = { ask { files.launch(arrayOf("*/*")) } },
    )
}

private suspend fun Context.attach(uri: Uri, composer: Composer, kind: Reply.Kind) {
    var name: String? = null
    var size: Long? = null
    val type = withContext(Dispatchers.IO) {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { row ->
            if (!row.moveToFirst()) return@use
            name = row.getColumnIndex(OpenableColumns.DISPLAY_NAME).takeIf { it >= 0 }?.let(row::getString)
            size = row.getColumnIndex(OpenableColumns.SIZE).takeIf { it >= 0 && !row.isNull(it) }?.let(row::getLong)
        }
        contentResolver.getType(uri)
    }
    composer.attach(name.orEmpty(), type ?: "application/octet-stream", size, kind) {
        contentResolver.openInputStream(uri) ?: throw FileNotFoundException()
    }
}
