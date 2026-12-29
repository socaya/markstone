package com.vitalworks.vitalgeo.field

import net.sf.geographiclib.Geodesic
import net.sf.geographiclib.PolygonArea
import org.locationtech.jts.geom.Coordinate
import org.locationtech.jts.geom.GeometryFactory
import org.locationtech.jts.operation.valid.IsValidOp
import java.util.UUID
import kotlin.math.abs

data class Position(val lat: Double, val lon: Double) {
    init { require(lat in -90.0..90.0 && lon in -180.0..180.0) }
    fun distance(b: Position) = Geodesic.WGS84.Inverse(lat, lon, b.lat, b.lon).s12
}

data class Sample(val p: Position, val radius: Double, val time: Long, val tick: Long,
                  val altitude: Double?, val mock: Boolean)

enum class Method { GPS, MAP, MANUAL, IMPORT }
data class Vertex(val p: Position, val method: Method, val samples: List<Sample> = emptyList())
data class Ring(val hole: Boolean = false, val points: List<Vertex> = emptyList())
data class Parcel(
    val id: String = UUID.randomUUID().toString(),
    val name: String = "",
    val rings: List<Ring> = listOf(Ring())
) {
    val corners get() = rings.sumOf { it.points.size }
    fun groups(): List<List<Ring>> {
        val parts = mutableListOf<MutableList<Ring>>()
        for (r in rings) {
            if (!r.hole) parts.add(mutableListOf())
            parts.last().add(r)
        }
        return parts
    }
    fun append(v: Vertex) = copy(rings = rings.dropLast(1) + rings.last().let {
        it.copy(points = it.points + v)
    })
}

data class Metrics(val area: Double, val perimeter: Double, val outer: Double, val gross: Double = area)
data class Review(val error: String? = null, val totals: Metrics? = null)

object Survey {
    private val factory = GeometryFactory()
    private fun linear(r: Ring) = factory.createLinearRing(
        (r.points + r.points.first()).map { Coordinate(it.p.lon, it.p.lat) }.toTypedArray()
    )
    fun check(parcel: Parcel): Review {
        if (parcel.rings.firstOrNull()?.hole != false) return Review("Start with a boundary")
        for (ring in parcel.rings) {
            val pts = ring.points.map { it.p }
            if (pts.size < 3) return Review("Add ${3 - pts.size} more " + if (pts.size == 2) "corner" else "corners")
            if (pts.distinct().size != pts.size) return Review("Repeated corner · closure is automatic")
            if (pts.maxOf { it.lon } - pts.minOf { it.lon } > 180) return Review("Date line crossing unsupported")
        }
        val polygons = parcel.groups().map { group ->
            factory.createPolygon(linear(group.first()), group.drop(1).map(::linear).toTypedArray())
        }
        val problem = IsValidOp(factory.createMultiPolygon(polygons.toTypedArray())).validationError
        if (problem != null) return Review("Check boundary · ${problem.message}")
        var net = 0.0
        var gross = 0.0
        var all = 0.0
        var outer = 0.0
        for (r in parcel.rings) {
            val acc = PolygonArea(Geodesic.WGS84, false)
            r.points.forEach { acc.AddPoint(it.p.lat, it.p.lon) }
            val result = acc.Compute(false, true)
            net += abs(result.area) * if (r.hole) -1 else 1
            all += result.perimeter
            if (!r.hole) { outer += result.perimeter; gross += abs(result.area) }
        }
        return if (net.isFinite() && net > 0) Review(totals = Metrics(net, all, outer, gross))
               else Review("Check area and coordinates")
    }
}

enum class AreaUnit(val label: String, val divisor: Double) {
    METRES("m²", 1.0), ACRES("ac", 4046.8564224), HECTARES("ha", 10000.0),
    DECIMALS("dec", 40.468564224), FEET("ft²", 0.09290304), YARDS("yd²", 0.83612736), KM("km²", 1e6)
}
