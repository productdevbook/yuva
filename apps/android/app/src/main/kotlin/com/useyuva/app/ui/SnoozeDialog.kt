package com.useyuva.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerDialog
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.workspace.SnoozeChoice
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime

/** Asks until when. The action gets no time for "until the customer writes". */
@Composable
fun SnoozeDialog(untilReply: Boolean, onClose: () -> Unit, onChoose: (Instant?) -> Unit) {
    var isChoosing by remember { mutableStateOf(false) }
    if (isChoosing) {
        TimeDialog(stringResource(R.string.snooze_until), stringResource(R.string.snooze), onClose, onChoose)
        return
    }
    val choices = remember { SnoozeChoice.at(ZonedDateTime.now()) }
    val rows: List<Triple<ImageVector, String, () -> Unit>> = buildList {
        choices.forEach { choice ->
            val time = choice.time.toInstant()
            val title = when (choice.kind) {
                SnoozeChoice.Kind.LaterToday -> stringResource(R.string.later_today, time.clock())
                SnoozeChoice.Kind.Tomorrow -> stringResource(R.string.tomorrow_at, time.weekdayAndTime())
                SnoozeChoice.Kind.NextWeek -> stringResource(R.string.next_week_at, time.weekdayAndTime())
            }
            add(Triple(Icons.Clock, title) { onChoose(time) })
        }
        if (untilReply) add(Triple(Icons.Bubble, stringResource(R.string.until_customer_writes)) { onChoose(null) })
    }
    AlertDialog(
        onDismissRequest = onClose,
        confirmButton = { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } },
        dismissButton = { TextButton({ isChoosing = true }, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.choose_time)) } },
        title = { Text(stringResource(R.string.snooze)) },
        text = {
            Column(
                Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
            ) {
                rows.forEachIndexed { index, (icon, title, action) ->
                    SegmentedListItem(
                        onClick = {
                            onClose()
                            action()
                        },
                        shapes = ListItemDefaults.segmentedShapes(index, rows.size),
                        colors = tileColors(),
                        leadingContent = { Icon(icon, null) },
                        contentPadding = ItemPadding,
                    ) { Text(title) }
                }
            }
        },
    )
}

/** A day, then a time of it, both in the future. */
@Composable
fun TimeDialog(title: String, confirm: String, onClose: () -> Unit, onChoose: (Instant) -> Unit) {
    val today = remember { LocalDate.now() }
    val date = rememberDatePickerState(
        initialSelectedDate = today.plusDays(1),
        yearRange = today.year..today.year + 1,
        selectableDates = remember {
            object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean {
                    val day = LocalDate.ofInstant(Instant.ofEpochMilli(utcTimeMillis), ZoneOffset.UTC)
                    return day in today..today.plusDays(365)
                }
            }
        },
    )
    val time = rememberTimePickerState(initialHour = 9)
    var day by remember { mutableStateOf<LocalDate?>(null) }
    val chosen = day
    if (chosen == null) {
        DatePickerDialog(
            onDismissRequest = onClose,
            confirmButton = {
                TextButton(
                    { day = date.selectedDateMillis?.let { LocalDate.ofInstant(Instant.ofEpochMilli(it), ZoneOffset.UTC) } },
                    shapes = ButtonDefaults.shapes(),
                    enabled = date.selectedDateMillis != null,
                ) { Text(stringResource(R.string.action_continue)) }
            },
            dismissButton = { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } },
        ) { DatePicker(date, title = { Text(title, Modifier.padding(start = 24.dp, top = 24.dp)) }, showModeToggle = false) }
    } else {
        val at = chosen.atTime(time.hour, time.minute).atZone(ZoneId.systemDefault()).toInstant()
        TimePickerDialog(
            onDismissRequest = onClose,
            confirmButton = {
                TextButton(
                    {
                        onClose()
                        onChoose(at)
                    },
                    shapes = ButtonDefaults.shapes(),
                    enabled = at > Instant.now().plusSeconds(60),
                ) { Text(confirm) }
            },
            title = { Text(title) },
            dismissButton = { TextButton({ day = null }, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.back)) } },
        ) { TimePicker(time) }
    }
}
