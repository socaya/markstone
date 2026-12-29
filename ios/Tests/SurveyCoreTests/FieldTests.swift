import XCTest

@testable import SurveyCore

final class FieldTests: XCTestCase {
  func fixture(_ name: String) throws -> Plot {
    var dir = URL(fileURLWithPath: #filePath)
    for _ in 0..<4 { dir.deleteLastPathComponent() }
    return try GeoJSON.read(
      Data(contentsOf: dir.appendingPathComponent("contracts/examples/\(name).json")))
  }
  func testEastGarden() throws {
    let p = try fixture("east-garden")
    let m = try Survey.measure(p)
    XCTAssertEqual(m.net, 12309.072079, accuracy: 0.001)
    XCTAssertEqual(m.outer, 443.787533, accuracy: 0.001)
    let points = p.rings[0].points
    XCTAssertEqual(points[0].leg(to: points[1]).bearing, 90, accuracy: 1e-6)
    XCTAssertEqual(
      m.net / UnitArea.acres.divisor * 100, m.net / UnitArea.decimals.divisor, accuracy: 1e-8)
  }
  func testTwoFields() throws {
    let p = try fixture("two-fields")
    let m = try Survey.measure(p)
    XCTAssertEqual(m.net, 21540.876127, accuracy: 0.001)
    XCTAssertEqual(m.gross, 24618.144147, accuracy: 0.001)
    XCTAssertEqual(m.excluded, 3077.26802, accuracy: 0.001)
    XCTAssertEqual(m.outer, 887.575066, accuracy: 0.001)
    XCTAssertEqual(m.all, 1109.468833, accuracy: 0.001)
    XCTAssertEqual(p.parts.count, 2)
  }
  func testExchange() throws {
    for name in ["east-garden", "two-fields"] {
      var p = try fixture(name)
      let original = p
      for i in p.rings.indices {
        let a = p.rings[i].vertices
        p.rings[i].vertices = [a[0]] + a.dropFirst().reversed()
      }
      let restored = try GeoJSON.read(GeoJSON.write(p))
      XCTAssertEqual(original.rings, restored.rings)
      XCTAssertNotEqual(original.id, restored.id)
      XCTAssertEqual(original.name, restored.name)
    }
  }
  func testInvalidFiles() {
    for ring in [
      "[0,0],[1,1],[0,1],[1,0],[0,0]", "[0,0],[0,1],[1,1],[1,0]",
      "[0,0],[1,120],[1,1],[0,0]", "[0,0],[true,1],[1,1],[0,0]",
      "[179,1],[-179,1],[179,2],[179,1]", "[0,0],[1,1],[1,1],[0,0]",
    ] {
      let json = "{\"type\":\"Polygon\",\"coordinates\":[[\(ring)]]}"
      XCTAssertThrowsError(try GeoJSON.read(Data(json.utf8)))
    }
    XCTAssertThrowsError(try GeoJSON.read(Data(count: 1_048_577)))
  }
  func testOutsideHoleAndOverlap() throws {
    var p = try fixture("two-fields")
    p.rings.swapAt(0, 2)
    XCTAssertThrowsError(try Survey.measure(p))
    p.rings = [p.rings[0], p.rings[0]]
    XCTAssertThrowsError(try Survey.measure(p))
  }
  func reading(
    _ time: Double, lat: Double = 0, age: Double = 0, mock: Bool = false, radius: Double = 3
  ) -> Reading {
    Reading(
      point: Coordinate(lat: lat, lon: 32), radius: radius, timestamp: time, received: time + age,
      ageOnReceipt: age, simulated: mock)
  }
  func testReadinessExpires() {
    var c = Capture()
    for i in 0...4 { c.add(reading(Double(i))) }
    XCTAssertNil(c.candidate)
    c.add(reading(5))
    XCTAssertEqual(c.ready(at: 8)?.samples.count, 6)
    XCTAssertNil(c.ready(at: 8.01))
    c.clear("Consumed")
    c.add(reading(5))
    XCTAssertTrue(c.readings.isEmpty)
  }
  func testBadFixResetsWindow() {
    for bad in [
      reading(6, age: 4), reading(6, mock: true), reading(6, radius: 6), reading(6, radius: 0),
    ] {
      var c = Capture()
      for i in 0...5 { c.add(reading(Double(i))) }
      c.add(bad)
      XCTAssertNil(c.candidate)
      XCTAssertTrue(c.readings.isEmpty)
    }
  }
  func testOutlierAndGap() {
    var c = Capture()
    for i in 0...6 { c.add(reading(Double(i), lat: i == 2 ? 0.01 : 0)) }
    XCTAssertEqual(c.candidate?.inliers, [true, true, false, true, true, true, true])
    c.add(reading(7, lat: 0.01))
    XCTAssertNil(c.candidate)
    c.add(reading(12))
    XCTAssertEqual(c.readings.count, 1)
  }
  func testArchiveRecovery() throws {
    let path = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: path) }
    var a = try Archive.read(from: path)
    a.draft = try fixture("east-garden")
    try a.save(as: "Garden")
    a.draft.rings[0].vertices.removeLast()
    try a.write(to: path)
    let back = try Archive.read(from: path)
    XCTAssertEqual(a, back)
    XCTAssertEqual(back.saved.first?.corners, 4)
    XCTAssertEqual(back.draft.corners, 3)
    try Data("truncated".utf8).write(to: path)
    XCTAssertThrowsError(try Archive.read(from: path))
  }
}
