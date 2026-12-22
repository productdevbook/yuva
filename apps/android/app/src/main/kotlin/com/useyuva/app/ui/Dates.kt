package com.useyuva.app.ui

import android.text.format.DateUtils
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import com.useyuva.app.R
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

private fun Instant.day(): LocalDate = LocalDate.ofInstant(this, ZoneId.systemDefault())

@Composable
private fun Instant.formatted(flags: Int): String = DateUtils.formatDateTime(LocalContext.current, toEpochMilli(), flags)

@Composable
fun Instant.clock(): String = formatted(DateUtils.FORMAT_SHOW_TIME)

@Composable
fun Instant.dayAndTime(): String = formatted(
    DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_YEAR or DateUtils.FORMAT_SHOW_TIME or DateUtils.FORMAT_ABBREV_MONTH,
)

@Composable
fun Instant.date(): String = formatted(DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_YEAR or DateUtils.FORMAT_ABBREV_MONTH)

@Composable
fun Instant.weekdayAndTime(): String =
    formatted(DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_ABBREV_WEEKDAY or DateUtils.FORMAT_SHOW_TIME)

/** The time today, the weekday within a week, else the date. */
@Composable
fun Instant.inList(): String {
    val today = LocalDate.now()
    val day = day()
    return when {
        day == today -> clock()
        day > today.minusDays(6) && day < today -> formatted(DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_ABBREV_WEEKDAY)
        day.year == today.year -> formatted(DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH or DateUtils.FORMAT_NO_YEAR)
        else -> formatted(DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_NUMERIC_DATE or DateUtils.FORMAT_SHOW_YEAR)
    }
}

@Composable
fun LocalDate.title(): String = when (this) {
    LocalDate.now() -> stringResource(R.string.today)
    LocalDate.now().minusDays(1) -> stringResource(R.string.yesterday)
    else -> atStartOfDay(ZoneId.systemDefault()).toInstant().formatted(DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_WEEKDAY)
}
