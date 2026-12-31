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

private struct CornerMarker: View {
  let code: String
  var body: some View {
    VStack(spacing: 3) {
      Text(code)
        .font(BrandFont.mono(10, relativeTo: .caption2))
        .foregroundStyle(Color.white)
        .padding(.horizontal, 6)
        .padding(.vertical, 2)
        .background(MSBrand.casing.opacity(0.92), in: RoundedRectangle(cornerRadius: 4))
      Circle()
        .fill(Color.white)
        .frame(width: 9, height: 9)
        .overlay(Circle().stroke(MSBrand.casing, lineWidth: 2.5))
    }
    .accessibilityLabel("Corner \(code)")
  }
}

struct FieldMap: View {
  @ObservedObject var book: FieldBook
  @ObservedObject var gps: Receiver
  let drawing: Bool
  var onLocate: () -> Void = {}
  var onMeasure: () -> Void = {}
  @State private var layer = Layer.grid
  @State private var center = Coordinate(lat: 0.3476, lon: 32.5825)
  @State private var span = 0.002
  @State private var camera: MapCameraPosition = .automatic
  @GestureState private var drag = CGSize.zero
  @GestureState private var zoom: CGFloat = 1
  private var points: [Coordinate] { book.plot.rings.flatMap(\.points) }

  private var centroid: Coordinate? {
    guard !points.isEmpty else { return nil }
    let lat = points.map(\.lat).reduce(0, +) / Double(points.count)
    let lon = points.map(\.lon).reduce(0, +) / Double(points.count)
    return Coordinate(lat: lat, lon: lon)
  }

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
      book.notice = "Tap Edit boundary and choose Draw to place corners on the map."
    }
  }

  // Disconnected local sketch surface using Markstone Brand v2.1 neutral canvas & orange/ink casing.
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
      MSBrand.subtle
      Canvas { ctx, bounds in
        let step: Double = pow(10.0, ceil(log10(28.0 / max(1.0, scale)))) * scale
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
          ctx.stroke(grid, with: .color(MSBrand.divider.opacity(0.45)), lineWidth: 1)
        }
        var fill = Path()
        for ring in book.plot.rings where !ring.vertices.isEmpty {
          let pts = ring.points.map(screen)
          var line = Path()
          line.addLines(pts)
          if pts.count > 2 {
            line.closeSubpath()
            fill.addPath(line)
          }
          // Halo (6pt white) -> Casing (4pt charcoal) -> Boundary (2.2pt safety orange)
          ctx.stroke(line, with: .color(MSBrand.halo), lineWidth: 6)
          ctx.stroke(line, with: .color(MSBrand.casing), lineWidth: 4)
          if book.metrics != nil {
            ctx.stroke(line, with: .color(MSBrand.boundary), lineWidth: 2.2)
          } else {
            ctx.stroke(line, with: .color(MSBrand.boundary), style: .init(lineWidth: 2.2, dash: [6, 4]))
          }
        }
        if book.metrics != nil {
          ctx.fill(fill, with: .color(MSBrand.boundary.opacity(0.16)), style: .init(eoFill: true))
        }
        if let fix = gps.fix {
          let p = screen(fix.point)
          let radius = fix.radius * scale / (111320 * ratio)
          ctx.fill(
            Path(
              ellipseIn: CGRect(
                x: p.x - radius, y: p.y - radius, width: 2 * radius, height: 2 * radius)),
            with: .color(MSBrand.info.opacity(0.22)))
          ctx.fill(
            Path(ellipseIn: CGRect(x: p.x - 5, y: p.y - 5, width: 10, height: 10)),
            with: .color(MSBrand.info))
        }
      }
      if book.metrics != nil, let mid = centroid, !book.plot.name.isEmpty {
        Text(book.plot.name)
          .font(BrandFont.mono(11.5, relativeTo: .caption))
          .foregroundStyle(Color.white)
          .padding(.horizontal, 10)
          .padding(.vertical, 4)
          .background(MSBrand.casing.opacity(0.9), in: RoundedRectangle(cornerRadius: 6))
          .position(screen(mid))
      }
      ForEach(Array(points.enumerated()), id: \.offset) { i, p in
        CornerMarker(code: String(format: "P%02d", i + 1)).position(screen(p))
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
            MapPolygon(polygon(group))
              .foregroundStyle(MSBrand.boundary.opacity(0.18))
              .stroke(MSBrand.casing, lineWidth: 5)
            MapPolygon(polygon(group))
              .foregroundStyle(Color.clear)
              .stroke(MSBrand.boundary, lineWidth: 2.5)
          }
        } else {
          ForEach(Array(book.plot.rings.enumerated()), id: \.offset) { _, ring in
            if ring.vertices.count > 1 {
              MapPolyline(coordinates: ring.points.map(\.location)).stroke(MSBrand.casing, lineWidth: 5)
              MapPolyline(coordinates: ring.points.map(\.location)).stroke(MSBrand.boundary, lineWidth: 2.5)
            }
          }
        }
        if book.metrics != nil, let mid = centroid, !book.plot.name.isEmpty {
          Annotation("", coordinate: mid.location) {
            Text(book.plot.name)
              .font(BrandFont.mono(11.5, relativeTo: .caption))
              .foregroundStyle(Color.white)
              .padding(.horizontal, 10)
              .padding(.vertical, 4)
              .background(MSBrand.casing.opacity(0.9), in: RoundedRectangle(cornerRadius: 6))
          }
        }
        ForEach(Array(points.enumerated()), id: \.offset) { i, p in
          Annotation("", coordinate: p.location) {
            CornerMarker(code: String(format: "P%02d", i + 1))
          }
        }
        if let fix = gps.fix {
          MapCircle(center: fix.point.location, radius: fix.radius)
            .foregroundStyle(MSBrand.info.opacity(0.22))
          Annotation("GPS", coordinate: fix.point.location) {
            Circle()
              .fill(MSBrand.info)
              .frame(width: 12, height: 12)
              .overlay(Circle().stroke(Color.white, lineWidth: 2))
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
        // Page 5 Reference Overlays: rounded basemap selector at upper-left, circular locate & ruler at upper-right
        HStack(alignment: .top) {
          Menu {
            Picker("Layer", selection: $layer) {
              ForEach(Layer.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }
            Text("Online layers share the visible region with Apple Maps.")
          } label: {
            HStack(spacing: 6) {
              Image(systemName: "square.3.layers.3d")
              Text(layer.rawValue)
                .font(BrandFont.bodyBold(13, relativeTo: .subheadline))
              Image(systemName: "chevron.down")
                .font(.caption.bold())
            }
            .foregroundStyle(MSBrand.onMapPlate)
            .padding(.horizontal, 14)
            .frame(height: 44)
            .background(MSBrand.mapPlate, in: Capsule())
            .overlay(Capsule().stroke(MSBrand.divider.opacity(0.6), lineWidth: 1))
            .shadow(color: Color.black.opacity(0.14), radius: 4, y: 2)
          }
          Spacer()
          VStack(spacing: 10) {
            Button {
              if let fix = gps.fix { move(fix.point, 0.001) }
              onLocate()
            } label: {
              Image(systemName: "scope")
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(MSBrand.onMapPlate)
                .frame(width: 44, height: 44)
                .background(MSBrand.mapPlate, in: Circle())
                .overlay(Circle().stroke(MSBrand.divider.opacity(0.6), lineWidth: 1))
                .shadow(color: Color.black.opacity(0.14), radius: 4, y: 2)
            }
            .accessibilityLabel("My location")

            Button {
              onMeasure()
            } label: {
              Image(systemName: "ruler")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(MSBrand.onMapPlate)
                .frame(width: 44, height: 44)
                .background(MSBrand.mapPlate, in: Circle())
                .overlay(Circle().stroke(MSBrand.divider.opacity(0.6), lineWidth: 1))
                .shadow(color: Color.black.opacity(0.14), radius: 4, y: 2)
            }
            .accessibilityLabel("Measure and review")

            if !points.isEmpty {
              Button {
                fit()
              } label: {
                Image(systemName: "viewfinder")
                  .font(.system(size: 17, weight: .semibold))
                  .foregroundStyle(MSBrand.onMapPlate)
                  .frame(width: 44, height: 44)
                  .background(MSBrand.mapPlate, in: Circle())
                  .overlay(Circle().stroke(MSBrand.divider.opacity(0.6), lineWidth: 1))
                  .shadow(color: Color.black.opacity(0.14), radius: 4, y: 2)
              }
              .accessibilityLabel("Fit plot")
            }
          }
        }
        .padding(12)

        if book.canUndo || book.canRedo || drawing {
          HStack(spacing: 0) {
            Button("Undo", systemImage: "arrow.uturn.backward") { book.step(back: true) }
              .disabled(!book.canUndo)
              .frame(width: 44, height: 44)
            Button("Redo", systemImage: "arrow.uturn.forward") { book.step(back: false) }
              .disabled(!book.canRedo)
              .frame(width: 44, height: 44)
          }
          .labelStyle(.iconOnly)
          .foregroundStyle(MSBrand.onMapPlate)
          .background(MSBrand.mapPlate, in: Capsule())
          .overlay(Capsule().stroke(MSBrand.divider.opacity(0.6), lineWidth: 1))
          .shadow(color: Color.black.opacity(0.14), radius: 4, y: 2)
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
          .padding(.trailing, 12)
          .padding(.bottom, layer == .grid ? 12 : 36)
        }
      }
    }
    .onAppear { fit() }
    .onChange(of: book.focus) { fit() }
    .onChange(of: layer) { fit() }
    .onChange(of: gps.fix != nil) { if let p = gps.fix?.point, points.isEmpty { move(p, 0.001) } }
  }
}
