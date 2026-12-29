import SwiftUI
import UniformTypeIdentifiers

struct Portfolio: View {
  @ObservedObject var book: FieldBook
  let unit: UnitArea
  @Binding var startNew: Bool
  @State private var query = ""
  @State private var picking = false

  var body: some View {
    NavigationStack {
      List {
        Section {
          Button {
            startNew = true
          } label: {
            Label("New plot", systemImage: "plus.circle.fill")
          }
          Button {
            picking = true
          } label: {
            Label("Import GeoJSON", systemImage: "square.and.arrow.down")
          }
        }
        Section("Saved on this device") {
          let results = book.archive.saved.filter {
            query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)
          }
          if results.isEmpty {
            Text(
              query.isEmpty
                ? "Save a boundary with at least three corners to see it here."
                : "No matching plots."
            )
            .foregroundStyle(.secondary)
          }
          ForEach(results) { p in
            Button {
              book.preview = p
            } label: {
              HStack {
                Image(systemName: "map.fill").padding(12).background(
                  Color.mint.opacity(0.14), in: RoundedRectangle(cornerRadius: 14))
                VStack(alignment: .leading) {
                  Text(p.name).font(.headline).foregroundStyle(.primary)
                  Text("\(p.corners) corners · \(p.parts.count) parts").font(.caption)
                    .foregroundStyle(.secondary)
                }
                Spacer()
                if let m = try? Survey.measure(p) { Text(m.area(unit)).font(.subheadline.bold()) }
              }
            }
          }
        }
      }
      .navigationTitle("My plots")
      .searchable(text: $query, prompt: "Search by name")
      .fileImporter(isPresented: $picking, allowedContentTypes: [PlotDocument.kind, .json, .data]) {
        result in
        switch result {
        case .success(let url): Task { await book.inspect(url) }
        case .failure(let error): book.notice = error.localizedDescription
        }
      }
      .alert(
        "Open as draft?",
        isPresented: Binding(get: { book.preview != nil }, set: { if !$0 { book.preview = nil } }),
        presenting: book.preview
      ) { p in
        Button("Open plot") { book.open(p) }
        Button("Cancel", role: .cancel) {}
      } message: { p in
        let area = (try? Survey.measure(p).area(unit)) ?? "Check boundary"
        Text(
          "\(p.name) · \(p.corners) corners · \(area)\nThis replaces unsaved edits. Imported corners carry no verified GPS observations."
        )
      }
    }
  }
}

struct Review: View {
  @ObservedObject var book: FieldBook
  let unit: UnitArea
  @State private var exporting = false
  @State private var document: PlotDocument?
  private var summary: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("NET AREA").font(.caption.bold()).tracking(1)
      if let m = book.metrics {
        Text(m.area(unit)).font(.largeTitle.bold()).monospacedDigit().minimumScaleFactor(0.65)
        LabeledContent("Outside perimeter", value: "\(m.outer.shown()) m")
        Divider().overlay(Color.white.opacity(0.5))
        LabeledContent("All edges", value: "\(m.all.shown()) m")
        LabeledContent("Gross", value: "\(m.gross.shown()) m²")
        LabeledContent("Excluded", value: "\(m.excluded.shown()) m²")
      } else {
        Text(book.issue).font(.headline)
      }
      Text(
        "\(book.plot.parts.count) parts   /   \(book.plot.corners) corners   /   \(book.plot.rings.filter(\.hole).count) exclusions"
      )
      .font(.caption.weight(.medium))
    }.foregroundStyle(.white).environment(\.colorScheme, .dark).padding(20).frame(
      maxWidth: .infinity, alignment: .leading
    )
    .background(Color.pine, in: RoundedRectangle(cornerRadius: 22))
  }

  private func row(_ k: Int, _ i: Int) -> some View {
    let ring = book.plot.rings[k]
    let v = ring.vertices[i]
    let n = ring.vertices.count
    let number = book.plot.rings.prefix(k).reduce(i + 1) { $0 + $1.vertices.count }
    return HStack(spacing: 12) {
      Text(String(number)).font(.caption.bold()).frame(minWidth: 32, minHeight: 32)
        .background(Color.mint.opacity(0.2), in: Capsule())
      VStack(alignment: .leading, spacing: 5) {
        Text("\(v.point.lat.shown(6)),  \(v.point.lon.shown(6))").font(
          .subheadline.bold().monospacedDigit())
        if let last = v.samples.last {
          Text("GPS · \(v.samples.count) fixes · last ±\(last.radius.shown(1)) m").font(.caption)
        } else {
          Text(v.method.rawValue).font(.caption)
        }
        if n >= 3 || i < n - 1 {
          let leg = v.point.leg(to: ring.vertices[(i + 1) % n].point)
          Text("\(leg.metres.shown()) m   ·   \(leg.bearing.shown(1))° to next").font(.caption)
            .foregroundStyle(.secondary)
        }
      }
      Spacer()
      Button("Remove corner \(number)", systemImage: "minus.circle", role: .destructive) {
        var p = book.plot
        p.rings[k].vertices.remove(at: i)
        book.edit(p)
      }.labelStyle(.iconOnly).frame(width: 44, height: 44).buttonStyle(.borderless)
    }.padding(.vertical, 4)
  }

  var body: some View {
    NavigationStack {
      List {
        summary.listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
        ForEach(book.plot.rings.indices, id: \.self) { k in
          let r = book.plot.rings[k]
          let part = book.plot.rings.prefix(k + 1).filter { !$0.hole }.count
          Section("Part \(part) · \(r.hole ? "Exclusion" : "Outside boundary") · WGS84") {
            ForEach(r.vertices.indices, id: \.self) { i in row(k, i) }
          }
        }
        Button("Undo last edit") { book.step(back: true) }.disabled(!book.canUndo)
        Section {
          Text(
            "Indicative measurements. Verify legal boundaries independently. Export includes exact coordinates."
          ).font(.footnote)
          Button("Export GeoJSON") {
            do {
              document = try PlotDocument(book.plot)
              exporting = true
            } catch { book.notice = error.localizedDescription }
          }.buttonStyle(ActionStyle()).disabled(book.metrics == nil)
        }
      }
      .navigationTitle(book.plot.name.isEmpty ? "Review" : book.plot.name)
      .fileExporter(
        isPresented: $exporting, document: document, contentType: PlotDocument.kind,
        defaultFilename: "Markstone.geojson"
      ) { result in
        if case .failure(let error) = result { book.notice = error.localizedDescription }
      }
    }
  }
}

struct Preferences: View {
  @Binding var unit: UnitArea
  @Binding var limit: Double
  var body: some View {
    NavigationStack {
      Form {
        Section("Maximum GPS radius") {
          Picker("Radius", selection: $limit) {
            ForEach([3.0, 5.0, 10.0], id: \.self) { Text("\(Int($0)) m").tag($0) }
          }.pickerStyle(.segmented)
          Text(
            "Hold still for six consistent readings over at least five seconds. The device radius is an estimate. A stable position can still be biased."
          ).font(.footnote)
        }
        Section("Measurements") {
          Picker("Area unit", selection: $unit) {
            ForEach(UnitArea.allCases, id: \.self) { Text($0.rawValue).tag($0) }
          }
          Text("A decimal is one hundredth of an acre. Distances use metres.").font(.footnote)
        }
        Section("Privacy and storage") {
          Text(
            "Plots and drafts stay on this device and are excluded from cloud backup. Deleting the app removes them. Export boundaries to keep a separate copy."
          )
          Text(
            "Field grid works offline. Online maps share the visible region with Apple Maps. Imagery can be displaced."
          )
        }
        Section("Markstone App") { Text("Land mapping & measurement\nVitalworks Limited") }
      }.navigationTitle("Settings")
    }
  }
}
