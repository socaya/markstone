package com.vitalworks.vitalgeo.data

import com.vitalworks.vitalgeo.field.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream

/** Import geometry only. Never trust an external ID, declared measurement or GPS evidence. */
object BoundaryImport {
    fun read(stream: InputStream): Parcel {
        val out = ByteArrayOutputStream()
        val block = ByteArray(8192)
        while (true) {
            val n = stream.read(block)
            if (n < 0) break
            require(out.size() + n <= 1048576)
            out.write(block, 0, n)
        }
        return parse(out.toString("UTF-8"))
    }

    fun parse(text: String): Parcel {
        val root = JSONObject(text)
        require(!root.has("crs"))
        val geometry = when (root.optString("type")) {
            "Feature" -> root.getJSONObject("geometry")
            "Polygon", "MultiPolygon" -> root
            else -> {
                require(root.optInt("schemaVersion") == 1 && !root.has("type"))
                root.getJSONObject("geometry")
            }
        }
        require(!geometry.has("crs"))
        val coordinates = geometry.getJSONArray("coordinates")
        val parts = when (geometry.getString("type")) {
            "Polygon" -> JSONArray().put(coordinates)
            "MultiPolygon" -> coordinates
            else -> error("Expected a polygon")
        }
        var remaining = 1000
        val rings = buildList {
            for (i in 0 until parts.length()) {
                val part = parts.getJSONArray(i)
                require(part.length() > 0)
                for (j in 0 until part.length()) {
                    val ring = part.getJSONArray(j)
                    require(ring.length() in 4..(remaining + 1))
                    remaining -= ring.length() - 1
                    val points = List(ring.length()) { k ->
                        val xy = ring.getJSONArray(k)
                        require(xy.length() == 2 && xy.get(0) is Number && xy.get(1) is Number)
                        val p = Position(xy.getDouble(1), xy.getDouble(0))
                        require(p.lat in -85.0..85.0)
                        Vertex(p, Method.IMPORT)
                    }
                    require(points.first() == points.last())
                    add(Ring(j > 0, points.dropLast(1)))
                }
            }
        }
        val label = root.optJSONObject("properties")?.opt("name") ?: root.opt("alias")
        val parcel = Parcel(name = (label as? String).orEmpty().trim().take(100).ifBlank { "Imported plot" }, rings = rings)
        require(Survey.check(parcel).totals != null)
        return parcel
    }
}
