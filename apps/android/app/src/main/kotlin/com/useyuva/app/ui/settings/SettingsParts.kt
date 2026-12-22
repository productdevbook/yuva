package com.useyuva.app.ui.settings

import android.content.ActivityNotFoundException
import android.graphics.BitmapFactory
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.core.net.toUri
import com.useyuva.app.R
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.ChoiceRow
import com.useyuva.app.ui.CookieShape
import com.useyuva.app.ui.Explanation
import com.useyuva.app.ui.ListDialog
import com.useyuva.app.workspace.Failure
import com.useyuva.app.workspace.MemberSettings
import okhttp3.HttpUrl

class Choice(val id: String, val title: String, val text: String? = null)

/** Under a field with more than the server takes. Nothing is cut off, as that may be what was written long ago. */
fun tooLong(text: String, limit: Int): (@Composable () -> Unit)? {
    val length = MemberSettings.length(text)
    return if (length > limit) ({ Text("$length / $limit") }) else null
}

/** One of [choices], saved with the tap. */
@Composable
fun ChoiceDialog(
    title: String,
    choices: List<Choice>,
    chosen: String?,
    onClose: () -> Unit,
    note: String? = null,
    hasSearch: Boolean = false,
    onChoose: (String) -> Unit,
) {
    var search by remember { mutableStateOf("") }
    val shown = remember(choices, search) {
        val words = search.trim()
        // A long list begins with what is chosen.
        if (words.isEmpty()) if (hasSearch) choices.sortedByDescending { it.id == chosen } else choices
        else choices.filter { choice -> listOfNotNull(choice.title, choice.text, choice.id).any { it.contains(words, ignoreCase = true) } }
    }
    ListDialog(
        title, onClose, search, stringResource(R.string.search), onSearch = if (hasSearch) ({ search = it }) else null,
        placeholder = if (shown.isEmpty()) stringResource(R.string.nothing_found, search) else null,
    ) {
        if (note != null && search.isEmpty()) item { Explanation(note) }
        itemsIndexed(shown, key = { _, choice -> choice.id }) { index, choice ->
            ChoiceRow(choice.title, choice.id == chosen, index, shown.size, text = choice.text) {
                onClose()
                if (choice.id != chosen) onChoose(choice.id)
            }
        }
    }
}

/** Opens a page of the server's in the browser. */
@Composable
fun rememberBrowser(changes: Changes): (HttpUrl) -> Unit {
    val context = LocalContext.current
    val problem = stringResource(R.string.no_browser)
    return { url ->
        try {
            CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, url.toString().toUri())
        } catch (_: ActivityNotFoundException) {
            changes.refusal = Failure.Refused(problem)
        }
    }
}

@Composable
fun PersonPhoto(name: String, picture: ByteArray?, size: Dp) {
    val image = remember(picture) { picture?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }?.asImageBitmap() }
    Box(
        Modifier.size(size).clip(CookieShape).background(MaterialTheme.colorScheme.primaryContainer).clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        if (image == null) {
            Text(
                name.split(' ').filter { it.isNotEmpty() }.take(2).joinToString("") { it.take(1) }.uppercase(),
                color = MaterialTheme.colorScheme.onPrimaryContainer,
                // As large as its shape, which does not grow with the text of the device.
                fontSize = with(LocalDensity.current) { (size * 0.36f).toSp() },
                fontWeight = FontWeight.SemiBold,
            )
        } else {
            Image(image, null, Modifier.size(size), contentScale = ContentScale.Crop)
        }
    }
}
