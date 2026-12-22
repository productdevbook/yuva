package com.useyuva.app.ui.thread

import com.useyuva.app.api.Message
import java.time.LocalDate
import java.time.ZoneId
import kotlin.time.Duration.Companion.minutes
import kotlin.time.toJavaDuration

sealed interface ThreadRow {
    val key: String

    data class Day(val date: LocalDate) : ThreadRow {
        override val key get() = "day $date"
    }

    data class Event(val message: Message) : ThreadRow {
        override val key get() = message.id
    }

    /** [starts] and [ends]: the first and the last of what one person wrote in a row. */
    data class Entry(val message: Message, val starts: Boolean, val ends: Boolean) : ThreadRow {
        override val key get() = message.id
    }

    companion object {
        private val GROUP = 5.minutes.toJavaDuration()

        fun of(messages: List<Message>, zone: ZoneId = ZoneId.systemDefault()): List<ThreadRow> = buildList {
            var day: LocalDate? = null
            messages.forEachIndexed { index, message ->
                val date = LocalDate.ofInstant(message.createdAt, zone)
                if (date != day) add(Day(date))
                day = date
                if (message.kind == Message.Kind.EVENT) {
                    add(Event(message))
                } else {
                    add(
                        Entry(
                            message,
                            starts = !follows(messages.getOrNull(index - 1), message, zone),
                            ends = !follows(message, messages.getOrNull(index + 1), zone),
                        ),
                    )
                }
            }
        }

        private fun follows(first: Message?, second: Message?, zone: ZoneId): Boolean {
            if (first == null || second == null || first.author != second.author || first.draft != second.draft) return false
            if (listOf(first, second).any { it.kind != Message.Kind.MESSAGE || it.isLetter }) return false
            return first.createdAt + GROUP > second.createdAt &&
                LocalDate.ofInstant(first.createdAt, zone) == LocalDate.ofInstant(second.createdAt, zone)
        }
    }
}
