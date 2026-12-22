package com.useyuva.app.ui.thread

import com.useyuva.app.Fixture
import com.useyuva.app.api.Message
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ThreadTest {
    @Test
    fun groupsWhatOnePersonWroteInARow() {
        val messages = listOf("1" to 0L, "2" to 60L, "3" to 1000L, "4" to 90_000L)
            .map { (id, at) -> Fixture.read<Message>(Fixture.message(id, at = at)) }
        val rows = ThreadRow.of(messages, ZoneOffset.UTC)
        assertEquals(
            listOf(true to false, false to true, true to true, true to true),
            rows.filterIsInstance<ThreadRow.Entry>().map { it.starts to it.ends },
        )
        assertEquals(6, rows.size)
    }

    @Test
    fun aMailPageLoadsNothingFromElsewhereUntilAsked() {
        val page = MailPage.of("<p>Hi</p>", showsImages = false)
        assertTrue("default-src 'none'" in page)
        assertTrue("img-src cid: data:;" in page)
        assertFalse("script-src" in page)
        assertTrue(page.indexOf("Content-Security-Policy") < page.indexOf("<p>Hi</p>"))
        assertTrue("img-src cid: data: https: http:;" in MailPage.of("", showsImages = true))
    }

    @Test
    fun onlyOrdinaryAddressesAreActive() {
        val text = "See https://example.com/a_(b)?q=1. Mail a@example.com, call +90 555 000 11 22 or www.example.com!" +
            " Not ftp://example.com, shortcuts://run or javascript:alert(1)"
        assertEquals(
            listOf("https://example.com/a_(b)?q=1", "mailto:a@example.com", "tel:+905550001122", "https://www.example.com"),
            Link.find(text).map { it.address },
        )
        assertEquals("www.example.com", Link.find(text).last().run { text.substring(start, end) })
    }
}
