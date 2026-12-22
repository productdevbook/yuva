package com.useyuva.app.ui.settings

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Rect
import android.icu.text.TimeZoneNames
import android.icu.util.TimeZone
import android.icu.util.ULocale
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.graphics.applyCanvas
import androidx.core.graphics.createBitmap
import com.useyuva.app.R
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.Tile
import com.useyuva.app.ui.Tiles
import com.useyuva.app.workspace.Failure
import com.useyuva.app.workspace.FailureException
import com.useyuva.app.workspace.MemberSettings
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.Date
import java.util.Locale
import kotlin.math.ceil
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun ProfilePage(settings: MemberSettings, changes: Changes, onBack: () -> Unit) =
    SettingsPage(stringResource(R.string.profile), settings.person, onBack, settings::loadPerson) { person ->
        val context = LocalContext.current
        var isUploading by remember { mutableStateOf(false) }
        var isRenaming by rememberSaveable { mutableStateOf(false) }
        var isChoosingZone by rememberSaveable { mutableStateOf(false) }
        val unreadable = stringResource(R.string.photo_unreadable)
        val photos = rememberLauncherForActivityResult(PickVisualMedia()) { uri ->
            if (uri == null) return@rememberLauncherForActivityResult
            isUploading = true
            changes.run {
                try {
                    settings.setPicture(squareJpeg(context, uri) ?: throw FailureException(Failure.Refused(unreadable)))
                } finally {
                    isUploading = false
                }
            }
        }

        Box(Modifier.fillMaxWidth().padding(vertical = 16.dp), Alignment.Center) {
            PersonPhoto(person.name.ifEmpty { person.email }, settings.picture.takeIf { person.avatarUrl != null }, 120.dp)
            if (isUploading) CircularProgressIndicator()
        }
        Tiles(
            listOfNotNull(
                Tile(stringResource(R.string.name), person.name, Icons.Person) { isRenaming = true },
                Tile(stringResource(R.string.choose_photo), icon = Icons.Picture, isEnabled = !isUploading) {
                    photos.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly))
                },
                if (person.avatarUrl == null) null else Tile(
                    stringResource(R.string.remove_photo), icon = Icons.Trash, isDanger = true, isEnabled = !isUploading,
                ) { changes.run { settings.deletePicture() } },
            ),
            footer = stringResource(R.string.profile_text),
        )
        Tiles(
            listOf(
                Tile(
                    stringResource(R.string.time_zone), person.timeZone?.takeIf { it.isNotEmpty() }?.let(::city) ?: stringResource(R.string.not_set),
                    Icons.Clock,
                ) { isChoosingZone = true },
            ),
            footer = stringResource(R.string.time_zone_text),
        )
        Tiles(listOf(Tile(stringResource(R.string.email), person.email, Icons.At)), footer = stringResource(R.string.email_text))

        if (isRenaming) NameDialog(person.name, settings, changes) { isRenaming = false }
        if (isChoosingZone) {
            ChoiceDialog(
                stringResource(R.string.time_zone), remember { zones() }, person.timeZone?.let(TimeZone::getCanonicalID),
                onClose = { isChoosingZone = false }, hasSearch = true,
            ) { zone -> changes.run { settings.setTimeZone(zone) } }
        }
    }

/** It stays until the server has the name, so that a refused one can be corrected. */
@Composable
private fun NameDialog(name: String, settings: MemberSettings, changes: Changes, onClose: () -> Unit) {
    var text by rememberSaveable { mutableStateOf(name) }
    val tooLong = tooLong(text.trim(), MemberSettings.LONGEST_NAME)
    var isSaving by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onClose,
        confirmButton = {
            TextButton(
                {
                    isSaving = true
                    changes.run {
                        try {
                            settings.setName(text)
                            onClose()
                        } finally {
                            isSaving = false
                        }
                    }
                },
                shapes = ButtonDefaults.shapes(), enabled = !isSaving && tooLong == null && text.isNotBlank() && text.trim() != name,
            ) { Text(stringResource(R.string.save)) }
        },
        dismissButton = { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } },
        title = { Text(stringResource(R.string.name)) },
        text = {
            OutlinedTextField(
                text, { text = it }, Modifier.fillMaxWidth(), enabled = !isSaving, supportingText = tooLong, isError = tooLong != null, singleLine = true,
            )
        },
    )
}

private const val SIDE = 512

/** A photo as the server takes it: the middle of it as a square JPEG, small enough at any quality. */
private suspend fun squareJpeg(context: Context, photo: Uri): ByteArray? = withContext(Dispatchers.IO) {
    try {
        val image = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, photo)) { decoder, info, _ ->
            val scale = SIDE.toDouble() / minOf(info.size.width, info.size.height)
            val width = maxOf(SIDE, ceil(info.size.width * scale).toInt())
            val height = maxOf(SIDE, ceil(info.size.height * scale).toInt())
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.setTargetSize(width, height)
            decoder.crop = Rect((width - SIDE) / 2, (height - SIDE) / 2, (width + SIDE) / 2, (height + SIDE) / 2)
        }
        val opaque = createBitmap(SIDE, SIDE).applyCanvas {
            drawColor(Color.WHITE)
            drawBitmap(image, 0f, 0f, null)
        }
        ByteArrayOutputStream().also { opaque.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
    } catch (_: IOException) {
        null
    } catch (_: SecurityException) {
        null
    }
}

private fun city(zone: String): String =
    TimeZoneNames.getInstance(ULocale.getDefault()).getExemplarLocationName(TimeZone.getCanonicalID(zone) ?: zone) ?: zone

private fun zones(): List<Choice> {
    val now = Date()
    return TimeZone.getAvailableIDs(TimeZone.SystemTimeZoneType.CANONICAL_LOCATION, null, null).map { id ->
        val zone = TimeZone.getTimeZone(id)
        val offset = zone.getDisplayName(zone.inDaylightTime(now), TimeZone.LONG_GMT)
        Choice(id, city(id), "$offset · ${zone.getDisplayName(false, TimeZone.LONG_GENERIC, Locale.getDefault())}")
    }.sortedWith(compareBy(java.text.Collator.getInstance()) { it.title })
}
