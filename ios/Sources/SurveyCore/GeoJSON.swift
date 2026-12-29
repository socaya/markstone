import CoreFoundation
import Foundation

enum GeoJSON {
  static func read(_ data: Data) throws -> Plot {
    let invalid = FieldIssue("Choose a valid 2D WGS84 polygon up to 1 MiB and 1,000 corners.")
    guard data.count <= 1_048_576,
      let root = try JSONSerialization.jsonObject(with: data) as? [String: Any],
      root["crs"] == nil
    else { throw invalid }
    let type = root["type"] as? String
    let geometry: [String: Any]
    if type == "Feature" || (root["type"] == nil && root["schemaVersion"] as? Int == 1) {
      guard let body = root["geometry"] as? [String: Any] else { throw invalid }
      geometry = body
    } else {
      geometry = root
    }
    guard geometry["crs"] == nil, let coords = geometry["coordinates"] as? [Any],
      let shape = geometry["type"] as? String, ["Polygon", "MultiPolygon"].contains(shape)
    else { throw invalid }
    let parts: [Any] = shape == "Polygon" ? [coords] : coords
    let name =
      (root["properties"] as? [String: Any])?["name"] as? String ?? root["alias"] as? String ?? ""
    let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
    var plot = Plot(name: clean.isEmpty ? "Imported plot" : String(clean.prefix(100)), rings: [])
    for part in parts {
      guard let rings = part as? [Any], !rings.isEmpty else { throw invalid }
      for (i, value) in rings.enumerated() {
        guard let list = value as? [[NSNumber]], list.count >= 4,
          plot.corners + list.count - 1 <= 1000
        else { throw invalid }
        let vertices: [Vertex] = try list.map { xy in
          guard xy.count == 2, xy.allSatisfy({ CFGetTypeID($0) != CFBooleanGetTypeID() }) else {
            throw invalid
          }
          return Vertex(
            point: Coordinate(lat: xy[1].doubleValue, lon: xy[0].doubleValue), method: .imported)
        }
        guard vertices.first == vertices.last else { throw invalid }
        plot.rings.append(Ring(hole: i > 0, vertices: Array(vertices.dropLast())))
      }
    }
    _ = try Survey.measure(plot)
    return plot
  }

  static func write(_ plot: Plot) throws -> Data {
    let m = try Survey.measure(plot)
    let parts = plot.parts.map { group in
      group.map { ring -> [[Double]] in
        var pts = ring.points
        var sum = 0.0
        for i in 1..<(pts.count - 1) { sum += Survey.cross(pts[0], pts[i], pts[i + 1]) }
        if (sum > 0) == ring.hole { pts = [pts[0]] + pts.dropFirst().reversed() }
        return (pts + [pts[0]]).map { [$0.lon, $0.lat] }
      }
    }
    let coords: Any = parts.count > 1 ? parts as Any : parts[0] as Any
    let shape: [String: Any] = [
      "type": parts.count > 1 ? "MultiPolygon" : "Polygon", "coordinates": coords,
    ]
    let methods = Set(plot.rings.flatMap(\.vertices).map { $0.method.rawValue })
    let info: [String: Any] = [
      "name": plot.name, "area_m2": m.net, "outer_m": m.outer,
      "all_edges_m": m.all, "status": "Indicative", "sources": methods.sorted(),
    ]
    return try JSONSerialization.data(
      withJSONObject: ["type": "Feature", "properties": info, "geometry": shape],
      options: [.prettyPrinted, .sortedKeys])
  }
}
