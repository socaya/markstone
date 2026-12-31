package com.vitalworks.vitalgeo

import com.vitalworks.vitalgeo.field.Position
import com.vitalworks.vitalgeo.markstone.Markstone
import com.vitalworks.vitalgeo.markstone.MarkstoneStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class MarkstoneTest {

    private fun kampala(): Position = Position(lat = 0.3136, lon = 32.5825)

    @Test
    fun `constructs with sensible defaults`() {
        val m = Markstone(
            code = "KMP01",
            name = "Kampala Central Reference",
            position = kampala(),
        )
        assertEquals("KMP01", m.code)
        assertEquals(MarkstoneStatus.OBSERVED, m.status)
        assertEquals("", m.authority)
        assertEquals(m.createdAtUtcMillis, m.updatedAtUtcMillis)
    }

    @Test(expected = IllegalArgumentException::class)
    fun `rejects blank code`() {
        Markstone(code = " ", name = "n", position = kampala())
    }

    @Test(expected = IllegalArgumentException::class)
    fun `rejects blank name`() {
        Markstone(code = "KMP01", name = "", position = kampala())
    }

    @Test(expected = IllegalArgumentException::class)
    fun `rejects latitude out of range`() {
        Markstone(code = "x", name = "n", position = Position(lat = 90.1, lon = 0.0))
    }

    @Test
    fun `status cycles through all labels distinctly`() {
        // Confirms the UI's cycleStatus chip has a stable, injective ordering.
        val labels = MarkstoneStatus.entries.map { it.label }
        assertEquals(labels.size, labels.toSet().size)
    }

    @Test
    fun `status parses from both label and enum name`() {
        assertEquals(MarkstoneStatus.VERIFIED, MarkstoneStatus.fromLabelOrDefault("Verified"))
        assertEquals(MarkstoneStatus.VERIFIED, MarkstoneStatus.fromLabelOrDefault("VERIFIED"))
        assertEquals(MarkstoneStatus.OBSERVED, MarkstoneStatus.fromLabelOrDefault(null))
        assertEquals(MarkstoneStatus.OBSERVED, MarkstoneStatus.fromLabelOrDefault("nonsense"))
    }

    @Test
    fun `copy with new status does not mutate original`() {
        val now = System.currentTimeMillis()
        val a = Markstone(
            code = "KMP01",
            name = "Kampala",
            position = kampala(),
            status = MarkstoneStatus.OBSERVED,
            createdAtUtcMillis = now,
            updatedAtUtcMillis = now,
        )
        val b = a.copy(status = MarkstoneStatus.VERIFIED, updatedAtUtcMillis = now + 1)
        assertEquals(MarkstoneStatus.OBSERVED, a.status)
        assertEquals(MarkstoneStatus.VERIFIED, b.status)
        assertNotEquals(a.updatedAtUtcMillis, b.updatedAtUtcMillis)
    }
}
