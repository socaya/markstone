package com.vitalworks.vitalgeo.field

import kotlin.math.*

data class Quality(val message: String, val vertex: Vertex? = null, val spread: Double? = null)

/** Monotonic milliseconds come from the fix itself, never callback delivery time. */
class Capture(private val limit: Double = 5.0) {
    private val buffer = ArrayDeque<Sample>()
    private var lastTick = -1L

    fun add(s: Sample, now: Long): Quality {
        if (s.tick <= lastTick) return Quality("Waiting for a newer fix")
        lastTick = s.tick
        val failure = when {
            s.mock -> "Simulated fix · GPS capture paused"
            now - s.tick !in 0L..3000L -> "Fix expired · wait for GPS"
            !s.radius.isFinite() || s.radius <= 0 || s.radius > limit -> "Need a fix within ${limit.toInt()} m"
            else -> null
        }
        if (failure != null) {
            buffer.clear()
            return Quality(failure)
        }
        if (buffer.isNotEmpty() && s.tick - buffer.last().tick > 3000) buffer.clear()
        buffer.addLast(s)
        while (buffer.size > 10 || s.tick - buffer.first().tick > 15000) buffer.removeFirst()
        if (buffer.size < 6 || s.tick - buffer.first().tick < 5000) {
            return Quality("Hold still · ${buffer.size} readings")
        }
        // A medoid resists isolated spikes. Keep the original window for audit.
        val center = buffer.minBy { a -> buffer.sumOf { b -> a.p.distance(b.p) } }.p
        val good = buffer.filter { it.p.distance(center) <= 2.5 }
        if (good.size < 6 || good.size * 5 < buffer.size * 4 || good.last() != s ||
            good.last().tick - good.first().tick < 5000) return Quality("Drift detected · hold still")
        val lat = good.map { it.p.lat }.average()
        val lon = Math.toDegrees(atan2(good.sumOf { sin(Math.toRadians(it.p.lon)) },
            good.sumOf { cos(Math.toRadians(it.p.lon)) }))
        val point = Position(lat, lon)
        val spread = good.maxOf { it.p.distance(point) }
        if (spread > 2.5 || good.first().p.distance(s.p) > 2.5) return Quality("Drift detected · hold still")
        return Quality("Ready to mark", Vertex(point, Method.GPS, buffer.toList()), spread)
    }
}
