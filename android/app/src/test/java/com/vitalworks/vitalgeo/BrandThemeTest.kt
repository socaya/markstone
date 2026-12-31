package com.vitalworks.vitalgeo

import androidx.compose.ui.graphics.Color
import com.vitalworks.vitalgeo.ui.theme.DarkSemantic
import com.vitalworks.vitalgeo.ui.theme.LightSemantic
import com.vitalworks.vitalgeo.ui.theme.MarkstoneTokens
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.max
import kotlin.math.pow

class BrandThemeTest {
    private fun luminance(c: Color): Double {
        fun ch(v: Float): Double {
            val d = v.toDouble()
            return if (d <= 0.04045) d / 12.92 else ((d + 0.055) / 1.055).pow(2.4)
        }
        return 0.05 + 0.2126 * ch(c.red) + 0.7152 * ch(c.green) + 0.0722 * ch(c.blue)
    }

    private fun contrast(a: Color, b: Color): Double {
        val la = luminance(a)
        val lb = luminance(b)
        return max(la / lb, lb / la)
    }

    @Test
    fun brandPrimitivesMatchSpecification() {
        assertEquals(Color(0xFF191F24), MarkstoneTokens.Ink)
        assertEquals(Color(0xFFFF6500), MarkstoneTokens.Orange)
        assertEquals(Color(0xFF393F44), MarkstoneTokens.Graphite)
        assertEquals(Color(0xFF44484E), MarkstoneTokens.Slate)
        assertEquals(Color(0xFFF4F5F6), MarkstoneTokens.Paper)
        assertEquals(Color(0xFFB44200), MarkstoneTokens.Ember)
    }

    @Test
    fun lightAndDarkContrastPairsMeetWcagAA() {
        listOf(LightSemantic, DarkSemantic).forEach { s ->
            assertTrue("ink/canvas >= 4.5", contrast(s.ink, s.canvas) >= 4.5)
            assertTrue("ink/surface >= 4.5", contrast(s.ink, s.surface) >= 4.5)
            assertTrue("secondary/surface >= 4.5", contrast(s.secondary, s.surface) >= 4.5)
            assertTrue("link/surface >= 4.5", contrast(s.link, s.surface) >= 4.5)
            assertTrue("onAction/action >= 4.5", contrast(s.onAction, s.action) >= 4.5)
            assertTrue("onNavigation/navigation >= 4.5", contrast(s.onNavigation, s.navigation) >= 4.5)
            assertTrue("onDanger/danger >= 4.5", contrast(s.onDanger, s.danger) >= 4.5)
            assertTrue("onMapPlate/mapPlate >= 4.5", contrast(s.onMapPlate, s.mapPlate) >= 4.5)
            assertTrue("outline/surface >= 3.0", contrast(s.outline, s.surface) >= 3.0)
            assertTrue("actionEdge/surface >= 3.0", contrast(s.actionEdge, s.surface) >= 3.0)
        }
    }
}
