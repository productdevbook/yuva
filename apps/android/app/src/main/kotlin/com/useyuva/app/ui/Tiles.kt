package com.useyuva.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.unit.dp

/** One row of a [Tiles] group. */
class Tile(
    val title: String,
    val text: String? = null,
    val icon: ImageVector? = null,
    val trailing: ImageVector? = null,
    /** Whether its switch is on, when it has one. */
    val isOn: Boolean? = null,
    val isDanger: Boolean = false,
    val isEnabled: Boolean = true,
    val onClick: (() -> Unit)? = null,
)

/** Rows that belong together, with what they are about above or below them. */
@Composable
fun Tiles(tiles: List<Tile>, title: String? = null, footer: String? = null) {
    title?.let { SectionTitle(it) }
    Column(
        Modifier.padding(top = if (title == null) 16.dp else 0.dp),
        verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
    ) { tiles.forEachIndexed { index, tile -> Row(tile, index, tiles.size) } }
    footer?.let { Explanation(it) }
}

@Composable
fun Explanation(text: String) = Text(
    text,
    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
    color = MaterialTheme.colorScheme.onSurfaceVariant,
    style = MaterialTheme.typography.bodyMedium,
)

@Composable
private fun Row(tile: Tile, index: Int, count: Int) {
    val shapes = ListItemDefaults.segmentedShapes(index, count)
    val color = if (tile.isDanger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant
    val icon: @Composable (() -> Unit)? = tile.icon?.let { { Icon(it, null, tint = color) } }
    val text: @Composable (() -> Unit)? = tile.text?.let { { Text(it) } }
    val trailing: @Composable (() -> Unit)? = when {
        tile.isOn != null -> ({ Switch(tile.isOn, null) })
        tile.trailing != null -> ({ Icon(tile.trailing, null, tint = color) })
        else -> null
    }
    val title = @Composable { if (tile.isDanger) Text(tile.title, color = color) else Text(tile.title) }
    if (tile.onClick == null) {
        SegmentedListItem(
            shapes = shapes, colors = tileColors(), leadingContent = icon, trailingContent = trailing, supportingContent = text,
            contentPadding = ItemPadding, content = title,
        )
    } else {
        SegmentedListItem(
            onClick = tile.onClick,
            shapes = shapes,
            modifier = if (tile.isOn == null) Modifier else Modifier.semantics {
                role = Role.Switch
                toggleableState = ToggleableState(tile.isOn)
            },
            enabled = tile.isEnabled,
            colors = tileColors(),
            leadingContent = icon,
            trailingContent = trailing,
            supportingContent = text,
            contentPadding = ItemPadding,
            content = title,
        )
    }
}
