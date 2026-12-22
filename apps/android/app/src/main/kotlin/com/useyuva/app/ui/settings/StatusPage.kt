package com.useyuva.app.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.ListItemDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.api.Me
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.ChoiceRow
import com.useyuva.app.ui.Explanation
import com.useyuva.app.ui.SectionTitle
import com.useyuva.app.ui.dayAndTime
import com.useyuva.app.workspace.MemberSettings
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

@Composable
fun StatusPage(settings: MemberSettings, changes: Changes, onBack: () -> Unit) =
    SettingsPage(stringResource(R.string.your_status), settings.person, onBack, settings::loadPerson) { person ->
        val isAway = person.availability == Me.Availability.AWAY
        val away = { until: Instant? -> changes.run { settings.setAway(until) } }
        Choices(Modifier.padding(top = 8.dp)) {
            ChoiceRow(stringResource(R.string.automatic), person.availability == Me.Availability.AUTO, 0, 2) {
                changes.run { settings.setAvailable() }
            }
            ChoiceRow(stringResource(R.string.away), isAway, 1, 2, text = stringResource(R.string.away_text)) { if (!isAway) away(null) }
        }
        Explanation(stringResource(R.string.status_text))
        if (isAway) {
            val until = person.availabilityUntil
            SectionTitle(stringResource(R.string.how_long))
            Choices {
                ChoiceRow(stringResource(R.string.one_hour), false, 0, 3) { away(Instant.now() + Duration.ofHours(1)) }
                ChoiceRow(stringResource(R.string.today), false, 1, 3) { away(endOfToday()) }
                ChoiceRow(stringResource(R.string.until_changed), until == null, 2, 3) { away(null) }
            }
            until?.let { Explanation(stringResource(R.string.away_until, it.dayAndTime())) }
        }
    }

/** The server takes no time that is less than a minute away. */
private fun endOfToday(): Instant = maxOf(
    LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant() - Duration.ofMinutes(1),
    Instant.now() + Duration.ofMinutes(2),
)

@Composable
fun Choices(modifier: Modifier = Modifier, content: @Composable () -> Unit) =
    Column(modifier.selectableGroup(), Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) { content() }
