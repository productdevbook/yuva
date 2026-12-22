package com.useyuva.app.ui.settings

import android.icu.text.MeasureFormat
import android.icu.util.Measure
import android.icu.util.MeasureUnit
import android.icu.util.TimeZone
import android.text.format.DateFormat
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimeInput
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerDialog
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.accounts.Account
import com.useyuva.app.api.NotificationSettings
import com.useyuva.app.api.QuietHours
import com.useyuva.app.push.Pushes
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.ChoiceRow
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.ListDialog
import com.useyuva.app.ui.StaleNote
import com.useyuva.app.ui.Tile
import com.useyuva.app.ui.Tiles
import com.useyuva.app.ui.dayAndTime
import com.useyuva.app.ui.permissionTile
import com.useyuva.app.workspace.MemberSettings
import com.useyuva.app.workspace.Workspace
import java.time.DayOfWeek
import java.time.Duration
import java.time.Instant
import java.time.LocalTime
import java.time.format.DateTimeParseException
import java.time.format.TextStyle
import java.time.temporal.WeekFields
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

@Composable
fun NotificationsPage(
    account: Account, workspace: Workspace, pushes: Pushes, changes: Changes, onBack: () -> Unit, onEvents: () -> Unit, onInboxes: () -> Unit,
) {
    val settings = workspace.settings
    val load = suspend {
        coroutineScope {
            val chosen = async { settings.loadNotifications() }
            settings.loadPerson()
            chosen.await()
        }
    }
    LaunchedEffect(workspace) { workspace.loadDirectory() }
    SettingsPage(stringResource(R.string.notifications), settings.person, onBack, load) { person ->
        Tiles(listOf(permissionTile(account, pushes)))
        PauseTiles(person.pausedUntil(), settings, changes)
        QuietHoursTiles(person.quietHours, person.timeZone, settings, changes)

        val chosen = settings.notifications.value
        val failure = settings.notifications.failure
        if (chosen == null) {
            if (failure != null) {
                val scope = rememberCoroutineScope()
                StaleNote(failure, null)
                Tiles(listOf(Tile(stringResource(R.string.try_again)) { scope.launch { settings.loadNotifications() } }))
            }
            return@SettingsPage
        }
        failure?.let { StaleNote(it, null) }
        Tiles(
            listOfNotNull(
                Tile(stringResource(R.string.when_to_notify), icon = Icons.Megaphone, onClick = onEvents),
                if (workspace.directory.inboxes.count { it.isReadable } < 2) null
                else Tile(stringResource(R.string.by_inbox), icon = Icons.Inbox, onClick = onInboxes),
            ),
            footer = stringResource(R.string.notify_away_text),
        )
        EmailTiles(chosen, settings, changes)
        Tiles(
            listOf(
                Tile(stringResource(R.string.follow_on_reply), isOn = chosen.followOnReply) {
                    changes.run { settings.setFollowOnReply(!chosen.followOnReply) }
                },
                Tile(stringResource(R.string.follow_on_mention), isOn = chosen.followOnMention) {
                    changes.run { settings.setFollowOnMention(!chosen.followOnMention) }
                },
            ),
            stringResource(R.string.follow_title), stringResource(R.string.follow_text),
        )
    }
}

@Composable
private fun PauseTiles(until: Instant?, settings: MemberSettings, changes: Changes) {
    var isChoosing by rememberSaveable { mutableStateOf(false) }
    if (until != null) {
        return Tiles(
            listOf(Tile(stringResource(R.string.resume_now), icon = Icons.Bell) { changes.run { settings.pause(null) } }),
            footer = stringResource(R.string.paused_until, until.dayAndTime()),
        )
    }
    val title = stringResource(R.string.pause_notifications)
    Tiles(listOf(Tile(title, icon = Icons.Clock) { isChoosing = true }), footer = stringResource(R.string.pause_text))
    if (isChoosing) {
        // The server takes at most 7 days, by its own clock.
        val times = listOf(
            Duration.ofHours(1) to R.string.for_1_hour, Duration.ofHours(8) to R.string.for_8_hours,
            Duration.ofDays(1) to R.string.for_1_day, Duration.ofDays(7) - Duration.ofMinutes(1) to R.string.for_7_days,
        )
        ChoiceDialog(title, times.map { (time, name) -> Choice(time.toString(), stringResource(name)) }, null, { isChoosing = false }) { time ->
            changes.run { settings.pause(Instant.now() + Duration.parse(time)) }
        }
    }
}

private enum class Asked { Start, End, Days }

@Composable
private fun QuietHoursTiles(hours: QuietHours?, zone: String?, settings: MemberSettings, changes: Changes) {
    var asked by rememberSaveable { mutableStateOf<Asked?>(null) }
    val title = stringResource(R.string.quiet_hours)
    val switch = Tile(title, isOn = hours != null) { changes.run { settings.keepQuietHours(hours == null) } }
    if (hours == null) return Tiles(listOf(switch), footer = stringResource(R.string.quiet_hours_text))

    val (from, to) = stringResource(R.string.quiet_from) to stringResource(R.string.quiet_to)
    Tiles(
        listOf(
            switch,
            Tile(from, clockTime(hours.start)) { asked = Asked.Start },
            Tile(to, clockTime(hours.end)) { asked = Asked.End },
            Tile(stringResource(R.string.days), days(hours.days)) { asked = Asked.Days },
        ),
        footer = stringResource(R.string.quiet_hours_when, clockTime(hours.start), clockTime(hours.end), zoneName(zone)),
    )
    val close = { asked = null }
    when (asked) {
        Asked.Start -> ClockDialog(from, hours.start, close) { time -> changes.run { settings.setQuietStart(time) } }
        Asked.End -> ClockDialog(to, hours.end, close) { time -> changes.run { settings.setQuietEnd(time) } }
        Asked.Days -> DaysDialog(hours.days, settings, changes, close)
        null -> Unit
    }
}

@Composable
private fun ClockDialog(title: String, time: String, onClose: () -> Unit, onChoose: (String) -> Unit) {
    val now = parsed(time)
    val state = rememberTimePickerState(now.hour, now.minute)
    val save = @Composable {
        TextButton(
            {
                onClose()
                onChoose(LocalTime.of(state.hour, state.minute).toString())
            },
            shapes = ButtonDefaults.shapes(),
        ) { Text(stringResource(R.string.save)) }
    }
    val cancel = @Composable { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } }
    if (LocalDensity.current.fontScale > LARGEST_CLOCK_TEXT) {
        AlertDialog(onClose, save, dismissButton = cancel, title = { Text(title) }, text = { TimeInput(state) })
    } else {
        TimePickerDialog(onClose, save, { Text(title, Modifier.padding(bottom = 20.dp)) }, dismissButton = cancel) { TimePicker(state) }
    }
}

/** Above it the numbers on the clock face cover each other. */
private const val LARGEST_CLOCK_TEXT = 1.3f

@Composable
private fun DaysDialog(chosen: List<Int>, settings: MemberSettings, changes: Changes, onClose: () -> Unit) {
    val week = week()
    ListDialog(
        stringResource(R.string.days), onClose,
        confirm = { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.done)) } },
        hasCancel = false,
    ) {
        week.forEachIndexed { index, day ->
            item(day) {
                val isOn = day in chosen
                ChoiceRow(dayName(day, TextStyle.FULL_STANDALONE), isOn, index, week.size, isEnabled = !isOn || chosen.size > 1) {
                    changes.run { settings.setQuietDay(day, !isOn) }
                }
            }
        }
    }
}

/** Days as the server counts them, from 0, Sunday, in the order of the member's week. */
private fun week(): List<Int> = WeekFields.of(Locale.getDefault()).firstDayOfWeek.value.let { first -> (0..6).map { (first + it) % 7 } }

private fun dayName(day: Int, style: TextStyle): String =
    (if (day == 0) DayOfWeek.SUNDAY else DayOfWeek.of(day)).getDisplayName(style, Locale.getDefault())

@Composable
private fun days(chosen: List<Int>): String =
    if (chosen.toSet().size == 7) stringResource(R.string.every_day)
    else week().filter { it in chosen }.joinToString(", ") { dayName(it, TextStyle.SHORT_STANDALONE) }

private fun parsed(time: String): LocalTime = try {
    LocalTime.parse(time)
} catch (_: DateTimeParseException) {
    LocalTime.MIDNIGHT
}

/** Without a day or a time zone: some hours do not exist on every day of this device's. */
@Composable
private fun clockTime(time: String): String = DateFormat.getTimeFormat(LocalContext.current)
    .apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.format(Date(parsed(time).toSecondOfDay() * 1000L))

private fun zoneName(zone: String?): String =
    TimeZone.getTimeZone(zone?.takeIf { it.isNotEmpty() } ?: "UTC").getDisplayName(false, TimeZone.LONG_GENERIC, Locale.getDefault())

@Composable
private fun EmailTiles(chosen: NotificationSettings, settings: MemberSettings, changes: Changes) {
    var isChoosing by rememberSaveable { mutableStateOf(false) }
    val title = stringResource(R.string.email_delay)
    val now = chosen.emailDelayMinutes
    Tiles(
        listOf(Tile(title, minutes(now), Icons.MailUnread) { isChoosing = true }), footer = stringResource(R.string.email_delay_text),
    )
    if (isChoosing) {
        val choices = (MemberSettings.emailDelays + now).distinct().sorted().map { Choice(it.toString(), minutes(it)) }
        ChoiceDialog(title, choices, now.toString(), { isChoosing = false }) { delay ->
            changes.run { settings.setEmailDelay(delay.toInt()) }
        }
    }
}

private fun minutes(count: Int): String {
    val measure = when {
        count % 1440 == 0 -> Measure(count / 1440, MeasureUnit.DAY)
        count % 60 == 0 -> Measure(count / 60, MeasureUnit.HOUR)
        else -> Measure(count, MeasureUnit.MINUTE)
    }
    return MeasureFormat.getInstance(Locale.getDefault(), MeasureFormat.FormatWidth.WIDE).format(measure)
}
