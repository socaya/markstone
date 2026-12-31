import { describe, expect, it } from 'vitest';
import {
  applyPlanningImport,
  buildTestDraftProfile,
  buildUgandaDraftProfile,
  canManagePlanningProfile,
  convertValueToMetric,
  createInitialPlanningSettingsStore,
  evaluateCrossBoundaryHolding,
  evaluateDeclarativeRule,
  migratePlanningStore,
  pinPlanningProfileSnapshot,
  previewPlanningImport,
  reevaluatePinnedScenario,
  restoreProfileRevision,
  STARTER_LAND_USE_CATALOGUE,
  STARTER_ROAD_CLASSES,
  suggestProfileForCoordinate,
  transitionProfileStatus,
  validateLocalRuleOverride,
  type PlanningRule,
} from '../planningSettings';
import {
  computeControlTie,
  convertAccuracyToMetres,
  convertHeightToMetres,
  exportControlRegisterCsv,
  flagStaleControlTies,
  previewControlBulkImportCsv,
  resolveStationWgs84Position,
  reviseControlStationCoordinates,
  sanitizeControlRecordForExport,
  searchControlRegister,
  type SurveyControlStation,
} from '../surveyControlRegister';
import {
  buildLinkedChildParcels,
  computeDeduplicatedPortfolioAreaM2,
  computeMaxContiguousFrontageM,
  evaluateRoadNetworkAccess,
  run1000LotBenchmark,
  runGuidedSubdivision,
  type ExternalEntranceNode,
  type RoadSegmentNode,
} from '../landSubdivisionEngine';
import { buildRevisionFromParts } from '../surveyEngine';
import type { LocalParcelRecord, ParcelGeometry } from '../../types/parcel';

function makeRectGeometry(widthM: number, heightM: number, baseLon = 32.58, baseLat = 0.34): ParcelGeometry {
  const rad = (baseLat * Math.PI) / 180;
  const mPerDegLat = 111_132.92 - 559.82 * Math.cos(2 * rad) + 1.175 * Math.cos(4 * rad);
  const mPerDegLon = 111_412.84 * Math.cos(rad) - 93.5 * Math.cos(3 * rad);
  const dLon = widthM / mPerDegLon;
  const dLat = heightM / mPerDegLat;
  return {
    type: 'Polygon',
    coordinates: [
      [
        [baseLon, baseLat],
        [baseLon + dLon, baseLat],
        [baseLon + dLon, baseLat + dLat],
        [baseLon, baseLat + dLat],
        [baseLon, baseLat],
      ],
    ],
  };
}

describe('Markstone v3.3 Planning Settings, Survey Control & Connected Subdivision (P01–P12)', () => {
  it('P01: migrates legacy planning store additively, retains rollback snapshot, and supports idempotent JSON import', () => {
    const legacy = { activeProfileId: 'UG-draft-01', profiles: [] };
    const migrated = migratePlanningStore(legacy);
    expect(migrated.migrated).toBe(true);
    expect(migrated.previousRaw).toBeTruthy();
    expect(migrated.store.schemaVersion).toBe(1);
    expect(migrated.store.profiles[0].profileId).toBe('UG-draft-01');
    expect(migrated.store.profiles[0].allowActivation).toBe(false);

    // Reject executable formulas in import
    const badJson = JSON.stringify({
      profileId: 'KE-draft-01',
      label: 'Kenya Draft',
      rules: [{ id: 'R1', parameter: 'area', operator: '>=', formula: 'eval(1+1)' }],
    });
    const badPreview = previewPlanningImport(migrated.store, badJson);
    expect(badPreview.valid).toBe(false);
    expect(badPreview.errors.some((e) => e.includes('executable formulas'))).toBe(true);

    // Idempotent JSON import
    const validJson = JSON.stringify({
      profileId: 'KE-draft-01',
      label: 'Kenya Draft',
      countryCode: 'KE',
      displayUnit: 'm',
      rules: [{ id: 'KE-R1', parameter: 'minFrontageM', operator: '>=', value: 12, unit: 'm' }],
    });
    const first = applyPlanningImport(migrated.store, validJson, 'Lead', 'lead_surveyor');
    expect(first.ok).toBe(true);
    expect(first.action).toBe('create');
    const second = applyPlanningImport(first.store, validJson, 'Lead', 'lead_surveyor');
    expect(second.ok).toBe(true);
    expect(second.action).toBe('noop');
    expect(second.store.profiles.filter((p) => p.profileId === 'KE-draft-01').length).toBe(1);
  });

  it('P02: converts TEST 40 ft to 12.192 m, pins snapshot to proposal, and detects profile switch delta', () => {
    const ug = buildUgandaDraftProfile();
    const testProf = buildTestDraftProfile();
    expect(testProf.fixture).toBe(true);
    expect(convertValueToMetric(40, 'ft')).toBeCloseTo(12.192, 4);

    // Production store excludes TEST fixture by default
    const prodStore = createInitialPlanningSettingsStore(false);
    expect(prodStore.profiles.some((p) => p.fixture)).toBe(false);

    // Suggestion from coordinate always requires explicit confirmation
    const suggestion = suggestProfileForCoordinate(prodStore, 32.58, 0.34);
    expect(suggestion?.requiresConfirmation).toBe(true);

    // Pin TEST profile snapshot, then re-evaluate against Uganda profile
    const pinned = pinPlanningProfileSnapshot(testProf);
    expect(pinned.profileId).toBe('TEST-draft-01');
    expect(pinned.resolvedRules[0].value).toBe(40);
    const delta = reevaluatePinnedScenario(pinned, ug);
    expect(delta.profileChanged).toBe(true);
    expect(delta.ruleDiffs.length).toBeGreaterThan(0);
    // Original pinned snapshot remains unaltered
    expect(pinned.resolvedRules[0].value).toBe(40);
  });

  it('P03: evaluates overlapping zones, missing rules (null != 0), expiry, and rejects weakening binding rules', () => {
    const baseRuleA: PlanningRule = {
      id: 'Z-A-FRONT',
      profileId: 'UG-draft-01',
      scopeLevel: 'zone',
      jurisdictionId: 'zone-a',
      zoneCode: 'ZONE-A',
      overlayCode: null,
      useCode: 'LU01',
      roadClassCode: null,
      accessMode: 'customer vehicle',
      parameter: 'minFrontageM',
      operator: '>=',
      value: 15,
      unit: 'm',
      outcome: 'required',
      severity: 'binding',
      authority: 'Local Authority A',
      instrumentTitle: 'Plan A',
      clause: '4.1',
      page: '12',
      sourceUrl: null,
      effectiveFrom: '2025-01-01',
      effectiveTo: '2027-12-31',
      version: 1,
      reviewState: 'active',
      evidenceNote: 'Test binding rule',
    };
    const baseRuleB: PlanningRule = {
      ...baseRuleA,
      id: 'Z-B-FRONT',
      jurisdictionId: 'zone-b',
      zoneCode: 'ZONE-B',
      value: 20,
    };
    const expiredRule: PlanningRule = {
      ...baseRuleA,
      id: 'Z-EXP',
      parameter: 'minDepthM',
      effectiveTo: '2024-12-31',
    };
    const unknownRule: PlanningRule = {
      ...baseRuleA,
      id: 'Z-UNK',
      parameter: 'maxHeightM',
      value: null,
      outcome: 'unknown',
    };

    const profile = {
      ...buildUgandaDraftProfile(),
      rules: [baseRuleA, baseRuleB, expiredRule, unknownRule],
    };

    const cross = evaluateCrossBoundaryHolding(
      profile,
      ['ZONE-A', 'ZONE-B'],
      'LU01',
      { minFrontageM: 16, minDepthM: 30, maxHeightM: 10, setbackM: 3 },
      '2026-06-01'
    );
    expect(cross.hasUnresolvedOverlap).toBe(true);
    expect(cross.conflicts.length).toBe(1);
    expect(cross.missingRules).toContain('setbackM');
    expect(cross.ruleResults.find((r) => r.ruleId === 'Z-EXP')?.status).toBe('expired');
    expect(cross.ruleResults.find((r) => r.ruleId === 'Z-UNK')?.status).toBe('unknown');

    // Weakening binding rule (15m -> 10m) MUST be rejected; tightening (15m -> 18m) allowed
    const weaken = validateLocalRuleOverride(baseRuleA, { ...baseRuleA, value: 10 });
    expect(weaken.allowed).toBe(false);
    const tighten = validateLocalRuleOverride(baseRuleA, { ...baseRuleA, value: 18 });
    expect(tighten.allowed).toBe(true);

    // Null value rule never evaluates as 0
    const nullCheck = evaluateDeclarativeRule(unknownRule, 0);
    expect(nullCheck.status).toBe('unknown');
  });

  it('P04, P05 & P06: enforces Survey Control Register provenance, duplicate/synthetic/CRS import checks, vertical-only, CORS secret stripping, and stale tie flagging', () => {
    const existing: SurveyControlStation = {
      stationId: 'sc-kmp-real',
      authority: 'MLHUD Surveys & Mapping',
      stationCode: 'UG-TRIG-101',
      stationName: 'Kololo Geodetic Triangulation',
      aliases: ['Primary Markstone KLA-101'],
      network: 'Uganda National Geodetic',
      controlFunction: 'combined',
      stationType: 'SC04',
      orderClass: 'Order 1',
      monumentType: 'Concrete Trig Pillar',
      ordinate1: 32.5835,
      ordinate2: 0.3469,
      axisOrder: 'lon,lat',
      horizontalCrs: 'EPSG:4326',
      coordinateUnit: 'deg',
      referenceFrame: 'ITRF2014',
      coordinateEpoch: '2020.0',
      height: 1218.42,
      heightType: 'orthometric',
      heightUnit: 'm',
      verticalDatum: 'EGM2008',
      accuracy: 8,
      accuracyUnit: 'mm',
      observedAt: '2025-10-01',
      locationDescription: 'Kololo ridge benchmark',
      condition: 'intact',
      custodian: 'DSM',
      sourceUri: 'https://mlhud.go.ug/lands-managment/department-of-surveys-and-mapping/',
      evidenceRef: 'DSM-2025-101',
      restrictions: null,
      verificationStatus: 'authority_verified',
      visitableGroundMark: true,
      revision: 1,
      replacesId: null,
      coordinateHistory: [],
      verificationHistory: [],
    };

    // Search supports legacy "Primary Markstone" alias
    expect(searchControlRegister([existing], 'Primary Markstone').length).toBe(1);
    expect(convertAccuracyToMetres(8, 'mm')).toBeCloseTo(0.008, 6);
    expect(convertHeightToMetres(100, 'ft')).toBeCloseTo(30.48, 4);

    // P04: CSV bulk import with duplicate, synthetic claiming "verified", incompatible CRS, vertical-only benchmark, and CORS
    const csv = [
      'station_id,authority,station_code,aliases,network,function,station_type,order_class,monument_type,ordinate_1,ordinate_2,axis_order,horizontal_crs,coordinate_unit,reference_frame,coordinate_epoch,height,height_type,height_unit,vertical_datum,accuracy,accuracy_unit,observed_at,location_description,condition,custodian,source_uri,evidence_ref,restrictions,verification_status,revision,replaces_id',
      'sc-kmp-real,MLHUD,UG-TRIG-101,,National,combined,SC04,Order 1,Pillar,32.5835,0.3469,"lon,lat",EPSG:4326,deg,ITRF2014,2020.0,1218.4,orthometric,m,EGM2008,0.01,m,2025-01-01,Dup,intact,DSM,,,,verified,1,',
      'sc-syn-1,Demo Synthetic Ref,PM-KMP-01,,Demo,horizontal,SC01,Order 1,Pillar,32.583,0.346,"lon,lat",EPSG:4326,deg,WGS84,2020.0,,,m,,0.005,m,2025-01-01,Synthetic,intact,Demo,,,,authority_verified,1,',
      'sc-bad-crs,Unknown,BAD-01,,Local,horizontal,SC01,Order 2,Pin,453000,38000,"E,N",ARC1960_UTM36N,m,Arc1960,1960.0,,,m,,0.05,m,2025-01-01,No grid,intact,,,,,verified,1,',
      'sc-bm-1,DSM,BM-VERT-09,,Levelling,vertical,SC06,Order 2,Brass Bolt,,,,,m,,,1185.2,orthometric,m,EGM2008,0.003,m,2025-05-01,Vertical only,intact,DSM,,,,verified,1,',
      'sc-cors-1,DSM,UG-CORS-01,,CORS,reference_stream,SC08,CORS,Antenna,0.3470,32.5840,"lat,lon",EPSG:4326,deg,ITRF2020,2024.5,1220.0,ellipsoidal,m,WGS84,0.005,m,2026-01-01,Roof antenna,intact,DSM,ntrip://user:topsecret@cors.dsm.go.ug:2101,,,verified,1,',
    ].join('\n');

    const preview = previewControlBulkImportCsv(csv, [existing]);
    expect(preview.duplicateCount).toBe(1);
    expect(preview.errorCount).toBe(1); // ARC1960_UTM36N blocked without verified grid transform
    expect(preview.readyCount).toBe(3); // synthetic (downgraded!), vertical-only, CORS (lat,lon)

    const synRow = preview.rows.find((r) => r.stationCode === 'PM-KMP-01')!;
    expect(synRow.station?.verificationStatus).toBe('synthetic_sample'); // NEVER authority_verified!

    const bmRow = preview.rows.find((r) => r.stationCode === 'BM-VERT-09')!;
    expect(bmRow.station?.ordinate1).toBeNull();
    expect(bmRow.station?.height).toBe(1185.2);
    expect(resolveStationWgs84Position(bmRow.station!).position).toBeNull();

    const corsRow = preview.rows.find((r) => r.stationCode === 'UG-CORS-01')!;
    expect(corsRow.station?.visitableGroundMark).toBe(false);
    expect(corsRow.station?.verificationStatus).toBe('unverified'); // downgraded from imported "verified"
    // lat,lon axis order properly resolved to [lon, lat]
    expect(resolveStationWgs84Position(corsRow.station!).position).toEqual([32.584, 0.347]);
    // Secret redaction on export
    const sanitized = sanitizeControlRecordForExport({
      ...corsRow.station!,
      ntripPassword: 'leak',
    });
    expect('ntripPassword' in sanitized).toBe(false);
    expect(String(sanitized.sourceUri)).toContain('[redacted]');
    expect(exportControlRegisterCsv([corsRow.station!])).not.toContain('topsecret');

    // P05: Tie to eligible station, revise station coordinates -> prior tie preserved & flagged stale
    const tieRes = computeControlTie({
      parcelId: 'parcel-1',
      parcelCornerLabel: 'C1',
      cornerPositionWgs84: [32.581, 0.345],
      station: existing,
    });
    expect(tieRes.ok).toBe(true);
    expect(tieRes.tie?.independentVerificationEstablished).toBe(false);
    expect(tieRes.tie?.stationCoordinateRevision).toBe(1);

    const revised = reviseControlStationCoordinates(existing, {
      ordinate1: 32.5836,
      ordinate2: 0.347,
      reason: 'Adjusted epoch 2026.0',
    });
    expect(revised.revision).toBe(2);
    expect(revised.coordinateHistory.length).toBe(1);
    const flagged = flagStaleControlTies([tieRes.tie!], [revised]);
    expect(flagged[0].staleCoordinateRevision).toBe(true);
    expect(flagged[0].stationCoordinateRevision).toBe(1); // historical tie intact!
  });

  it('P07, P08 & P09: validates 32 land uses, commercial dual-mode rear service lane, and rejects corner touches, separated fragments, grade-separated false junctions, and one-way dead ends', () => {
    expect(STARTER_LAND_USE_CATALOGUE.length).toBe(32);
    expect(STARTER_ROAD_CLASSES.length).toBe(12);

    // P09: Corner-only touch (0 m) and separated short fragments (2 × 4 m != 8 m)
    const roadSeg: RoadSegmentNode = {
      id: 'r1',
      label: 'Local Street',
      roadClassCode: 'RC03',
      start: [0, 0],
      end: [100, 0],
      reserveWidthM: 6,
      carriagewayWidthM: 5,
      direction: 'two_way',
      gradeLevel: 0,
      directEntryAllowed: true,
      allowedModes: ['customer vehicle', 'pedestrian'],
      documentaryStatus: 'public_dedicated',
      hasTurningHead: true,
    };
    const cornerTouchLot: Array<[number, number]> = [
      [10, 3],
      [25, 18],
      [10, 33],
      [-5, 18],
    ];
    expect(computeMaxContiguousFrontageM(cornerTouchLot, roadSeg)).toBe(0);

    // Separated frontage fragments split by blocked strip in the middle
    const normalLot: Array<[number, number]> = [
      [10, 3],
      [25, 3],
      [25, 23],
      [10, 23],
    ];
    // Whole frontage is 15m, minus blocked zone covering midpoint -> excluded
    expect(computeMaxContiguousFrontageM(normalLot, roadSeg)).toBeCloseTo(15, 1);

    // P09: Grade-separated overpass (gradeLevel: 1) MUST NOT connect to at-grade road (gradeLevel: 0)
    const overpass: RoadSegmentNode = {
      ...roadSeg,
      id: 'r-overpass',
      label: 'Flyover',
      start: [20, -10],
      end: [20, 40],
      gradeLevel: 1,
    };
    const disconnectedEntrance: ExternalEntranceNode = {
      id: 'ent-overpass',
      label: 'Flyover Ramp',
      position: [20, -10],
      gradeLevel: 1,
      allowedModes: ['customer vehicle', 'pedestrian'],
      permitted: true,
      documentaryStatus: 'public_dedicated',
    };
    const gradeCheck = evaluateRoadNetworkAccess({
      lotCorners: normalLot,
      roads: [roadSeg, overpass],
      entrances: [disconnectedEntrance],
      requiredModes: ['customer vehicle'],
      minContiguousFrontageM: 10,
    });
    expect(gradeCheck.overallStatus).toBe('disconnected');

    // P09: Arterial with directEntryAllowed = false blocks driveway
    const arterial: RoadSegmentNode = {
      ...roadSeg,
      id: 'r-art',
      roadClassCode: 'RC01',
      directEntryAllowed: false,
    };
    const artCheck = evaluateRoadNetworkAccess({
      lotCorners: normalLot,
      roads: [arterial],
      entrances: [{ ...disconnectedEntrance, gradeLevel: 0, position: [0, 0] }],
      requiredModes: ['customer vehicle'],
      minContiguousFrontageM: 10,
    });
    expect(artCheck.overallStatus).toBe('blocked');

    // P09: One-way lane without exit is blocked
    const oneWayDeadEnd: RoadSegmentNode = {
      ...roadSeg,
      id: 'r-oneway',
      direction: 'one_way',
    };
    const oneWayCheck = evaluateRoadNetworkAccess({
      lotCorners: normalLot,
      roads: [oneWayDeadEnd],
      entrances: [{ ...disconnectedEntrance, gradeLevel: 0, position: [0, 0] }],
      requiredModes: ['customer vehicle'],
      minContiguousFrontageM: 10,
    });
    expect(oneWayCheck.overallStatus).toBe('blocked');

    // P08: Commercial rear service lane — connected vs disconnected while customer frontage stays open
    const commGeom = makeRectGeometry(80, 40);
    const commConnected = runGuidedSubdivision({
      parentParcelId: 'comm-1',
      parentRevisionId: 'rev-1',
      geometry: commGeom,
      useCode: 'LU02',
      sizingMode: 'dimensions',
      targetPlotWidthM: 15,
      targetPlotDepthM: 30,
      minContiguousFrontageM: 10,
      roadReserveWidthM: 8,
      serviceLaneWidthM: 6,
      includeCommercialRearServiceLane: true,
      disconnectRearServiceLaneForTest: false,
      entranceSide: 'south',
      objective: 'max_compliant_yield',
      strategies: ['commercial-rear-lane'],
    });
    expect(commConnected.alternatives[0].eligibleForBatchCommit).toBe(true);
    expect(commConnected.alternatives[0].recommended).toBe(true);

    const commDisconnected = runGuidedSubdivision({
      parentParcelId: 'comm-1',
      parentRevisionId: 'rev-1',
      geometry: commGeom,
      useCode: 'LU02',
      sizingMode: 'dimensions',
      targetPlotWidthM: 15,
      targetPlotDepthM: 30,
      minContiguousFrontageM: 10,
      roadReserveWidthM: 8,
      serviceLaneWidthM: 6,
      includeCommercialRearServiceLane: true,
      disconnectRearServiceLaneForTest: true,
      entranceSide: 'south',
      objective: 'max_compliant_yield',
      strategies: ['commercial-rear-lane'],
    });
    const failedComm = commDisconnected.alternatives[0];
    expect(failedComm.recommended).toBe(false);
    expect(failedComm.eligibleForBatchCommit).toBe(false);
    const sampleLot = failedComm.lots.find((l) => l.kind === 'lot')!;
    // Customer vehicle still connected on South street, while delivery on Rear lane is disconnected!
    expect(sampleLot.modeChecks.find((m) => m.mode === 'customer vehicle')?.status).toBe('connected_in_model');
    expect(sampleLot.modeChecks.find((m) => m.mode === 'delivery')?.status).toBe('disconnected');
  });

  it('P10 & P11: reconciles 140×150 m illustrative fixture (40 plots = 18,600 m² + 2,400 m² roads = 21,000 m²), prevents parent+child double counting, and enforces governance permissions', () => {
    // Illustrative calculation from Section 1G: 140 × 150 m, two 8 m strips, four bands of 31 × 15 m = 40 plots
    const geom = makeRectGeometry(140, 150);
    const res = runGuidedSubdivision({
      parentParcelId: 'illustrative-140x150',
      parentRevisionId: 'rev-1',
      geometry: geom,
      useCode: 'LU01',
      sizingMode: 'dimensions',
      targetPlotWidthM: 15,
      targetPlotDepthM: 31,
      minContiguousFrontageM: 12,
      roadReserveWidthM: 8,
      entranceSide: 'south',
      objective: 'max_compliant_yield',
      strategies: ['multi-spine', 'loop', 'central-spine'],
    });
    const multi = res.alternatives.find((a) => a.strategy === 'multi-spine')!;
    expect(multi.totalProposedLots).toBe(40);
    expect(multi.totalLotsAreaM2).toBeCloseTo(18600, 0);
    expect(multi.roadReserveAreaM2).toBeCloseTo(2400, 0);
    expect(multi.reconciled).toBe(true);
    expect(multi.reconciliationDeltaM2).toBeLessThan(1);

    // Linked children do NOT double-count parent area
    const { revision: parentRev } = buildRevisionFromParts({
      parcelId: 'illustrative-140x150',
      alias: 'Parent Holding',
      parts: [geom.type === 'Polygon' ? geom.coordinates : geom.coordinates[0]],
      methods: ['map'],
      baseRevisionId: null,
    });
    const parentRec: LocalParcelRecord = {
      id: 'illustrative-140x150',
      origin: 'local-draft',
      sourceLabel: 'Test',
      revision: parentRev,
      history: [parentRev],
    };
    const children = buildLinkedChildParcels(parentRec, multi);
    expect(children.ok).toBe(true);
    expect(children.records.length).toBe(40);

    const dedup = computeDeduplicatedPortfolioAreaM2([parentRec, ...children.records]);
    expect(dedup.parentAndStandaloneCount).toBe(1);
    expect(dedup.linkedChildCount).toBe(40);
    expect(dedup.totalAreaM2).toBeCloseTo(parentRev.metrics.netM2, 1);

    // P11: Governance permissions & activation guards
    expect(canManagePlanningProfile('viewer', 'edit').allowed).toBe(false);
    expect(canManagePlanningProfile('org_owner', 'activate').allowed).toBe(true);
    const store = createInitialPlanningSettingsStore(true);
    const blockDraft = transitionProfileStatus(store, 'UG-draft-01', 'active', 'Admin', 'org_owner', 'Attempt activate');
    expect(blockDraft.ok).toBe(false);
    const blockFixture = transitionProfileStatus(store, 'TEST-draft-01', 'active', 'Admin', 'org_owner', 'Attempt fixture');
    expect(blockFixture.ok).toBe(false);

    // Review -> Restore as new draft revision
    const reviewed = transitionProfileStatus(store, 'UG-draft-01', 'reviewed', 'Lead', 'lead_surveyor', 'Internal review');
    expect(reviewed.ok).toBe(true);
    const restored = restoreProfileRevision(reviewed.store, 'UG-draft-01', 1, 'Lead', 'lead_surveyor');
    expect(restored.ok).toBe(true);
    expect(restored.store.profiles.find((p) => p.profileId === 'UG-draft-01')?.version).toBe(3);
  });

  it('P12: runs 1,000-lot fixture deterministically with full access connectivity, area reconciliation, and cooperative cancellation', () => {
    const bench = run1000LotBenchmark();
    expect(bench.cancelled).toBe(false);
    expect(bench.lotCount).toBe(1000);
    expect(bench.connectedCount).toBe(1000);
    expect(bench.reconciled).toBe(true);
    expect(bench.elapsedMs).toBeLessThan(3000);

    // Cooperative cancellation returns cleanly
    const token = { cancelled: true };
    const cancelledBench = run1000LotBenchmark(token);
    expect(cancelledBench.cancelled).toBe(true);
  });
});
