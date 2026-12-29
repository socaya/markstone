package com.vitalworks.vitalgeo

import com.vitalworks.vitalgeo.data.Codec
import com.vitalworks.vitalgeo.field.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class FieldTest {
    private fun vertex(n: Double, e: Double) = Vertex(Position(n,e), Method.MANUAL)
    private fun square(x: Double, side: Double, hole: Boolean = false) = Ring(hole,
        listOf(vertex(x,x), vertex(x,x+side), vertex(x+side,x+side), vertex(x+side,x)))
    private fun shape(vararg r: Ring) = Parcel(rings = r.toList())
    private fun sample(t: Int, x: Double = 0.0) = Sample(Position(x,32.0),3.0,12345L,t*1000L,null,false)

    @Test fun equatorReference() {
        val m = Survey.check(shape(square(0.0, 0.001))).totals!!
        assertEquals(12309.07208, m.area, 0.002)
        assertEquals(443.78753, m.outer, 0.001)
    }
    @Test fun reversedRingHasSameArea() {
        val r = square(1.0, .002)
        assertEquals(Survey.check(shape(r)), Survey.check(shape(r.copy(points = r.points.reversed()))))
    }
    @Test fun landUnits() {
        val sqm = 10000 * AreaUnit.FEET.divisor
        assertEquals(929.0304, sqm, 1e-8)
        assertEquals(22.9568411, sqm / AreaUnit.DECIMALS.divisor, 1e-6)
    }
    @Test fun subtractionAndSecondPart() {
        val a = square(0.0,.001)
        val b = square(.0001,.0005,true)
        val c = square(.002,.001)
        val m = Survey.check(shape(a,b,c)).totals!!
        assertEquals(21540.876, m.area, .01)
        assertTrue(m.perimeter > m.outer)
        val g = JSONObject(Codec.geoJson(shape(a,b,c))).getJSONObject("geometry")
        assertEquals("MultiPolygon", g.getString("type"))
        assertEquals(2, g.getJSONArray("coordinates").getJSONArray(0).length())
    }
    @Test fun invalidGeometryBlocksTotals() {
        val r = square(0.0,.001)
        val cross = Ring(points = listOf(0,2,1,3).map { r.points[it] })
        listOf(shape(r,square(.0005,.001)), shape(cross), shape(r, square(.003,.001,true)),
            shape(r.copy(points = r.points + r.points.first())), Parcel()).forEach {
            assertNull(Survey.check(it).totals)
        }
    }
    @Test fun polygonCoordinatesAreLonLatAndClosed() {
        val r = Ring(points = listOf(vertex(1.0,32.0),vertex(1.0,32.01),vertex(1.01,32.0)))
        val g = JSONObject(Codec.geoJson(shape(r))).getJSONObject("geometry")
        val a = g.getJSONArray("coordinates").getJSONArray(0)
        assertEquals(4, a.length())
        assertEquals(32.0,a.getJSONArray(0).getDouble(0),0.0)
        assertEquals(a.get(0).toString(), a.get(3).toString())
    }
    @Test fun sampleRoundTrip() {
        val samples = (1..6).map { sample(it) }
        val parcel = Parcel().append(Vertex(samples.first().p,Method.GPS,samples))
        assertEquals(parcel,Codec.decode(Codec.encode(parcel)))
    }
    @Test fun biasedButStablePreservesReportedRadius() {
        val c = Capture()
        for (i in 1..5) assertNull(c.add(sample(i),i*1000L).vertex)
        val v = c.add(sample(6),6000).vertex!!
        assertEquals(6, v.samples.size)
        assertEquals(3.0,v.samples.first().radius,0.0)
    }
    @Test fun expiredMockAndWeakResetWindow() {
        for (bad in listOf(sample(6).copy(mock = true),sample(6).copy(radius = 6.0),
            sample(6).copy(radius = Double.NaN),sample(6).copy(radius = 0.0),sample(6))) {
            val c = Capture()
            for (t in 1..5) c.add(sample(t),1000L*t)
            assertNull(c.add(bad,if (bad == sample(6)) 9100L else 6000L).vertex)
            assertNull(c.add(sample(7),7000).vertex)
        }
    }
    @Test fun duplicatesDoNotCount() {
        val c = Capture()
        repeat(10) { assertNull(c.add(sample(1),1000).vertex) }
    }
    @Test fun movementPreventsCapture() {
        val c = Capture()
        for (i in 1..12) assertNull(c.add(sample(i, i*.00002),i*1000L).vertex)
    }
    @Test fun isolatedOutlierIsRetainedButDoesNotShiftEstimate() {
        val c = Capture()
        for (i in 1..6) c.add(sample(i,if (i==4) .01 else 0.0),i*1000L)
        val v = c.add(sample(7),7000).vertex!!
        assertEquals(0.0,v.p.lat,1e-10)
        assertEquals(7,v.samples.size)
    }
}
