import SwiftUI
import UniformTypeIdentifiers

struct Portfolio: View {
  @ObservedObject var book: FieldBook
  let unit: UnitArea
  @Binding var startNew: Bool
  @Environment(\.colorScheme) private var scheme
  @State private var query = ""
  @State private var picking = false

  var body: some View {
    NavigationStack {
      List {
        Section {
          HStack {
            MarkstoneLogo(
              layout: .compact,
              treatment: scheme == .dark ? .reverse : .colour,
              height: 24,
              accessibilityLabelText: "Markstone"
            )
            Spacer()
            Text("Offline storage")
              .font(BrandFont.mono(11, relativeTo: .caption2))
              .foregroundStyle(MSBrand.secondary)
          }
          .listRowBackground(MSBrand.surface)
        }
        Section {
          Button {
            startNew = true
          } label: {
            Label("New plot", systemImage: "plus.circle.fill")
              .font(BrandFont.bodyBold(15, relativeTo: .body))
          }
          Button {
            picking = true
          } label: {
            Label("Import GeoJSON", systemImage: "square.and.arrow.down")
              .font(BrandFont.body(15, relativeTo: .body))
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
            .font(BrandFont.body(14, relativeTo: .subheadline))
            .foregroundStyle(MSBrand.secondary)
          }
          ForEach(results) { p in
            Button {
              book.preview = p
            } label: {
              HStack {
                Image(systemName: "map.fill")
                  .foregroundStyle(MSBrand.warning)
                  .padding(12)
                  .background(MSBrand.selected, in: RoundedRectangle(cornerRadius: 12))
                VStack(alignment: .leading, spacing: 2) {
                  Text(p.name)
                    .font(BrandFont.bodyBold(15, relativeTo: .headline))
                    .foregroundStyle(MSBrand.text)
                  Text("\(p.corners) corners · \(p.parts.count) parts")
                    .font(BrandFont.body(12.5, relativeTo: .caption))
                    .foregroundStyle(MSBrand.secondary)
                }
                Spacer()
                if let m = try? Survey.measure(p) {
                  Text(m.area(unit))
                    .font(BrandFont.mono(13.5, relativeTo: .subheadline))
                    .foregroundStyle(MSBrand.link)
                }
              }
            }
          }
        }
      }
      .navigationTitle("Plots")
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
      Text("ESTIMATED NET AREA")
        .font(BrandFont.bodyBold(11, relativeTo: .caption))
        .foregroundStyle(MSBrand.secondary)
        .tracking(1)
      if let m = book.metrics {
        Text(m.area(unit))
          .font(BrandFont.mono(28, relativeTo: .largeTitle))
          .foregroundStyle(MSBrand.text)
          .minimumScaleFactor(0.65)
          .padding(12)
          .frame(maxWidth: .infinity, alignment: .leading)
          .background(MSBrand.subtle, in: RoundedRectangle(cornerRadius: 10))
        LabeledContent("Outside perimeter", value: "\(m.outer.shown()) m")
          .font(BrandFont.mono(14, relativeTo: .subheadline))
        Divider().overlay(MSBrand.divider)
        LabeledContent("All edges", value: "\(m.all.shown()) m")
          .font(BrandFont.mono(13.5, relativeTo: .footnote))
        LabeledContent("Gross", value: "\(m.gross.shown()) m²")
          .font(BrandFont.mono(13.5, relativeTo: .footnote))
        LabeledContent("Excluded", value: "\(m.excluded.shown()) m²")
          .font(BrandFont.mono(13.5, relativeTo: .footnote))
      } else {
        Text(book.issue)
          .font(BrandFont.bodyBold(15, relativeTo: .headline))
          .foregroundStyle(MSBrand.error)
      }
      Text(
        "\(book.plot.parts.count) parts   /   \(book.plot.corners) corners   /   \(book.plot.rings.filter(\.hole).count) exclusions"
      )
      .font(BrandFont.body(12.5, relativeTo: .caption))
      .foregroundStyle(MSBrand.secondary)
    }
    .foregroundStyle(MSBrand.text)
    .padding(18)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(MSBrand.surface, in: RoundedRectangle(cornerRadius: 16))
    .overlay(RoundedRectangle(cornerRadius: 16).stroke(MSBrand.divider, lineWidth: 1))
  }

  private func row(_ k: Int, _ i: Int) -> some View {
    let ring = book.plot.rings[k]
    let v = ring.vertices[i]
    let n = ring.vertices.count
    let number = book.plot.rings.prefix(k).reduce(i + 1) { $0 + $1.vertices.count }
    return HStack(spacing: 12) {
      Text(String(format: "P%02d", number))
        .font(BrandFont.mono(11, relativeTo: .caption))
        .foregroundStyle(MSBrand.text)
        .frame(minWidth: 36, minHeight: 32)
        .background(MSBrand.selected, in: Capsule())
      VStack(alignment: .leading, spacing: 4) {
        Text("\(v.point.lat.shown(6)),  \(v.point.lon.shown(6))")
          .font(BrandFont.mono(13.5, relativeTo: .subheadline))
          .foregroundStyle(MSBrand.text)
        if let last = v.samples.last {
          Text("GPS · \(v.samples.count) fixes · last ±\(last.radius.shown(1)) m")
            .font(BrandFont.body(12, relativeTo: .caption))
            .foregroundStyle(MSBrand.secondary)
        } else {
          Text(v.method.rawValue)
            .font(BrandFont.body(12, relativeTo: .caption))
            .foregroundStyle(MSBrand.secondary)
        }
        if n >= 3 || i < n - 1 {
          let leg = v.point.leg(to: ring.vertices[(i + 1) % n].point)
          Text("\(leg.metres.shown()) m   ·   \(leg.bearing.shown(1))° to next")
            .font(BrandFont.mono(12, relativeTo: .caption))
            .foregroundStyle(MSBrand.secondary)
        }
      }
      Spacer()
      Button("Remove corner \(number)", systemImage: "minus.circle", role: .destructive) {
        var p = book.plot
        p.rings[k].vertices.remove(at: i)
        book.edit(p)
      }
      .labelStyle(.iconOnly)
      .frame(width: 44, height: 44)
      .buttonStyle(.borderless)
    }
    .padding(.vertical, 4)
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
        Section("Guided subdivision (L01–L08)") {
          NavigationLink("Divide land & plan roads") {
            GuidedSubdivisionView(parcelName: book.plot.name.isEmpty ? "Current holding" : book.plot.name)
          }
        }
        Section {
          Text(
            "Indicative measurements. Verify legal boundaries independently. Export includes exact coordinates."
          )
          .font(BrandFont.body(12.5, relativeTo: .footnote))
          .foregroundStyle(MSBrand.secondary)
          Button("Export GeoJSON") {
            do {
              document = try PlotDocument(book.plot)
              exporting = true
            } catch { book.notice = error.localizedDescription }
          }
          .buttonStyle(MarkstoneActionStyle())
          .disabled(book.metrics == nil)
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
  @Binding var appearanceRaw: String
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    NavigationStack {
      Form {
        Section("Appearance") {
          Picker("Theme", selection: $appearanceRaw) {
            ForEach(AppearanceOption.allCases) { option in
              Text(option.rawValue).tag(option.rawValue)
            }
          }
          .pickerStyle(.segmented)
        }
        Section("Maximum GPS radius") {
          Picker("Radius", selection: $limit) {
            ForEach([3.0, 5.0, 10.0], id: \.self) { Text("\(Int($0)) m").tag($0) }
          }
          .pickerStyle(.segmented)
          Text(
            "Hold still for six consistent readings over at least five seconds. The device radius is an estimate. A stable position can still be biased."
          )
          .font(BrandFont.body(12.5, relativeTo: .footnote))
          .foregroundStyle(MSBrand.secondary)
        }
        Section("Measurements") {
          Picker("Area unit", selection: $unit) {
            ForEach(UnitArea.allCases, id: \.self) { Text($0.rawValue).tag($0) }
          }
          Text("A decimal is one hundredth of an acre. Distances use metres.")
            .font(BrandFont.body(12.5, relativeTo: .footnote))
            .foregroundStyle(MSBrand.secondary)
        }
        Section("Surveying & Land Planning") {
          NavigationLink("Country, Control & Zoning Settings") {
            SurveyingPlanningSettingsView()
          }
          NavigationLink("Divide land & road access planner") {
            GuidedSubdivisionView(parcelName: "Local planning scenario")
          }
        }
        Section("Privacy and storage") {
          Text(
            "Plots and drafts stay on this device and are excluded from cloud backup. Deleting the app removes them. Export boundaries to keep a separate copy."
          )
          Text(
            "Field grid works offline. Online maps share the visible region with Apple Maps. Imagery can be displaced."
          )
        }
        Section("About Markstone") {
          VStack(alignment: .leading, spacing: 10) {
            MarkstoneLogo(
              layout: .primary,
              treatment: scheme == .dark ? .reverse : .colour,
              height: 44,
              accessibilityLabelText: "Markstone"
            )
            Text("Land mapping & measurement · Vitalworks Limited")
              .font(BrandFont.body(13, relativeTo: .footnote))
              .foregroundStyle(MSBrand.secondary)
            Text("Fonts: Manrope, Inter, DM Mono (SIL Open Font License 1.1, bundled offline).")
              .font(BrandFont.body(12, relativeTo: .caption))
              .foregroundStyle(MSBrand.secondary)
          }
          .padding(.vertical, 6)
        }
      }
      .navigationTitle("Settings")
    }
  }
}

struct SurveyingPlanningSettingsView: View {
  private let profile = CountryPlanningProfile.ugandaDraft
  @State private var selectedUseCode = "LU01"
  @State private var selectedRoadCode = "RC04"

  var body: some View {
    List {
      Section("Country & Jurisdiction") {
        LabeledContent("Profile", value: "\(profile.label) (\(profile.profileId))")
        LabeledContent("Version & Status", value: "v\(profile.version) · \(profile.status.rawValue)")
        Text("Unverified statutory values remain unknown. Activating an internal profile never constitutes governmental approval.")
          .font(BrandFont.body(12.5, relativeTo: .footnote))
          .foregroundStyle(MSBrand.secondary)
      }
      Section("Survey Control Register (\(PlanningCatalogue.controlDescriptors.count) types)") {
        Text("Retains Primary Markstone as a searchable legacy alias. Synthetic stations and non-visitable CORS antennas are excluded from verified ground ties.")
          .font(BrandFont.body(12.5, relativeTo: .footnote))
          .foregroundStyle(MSBrand.secondary)
        ForEach(PlanningCatalogue.controlDescriptors, id: \.code) { item in
          LabeledContent(item.code, value: item.label)
        }
      }
      Section("Land Use & Zoning (\(PlanningCatalogue.landUseCategories.count) categories)") {
        Picker("Intended land use", selection: $selectedUseCode) {
          ForEach(PlanningCatalogue.landUseCategories, id: \.code) { item in
            Text("\(item.code) · \(item.label)").tag(item.code)
          }
        }
      }
      Section("Roads & Access (\(PlanningCatalogue.roadClasses.count) classes)") {
        Picker("Road class", selection: $selectedRoadCode) {
          ForEach(PlanningCatalogue.roadClasses, id: \.code) { item in
            Text("\(item.code) · \(item.label)").tag(item.code)
          }
        }
      }
    }
    .navigationTitle("Surveying & Planning")
  }
}

struct GuidedSubdivisionView: View {
  let parcelName: String
  @State private var commercialMode = false
  @State private var disconnectRearLane = false

  private var plan: SubdivisionPlanOutcome {
    if commercialMode {
      return ConnectedSubdivisionPlanner.planCommercialRearServiceLane(
        extentW: 80, extentH: 40, lotW: 15, serviceLaneW: 6, minFrontageM: 10,
        disconnectRearLane: disconnectRearLane
      )
    }
    return ConnectedSubdivisionPlanner.planMultiSpine(
      extentW: 140, extentH: 150, lotW: 15, lotD: 31, roadW: 8, minFrontageM: 12
    )
  }

  var body: some View {
    List {
      Section("L01–L03 · Holding & Access") {
        LabeledContent("Holding", value: parcelName)
        LabeledContent("Pinned profile", value: "Uganda (UG-draft-01 v1 · draft)")
        Toggle("Commercial + Rear Service Lane (RC07)", isOn: $commercialMode)
        if commercialMode {
          Toggle("Simulate disconnected rear lane", isOn: $disconnectRearLane)
        }
      }
      Section("L04–L08 · Connected Network & Area Balance") {
        LabeledContent("Layout", value: plan.label)
        LabeledContent("Proposed plots", value: "\(plan.lots.count)")
        LabeledContent("Connected in model", value: "\(plan.connectedCount) / \(plan.lots.count)")
        LabeledContent("Road reserve", value: String(format: "%.1f m²", plan.roadReserveAreaM2))
        LabeledContent("Area reconciled", value: plan.reconciled ? "PASS" : "FAIL")
        LabeledContent("Batch commit", value: plan.eligibleForBatchCommit ? "Eligible" : "Blocked")
        Text("Indicative simulation only. Connected geometry does not establish legal road access or statutory approval.")
          .font(BrandFont.body(12.5, relativeTo: .footnote))
          .foregroundStyle(MSBrand.secondary)
      }
    }
    .navigationTitle("Divide Land")
  }
}
