package com.vitalworks.vitalgeo

import com.vitalworks.vitalgeo.data.*
import com.vitalworks.vitalgeo.field.*
import org.junit.Assert.*
import org.junit.Test
import org.json.JSONObject

class ImportTest {
    private fun example(name: String) = javaClass.getResourceAsStream("/$name.json")!!.bufferedReader().use { it.readText() }

    @Test fun sharedPlots() {
        for (name in listOf("east-garden", "two-fields")) {
            val source = example(name)
            val p = BoundaryImport.parse(source)
            val m = Survey.check(p).totals!!
            val ref = JSONObject(source).getJSONObject("metrics")
            assertEquals(ref.getDouble("netM2"), m.area, 0.001)
            assertEquals(ref.getDouble("grossM2"), m.gross, 0.001)
            assertEquals(ref.getDouble("outerM"), m.outer, 0.001)
            assertEquals(ref.getDouble("allEdgesM"), m.perimeter, 0.001)
            val copy = BoundaryImport.parse(Codec.geoJson(p))
            assertEquals(p.rings, copy.rings)
            assertNotEquals(p.id, copy.id)
            assertTrue(copy.rings.all { r -> r.points.all { it.method == Method.IMPORT && it.samples.isEmpty() } })
        }
    }

    @Test fun refuseBadFiles() {
        for (ring in listOf("[0,0],[1,1],[0,1],[1,0],[0,0]", "[0,0],[0,1],[1,1],[1,0]",
            "[0,0],[1,120],[1,1],[0,0]", "[0,0],[true,1],[1,1],[0,0]")) {
            assertThrows(Exception::class.java) {
                BoundaryImport.parse("""{"type":"Polygon","coordinates":[[$ring]]}""")
            }
        }
        assertThrows(Exception::class.java) { BoundaryImport.read(ByteArray(1048577).inputStream()) }
    }
}
