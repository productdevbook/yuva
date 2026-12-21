package dev.yuva.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.yuva.R
import dev.yuva.YuvaClient
import dev.yuva.YuvaContact
import dev.yuva.YuvaEmailConfirmationState
import dev.yuva.YuvaException
import dev.yuva.YuvaInbox
import dev.yuva.YuvaInboxMode
import java.io.IOException
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

internal enum class EmailCardState { ASK, SENT, LIMITED, UNDELIVERABLE, CONFIRMED, SAVED, EDITING }

internal class EmailCapture(private val client: YuvaClient, private val scope: CoroutineScope) {
    var draft by mutableStateOf("")
    var editing by mutableStateOf(false)
        private set
    var sending by mutableStateOf(false)
        private set
    var resent by mutableStateOf(false)
        private set
    var error by mutableStateOf<Int?>(null)
        private set
    var contact by mutableStateOf<YuvaContact?>(null)
        private set
    private var refused by mutableStateOf(false)
    private var saved by mutableStateOf(false)
    private var now by mutableStateOf(Instant.now())
    private var expiry: Job? = null
    private var resentClear: Job? = null

    val address: String get() = contact?.emailConfirmation?.email ?: contact?.typedEmail.orEmpty()

    val canSave: Boolean get() = !sending && draft.isNotBlank()

    fun state(started: Boolean, inbox: YuvaInbox?): EmailCardState? {
        val contact = contact ?: return null
        if (inbox == null || !inbox.askEmailOffline) return null
        if (!started || refused || contact.identified) return null
        val confirmation = contact.emailConfirmation
        if (confirmation?.state == YuvaEmailConfirmationState.CONFIRMED) return EmailCardState.CONFIRMED
        if (contact.email != null) return null
        if (editing) return EmailCardState.EDITING
        when (confirmation?.state) {
            YuvaEmailConfirmationState.UNDELIVERABLE -> return EmailCardState.UNDELIVERABLE
            YuvaEmailConfirmationState.LIMITED -> return EmailCardState.LIMITED
            YuvaEmailConfirmationState.SENT -> if (confirmation.expiresAt?.isAfter(now) != false) return EmailCardState.SENT
            else -> if (saved && contact.typedEmail != null) return EmailCardState.SAVED
        }
        val available = inbox.openNow && inbox.mode == YuvaInboxMode.LIVE && inbox.presence?.available == true
        return if (available) null else EmailCardState.ASK
    }

    fun update(next: YuvaContact) {
        val known = contact
        if (known != null && known.id != next.id) {
            editing = false
            saved = false
            refused = false
            draft = ""
        }
        if (next.emailConfirmation != null) saved = false
        if (next.emailConfirmation != known?.emailConfirmation) error = null
        val previous = address
        contact = next
        if (draft.isEmpty() || draft == previous) draft = address
        now = Instant.now()
        expiry?.cancel()
        val expiresAt = next.emailConfirmation?.takeIf { it.state == YuvaEmailConfirmationState.SENT }?.expiresAt ?: return
        if (!expiresAt.isAfter(now)) return
        expiry = scope.launch {
            delay(Duration.between(Instant.now(), expiresAt).toMillis() + 100)
            now = Instant.now()
        }
    }

    fun edit() {
        draft = address
        error = null
        editing = true
    }

    fun cancel() {
        draft = address
        error = null
        editing = false
    }

    fun save(): Job = scope.launch {
        if (canSave) submit(draft.trim())
    }

    fun resend(): Job = scope.launch {
        if (sending || address.isEmpty()) return@launch
        if (!submit(address) || contact?.emailConfirmation?.state != YuvaEmailConfirmationState.SENT) return@launch
        resent = true
        resentClear = scope.launch {
            delay(4000)
            resent = false
        }
    }

    private suspend fun submit(email: String): Boolean {
        sending = true
        error = null
        resentClear?.cancel()
        resent = false
        try {
            val next = client.setContactEmail(email)
            editing = false
            draft = ""
            update(next)
            saved = next.emailConfirmation == null
            return true
        } catch (failure: CancellationException) {
            throw failure
        } catch (failure: YuvaException) {
            when (failure.status) {
                400 -> error = R.string.yuva_email_invalid
                403 -> refused = true
                429 -> error = R.string.yuva_email_too_many
                else -> error = R.string.yuva_email_failed
            }
        } catch (_: IOException) {
            error = R.string.yuva_error_network
        } catch (_: Exception) {
            error = R.string.yuva_email_failed
        } finally {
            sending = false
        }
        return false
    }
}

@Composable
internal fun EmailCard(email: EmailCapture, state: EmailCardState, modifier: Modifier = Modifier) {
    Column(
        modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 8.dp)
            .clip(RoundedCornerShape(28.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        when (state) {
            EmailCardState.ASK -> {
                EmailHeader(Icons.Default.Email, stringResource(R.string.yuva_email_ask))
                EmailForm(email, focus = false)
            }
            EmailCardState.EDITING -> EmailForm(email, focus = true)
            EmailCardState.UNDELIVERABLE -> {
                EmailHeader(
                    Icons.Default.Warning,
                    stringResource(R.string.yuva_email_undeliverable_title, email.address),
                    AnnotatedString(stringResource(R.string.yuva_email_undeliverable)),
                    MaterialTheme.colorScheme.error,
                )
                EmailForm(email, focus = false)
            }
            EmailCardState.SENT -> {
                EmailHeader(
                    Icons.Default.Email,
                    stringResource(R.string.yuva_email_sent_title),
                    emphasized(stringResource(R.string.yuva_email_sent, email.address), email.address),
                )
                EmailActions(email)
            }
            EmailCardState.LIMITED -> {
                EmailHeader(Icons.Default.Email, stringResource(R.string.yuva_email_limited))
                EmailActions(email)
            }
            EmailCardState.CONFIRMED -> EmailNote(stringResource(R.string.yuva_email_confirmed, email.address))
            EmailCardState.SAVED -> EmailNote(stringResource(R.string.yuva_email_saved, email.address))
        }
    }
}

private fun emphasized(text: String, address: String): AnnotatedString = buildAnnotatedString {
    append(text)
    val start = text.indexOf(address)
    if (start >= 0) addStyle(SpanStyle(fontWeight = FontWeight.SemiBold), start, start + address.length)
}

@Composable
private fun EmailHeader(
    icon: ImageVector,
    title: String,
    detail: AnnotatedString? = null,
    tint: Color = MaterialTheme.colorScheme.primary,
) {
    Row {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(24.dp))
        Spacer(Modifier.size(12.dp))
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, modifier = Modifier.testTag("yuva.email.title"))
            if (detail != null) {
                Text(detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun EmailNote(text: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(
            Icons.Default.CheckCircle,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(20.dp),
        )
        Spacer(Modifier.size(12.dp))
        Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.testTag("yuva.email.note"))
    }
}

@Composable
private fun EmailForm(email: EmailCapture, focus: Boolean) {
    val requester = remember { FocusRequester() }
    val error = email.error
    if (focus) LaunchedEffect(Unit) { requester.requestFocus() }
    OutlinedTextField(
        value = email.draft,
        onValueChange = { email.draft = it },
        label = { Text(stringResource(R.string.yuva_email_label)) },
        placeholder = { Text(stringResource(R.string.yuva_email_placeholder)) },
        singleLine = true,
        isError = error != null,
        supportingText = if (error == null) null else {
            { Text(stringResource(error), modifier = Modifier.testTag("yuva.email.error")) }
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { email.save() }),
        shape = RoundedCornerShape(20.dp),
        modifier = Modifier.fillMaxWidth().focusRequester(requester).testTag("yuva.email.field"),
    )
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
        if (focus) {
            TextButton(
                onClick = email::cancel,
                enabled = !email.sending,
                modifier = Modifier.testTag("yuva.email.cancel"),
            ) { Text(stringResource(R.string.yuva_email_cancel)) }
        }
        Button(
            onClick = { email.save() },
            enabled = email.canSave,
            modifier = Modifier.testTag("yuva.email.save"),
        ) { Text(stringResource(R.string.yuva_email_save)) }
    }
}

@Composable
private fun EmailActions(email: EmailCapture) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FilledTonalButton(
            onClick = email::edit,
            enabled = !email.sending,
            modifier = Modifier.weight(1f, fill = false).testTag("yuva.email.change"),
        ) { Text(stringResource(R.string.yuva_email_change)) }
        TextButton(
            onClick = { email.resend() },
            enabled = !email.sending,
            modifier = Modifier.weight(1f, fill = false).testTag("yuva.email.resend"),
        ) { Text(stringResource(R.string.yuva_email_resend)) }
    }
    if (email.resent) {
        Text(
            stringResource(R.string.yuva_email_resent),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.testTag("yuva.email.resent"),
        )
    }
    email.error?.let {
        Text(
            stringResource(it),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.error,
            modifier = Modifier.testTag("yuva.email.error"),
        )
    }
}
