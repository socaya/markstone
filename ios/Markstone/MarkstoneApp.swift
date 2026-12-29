import SwiftUI

extension Color {
  static let pine = Color(red: 0, green: 0.36, blue: 0.28)
}
extension Double {
  func shown(_ places: Int = 2) -> String { formatted(.number.precision(.fractionLength(places))) }
}
extension Metrics {
  func area(_ unit: UnitArea) -> String {
    let n = net / unit.divisor
    return (n < 0.0001 ? "<0.0001" : n.shown(n < 1 ? 4 : 2)) + " " + unit.rawValue
  }
}

struct ActionStyle: ButtonStyle {
  @Environment(\.isEnabled) private var enabled
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.headline).frame(maxWidth: .infinity, minHeight: 52)
      .foregroundStyle(.white).background(Color.pine, in: RoundedRectangle(cornerRadius: 16))
      .opacity(enabled ? (configuration.isPressed ? 0.72 : 1) : 0.45)
  }
}

@main
struct MarkstoneApp: App {
  var body: some Scene { WindowGroup { Workspace() } }
}

private enum Editor: String, Identifiable {
  case save = "Save plot"
  case enter = "Enter coordinates"
  case tools = "Boundary tools"
  var id: String { rawValue }
}

private struct Workspace: View {
  @StateObject private var book = FieldBook()
  @StateObject private var gps = Receiver()
  @Environment(\.scenePhase) private var phase
  @Environment(\.colorScheme) private var scheme
  @Environment(\.verticalSizeClass) private var vertical
  @AppStorage("unit") private var unit = UnitArea.metres
  @AppStorage("radius") private var limit = 5.0
  @State private var mode = Method.gps
  @State private var editor: Editor?
  @State private var startNew = false
  @State private var name = ""
  @State private var lat = ""
  @State private var lon = ""

  private var entry: Coordinate? {
    guard let a = Double(lat.trimmingCharacters(in: .whitespaces)),
      let b = Double(lon.trimmingCharacters(in: .whitespaces))
    else { return nil }
    let value = Coordinate(lat: a, lon: b)
    return value.valid ? value : nil
  }

  var body: some View {
    Group {
      if book.loaded {
        TabView(selection: $book.page) {
          field.tabItem { Label("Field", systemImage: "location.north.circle") }.tag(0)
          Portfolio(book: book, unit: unit, startNew: $startNew)
            .tabItem { Label("Plots", systemImage: "folder") }.tag(1)
          Review(book: book, unit: unit)
            .tabItem { Label("Review", systemImage: "ruler") }.tag(2)
          Preferences(unit: $unit, limit: $limit)
            .tabItem { Label("Settings", systemImage: "slider.horizontal.3") }.tag(3)
        }
        .disabled(book.busy)
      } else if book.busy {
        ProgressView("Opening field book")
      } else {
        Button("Retry opening plots") { Task { await book.load() } }
      }
    }
    .task { await book.load() }
    .tint(scheme == .dark ? Color.mint : .pine)
    .onChange(of: phase) { if phase != .active { gps.stop() } }
    .onChange(of: book.page) { gps.stop() }
    .onChange(of: mode) { gps.stop() }
    .onChange(of: editor) { gps.stop() }
    .confirmationDialog(
      "Replace the current draft?", isPresented: $startNew, titleVisibility: .visible
    ) {
      Button("Start a new plot", role: .destructive) {
        gps.stop()
        book.open(Plot())
      }
    } message: {
      Text("Unsaved edits will be discarded. Saved plots will stay on this device.")
    }
    .alert(
      "Markstone",
      isPresented: Binding(get: { book.notice != nil }, set: { if !$0 { book.notice = nil } })
    ) {
      Button("OK") { book.notice = nil }
    } message: {
      Text(book.notice ?? "")
    }
    .sheet(item: $editor) { selected in
      NavigationStack {
        Form { editorContent(selected) }
          .navigationTitle(selected.rawValue).navigationBarTitleDisplayMode(.inline)
          .toolbar { Button("Close") { editor = nil } }
      }
      .presentationDetents([.medium, .large])
    }
  }

  private var field: some View {
    VStack(spacing: 8) {
      HStack {
        Image("Mark").resizable().frame(width: 34, height: 34).clipShape(
          RoundedRectangle(cornerRadius: 9))
        Text("Markstone").font(.title3.bold())
        Spacer()
        Button("New plot", systemImage: "square.and.pencil") { startNew = true }.labelStyle(
          .iconOnly
        ).frame(width: 44, height: 44)
        Button("Save") {
          name = book.plot.name
          editor = .save
        }
        .font(.headline).buttonStyle(.bordered).buttonBorderShape(.capsule).disabled(
          book.metrics == nil)
      }.padding(.horizontal, 4)
      let layout = vertical == .compact ? AnyLayout(HStackLayout()) : AnyLayout(VStackLayout())
      layout {
        FieldMap(book: book, gps: gps, drawing: mode == .map)
        ScrollView { controls.padding(.horizontal, 4).padding(.vertical, 6) }
          .frame(maxHeight: vertical == .compact ? .infinity : 245)
      }
    }
    .padding(.horizontal, 12).padding(.bottom, 4)
    .background(scheme == .dark ? Color.black : Color(red: 0.96, green: 0.975, blue: 0.95))
  }
  private var controls: some View {
    VStack(alignment: .leading, spacing: 9) {
      HStack {
        Text(book.plot.name.isEmpty ? "New plot" : book.plot.name).font(.title2.bold()).lineLimit(1)
        Spacer()
        Text("\(book.plot.corners) corners").font(.subheadline)
        Button("Boundary tools", systemImage: "ellipsis.circle") { editor = .tools }
          .labelStyle(.iconOnly).frame(width: 44, height: 44)
      }
      let role = book.plot.rings.last?.hole == true ? "Exclusion" : "Outer"
      Text(
        "Part \(book.plot.parts.count) · \(role)   /   \(book.metrics?.area(unit) ?? book.issue)"
      )
      .font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
      Picker("Capture method", selection: $mode) {
        Text("GPS").tag(Method.gps)
        Text("Draw").tag(Method.map)
        Text("Enter").tag(Method.manual)
      }.pickerStyle(.segmented)
      switch mode {
      case .gps:
        HStack {
          Text(gps.status.isEmpty ? "Stand still at the marker" : gps.status).font(
            .subheadline.weight(.medium))
          if let fix = gps.fix {
            Text("±\(fix.radius.shown(1)) m").font(.caption.monospacedDigit())
          }
          Spacer()
          if gps.active { Button("Stop") { gps.stop() } }
        }
        Button(gps.active ? "Mark corner \(book.plot.corners+1)" : "Start GPS capture") {
          if gps.active { if let p = gps.take() { book.mark(p) } } else { gps.start(limit: limit) }
        }.buttonStyle(ActionStyle()).disabled(gps.active && !gps.ready)
      case .map:
        Text("Tap to place corners. The last edge closes automatically.").font(.footnote)
        Button("Review corners") { book.page = 2 }.buttonStyle(ActionStyle())
      case .manual, .imported:
        Text("WGS84 · decimal degrees").font(.subheadline)
        Button("Enter corner \(book.plot.corners+1)") {
          lat = ""
          lon = ""
          editor = .enter
        }.buttonStyle(ActionStyle())
      }
    }
  }

  @ViewBuilder private func editorContent(_ selected: Editor) -> some View {
    switch selected {
    case .save:
      let exists = book.archive.saved.contains { $0.id == book.plot.id }
      TextField("Plot name", text: $name)
      if exists { Text("This updates the named plot on this device.") }
      Button(exists ? "Update plot" : "Save on device") {
        book.save(name)
        editor = nil
      }
      .disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || name.count > 100)
    case .enter:
      Text("WGS84 decimal degrees. Use a minus sign for south or west.")
      TextField("Latitude (±85°)", text: $lat).keyboardType(.numbersAndPunctuation)
      TextField("Longitude (±180°)", text: $lon).keyboardType(.numbersAndPunctuation)
      Button("Add corner") {
        if let point = entry {
          editor = nil
          book.mark(Vertex(point: point, method: .manual))
        }
      }.disabled(entry == nil)
    case .tools:
      Text("Complete the current boundary first. Exclusions belong inside the most recent part.")
      Button("Add separate part") { addRing(false) }.disabled(book.metrics == nil)
      Button("Exclude an area") { addRing(true) }.disabled(book.metrics == nil)
      if book.plot.rings.count > 1 {
        Button("Remove last ring", role: .destructive) {
          var plot = book.plot
          plot.rings.removeLast()
          book.edit(plot)
          editor = nil
        }
      }
    }
  }
  private func addRing(_ hole: Bool) {
    var plot = book.plot
    plot.rings.append(Ring(hole: hole))
    book.edit(plot)
    editor = nil
  }
}
