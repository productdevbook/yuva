package dev.yuva.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.yuva.AiChoice
import dev.yuva.R
import dev.yuva.YuvaInboxAi
import dev.yuva.YuvaMessageAuthor

internal fun spokenName(author: YuvaMessageAuthor, label: String): String {
    val name = author.name.orEmpty()
    return if (!author.ai) name else if (name.isEmpty()) label else "$name ($label)"
}

@Composable
internal fun spokenName(author: YuvaMessageAuthor): String = spokenName(author, stringResource(R.string.yuva_ai_label))

internal val YuvaInboxAi.privacyPage: String?
    get() = privacyUrl?.takeIf { url -> listOf("http://", "https://").any { url.startsWith(it, ignoreCase = true) } }

@Composable
internal fun AiLabel(modifier: Modifier = Modifier) {
    Text(
        stringResource(R.string.yuva_ai_label),
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        maxLines = 1,
        modifier = modifier
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(6.dp))
            .padding(horizontal = 6.dp, vertical = 1.dp),
    )
}

@Composable
internal fun AuthorLine(author: YuvaMessageAuthor) {
    val name = author.name.orEmpty()
    val spoken = spokenName(author)
    if (spoken.isEmpty()) return
    Row(
        Modifier.padding(start = 12.dp, bottom = 4.dp).clearAndSetSemantics { contentDescription = spoken }.testTag("yuva.thread.author"),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (name.isNotEmpty()) {
            Text(
                name,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.weight(1f, fill = false),
            )
        }
        if (author.ai) AiLabel()
    }
}

@Composable
internal fun AiIntro(ai: YuvaInboxAi, choice: AiChoice?, onChoose: (AiChoice) -> Unit) {
    if (!ai.askConsent) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                stringResource(R.string.yuva_ai_line),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.testTag("yuva.ai.line"),
            )
            PrivacyLink(ai)
        }
        return
    }
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .clip(RoundedCornerShape(28.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .padding(20.dp)
            .testTag("yuva.ai.consent"),
    ) {
        Row {
            Icon(YuvaIcons.Sparkle, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(24.dp))
            Spacer(Modifier.size(12.dp))
            Text(
                stringResource(R.string.yuva_ai_line),
                style = MaterialTheme.typography.titleSmall,
                modifier = Modifier.padding(top = 2.dp).testTag("yuva.ai.line"),
            )
        }
        PrivacyLink(ai, Modifier.padding(start = 24.dp))
        Spacer(Modifier.size(12.dp))
        Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Choice(AiChoice.AGENT, choice, stringResource(R.string.yuva_ai_ask), YuvaIcons.Sparkle, onChoose)
            Choice(AiChoice.PERSON, choice, stringResource(R.string.yuva_ai_person), Icons.Default.Person, onChoose)
        }
    }
}

@Composable
private fun PrivacyLink(ai: YuvaInboxAi, modifier: Modifier = Modifier) {
    val page = ai.privacyPage ?: return
    val links = LocalUriHandler.current
    TextButton(onClick = { links.openLink(page) }, modifier = modifier.testTag("yuva.ai.privacy")) {
        Text(stringResource(R.string.yuva_ai_privacy))
    }
}

@Composable
private fun Choice(value: AiChoice, current: AiChoice?, label: String, icon: ImageVector, onChoose: (AiChoice) -> Unit) {
    val selected = value == current
    val colors = MaterialTheme.colorScheme
    Surface(
        selected = selected,
        onClick = { onChoose(value) },
        shape = groupShape(value.ordinal, AiChoice.entries.size),
        color = if (selected) colors.primary else colors.surfaceBright,
        contentColor = if (selected) colors.onPrimary else colors.onSurface,
        modifier = Modifier.fillMaxWidth().semantics { role = Role.RadioButton }
            .testTag(if (value == AiChoice.AGENT) "yuva.ai.agent" else "yuva.ai.person"),
    ) {
        Row(Modifier.heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(if (selected) Icons.Default.Check else icon, contentDescription = null, modifier = Modifier.size(20.dp))
            Spacer(Modifier.size(12.dp))
            Text(label, style = MaterialTheme.typography.labelLarge)
        }
    }
}
