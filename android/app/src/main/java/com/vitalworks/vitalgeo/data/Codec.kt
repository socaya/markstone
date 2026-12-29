package com.vitalworks.vitalgeo.data

import com.vitalworks.vitalgeo.field.*
import org.json.JSONArray
import org.json.JSONObject
import org.locationtech.jts.algorithm.Orientation
import org.locationtech.jts.geom.Coordinate

private fun <T> List<T>.array(encode: (T) -> Any) = JSONArray().also { out -> forEach { out.put(encode(it)) } }
private fun <T> JSONArray.items(decode: (JSONObject) -> T) = List(length()) { decode(getJSONObject(it)) }
private fun Position.xy() = JSONArray().put(lon).put(lat)
private fun JSONObject.position() = getJSONArray("xy").let { Position(it.getDouble(1), it.getDouble(0)) }

object Codec {
    fun encode(p: Parcel) = JSONObject().put("version", 1).put("id", p.id).put("name", p.name)
        .put("rings", p.rings.array { r ->
            JSONObject().put("hole", r.hole).put("points", r.points.array { v ->
                JSONObject().put("xy", v.p.xy()).put("method", v.method.name)
                    .put("samples", v.samples.array { s ->
                        JSONObject().put("xy", s.p.xy()).put("tick", s.tick).put("ms", s.time)
                            .put("alt", s.altitude).put("radius", s.radius).put("mock", s.mock)
                    })
            })
        }).toString()

    fun decode(text: String): Parcel = with(JSONObject(text)) {
        require(getInt("version") == 1)
        Parcel(getString("id"), getString("name"), getJSONArray("rings").items { r ->
            Ring(r.getBoolean("hole"), r.getJSONArray("points").items { v ->
                Vertex(v.position(), Method.valueOf(v.getString("method")), v.getJSONArray("samples").items { s ->
                    Sample(s.position(), s.getDouble("radius"), s.getLong("ms"), s.getLong("tick"),
                        if (s.has("alt")) s.getDouble("alt") else null, s.getBoolean("mock"))
                })
            })
        })
    }

    fun geoJson(p: Parcel): String {
        val m = requireNotNull(Survey.check(p).totals)
        val groups = p.groups()
        val coordinates = groups.array { group ->
            group.array { r ->
                val pts = (r.points + r.points.first()).map { it.p }
                val ccw = Orientation.isCCW(pts.map { Coordinate(it.lon, it.lat) }.toTypedArray())
                (if (ccw == r.hole) pts.reversed() else pts).array { it.xy() }
            }
        }
        val multi = groups.size > 1
        val shape = JSONObject().put("type", if (multi) "MultiPolygon" else "Polygon")
            .put("coordinates", if (multi) coordinates else coordinates.get(0))
        val info = JSONObject().put("name", p.name).put("area_m2", m.area)
            .put("outer_m", m.outer).put("all_edges_m", m.perimeter).put("status", "Indicative")
            .put("sources", p.rings.flatMap { it.points }.map { it.method.name }.distinct().array { it })
        return JSONObject().put("type", "Feature").put("properties", info).put("geometry", shape).toString(2)
    }
}
