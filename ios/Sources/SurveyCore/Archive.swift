import Foundation

struct Archive: Codable, Equatable {
  let version: Int
  var draft: Plot
  var saved: [Plot]
  static let empty = Archive(version: 1, draft: Plot(), saved: [])

  mutating func save(as name: String) throws {
    _ = try Survey.measure(draft)
    let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !clean.isEmpty else { throw FieldIssue("Enter a plot name") }
    draft.name = String(clean.prefix(100))
    saved.removeAll { $0.id == draft.id }
    saved.insert(draft, at: 0)
  }

  static func read(from url: URL) throws -> Archive {
    let bytes: Data
    do { bytes = try Data(contentsOf: url) } catch CocoaError.fileReadNoSuchFile { return .empty }
    let archive = try JSONDecoder().decode(Archive.self, from: bytes)
    guard archive.version == 1,
      ([archive.draft] + archive.saved).allSatisfy({ p in
        p.rings.first?.hole == false && p.rings.flatMap(\.points).allSatisfy(\.valid)
      })
    else { throw FieldIssue("Unsupported or damaged archive") }
    return archive
  }

  func write(to url: URL) throws {
    let bytes = try JSONEncoder().encode(self)
    #if os(iOS)
      try bytes.write(to: url, options: [.atomic, .completeFileProtection])
    #else
      try bytes.write(to: url, options: .atomic)
    #endif
  }
}
