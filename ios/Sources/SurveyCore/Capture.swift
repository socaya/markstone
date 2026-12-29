import Foundation

struct Reading: Codable, Equatable {
  let point: Coordinate
  let radius: Double
  let timestamp: TimeInterval
  let received: TimeInterval  // monotonic seconds
  let ageOnReceipt: TimeInterval
  let simulated: Bool?
  var accessory: Bool?
  var altitude: Double?
  func fresh(at uptime: TimeInterval) -> Bool {
    uptime >= received && ageOnReceipt >= 0 && ageOnReceipt + (uptime - received) <= 3
  }
}

struct Capture {
  var limit = 5.0
  private(set) var readings: [Reading] = []
  private(set) var message = "Waiting for GPS"
  private(set) var candidate: Vertex?
  private var latest = -Double.infinity

  func ready(at uptime: TimeInterval) -> Vertex? {
    readings.last?.fresh(at: uptime) == true ? candidate : nil
  }

  mutating func clear(_ reason: String) {
    readings.removeAll()
    candidate = nil
    message = reason
  }

  mutating func add(_ sample: Reading) {
    guard sample.timestamp > latest else { return }
    latest = sample.timestamp
    candidate = nil
    if sample.simulated == true {
      clear("Simulated location · capture paused")
      return
    }
    guard sample.point.valid, sample.fresh(at: sample.received) else {
      clear("Fix expired or out of range")
      return
    }
    guard sample.radius > 0, sample.radius <= limit else {
      clear("Waiting for a fix within \(Int(limit)) m")
      return
    }
    if let last = readings.last {
      let wall = sample.timestamp + sample.ageOnReceipt - last.timestamp - last.ageOnReceipt
      if abs(wall - (sample.received - last.received)) > 1 || sample.timestamp - last.timestamp > 3
        || sample.accessory != last.accessory
      {
        readings.removeAll()
      }
    }
    readings.append(sample)
    while readings.count > 10 || sample.timestamp - readings[0].timestamp > 15 {
      readings.removeFirst()
    }
    guard readings.count >= 6, sample.timestamp - readings[0].timestamp >= 5 else {
      message = "Hold still · \(readings.count) readings"
      return
    }
    let points = readings.map(\.point)
    let sums = points.map { p in points.reduce(0.0) { $0 + p.leg(to: $1).metres } }
    let medoid = points[sums.firstIndex(of: sums.min()!)!]
    let mask = points.map { $0.leg(to: medoid).metres <= 2.5 }
    let good = readings.indices.filter { mask[$0] }.map { readings[$0] }
    message = "Drift detected · hold still"
    guard good.count >= 6, good.count * 5 >= readings.count * 4, mask.last == true,
      sample.timestamp - good[0].timestamp >= 5, good[0].point.leg(to: sample.point).metres <= 2.5
    else { return }
    let lat = good.reduce(0.0) { $0 + $1.point.lat } / Double(good.count)
    let angles = good.map { $0.point.lon * .pi / 180 }
    let lon = atan2(angles.map(sin).reduce(0, +), angles.map(cos).reduce(0, +)) * 180 / .pi
    let mean = Coordinate(lat: lat, lon: lon)
    guard good.allSatisfy({ $0.point.leg(to: mean).metres <= 2.5 }) else { return }
    candidate = Vertex(point: mean, method: .gps, samples: readings, inliers: mask)
    message = "Ready to mark"
  }
}
