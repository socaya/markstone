import XCTest
@testable import SurveyCore

final class PlanningEngineTests: XCTestCase {
  func testCatalogueAndProfilesEnforceDraftAndConversionRules() {
    XCTAssertEqual(PlanningCatalogue.landUseCategories.count, 32)
    XCTAssertEqual(PlanningCatalogue.roadClasses.count, 12)
    XCTAssertEqual(PlanningCatalogue.controlDescriptors.count, 9)
    XCTAssertEqual(PlanningCatalogue.toMetres(40.0, unit: "ft")!, 12.192, accuracy: 1e-4)

    let ug = CountryPlanningProfile.ugandaDraft
    XCTAssertFalse(ug.canActivate)
    let testProf = CountryPlanningProfile.testFixture
    XCTAssertTrue(testProf.fixture)
    XCTAssertFalse(testProf.canActivate)

    let binding = PlanningRuleSpec(id: "R1", parameter: "minFrontageM", op: ">=", value: 15.0, unit: "m", severity: .binding)
    XCTAssertFalse(ug.canOverrideRule(binding, proposedValueM: 10.0))
    XCTAssertTrue(ug.canOverrideRule(binding, proposedValueM: 18.0))
  }

  func testSurveyControlRegisterProvenanceAndStaleTies() {
    let real = SurveyControlEntry(
      stationId: "sc-1", stationCode: "UG-TRIG-101", stationType: "SC04", authority: "MLHUD DSM",
      aliases: ["Primary Markstone KLA-101"], ordinate1: 32.5835, ordinate2: 0.3469,
      horizontalCrs: "EPSG:4326", height: 1218.4, verificationStatus: .authorityVerified, revision: 1
    )
    XCTAssertTrue(real.eligibleForVerifiedHorizontalTie)
    let tie = ControlTieRecord(stationId: real.stationId, stationCode: real.stationCode, stationCoordinateRevision: real.revision, distanceM: 420.5)
    XCTAssertFalse(tie.independentVerificationEstablished)
    XCTAssertFalse(tie.isStale(against: real))

    let revised = SurveyControlEntry(
      stationId: "sc-1", stationCode: "UG-TRIG-101", stationType: "SC04", authority: "MLHUD DSM",
      ordinate1: 32.5836, ordinate2: 0.3470, horizontalCrs: "EPSG:4326", height: 1218.4,
      verificationStatus: .authorityVerified, revision: 2
    )
    XCTAssertTrue(tie.isStale(against: revised))

    let synthetic = SurveyControlEntry(stationId: "syn", stationCode: "PM-KMP-01", stationType: "SC01", authority: "Demo Synthetic", ordinate1: 32.58, ordinate2: 0.34, horizontalCrs: "EPSG:4326", height: nil)
    XCTAssertTrue(synthetic.isSynthetic)
    XCTAssertFalse(synthetic.eligibleForVerifiedHorizontalTie)

    let cors = SurveyControlEntry(stationId: "c1", stationCode: "UG-CORS-01", stationType: "SC08", authority: "DSM", ordinate1: 32.58, ordinate2: 0.34, horizontalCrs: "EPSG:4326", height: nil)
    XCTAssertFalse(cors.visitableGroundMark)

    let vertOnly = SurveyControlEntry(stationId: "bm1", stationCode: "BM-09", stationType: "SC06", authority: "DSM", ordinate1: nil, ordinate2: nil, horizontalCrs: nil, height: 1185.2)
    XCTAssertFalse(vertOnly.eligibleForVerifiedHorizontalTie)
  }

  func testIllustrativeFixtureCommercialDualModeAndGradeSeparation() {
    let ill = ConnectedSubdivisionPlanner.planMultiSpine(extentW: 140, extentH: 150, lotW: 15, lotD: 31, roadW: 8, minFrontageM: 12)
    XCTAssertEqual(ill.lots.count, 40)
    XCTAssertEqual(ill.totalLotsAreaM2, 18600.0, accuracy: 0.5)
    XCTAssertEqual(ill.roadReserveAreaM2, 2400.0, accuracy: 0.5)
    XCTAssertTrue(ill.reconciled)
    XCTAssertTrue(ill.eligibleForBatchCommit)

    let commOk = ConnectedSubdivisionPlanner.planCommercialRearServiceLane(extentW: 80, extentH: 40, lotW: 15, serviceLaneW: 6, minFrontageM: 10, disconnectRearLane: false)
    XCTAssertTrue(commOk.eligibleForBatchCommit)
    let commBad = ConnectedSubdivisionPlanner.planCommercialRearServiceLane(extentW: 80, extentH: 40, lotW: 15, serviceLaneW: 6, minFrontageM: 10, disconnectRearLane: true)
    XCTAssertFalse(commBad.eligibleForBatchCommit)
    XCTAssertEqual(commBad.lots.first?.modeStatuses[.customerVehicle], .connectedInModel)
    XCTAssertEqual(commBad.lots.first?.modeStatuses[.delivery], .disconnected)

    let street = RoadSegmentSpec(id: "r1", label: "Local", roadClassCode: "RC03", x1: 0, y1: 0, x2: 100, y2: 0, reserveWidthM: 6, carriagewayWidthM: 5, gradeLevel: 0, allowedModes: [.customerVehicle])
    let overpass = RoadSegmentSpec(id: "r2", label: "Overpass", roadClassCode: "RC01", x1: 20, y1: -10, x2: 20, y2: 40, reserveWidthM: 6, carriagewayWidthM: 5, gradeLevel: 1, allowedModes: [.customerVehicle])
    let ent = ExternalEntranceSpec(id: "e1", x: 20, y: -10, gradeLevel: 1, allowedModes: [.customerVehicle])
    let (status, _) = ConnectedSubdivisionPlanner.evaluateAccess(lx: 10, ly: 3, lw: 15, lh: 20, roads: [street, overpass], entrances: [ent], requiredModes: [.customerVehicle], minFrontageM: 10)
    XCTAssertEqual(status, .disconnected)
  }

  func testBenchmark1000LotsRunsFastAndReconciles() {
    let res = ConnectedSubdivisionPlanner.run1000LotBenchmark()
    XCTAssertEqual(res.lots.count, 1000)
    XCTAssertEqual(res.connectedCount, 1000)
    XCTAssertTrue(res.reconciled)
    XCTAssertLessThan(res.computeMs, 3000.0)
  }
}
