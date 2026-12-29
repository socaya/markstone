import CGeodesic
import Foundation

struct Coordinate: Codable, Equatable, Hashable {
  let lat: Double
  let lon: Double
  var valid: Bool { abs(lat) <= 85 && abs(lon) <= 180 }

  func leg(to end: Coordinate) -> (metres: Double, bearing: Double) {
    var earth = Survey.earth
    var distance = 0.0
    var azimuth = 0.0
    geod_inverse(&earth, lat, lon, end.lat, end.lon, &distance, &azimuth, nil)
    return (distance, (azimuth + 360).truncatingRemainder(dividingBy: 360))
  }
}

enum Method: String, Codable {
  case gps = "GPS"
  case map = "MAP"
  case manual = "MANUAL"
  case imported = "IMPORT"
}
struct Vertex: Codable, Equatable {
  let point: Coordinate
  let method: Method
  var samples: [Reading] = []
  var inliers: [Bool] = []
}
struct Ring: Codable, Equatable {
  var hole = false
  var vertices: [Vertex] = []
  var points: [Coordinate] { vertices.map(\.point) }
}
struct Plot: Codable, Identifiable, Equatable {
  var id = UUID()
  var name = ""
  var rings = [Ring()]
  var corners: Int { rings.reduce(0) { $0 + $1.vertices.count } }
  var parts: [[Ring]] {
    var result: [[Ring]] = []
    for ring in rings {
      if !ring.hole {
        result.append([ring])
      } else if !result.isEmpty {
        result[result.count - 1].append(ring)
      }
    }
    return result
  }
}

struct Metrics {
  var gross = 0.0, excluded = 0.0, outer = 0.0, all = 0.0
  var net: Double { gross - excluded }
}
enum UnitArea: String, CaseIterable {
  case metres = "m²"
  case acres = "ac"
  case hectares = "ha"
  case decimals = "dec"
  case feet = "ft²"
  case yards = "yd²"
  case km = "km²"
  var divisor: Double {
    switch self {
    case .metres: return 1
    case .acres: return 4046.8564224
    case .hectares: return 10000
    case .decimals: return 40.468564224
    case .feet: return 0.09290304
    case .yards: return 0.83612736
    case .km: return 1e6
    }
  }
}
struct FieldIssue: LocalizedError {
  let errorDescription: String?
  init(_ text: String) { errorDescription = text }
}

enum Survey {
  static let earth: geod_geodesic = {
    var g = geod_geodesic()
    geod_init(&g, 6_378_137, 1 / 298.257223563)
    return g
  }()

  // Local WGS84 topology only. Reject ambiguous contacts conservatively.
  static func cross(_ a: Coordinate, _ b: Coordinate, _ c: Coordinate) -> Double {
    (b.lon - a.lon) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lon - a.lon)
  }

  private static func crosses(_ a: Coordinate, _ b: Coordinate, _ c: Coordinate, _ d: Coordinate)
    -> Bool
  {
    guard max(a.lon, b.lon) >= min(c.lon, d.lon), max(c.lon, d.lon) >= min(a.lon, b.lon),
      max(a.lat, b.lat) >= min(c.lat, d.lat), max(c.lat, d.lat) >= min(a.lat, b.lat)
    else { return false }
    return cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0
  }

  private static func inside(_ p: Coordinate, _ ring: [Coordinate]) -> Bool {
    var result = false
    for i in ring.indices {
      let a = ring[i]
      let b = ring[(i + 1) % ring.count]
      if (a.lat > p.lat) != (b.lat > p.lat)
        && p.lon < (b.lon - a.lon) * (p.lat - a.lat) / (b.lat - a.lat) + a.lon
      {
        result.toggle()
      }
    }
    return result
  }

  static func measure(_ plot: Plot) throws -> Metrics {
    guard plot.rings.first?.hole == false else { throw FieldIssue("Start with an outer boundary") }
    var earth = earth
    var totals = Metrics()
    var earlier: [[Coordinate]] = []
    var part = 0
    for ring in plot.rings {
      let pts = ring.points
      let n = pts.count
      guard n >= 3 else { throw FieldIssue("Add \(3-n) more corner\(n == 2 ? "" : "s")") }
      guard pts.allSatisfy(\.valid), Set(pts).count == n else {
        throw FieldIssue("Invalid or repeated corner")
      }
      guard pts.map(\.lon).max()! - pts.map(\.lon).min()! <= 180 else {
        throw FieldIssue("Date line crossing unsupported")
      }
      var polygon = geod_polygon()
      geod_polygon_init(&polygon, 0)
      for i in pts.indices {
        let a = pts[i]
        let b = pts[(i + 1) % n]
        let c = pts[(i + 2) % n]
        if cross(a, b, c) == 0
          && (b.lat - a.lat) * (c.lat - b.lat) + (b.lon - a.lon) * (c.lon - b.lon) <= 0
        {
          throw FieldIssue("Boundary doubles back")
        }
        for j in (i + 1)..<n where j != i + 1 && !(i == 0 && j == n - 1) {
          if crosses(a, b, pts[j], pts[(j + 1) % n]) { throw FieldIssue("Boundary crosses itself") }
        }
        for prev in earlier {
          for j in prev.indices where crosses(a, b, prev[j], prev[(j + 1) % prev.count]) {
            throw FieldIssue("Boundaries cross or touch")
          }
        }
        geod_polygon_addpoint(&earth, &polygon, a.lat, a.lon)
      }
      if !ring.hole { part = earlier.count }
      for (i, prev) in earlier.enumerated() {
        if ring.hole && i == part {
          guard inside(pts[0], prev) else {
            throw FieldIssue("Place exclusion inside the current part")
          }
        } else if inside(pts[0], prev) || inside(prev[0], pts) {
          throw FieldIssue("Overlapping or nested boundaries")
        }
      }
      var area = 0.0
      var length = 0.0
      geod_polygon_compute(&earth, &polygon, 0, 1, &area, &length)
      guard abs(area) > 0 else { throw FieldIssue("Boundary has zero area") }
      totals.all += length
      if ring.hole {
        totals.excluded += abs(area)
      } else {
        totals.gross += abs(area)
        totals.outer += length
      }
      earlier.append(pts)
    }
    guard totals.net > 0 else { throw FieldIssue("Check exclusions") }
    return totals
  }
}
