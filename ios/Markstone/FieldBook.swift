import SwiftUI
import UniformTypeIdentifiers

private actor Disk {
  private func path() throws -> URL {
    let root = try FileManager.default.url(
      for: .applicationSupportDirectory, in: .userDomainMask,
      appropriateFor: nil, create: true)
    var dir = root.appendingPathComponent("Land", isDirectory: true)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    var options = URLResourceValues()
    options.isExcludedFromBackup = true
    try dir.setResourceValues(options)
    return dir.appendingPathComponent("field-v1.json")
  }
  func load() throws -> Archive { try Archive.read(from: path()) }
  func store(_ value: Archive) throws { try value.write(to: path()) }
  func preview(_ url: URL) throws -> Plot {
    let access = url.startAccessingSecurityScopedResource()
    defer { if access { url.stopAccessingSecurityScopedResource() } }
    let handle = try FileHandle(forReadingFrom: url)
    defer { try? handle.close() }
    var data = Data()
    while data.count <= 1_048_576, let chunk = try handle.read(upToCount: 8192), !chunk.isEmpty {
      data.append(chunk)
    }
    return try GeoJSON.read(data)
  }
}

struct PlotDocument: FileDocument {
  static let kind = UTType(filenameExtension: "geojson") ?? .json
  static var readableContentTypes: [UTType] { [kind, .json] }
  let data: Data
  init(_ plot: Plot) throws { data = try GeoJSON.write(plot) }
  init(configuration: ReadConfiguration) throws {
    guard let bytes = configuration.file.regularFileContents else {
      throw CocoaError(.fileReadUnknown)
    }
    data = bytes
  }
  func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
    FileWrapper(regularFileWithContents: data)
  }
}

@MainActor
final class FieldBook: ObservableObject {
  @Published private(set) var archive = Archive.empty
  @Published private(set) var loaded = false
  @Published private(set) var busy = false
  @Published private(set) var metrics: Metrics?
  @Published private(set) var issue = "Add three corners"
  @Published var notice: String?
  @Published var preview: Plot?
  @Published var focus = 0
  @Published var page = 0
  private let disk = Disk()
  private var undo: [Plot] = [], redo: [Plot] = []
  var plot: Plot { archive.draft }
  var canUndo: Bool { !undo.isEmpty && !busy }
  var canRedo: Bool { !redo.isEmpty && !busy }

  private func display(_ value: Archive) {
    archive = value
    do {
      metrics = try Survey.measure(value.draft)
      issue = ""
    } catch {
      metrics = nil
      issue = error.localizedDescription
    }
  }

  func load() async {
    guard !loaded, !busy else { return }
    busy = true
    defer { busy = false }
    do {
      display(try await disk.load())
      loaded = true
    } catch {
      notice =
        "Could not open the archive. Unlock the device and retry. Existing files have been preserved."
    }
  }

  private enum Change { case edit, open, undo, redo, save }
  private func commit(_ next: Archive, _ change: Change, fit: Bool = false) {
    guard loaded, !busy else { return }
    busy = true
    Task {
      defer { busy = false }
      do {
        try await disk.store(next)
        switch change {
        case .edit:
          undo = Array((undo + [plot]).suffix(60))
          redo.removeAll()
        case .open:
          undo.removeAll()
          redo.removeAll()
          page = 0
          preview = nil
        case .undo:
          undo.removeLast()
          redo.append(plot)
        case .redo:
          redo.removeLast()
          undo.append(plot)
        case .save: notice = "Saved on this device"
        }
        display(next)
        if fit { focus += 1 }
      } catch {
        notice =
          "Could not save changes. The previous draft is intact. Check available storage and retry."
      }
    }
  }

  func edit(_ p: Plot, fit: Bool = false) {
    var next = archive
    next.draft = p
    commit(next, .edit, fit: fit)
  }
  func open(_ p: Plot) {
    var next = archive
    next.draft = p
    commit(next, .open, fit: true)
  }
  func step(back: Bool) {
    guard let previous = back ? undo.last : redo.last else { return }
    var next = archive
    next.draft = previous
    commit(next, back ? .undo : .redo, fit: true)
  }
  func mark(_ v: Vertex) {
    var p = plot
    guard v.point.valid, p.corners < 1000 else {
      notice = "Use latitude within ±85° and up to 1,000 corners."
      return
    }
    let i = p.rings.count - 1
    guard !p.rings[i].points.contains(where: { $0.leg(to: v.point).metres < 0.05 }) else {
      notice = "This corner is already present. The ring closes automatically."
      return
    }
    p.rings[i].vertices.append(v)
    edit(p, fit: v.method != .map)
  }
  func save(_ name: String) {
    var next = archive
    do {
      try next.save(as: name)
      commit(next, .save)
    } catch { notice = error.localizedDescription }
  }
  func inspect(_ url: URL) async {
    do { preview = try await disk.preview(url) } catch {
      notice = "Import failed. " + error.localizedDescription
    }
  }
}
