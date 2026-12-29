import MapKit
import SwiftUI

extension Coordinate {
  var location: CLLocationCoordinate2D { .init(latitude: lat, longitude: lon) }
}

enum Layer: String, CaseIterable {
  case grid = "Field grid"
  case streets = "Streets"
  case satellite = "Satellite"
  case hybrid = "Hybrid"
  var style: MapStyle {
    switch self {
    case .hybrid: return .hybrid
    case .satellite: return .imagery
    default: return .standard
    }
  }
}

private struct Marker: View {
  let number: Int
  var body: some View {
    Text(String(number)).font(.caption2.bold()).foregroundStyle(.white)
      .padding(4).frame(minWidth: 23, minHeight: 23).background(Color.pine, in: Capsule())
      .overlay(Capsule().stroke(.white, lineWidth: 2)).accessibilityLabel("Corner \(number)")
  }
}

struct FieldMap: View {
  @ObservedObject var book: FieldBook
  @ObservedObject var gps: Receiver
  let drawing: Bool
  @State private var layer = Layer.grid
  @State private var center = Coordinate(lat: 0.3476, lon: 32.5825)
  @State private var span = 0.002
  @State private var camera: MapCameraPosition = .automatic
  @GestureState private var drag = CGSize.zero
  @GestureState private var zoom: CGFloat = 1
  private var points: [Coordinate] { book.plot.rings.flatMap(\.points) }

  private func move(_ origin: Coordinate, _ width: Double) {
    center = origin
    span = min(180, max(0.00005, width))
    camera = .region(
      .init(center: center.location, span: .init(latitudeDelta: span, longitudeDelta: span)))
  }
  private func fit() {
    let list = points
    guard let first = list.first else {
      move(gps.fix?.point ?? Coordinate(lat: 0.3476, lon: 32.5825), 0.002)
      return
    }
    if list.count == 1 {
      move(first, 0.002)
      return
    }
    let lat = list.map(\.lat)
    let lon = list.map(\.lon)
    let north = lat.max()!
    let south = lat.min()!
    let west = lon.min()!
    let east = lon.max()!
    let middle = Coordinate(lat: (north + south) / 2, lon: (west + east) / 2)
    move(middle, max((north - south) / cos(middle.lat * .pi / 180), east - west) * 1.65)
  }
  private func mark(_ point: Coordinate) {
    if drawing {
      book.mark(Vertex(point: point, method: .map))
    } else {
      book.notice = "Choose Draw to place corners on the map."
    }
  }

  // A disconnected local sketch surface. Its screen transform never enters measurement.
  private func grid(_ size: CGSize) -> some View {
    let scale: Double = Double(max(1, min(size.width, size.height))) * Double(zoom) / span
    let ratio = cos(center.lat * .pi / 180)
    let x0 = Double(size.width / 2 + drag.width)
    let y0 = Double(size.height / 2 + drag.height)
    func screen(_ p: Coordinate) -> CGPoint {
      CGPoint(x: x0 + (p.lon - center.lon) * scale, y: y0 - (p.lat - center.lat) * scale / ratio)
    }
    func coordinate(_ at: CGPoint) -> Coordinate {
      Coordinate(
        lat: center.lat - (at.y - y0) * ratio / scale, lon: center.lon + (at.x - x0) / scale)
    }
    return ZStack {
      Color(red: 0.89, green: 0.93, blue: 0.87)
      Canvas { ctx, bounds in
        let step: Double = pow(10.0, ceil(log10(24.0 / max(1.0, scale)))) * scale
        if step > 0 {
          var grid = Path()
          for x in stride(
            from: (x0 - center.lon * scale).truncatingRemainder(dividingBy: step),
            through: Double(bounds.width), by: step)
          {
            grid.move(to: .init(x: x, y: 0))
            grid.addLine(to: .init(x: x, y: bounds.height))
          }
          for y in stride(
            from: (y0 + center.lat * scale / ratio).truncatingRemainder(dividingBy: step),
            through: Double(bounds.height), by: step)
          {
            grid.move(to: .init(x: 0, y: y))
            grid.addLine(to: .init(x: bounds.width, y: y))
          }
          ctx.stroke(grid, with: .color(Color.pine.opacity(0.14)), lineWidth: 1)
        }
        var fill = Path()
        for ring in book.plot.rings where !ring.vertices.isEmpty {
          let pts = ring.points.map(screen)
          var line = Path()
          line.addLines(pts)
          ctx.stroke(line, with: .color(.white), lineWidth: 5)
          ctx.stroke(line, with: .color(.pine), lineWidth: 3)
          if pts.count > 2 {
            var closing = Path()
            closing.addLines([pts.last!, pts[0]])
            ctx.stroke(closing, with: .color(.pine), style: .init(lineWidth: 2, dash: [5, 4]))
            line.closeSubpath()
            fill.addPath(line)
          }
        }
        if book.metrics != nil {
          ctx.fill(fill, with: .color(.pine.opacity(0.16)), style: .init(eoFill: true))
        }
        if let fix = gps.fix {
          let p = screen(fix.point)
          let radius = fix.radius * scale / (111320 * ratio)
          ctx.fill(
            Path(
              ellipseIn: CGRect(
                x: p.x - radius, y: p.y - radius, width: 2 * radius, height: 2 * radius)),
            with: .color(.blue.opacity(0.2)))
          ctx.fill(
            Path(ellipseIn: CGRect(x: p.x - 5, y: p.y - 5, width: 10, height: 10)),
            with: .color(.blue))
        }
      }
      ForEach(Array(points.enumerated()), id: \.offset) { i, p in
        Marker(number: i + 1).position(screen(p))
      }
    }
    .contentShape(Rectangle())
    .onTapGesture { position in if scale > 0 { mark(coordinate(position)) } }
    .gesture(
      DragGesture().updating($drag) { value, state, _ in state = value.translation }
        .onEnded { value in
          let p = Coordinate(
            lat: center.lat + value.translation.height * ratio / scale,
            lon: center.lon - value.translation.width / scale)
          if p.valid { move(p, span) }
        }
    )
    .simultaneousGesture(
      MagnifyGesture().updating($zoom) { value, state, _ in state = value.magnification }
        .onEnded { move(center, span / $0.magnification) })
  }

  private func polygon(_ group: [Ring]) -> MKPolygon {
    let holes = group.dropFirst().map { ring in
      MKPolygon(coordinates: ring.points.map(\.location), count: ring.vertices.count)
    }
    return MKPolygon(
      coordinates: group[0].points.map(\.location), count: group[0].vertices.count,
      interiorPolygons: holes)
  }
  private var online: some View {
    MapReader { proxy in
      Map(position: $camera, interactionModes: [.pan, .zoom]) {
        if book.metrics != nil {
          ForEach(Array(book.plot.parts.enumerated()), id: \.offset) { _, group in
            MapPolygon(polygon(group)).foregroundStyle(Color.mint.opacity(0.32)).stroke(
              Color.pine, lineWidth: 3)
          }
        } else {
          ForEach(Array(book.plot.rings.enumerated()), id: \.offset) { _, ring in
            if ring.vertices.count > 1 {
              MapPolyline(coordinates: ring.points.map(\.location)).stroke(Color.pine, lineWidth: 3)
            }
          }
        }
        ForEach(Array(points.enumerated()), id: \.offset) { i, p in
          Annotation("", coordinate: p.location) { Marker(number: i + 1) }
        }
        if let fix = gps.fix {
          MapCircle(center: fix.point.location, radius: fix.radius).foregroundStyle(
            Color.blue.opacity(0.22))
          Annotation("GPS", coordinate: fix.point.location) {
            Circle().fill(.blue).frame(width: 12, height: 12)
          }
        }
      }
      .mapStyle(layer.style)
      .onTapGesture { pos in
        if let c = proxy.convert(pos, from: .local) {
          mark(Coordinate(lat: c.latitude, lon: c.longitude))
        }
      }
    }
  }
  var body: some View {
    GeometryReader { geo in
      ZStack(alignment: .top) {
        if layer == .grid { grid(geo.size) } else { online }
        HStack(alignment: .top) {
          Menu {
            Picker("Layer", selection: $layer) {
              ForEach(Layer.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }
            Text("Online layers share the visible region with Apple Maps.")
          } label: {
            Label(layer.rawValue, systemImage: "square.3.layers.3d").font(.subheadline.bold())
              .padding(.horizontal, 12).frame(height: 44).background(
                .regularMaterial, in: Capsule())
          }
          Spacer()
          VStack(spacing: 0) {
            Button("Fit plot", systemImage: "viewfinder") { fit() }.frame(width: 44, height: 44)
            if let fix = gps.fix {
              Button("Locate", systemImage: "location.fill") { move(fix.point, 0.001) }.frame(
                width: 44, height: 44)
            }
          }.labelStyle(.iconOnly).background(.regularMaterial, in: Capsule())
        }.padding(12)
        HStack(spacing: 0) {
          Button("Undo", systemImage: "arrow.uturn.backward") { book.step(back: true) }.disabled(
            !book.canUndo
          ).frame(width: 44, height: 44)
          Button("Redo", systemImage: "arrow.uturn.forward") { book.step(back: false) }.disabled(
            !book.canRedo
          ).frame(width: 44, height: 44)
        }.labelStyle(.iconOnly).background(.regularMaterial, in: Capsule())
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing).padding(
            .trailing, 12
          ).padding(.bottom, layer == .grid ? 12 : 40)
      }
    }
    .clipShape(RoundedRectangle(cornerRadius: 22))
    .onAppear { fit() }
    .onChange(of: book.focus) { fit() }
    .onChange(of: layer) { fit() }
    .onChange(of: gps.fix != nil) { if let p = gps.fix?.point, points.isEmpty { move(p, 0.001) } }
  }
}
