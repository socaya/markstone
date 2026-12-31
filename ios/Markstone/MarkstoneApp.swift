import SwiftUI

extension Double {
  func shown(_ places: Int = 2) -> String { formatted(.number.precision(.fractionLength(places))) }
}
extension Metrics {
  func area(_ unit: UnitArea) -> String {
    let n = net / unit.divisor
    return (n < 0.0001 ? "<0.0001" : n.shown(n < 1 ? 4 : 2)) + " " + unit.rawValue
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

private enum SheetDetent {
  case collapsed, summary, expanded
}

private struct Workspace: View {
  @StateObject private var book = FieldBook()
  @StateObject private var gps = Receiver()
  @Environment(\.scenePhase) private var phase
  @Environment(\.colorScheme) private var scheme
  @Environment(\.horizontalSizeClass) private var horizontal
  @Environment(\.verticalSizeClass) private var vertical
  @Environment(\.dynamicTypeSize) private var dynamicType
  @AppStorage("unit") private var unit = UnitArea.metres
  @AppStorage("radius") private var limit = 5.0
  @AppStorage("appearance") private var appearanceRaw = AppearanceOption.system.rawValue
  @State private var mode = Method.gps
  @State private var editor: Editor?
  @State private var startNew = false
  @State private var name = ""
  @State private var lat = ""
  @State private var lon = ""
  @State private var sheetDetent = SheetDetent.summary
  @State private var editingBoundary = false
  @State private var exporting = false
  @State private var exportDoc: PlotDocument?

  private var appearance: AppearanceOption {
    AppearanceOption(rawValue: appearanceRaw) ?? .system
  }

  private var entry: Coordinate? {
    guard let a = Double(lat.trimmingCharacters(in: .whitespaces)),
      let b = Double(lon.trimmingCharacters(in: .whitespaces))
    else { return nil }
    let value = Coordinate(lat: a, lon: b)
    return value.valid ? value : nil
  }

  private var plotShortCode: String {
    let prefix = String(book.plot.id.uuidString.prefix(4)).uppercased()
    return "MS-\(prefix) / Local WGS84"
  }

  private var isSavedUnmodified: Bool {
    book.archive.saved.contains(where: { $0.id == book.plot.id }) && !book.canUndo
  }

  var body: some View {
    Group {
      if book.loaded {
        // Preserve existing native destinations & exact numeric tags per v3.0 Section 0 / A13:
        // Field (0), Plots (1), Review (2), Settings (3)
        TabView(selection: $book.page) {
          field
            .tabItem { Label("Field", systemImage: "location.north.circle") }.tag(0)
          Portfolio(book: book, unit: unit, startNew: $startNew)
            .tabItem { Label("Plots", systemImage: "folder") }.tag(1)
          Review(book: book, unit: unit)
            .tabItem { Label("Review", systemImage: "ruler") }.tag(2)
          Preferences(unit: $unit, limit: $limit, appearanceRaw: $appearanceRaw)
            .tabItem { Label("Settings", systemImage: "slider.horizontal.3") }.tag(3)
        }
        .disabled(book.busy)
      } else if book.busy {
        ProgressView("Opening field book")
          .tint(MSBrand.action)
      } else {
        VStack(spacing: 16) {
          MarkstoneLogo(
            layout: .primary,
            treatment: scheme == .dark ? .reverse : .colour,
            height: 48,
            accessibilityLabelText: "Markstone"
          )
          Button("Retry opening plots") { Task { await book.load() } }
            .buttonStyle(MarkstoneActionStyle())
            .frame(maxWidth: 260)
        }
        .padding()
      }
    }
    .preferredColorScheme(appearance.preferredScheme)
    .task { await book.load() }
    .tint(MSBrand.warning)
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
    .fileExporter(
      isPresented: $exporting, document: exportDoc, contentType: PlotDocument.kind,
      defaultFilename: "\(book.plot.name.isEmpty ? "Markstone" : book.plot.name).geojson"
    ) { result in
      if case .failure(let error) = result { book.notice = error.localizedDescription }
    }
    .sheet(item: $editor) { selected in
      NavigationStack {
        Form { editorContent(selected) }
          .navigationTitle(selected.rawValue)
          .navigationBarTitleDisplayMode(.inline)
          .toolbar { Button("Close") { editor = nil } }
      }
      .presentationDetents([.medium, .large])
    }
  }

  private var field: some View {
    NavigationStack {
      let sideBySide = horizontal == .regular || vertical == .compact
      Group {
        if sideBySide {
          HStack(spacing: 0) {
            FieldMap(
              book: book,
              gps: gps,
              drawing: mode == .map || editingBoundary,
              onLocate: {
                if !gps.active { gps.start(limit: limit) }
              },
              onMeasure: { book.page = 2 }
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            Divider()
            ScrollView {
              parcelDetailsSheetContent
                .padding(18)
            }
            .frame(width: 340)
            .background(MSBrand.surface)
          }
        } else {
          VStack(spacing: 0) {
            FieldMap(
              book: book,
              gps: gps,
              drawing: mode == .map || editingBoundary,
              onLocate: {
                if !gps.active { gps.start(limit: limit) }
              },
              onMeasure: { book.page = 2 }
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            VStack(spacing: 0) {
              // Accessible grabber pill to cycle sheet detents
              Button {
                withAnimation(.easeInOut(duration: 0.2)) {
                  switch sheetDetent {
                  case .collapsed: sheetDetent = .summary
                  case .summary: sheetDetent = .expanded
                  case .expanded: sheetDetent = .collapsed
                  }
                }
              } label: {
                Capsule()
                  .fill(MSBrand.divider)
                  .frame(width: 40, height: 4)
                  .padding(.top, 10)
                  .padding(.bottom, 8)
                  .frame(maxWidth: .infinity)
              }
              .accessibilityLabel("Toggle parcel details sheet")

              ScrollView {
                parcelDetailsSheetContent
                  .padding(.horizontal, 18)
                  .padding(.bottom, 14)
              }
            }
            .frame(maxHeight: sheetDetent == .collapsed ? 86 : (sheetDetent == .summary ? 268 : 420))
            .background(
              MSBrand.surface,
              in: UnevenRoundedRectangle(topLeadingRadius: 20, topTrailingRadius: 20)
            )
            .shadow(color: Color.black.opacity(0.12), radius: 8, y: -2)
          }
        }
      }
      .background(MSBrand.canvas)
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .topBarLeading) {
          Button {
            book.page = 1
          } label: {
            HStack(spacing: 4) {
              Image(systemName: "chevron.left")
              Text("Plots")
            }
            .font(BrandFont.body(15, relativeTo: .body))
            .foregroundStyle(MSBrand.text)
          }
        }
        ToolbarItem(placement: .principal) {
          Text(book.plot.name.isEmpty ? "New plot" : book.plot.name)
            .font(BrandFont.heading(17, relativeTo: .headline))
            .foregroundStyle(MSBrand.text)
            .lineLimit(1)
        }
        ToolbarItemGroup(placement: .topBarTrailing) {
          Button("New plot", systemImage: "square.and.pencil") {
            startNew = true
          }
          .foregroundStyle(MSBrand.text)

          Button("Save") {
            name = book.plot.name
            editor = .save
          }
          .font(BrandFont.bodyBold(14, relativeTo: .subheadline))
          .foregroundStyle(book.metrics != nil ? MSBrand.link : MSBrand.onDisabled)
          .disabled(book.metrics == nil)

          Button {
            do {
              exportDoc = try PlotDocument(book.plot)
              exporting = true
            } catch {
              book.notice = error.localizedDescription
            }
          } label: {
            Image(systemName: "square.and.arrow.up")
              .foregroundStyle(book.metrics != nil ? MSBrand.text : MSBrand.onDisabled)
          }
          .disabled(book.metrics == nil)
          .accessibilityLabel("Share or export parcel")
        }
      }
    }
  }

  private var parcelDetailsSheetContent: some View {
    VStack(alignment: .leading, spacing: 12) {
      // Header + Draft status pill (Page 5)
      HStack(alignment: .top) {
        VStack(alignment: .leading, spacing: 2) {
          Text("Parcel details")
            .font(BrandFont.heading(20, relativeTo: .title3))
            .foregroundStyle(MSBrand.text)
          Text(plotShortCode)
            .font(BrandFont.mono(12.5, relativeTo: .caption))
            .foregroundStyle(MSBrand.secondary)
        }
        Spacer()
        Text(isSavedUnmodified ? "Saved" : "Draft")
          .font(BrandFont.bodyBold(12, relativeTo: .caption))
          .foregroundStyle(isSavedUnmodified ? MSBrand.success : MSBrand.warning)
          .padding(.horizontal, 12)
          .padding(.vertical, 5)
          .background(MSBrand.subtle, in: Capsule())
      }

      if sheetDetent != .collapsed || horizontal == .regular {
        Divider().overlay(MSBrand.divider)

        // Two aligned metrics (automatically stacked at accessibility type sizes)
        let areaValue = book.metrics?.area(unit) ?? "—"
        let perimValue = book.metrics.map { "\($0.outer.shown(2)) m" } ?? "—"
        if dynamicType.isAccessibilitySize {
          VStack(alignment: .leading, spacing: 8) {
            metricBlock(title: "Area", value: areaValue)
            metricBlock(title: "Perimeter", value: perimValue)
          }
        } else {
          HStack(alignment: .top, spacing: 20) {
            metricBlock(title: "Area", value: areaValue)
              .frame(maxWidth: .infinity, alignment: .leading)
            metricBlock(title: "Perimeter", value: perimValue)
              .frame(maxWidth: .infinity, alignment: .leading)
          }
        }

        Text(
          book.metrics != nil
            ? "\(book.plot.corners) corners · Field verification required"
            : "\(book.plot.corners) corners · \(book.issue)"
        )
        .font(BrandFont.body(13, relativeTo: .footnote))
        .foregroundStyle(book.metrics != nil ? MSBrand.secondary : MSBrand.error)

        // Primary rounded orange button + independent More button (Page 5 + v3.0 active-capture promotion)
        let capturingActive = gps.active || editingBoundary || book.plot.corners == 0
        HStack(spacing: 10) {
          if capturingActive {
            Button {
              switch mode {
              case .gps:
                if gps.active {
                  if let p = gps.take() { book.mark(p) }
                } else {
                  gps.start(limit: limit)
                }
              case .map:
                book.page = 2
              case .manual, .imported:
                lat = ""
                lon = ""
                editor = .enter
              }
            } label: {
              switch mode {
              case .gps:
                Label(
                  gps.active ? "Mark corner \(book.plot.corners + 1)" : "Start GPS capture",
                  systemImage: "location.fill"
                )
              case .map:
                Label("Tap map · Review corners", systemImage: "hand.tap")
              case .manual, .imported:
                Label("Enter corner \(book.plot.corners + 1)", systemImage: "keyboard")
              }
            }
            .buttonStyle(MarkstoneActionStyle(cornerRadius: 12))
            .disabled(mode == .gps && gps.active && !gps.ready)
          } else {
            Button {
              withAnimation {
                editingBoundary = true
                sheetDetent = .expanded
              }
            } label: {
              Label("Edit boundary", systemImage: "pencil")
            }
            .buttonStyle(MarkstoneActionStyle(cornerRadius: 12))
          }

          Button {
            editor = .tools
          } label: {
            Image(systemName: "ellipsis")
              .font(.system(size: 18, weight: .semibold))
              .foregroundStyle(MSBrand.text)
              .frame(width: 48, height: 48)
              .background(MSBrand.subtle, in: RoundedRectangle(cornerRadius: 12))
              .overlay(
                RoundedRectangle(cornerRadius: 12)
                  .stroke(MSBrand.divider, lineWidth: 1)
              )
          }
          .accessibilityLabel("More parcel actions")
        }

        if capturingActive || sheetDetent == .expanded {
          Divider().overlay(MSBrand.divider)

          Picker("Capture method", selection: $mode) {
            Text("GPS").tag(Method.gps)
            Text("Draw").tag(Method.map)
            Text("Enter").tag(Method.manual)
          }
          .pickerStyle(.segmented)

          switch mode {
          case .gps:
            HStack {
              Text(gps.status.isEmpty ? "Stand still at the marker" : gps.status)
                .font(BrandFont.body(13, relativeTo: .subheadline))
                .foregroundStyle(MSBrand.secondary)
              if let fix = gps.fix {
                Text("±\(fix.radius.shown(1)) m")
                  .font(BrandFont.mono(12, relativeTo: .caption))
                  .foregroundStyle(MSBrand.text)
              }
              Spacer()
              if gps.active { Button("Stop") { gps.stop() } }
            }
          case .map:
            Text("Tap map to place corners. The last edge closes automatically.")
              .font(BrandFont.body(12.5, relativeTo: .footnote))
              .foregroundStyle(MSBrand.secondary)
          case .manual, .imported:
            Text("WGS84 · decimal degrees")
              .font(BrandFont.mono(12.5, relativeTo: .footnote))
              .foregroundStyle(MSBrand.secondary)
          }

          if editingBoundary && book.plot.corners > 0 {
            Button("Done editing") {
              withAnimation { editingBoundary = false }
            }
            .buttonStyle(.bordered)
          }
        }
      }
    }
  }

  private func metricBlock(title: String, value: String) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Text(title)
        .font(BrandFont.body(12.5, relativeTo: .caption))
        .foregroundStyle(MSBrand.secondary)
      Text(value)
        .font(BrandFont.mono(19, relativeTo: .title3))
        .foregroundStyle(MSBrand.text)
        .minimumScaleFactor(0.75)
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
      Button("New plot") {
        editor = nil
        startNew = true
      }
      Button("Save plot") {
        name = book.plot.name
        editor = .save
      }.disabled(book.metrics == nil)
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
