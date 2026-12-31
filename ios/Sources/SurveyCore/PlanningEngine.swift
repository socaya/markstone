import Foundation

/// Markstone v3.3 — Portable iOS Planning Settings, Survey Control Register,
/// Connected-Graph Road Access & Multi-Objective Subdivision Engine.
/// Mirrors Web & Android implementations for deterministic cross-platform parity.
public enum PlanningCatalogue {
  public static let metresPerFoot: Double = 0.3048

  public static let landUseCategories: [(code: String, label: String)] = [
    ("LU01", "Residential"), ("LU02", "Commercial and retail"), ("LU03", "Mixed use"),
    ("LU04", "Offices"), ("LU05", "Markets"), ("LU06", "Hospitality and tourism"),
    ("LU07", "Industrial and manufacturing"), ("LU08", "Warehousing and logistics"),
    ("LU09", "Agriculture and livestock"), ("LU10", "Aquaculture"), ("LU11", "Forestry"),
    ("LU12", "Mining and extraction"), ("LU13", "Education"), ("LU14", "Health"),
    ("LU15", "Government and civic"), ("LU16", "Community and religious"),
    ("LU17", "Cultural and heritage"), ("LU18", "Recreation and sport"),
    ("LU19", "Public open space"), ("LU20", "Transport and corridors"),
    ("LU21", "Utilities and infrastructure"), ("LU22", "Waste management"),
    ("LU23", "Cemeteries"), ("LU24", "Water bodies"), ("LU25", "Wetlands"),
    ("LU26", "Conservation"), ("LU27", "Hazard areas"), ("LU28", "Special planning zones"),
    ("LU29", "Vacant"), ("LU30", "Reserved"), ("LU31", "Unclassified"), ("LU32", "Custom"),
  ]

  public static let roadClasses: [(code: String, label: String)] = [
    ("RC01", "Arterial"), ("RC02", "Collector"), ("RC03", "Local street"),
    ("RC04", "Access road"), ("RC05", "Private or shared drive"), ("RC06", "Service road"),
    ("RC07", "Commercial rear or side service lane"), ("RC08", "Industrial freight route"),
    ("RC09", "Emergency route"), ("RC10", "Farm track"), ("RC11", "Pedestrian path"),
    ("RC12", "Cycle route"),
  ]

  public static let controlDescriptors: [(code: String, label: String)] = [
    ("SC01", "Horizontal control"), ("SC02", "Vertical control"), ("SC03", "Combined control"),
    ("SC04", "Triangulation station"), ("SC05", "Traverse station"), ("SC06", "Benchmark"),
    ("SC07", "GNSS reference station"), ("SC08", "CORS"), ("SC09", "Project control"),
  ]

  public static func toMetres(_ value: Double?, unit: String) -> Double? {
    guard let v = value, v.isFinite else { return nil }
    switch unit {
    case "ft": return v * metresPerFoot
    case "ft2": return v * metresPerFoot * metresPerFoot
    case "mm": return v / 1000.0
    default: return v
    }
  }
}

public enum PlanningRuleState: String, Sendable { case draft, reviewed, active, superseded, withdrawn }
public enum PlanningRuleSeverity: String, Sendable { case binding, advisory, assumption }

public struct PlanningRuleSpec: Sendable, Equatable {
  public let id: String
  public let parameter: String
  public let op: String
  public let value: Double?
  public let unit: String
  public let severity: PlanningRuleSeverity

  public init(id: String, parameter: String, op: String, value: Double?, unit: String, severity: PlanningRuleSeverity = .assumption) {
    self.id = id; self.parameter = parameter; self.op = op; self.value = value; self.unit = unit; self.severity = severity
  }
}

public struct CountryPlanningProfile: Sendable, Equatable {
  public let profileId: String
  public let version: Int
  public let label: String
  public let countryCode: String?
  public let fixture: Bool
  public let status: PlanningRuleState
  public let allowActivation: Bool
  public let displayUnit: String
  public let rules: [PlanningRuleSpec]

  public static var ugandaDraft: CountryPlanningProfile {
    CountryPlanningProfile(
      profileId: "UG-draft-01", version: 1, label: "Uganda", countryCode: "UG",
      fixture: false, status: .draft, allowActivation: false, displayUnit: "m", rules: []
    )
  }

  public static var testFixture: CountryPlanningProfile {
    CountryPlanningProfile(
      profileId: "TEST-draft-01", version: 1, label: "Fictional QA jurisdiction", countryCode: nil,
      fixture: true, status: .draft, allowActivation: false, displayUnit: "ft",
      rules: [PlanningRuleSpec(id: "TEST-FRONT", parameter: "minimumContiguousFrontage", op: ">=", value: 40.0, unit: "ft")]
    )
  }

  public var canActivate: Bool { !fixture && allowActivation }

  public func canOverrideRule(_ base: PlanningRuleSpec, proposedValueM: Double) -> Bool {
    if base.severity != .binding { return true }
    guard let baseM = PlanningCatalogue.toMetres(base.value, unit: base.unit) else { return false }
    switch base.op {
    case ">=", ">": return proposedValueM >= baseM - 1e-6
    case "<=", "<": return proposedValueM <= baseM + 1e-6
    default: return abs(proposedValueM - baseM) <= 1e-6
    }
  }
}

public enum ControlVerificationState: String, Sendable {
  case unverified, fieldObserved, authorityVerified, syntheticSample, withdrawn
}

public struct SurveyControlEntry: Sendable, Equatable {
  public let stationId: String
  public let stationCode: String
  public let stationType: String
  public let authority: String?
  public let aliases: [String]
  public let ordinate1: Double?
  public let ordinate2: Double?
  public let horizontalCrs: String?
  public let height: Double?
  public let condition: String
  public let verificationStatus: ControlVerificationState
  public let revision: Int

  public init(
    stationId: String, stationCode: String, stationType: String, authority: String?,
    aliases: [String] = [], ordinate1: Double?, ordinate2: Double?, horizontalCrs: String?,
    height: Double?, condition: String = "intact",
    verificationStatus: ControlVerificationState = .unverified, revision: Int = 1
  ) {
    self.stationId = stationId; self.stationCode = stationCode; self.stationType = stationType
    self.authority = authority; self.aliases = aliases; self.ordinate1 = ordinate1
    self.ordinate2 = ordinate2; self.horizontalCrs = horizontalCrs; self.height = height
    self.condition = condition; self.verificationStatus = verificationStatus; self.revision = revision
  }

  public var visitableGroundMark: Bool { stationType != "SC08" }
  public var isSynthetic: Bool {
    if verificationStatus == .syntheticSample { return true }
    let hay = "\(stationCode) \(authority ?? "")".lowercased()
    return hay.contains("synthetic") || hay.contains("sample") || hay.contains("demo") || hay.hasPrefix("pm-kmp")
  }
  public var eligibleForVerifiedHorizontalTie: Bool {
    guard !isSynthetic, verificationStatus != .withdrawn, condition != "destroyed",
          ordinate1 != nil, ordinate2 != nil,
          let crs = horizontalCrs?.uppercased(),
          ["EPSG:4326", "WGS84", "WGS 84"].contains(crs) else { return false }
    return true
  }
}

public struct ControlTieRecord: Sendable, Equatable {
  public let stationId: String
  public let stationCode: String
  public let stationCoordinateRevision: Int
  public let distanceM: Double
  public let independentVerificationEstablished: Bool = false

  public init(stationId: String, stationCode: String, stationCoordinateRevision: Int, distanceM: Double) {
    self.stationId = stationId; self.stationCode = stationCode
    self.stationCoordinateRevision = stationCoordinateRevision; self.distanceM = distanceM
  }

  public func isStale(against current: SurveyControlEntry) -> Bool {
    current.revision != stationCoordinateRevision || current.verificationStatus == .withdrawn || current.condition == "destroyed"
  }
}

public enum AccessMode: String, Hashable, Sendable {
  case customerVehicle, pedestrian, delivery, wasteCollection, emergency, freight, agricultural
}

public enum LotAccessStatus: String, Sendable {
  case connectedInModel, accessUnverified, insufficientFrontage, disconnected, blocked
}

public struct RoadSegmentSpec: Sendable {
  public let id: String
  public let label: String
  public let roadClassCode: String
  public let x1: Double; public let y1: Double; public let x2: Double; public let y2: Double
  public let reserveWidthM: Double
  public let carriagewayWidthM: Double
  public let gradeLevel: Int
  public let oneWay: Bool
  public let directEntryAllowed: Bool
  public let allowedModes: Set<AccessMode>
  public let documentaryVerified: Bool
  public let blocked: Bool

  public init(
    id: String, label: String, roadClassCode: String, x1: Double, y1: Double, x2: Double, y2: Double,
    reserveWidthM: Double, carriagewayWidthM: Double, gradeLevel: Int = 0, oneWay: Bool = false,
    directEntryAllowed: Bool = true, allowedModes: Set<AccessMode>, documentaryVerified: Bool = true, blocked: Bool = false
  ) {
    self.id = id; self.label = label; self.roadClassCode = roadClassCode
    self.x1 = x1; self.y1 = y1; self.x2 = x2; self.y2 = y2
    self.reserveWidthM = reserveWidthM; self.carriagewayWidthM = carriagewayWidthM
    self.gradeLevel = gradeLevel; self.oneWay = oneWay; self.directEntryAllowed = directEntryAllowed
    self.allowedModes = allowedModes; self.documentaryVerified = documentaryVerified; self.blocked = blocked
  }
}

public struct ExternalEntranceSpec: Sendable {
  public let id: String; public let x: Double; public let y: Double; public let gradeLevel: Int
  public let allowedModes: Set<AccessMode>; public let permitted: Bool; public let documentaryVerified: Bool

  public init(id: String, x: Double, y: Double, gradeLevel: Int = 0, allowedModes: Set<AccessMode>, permitted: Bool = true, documentaryVerified: Bool = true) {
    self.id = id; self.x = x; self.y = y; self.gradeLevel = gradeLevel
    self.allowedModes = allowedModes; self.permitted = permitted; self.documentaryVerified = documentaryVerified
  }
}

public struct ProposedSubdivisionLot: Sendable {
  public let id: String; public let label: String
  public let x: Double; public let y: Double; public let w: Double; public let h: Double
  public let status: LotAccessStatus
  public let contiguousFrontageM: Double
  public let modeStatuses: [AccessMode: LotAccessStatus]
  public var areaM2: Double { w * h }
}

public struct SubdivisionPlanOutcome: Sendable {
  public let strategy: String
  public let label: String
  public let recommended: Bool
  public let eligibleForBatchCommit: Bool
  public let grossAreaM2: Double
  public let roadReserveAreaM2: Double
  public let totalLotsAreaM2: Double
  public let residualAreaM2: Double
  public let reconciliationDeltaM2: Double
  public let reconciled: Bool
  public let lots: [ProposedSubdivisionLot]
  public let connectedCount: Int
  public let failedCount: Int
  public let computeMs: Double
}

public enum ConnectedSubdivisionPlanner {
  private static let pointTol: Double = 0.05

  private static func pointToSegDist(_ px: Double, _ py: Double, _ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double) -> Double {
    let dx = x2 - x1; let dy = y2 - y1; let l2 = dx * dx + dy * dy
    if l2 < 1e-9 { return hypot(px - x1, py - y1) }
    let t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
    return hypot(px - (x1 + t * dx), py - (y1 + t * dy))
  }

  private static func intersectsAtGrade(_ a: RoadSegmentSpec, _ b: RoadSegmentSpec) -> Bool {
    if a.gradeLevel != b.gradeLevel { return false }
    let tol = max(a.reserveWidthM, b.reserveWidthM) * 0.55 + 0.25
    return pointToSegDist(a.x1, a.y1, b.x1, b.y1, b.x2, b.y2) <= tol ||
      pointToSegDist(a.x2, a.y2, b.x1, b.y1, b.x2, b.y2) <= tol ||
      pointToSegDist(b.x1, b.y1, a.x1, a.y1, a.x2, a.y2) <= tol ||
      pointToSegDist(b.x2, b.y2, a.x1, a.y1, a.x2, a.y2) <= tol
  }

  public static func contiguousFrontageM(lx: Double, ly: Double, lw: Double, lh: Double, road: RoadSegmentSpec) -> Double {
    let rx = road.x2 - road.x1; let ry = road.y2 - road.y1; let rLen = hypot(rx, ry)
    if rLen < 1e-4 { return 0 }
    let ux = rx / rLen; let uy = ry / rLen; let halfR = road.reserveWidthM / 2.0 + 0.35
    let edges: [(Double, Double, Double, Double)] = [
      (lx, ly, lx + lw, ly), (lx + lw, ly, lx + lw, ly + lh),
      (lx + lw, ly + lh, lx, ly + lh), (lx, ly + lh, lx, ly),
    ]
    var best = 0.0
    for (x1, y1, x2, y2) in edges {
      let ex = x2 - x1; let ey = y2 - y1; let eLen = hypot(ex, ey)
      if eLen <= pointTol { continue }
      if abs((ex * ux + ey * uy) / eLen) < 0.96 { continue }
      let p1 = abs((x1 - road.x1) * -uy + (y1 - road.y1) * ux)
      let p2 = abs((x2 - road.x1) * -uy + (y2 - road.y1) * ux)
      if p1 > halfR || p2 > halfR { continue }
      let t1 = (x1 - road.x1) * ux + (y1 - road.y1) * uy
      let t2 = (x2 - road.x1) * ux + (y2 - road.y1) * uy
      let lo = max(0.0, min(t1, t2)); let hi = min(rLen, max(t1, t2))
      if hi - lo > pointTol { best = max(best, hi - lo) }
    }
    return best <= pointTol ? 0 : best
  }

  public static func evaluateAccess(
    lx: Double, ly: Double, lw: Double, lh: Double,
    roads: [RoadSegmentSpec], entrances: [ExternalEntranceSpec],
    requiredModes: [AccessMode], minFrontageM: Double
  ) -> (LotAccessStatus, [AccessMode: LotAccessStatus]) {
    var adj: [String: [String]] = [:]
    for r in roads { adj[r.id] = [] }
    for i in 0..<roads.count {
      for j in (i + 1)..<roads.count {
        if intersectsAtGrade(roads[i], roads[j]) {
          adj[roads[i].id]?.append(roads[j].id)
          adj[roads[j].id]?.append(roads[i].id)
        }
      }
    }
    let byId = Dictionary(uniqueKeysWithValues: roads.map { ($0.id, $0) })
    var modeMap: [AccessMode: LotAccessStatus] = [:]

    for mode in requiredModes {
      let minW: Double = mode == .pedestrian ? 1.2 : (mode == .delivery || mode == .freight ? 3.5 : 3.0)
      var bestRoad: RoadSegmentSpec? = nil; var bestFrontage = 0.0
      for r in roads where r.allowedModes.contains(mode) {
        let f = contiguousFrontageM(lx: lx, ly: ly, lw: lw, lh: lh, road: r)
        if f > pointTol && f > bestFrontage { bestFrontage = f; bestRoad = r }
      }
      guard let start = bestRoad else { modeMap[mode] = .disconnected; continue }
      if !start.directEntryAllowed || start.blocked { modeMap[mode] = .blocked; continue }
      if start.oneWay && (adj[start.id]?.isEmpty ?? true) { modeMap[mode] = .blocked; continue }
      if bestFrontage + 1e-4 < minFrontageM { modeMap[mode] = .insufficientFrontage; continue }

      var queue = [start.id]; var visited: Set<String> = [start.id]
      var matched: ExternalEntranceSpec? = nil; var unpermittedHit = false
      var head = 0
      while head < queue.count && matched == nil {
        let cid = queue[head]; head += 1
        guard let seg = byId[cid], !seg.blocked, seg.carriagewayWidthM + 1e-4 >= minW else { continue }
        for ent in entrances where ent.gradeLevel == seg.gradeLevel && ent.allowedModes.contains(mode) {
          if pointToSegDist(ent.x, ent.y, seg.x1, seg.y1, seg.x2, seg.y2) <= seg.reserveWidthM + 1.0 {
            if !ent.permitted { unpermittedHit = true } else { matched = ent; break }
          }
        }
        if matched != nil { break }
        for nid in adj[cid] ?? [] where !visited.contains(nid) {
          if let nseg = byId[nid], nseg.allowedModes.contains(mode), !nseg.blocked, nseg.carriagewayWidthM + 1e-4 >= minW {
            visited.insert(nid); queue.append(nid)
          }
        }
      }
      if let m = matched {
        modeMap[mode] = (m.documentaryVerified && start.documentaryVerified) ? .connectedInModel : .accessUnverified
      } else {
        modeMap[mode] = unpermittedHit ? .blocked : .disconnected
      }
    }

    let rank: [LotAccessStatus: Int] = [.connectedInModel: 0, .accessUnverified: 1, .insufficientFrontage: 2, .disconnected: 3, .blocked: 4]
    let worst = modeMap.values.max { (rank[$0] ?? 0) < (rank[$1] ?? 0) } ?? .disconnected
    return (worst, modeMap)
  }

  public static func planMultiSpine(extentW: Double, extentH: Double, lotW: Double, lotD: Double, roadW: Double, minFrontageM: Double, entrancesPermitted: Bool = true) -> SubdivisionPlanOutcome {
    let t0 = Date()
    let bandPitch = 2.0 * lotD + roadW
    let spineCount = max(1, min(20, Int((extentW / bandPitch).rounded())))
    let bandW = (extentW - Double(spineCount) * roadW) / Double(spineCount * 2)
    let rows = max(1, Int(floor(extentH / lotW)))
    let rowStep = extentH / Double(rows)
    let allModes: Set<AccessMode> = [.customerVehicle, .pedestrian, .delivery, .wasteCollection, .emergency]
    var roads: [RoadSegmentSpec] = []; var entrances: [ExternalEntranceSpec] = []; var roadArea = 0.0
    for s in 0..<spineCount {
      let leftStart = Double(s) * (2.0 * bandW + roadW)
      let cx = leftStart + bandW + roadW / 2.0
      roads.append(RoadSegmentSpec(id: "spine-\(s)", label: "Access Road \(s + 1)", roadClassCode: "RC04", x1: cx, y1: 0, x2: cx, y2: extentH, reserveWidthM: roadW, carriagewayWidthM: roadW * 0.75, allowedModes: allModes))
      entrances.append(ExternalEntranceSpec(id: "ent-\(s)", x: cx, y: 0, allowedModes: allModes, permitted: entrancesPermitted))
      roadArea += roadW * extentH
    }
    var lots: [ProposedSubdivisionLot] = []; var seq = 1
    for s in 0..<spineCount {
      let leftStart = Double(s) * (2.0 * bandW + roadW)
      let rightStart = leftStart + bandW + roadW
      for r in 0..<rows {
        let y = Double(r) * rowStep
        for bx in [leftStart, rightStart] {
          let (st, mmap) = evaluateAccess(lx: bx, ly: y, lw: bandW, lh: rowStep, roads: roads, entrances: entrances, requiredModes: [.customerVehicle, .pedestrian, .emergency], minFrontageM: minFrontageM)
          let f = roads.map { contiguousFrontageM(lx: bx, ly: y, lw: bandW, lh: rowStep, road: $0) }.max() ?? 0
          lots.append(ProposedSubdivisionLot(id: "lot-\(seq)", label: "Plot \(seq)", x: bx, y: y, w: bandW, h: rowStep, status: st, contiguousFrontageM: f, modeStatuses: mmap))
          seq += 1
        }
      }
    }
    let gross = extentW * extentH; let lotsArea = lots.reduce(0) { $0 + $1.areaM2 }
    let delta = abs(gross - (roadArea + lotsArea)); let reconciled = delta <= max(0.5, gross * 0.002)
    let connected = lots.filter { $0.status == .connectedInModel }.count; let failed = lots.count - connected
    let eligible = reconciled && entrancesPermitted && failed == 0 && !lots.isEmpty
    return SubdivisionPlanOutcome(strategy: "multi-spine", label: "Multiple Parallel Access Roads", recommended: eligible, eligibleForBatchCommit: eligible, grossAreaM2: gross, roadReserveAreaM2: roadArea, totalLotsAreaM2: lotsArea, residualAreaM2: 0, reconciliationDeltaM2: delta, reconciled: reconciled, lots: lots, connectedCount: connected, failedCount: failed, computeMs: Date().timeIntervalSince(t0) * 1000.0)
  }

  public static func planCommercialRearServiceLane(extentW: Double, extentH: Double, lotW: Double, serviceLaneW: Double, minFrontageM: Double, disconnectRearLane: Bool = false) -> SubdivisionPlanOutcome {
    let t0 = Date()
    let rearY = extentH - serviceLaneW / 2.0
    let spurW = disconnectRearLane ? 0.0 : serviceLaneW
    let plotH = max(1.0, extentH - serviceLaneW); let plotW = max(1.0, extentW - spurW)
    var roads = [
      RoadSegmentSpec(id: "ext-front", label: "Customer Frontage Street", roadClassCode: "RC03", x1: 0, y1: 0, x2: extentW, y2: 0, reserveWidthM: 0.4, carriagewayWidthM: 6.0, allowedModes: [.customerVehicle, .pedestrian, .emergency]),
      RoadSegmentSpec(id: "rear-rc07", label: "Rear Commercial Service Lane", roadClassCode: "RC07", x1: spurW, y1: rearY, x2: extentW, y2: rearY, reserveWidthM: serviceLaneW, carriagewayWidthM: serviceLaneW * 0.8, allowedModes: [.delivery, .wasteCollection, .emergency]),
    ]
    var entrances = [ExternalEntranceSpec(id: "ent-cust", x: extentW / 2.0, y: 0, allowedModes: [.customerVehicle, .pedestrian, .emergency])]
    let roadArea: Double
    if !disconnectRearLane {
      roads.append(RoadSegmentSpec(id: "spur-rc07", label: "West Service Connector", roadClassCode: "RC07", x1: spurW / 2.0, y1: 0, x2: spurW / 2.0, y2: rearY, reserveWidthM: spurW, carriagewayWidthM: spurW * 0.8, allowedModes: [.delivery, .wasteCollection, .emergency]))
      entrances.append(ExternalEntranceSpec(id: "ent-serv", x: spurW / 2.0, y: 0, allowedModes: [.delivery, .wasteCollection, .emergency]))
      roadArea = extentW * serviceLaneW + spurW * plotH
    } else {
      roadArea = extentW * serviceLaneW
    }
    let cols = max(1, Int(floor(plotW / lotW))); let actualW = plotW / Double(cols)
    let modes: [AccessMode] = [.customerVehicle, .pedestrian, .delivery, .wasteCollection, .emergency]
    let lots = (0..<cols).map { c -> ProposedSubdivisionLot in
      let bx = spurW + Double(c) * actualW
      let (st, mmap) = evaluateAccess(lx: bx, ly: 0, lw: actualW, lh: plotH, roads: roads, entrances: entrances, requiredModes: modes, minFrontageM: minFrontageM)
      let f = roads.map { contiguousFrontageM(lx: bx, ly: 0, lw: actualW, lh: plotH, road: $0) }.max() ?? 0
      return ProposedSubdivisionLot(id: "comm-\(c + 1)", label: "Commercial Plot \(c + 1)", x: bx, y: 0, w: actualW, h: plotH, status: st, contiguousFrontageM: f, modeStatuses: mmap)
    }
    let gross = extentW * extentH; let lotsArea = lots.reduce(0) { $0 + $1.areaM2 }
    let delta = abs(gross - (roadArea + lotsArea)); let reconciled = delta <= max(0.5, gross * 0.002)
    let connected = lots.filter { $0.status == .connectedInModel }.count; let failed = lots.count - connected
    let eligible = reconciled && failed == 0
    return SubdivisionPlanOutcome(strategy: "commercial-rear-lane", label: "Commercial Frontage + Rear Service Lane", recommended: eligible, eligibleForBatchCommit: eligible, grossAreaM2: gross, roadReserveAreaM2: roadArea, totalLotsAreaM2: lotsArea, residualAreaM2: 0, reconciliationDeltaM2: delta, reconciled: reconciled, lots: lots, connectedCount: connected, failedCount: failed, computeMs: Date().timeIntervalSince(t0) * 1000.0)
  }

  public static func run1000LotBenchmark() -> SubdivisionPlanOutcome {
    let lotW = 50.0 * PlanningCatalogue.metresPerFoot
    let lotD = 100.0 * PlanningCatalogue.metresPerFoot
    let roadW = 8.0
    return planMultiSpine(extentW: 20.0 * (2.0 * lotD + roadW), extentH: 25.0 * lotW, lotW: lotW, lotD: lotD, roadW: roadW, minFrontageM: 12.0)
  }
}
