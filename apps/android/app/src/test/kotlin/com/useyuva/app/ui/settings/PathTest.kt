package com.useyuva.app.ui.settings

import org.junit.Assert.assertEquals
import org.junit.Test

class PathTest {
    private val main = Place(Page.Main)
    private val devices = Place(Page.Devices)
    private val device = Place(Page.Device, "d1")

    @Test
    fun aPageIsLeftOnlyWhileItIsShown() {
        assertEquals(listOf(main, devices), listOf(main, devices, device).leaving(device))
        assertEquals(listOf(main, devices), listOf(main, devices).leaving(device))
        assertEquals(listOf(main, devices, Place(Page.Device, "d2")), listOf(main, devices, Place(Page.Device, "d2")).leaving(device))
        assertEquals(listOf(main), listOf(main).leaving(main))
    }
}
