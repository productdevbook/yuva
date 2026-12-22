package com.useyuva.app.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.api.Server
import com.useyuva.app.signin.SignIn
import com.useyuva.app.signin.SignInError
import com.useyuva.app.signin.SignInException

/** The first screen, and with [onClose] the one that adds another server. */
@Composable
fun ServerScreen(signIn: SignIn, onClose: (() -> Unit)? = null) {
    var isOwn by rememberSaveable { mutableStateOf(false) }
    var address by rememberSaveable { mutableStateOf("") }
    var isTyping by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val haptics = LocalHapticFeedback.current
    val canContinue = !isOwn || address.isNotBlank()
    val start = {
        if (!isOwn || address.isNotBlank()) {
            focus.clearFocus()
            signIn.start(if (isOwn) address else Server.HOSTED)
        }
    }

    LaunchedEffect(signIn.error) { if (signIn.error != null) haptics.performHapticFeedback(HapticFeedbackType.Reject) }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.surfaceContainer,
        contentWindowInsets = WindowInsets.safeDrawing,
        topBar = {
            onClose?.let {
                TopAppBar(
                    title = { Text(stringResource(R.string.add_server)) },
                    navigationIcon = { IconButton(it) { Icon(Icons.Close, stringResource(R.string.cancel)) } },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent),
                )
            }
        },
        bottomBar = {
            Box(
                Modifier.fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
                    .padding(horizontal = 24.dp, vertical = 16.dp),
                contentAlignment = Alignment.Center,
            ) {
                MainButton(
                    stringResource(R.string.action_continue),
                    isRunning = signIn.isRunning,
                    modifier = Modifier.widthIn(max = 420.dp).fillMaxWidth(),
                    enabled = canContinue,
                    onClick = start,
                )
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.TopCenter) {
            Column(
                Modifier.verticalScroll(rememberScrollState()).widthIn(max = 560.dp).padding(horizontal = 16.dp, vertical = 8.dp),
            ) {
                if (onClose == null) Welcome(showsLogo = !isTyping)
                Column(
                    Modifier.animateContentSize(MaterialTheme.motionScheme.defaultSpatialSpec()),
                    verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
                ) {
                    val count = if (isOwn) 3 else 2
                    ServerChoice(Server.HOSTED_NAME, !isOwn, 0, count, !signIn.isRunning) {
                        isOwn = false
                        signIn.error = null
                    }
                    ServerChoice(stringResource(R.string.server_own), isOwn, 1, count, !signIn.isRunning) {
                        isOwn = true
                        signIn.error = null
                    }
                    if (isOwn) {
                        AddressItem(
                            address = address,
                            onChange = {
                                address = it
                                signIn.error = null
                            },
                            isError = signIn.error != null,
                            enabled = !signIn.isRunning,
                            onFocus = { isTyping = it },
                            onGo = start,
                        )
                    }
                }
                Column(Modifier.padding(16.dp).semantics { liveRegion = LiveRegionMode.Polite }) {
                    val error = signIn.error
                    if (error != null) {
                        SignInErrorNote(error) {
                            isOwn = true
                            address = it
                            start()
                        }
                    } else if (isOwn) {
                        Text(
                            stringResource(R.string.server_address_hint),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun Welcome(showsLogo: Boolean) {
    Column(
        Modifier.fillMaxWidth().padding(vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // The keyboard leaves room for the field and its message only without the logo.
        AnimatedVisibility(showsLogo) { Logo() }
        Text(
            stringResource(R.string.welcome_title),
            Modifier.semantics { heading() },
            style = MaterialTheme.typography.headlineLargeEmphasized,
            textAlign = TextAlign.Center,
        )
        Text(
            stringResource(R.string.welcome_text),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodyLarge,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun Logo() {
    val background = Brush.verticalGradient(listOf(Color(0xFFFF8A5C), Color(0xFFD4431C)))
    Box(
        Modifier.padding(bottom = 8.dp).size(88.dp).clip(RoundedCornerShape(28.dp)).background(background),
        contentAlignment = Alignment.Center,
    ) {
        Image(painterResource(R.drawable.ic_launcher_foreground), null, Modifier.requiredSize(132.dp))
    }
}

@Composable
private fun ServerChoice(name: String, isSelected: Boolean, index: Int, count: Int, enabled: Boolean, onClick: () -> Unit) {
    SegmentedListItem(
        selected = isSelected,
        onClick = onClick,
        shapes = ListItemDefaults.segmentedShapes(index, count),
        colors = tileColors(),
        enabled = enabled,
        leadingContent = { RadioButton(isSelected, onClick = null, enabled = enabled) },
        contentPadding = ItemPadding,
    ) { Text(name) }
}

@Composable
private fun AddressItem(
    address: String,
    onChange: (String) -> Unit,
    isError: Boolean,
    enabled: Boolean,
    onFocus: (Boolean) -> Unit,
    onGo: () -> Unit,
) {
    val focus = remember { FocusRequester() }
    var wasFocused by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (!wasFocused) focus.requestFocus()
        wasFocused = true
    }
    SegmentedListItem(shapes = ListItemDefaults.segmentedShapes(2, 3), colors = tileColors(), contentPadding = ItemPadding) {
        OutlinedTextField(
            value = address,
            onValueChange = onChange,
            modifier = Modifier.fillMaxWidth()
                .focusRequester(focus)
                .onFocusChanged { onFocus(it.isFocused) }
                .onPreviewKeyEvent { event ->
                    val isEnter = event.key == Key.Enter && event.type == KeyEventType.KeyDown
                    if (isEnter) onGo()
                    isEnter
                },
            enabled = enabled,
            label = { Text(stringResource(R.string.server_address)) },
            placeholder = { Text("support.example.com") },
            isError = isError,
            singleLine = true,
            shape = MaterialTheme.shapes.large,
            keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go),
            keyboardActions = KeyboardActions(onGo = { onGo() }),
        )
    }
}

@Composable
private fun SignInErrorNote(error: SignInError, use: (String) -> Unit) {
    NoteRow(Icons.Error, error.message(), color = MaterialTheme.colorScheme.error)
    if (error is SignInError.OtherAddress && isAddress(error.address)) {
        TextButton({ use(error.address) }, shapes = ButtonDefaults.shapes(), modifier = Modifier.padding(start = 20.dp)) {
            Text(stringResource(R.string.use_this_address))
        }
    }
}

private fun isAddress(address: String): Boolean = try {
    Server.originOf(address)
    true
} catch (_: SignInException) {
    false
}
