package com.useyuva.app.workspace

import java.time.DayOfWeek
import java.time.ZonedDateTime
import java.time.temporal.TemporalAdjusters

/** The times a snooze is offered for. */
data class SnoozeChoice(val kind: Kind, val time: ZonedDateTime) {
    enum class Kind { LaterToday, Tomorrow, NextWeek }

    companion object {
        fun at(now: ZonedDateTime): List<SnoozeChoice> {
            fun morning(day: ZonedDateTime) = day.toLocalDate().atTime(9, 0).atZone(now.zone)
            val later = now.plusHours(3)
            val tomorrow = morning(now.plusDays(1))
            val monday = morning(now.with(TemporalAdjusters.next(DayOfWeek.MONDAY)))
            return buildList {
                if (later.toLocalDate() == now.toLocalDate()) add(SnoozeChoice(Kind.LaterToday, later))
                add(SnoozeChoice(Kind.Tomorrow, tomorrow))
                if (monday != tomorrow) add(SnoozeChoice(Kind.NextWeek, monday))
            }
        }
    }
}
