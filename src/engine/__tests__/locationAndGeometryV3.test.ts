import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  classifyGeolocationError,
  formatAccuracyLabel,
  formatFixAge,
  isLocationFixApproximate,
  isLocationFixStale,
  resolveInitialCameraIntent,
  shouldMoveCameraForFix,
  zoomForFixAccuracy,
  type LiveLocationFix,
} from '../locationService';
import { analyzePortfolioOverlaps } from '../geodesyTools';
import {
  assertVertexLocksPreserved,
  buildSavedRevisionFromSession,
  commitDragGesture,
  createBoundaryEditSession,
  deleteBoundaryVertices,
  evaluateBoundarySession,
  insertPointOnBoundaryEdge,
  moveBoundaryVertex,
  offsetBoundaryEdgeParallel,
  parseNumericCoordinate,
  parseUtmPairInput,
  redoBoundaryEdit,
  setVerticesLocked,
  snapshotToParts,
  snapshotToPersistedVertexMeta,
  undoBoundaryEdit,
  validateEditableSnapshot,
} from '../boundaryEditor';
import type { LocalParcelRecord, Position } from '../../types/parcel';

function makePlanarParcel(
  id: string,
  alias: string,
  rings: Position[][],
  opts?: { workspaceId?: string; archived?: boolean; parentParcelId?: string }
): LocalParcelRecord {
  const rec: LocalParcelRecord = {
    id,
    workspaceId: opts?.workspaceId ?? 'ws-test',
    origin: 'local-draft',
    sourceLabel: 'Synthetic V3 planar fixture',
    revision: {
      schemaVersion: 1,
      parcelId: id,
      revisionId: `${id}-r1`,
      baseRevisionId: null,
      alias,
      savedAt: '2026-12-30T00:00:00Z',
      methods: ['manual'],
      measurement: 'wgs84-geodesic-v1',
      status: 'indicative',
      geometry: {
        type: 'Polygon',
        coordinates: rings,
      },
      metrics: { grossM2: 0, excludedM2: 0, netM2: 0, outerM: 0, allEdgesM: 0 },
    },
    history: [],
  };
  if (opts?.archived) {
    (rec as unknown as { status: string }).status = 'archived';
  }
  if (opts?.parentParcelId) {
    (rec.revision as unknown as { parentParcelId: string }).parentParcelId = opts.parentParcelId;
  }
  return rec;
}

function rectRing(x0: number, y0: number, x1: number, y1: number, cw = false): Position[] {
  if (cw) {
    return [
      [x0, y0],
      [x0, y1],
      [x1, y1],
      [x1, y0],
      [x0, y0],
    ];
  }
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ];
}

function makeWgs84Parcel(id: string, alias: string, baseLon: number, baseLat: number, dLon = 0.0005, dLat = 0.0005): LocalParcelRecord {
  const ring: Position[] = [
    [baseLon, baseLat],
    [baseLon + dLon, baseLat],
    [baseLon + dLon, baseLat + dLat],
    [baseLon, baseLat + dLat],
    [baseLon, baseLat],
  ];
  return makePlanarParcel(id, alias, [ring]);
}

describe('V3.0 Priority 1 — Satellite Map Geolocation & Camera Intent (L01–L08)', () => {
  it('L01/L05: declares geolocation permission in metadata.json without modifying app name', () => {
    const metaPath = path.resolve(process.cwd(), 'metadata.json');
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    expect(meta.name).toBe('Markstone Local Parcel Viewer');
    expect(Array.isArray(meta.requestFramePermissions)).toBe(true);
    expect(meta.requestFramePermissions).toContain('geolocation');
  });

  it('L01/L04/L07: enforces deterministic camera intent (explicit target wins; general map auto-locates when granted; respects last-view opt-out)', () => {
    // Explicit parcel/deep-link ALWAYS wins even when geolocation is granted
    const explicit = resolveInitialCameraIntent({
      hasExplicitTarget: true,
      permission: 'granted',
      startupPreference: 'my-location',
    });
    expect(explicit.intent).toBe('explicit_target');
    expect(explicit.shouldAutoRequestLocation).toBe(false);

    // General map / empty plot with permission granted auto-locates once
    const generalGranted = resolveInitialCameraIntent({
      hasExplicitTarget: false,
      permission: 'granted',
      startupPreference: 'my-location',
    });
    expect(generalGranted.intent).toBe('device_init');
    expect(generalGranted.shouldAutoRequestLocation).toBe(true);

    // Permission prompt / unknown waits for explicit user tap ("Use my location")
    const generalPrompt = resolveInitialCameraIntent({
      hasExplicitTarget: false,
      permission: 'prompt',
      startupPreference: 'my-location',
    });
    expect(generalPrompt.shouldAutoRequestLocation).toBe(false);

    // User preference 'last-view' opts out of auto-centring
    const optedOut = resolveInitialCameraIntent({
      hasExplicitTarget: false,
      permission: 'granted',
      startupPreference: 'last-view',
    });
    expect(optedOut.shouldAutoRequestLocation).toBe(false);
  });

  it('L06/L07: late GPS fix does not steal camera after user pan or explicit target, while Follow me pauses on pan', () => {
    expect(
      shouldMoveCameraForFix({
        intent: 'user_panned',
        mode: 'idle',
        followPausedByPan: false,
        isManualLocateResponse: false,
      })
    ).toBe(false);

    expect(
      shouldMoveCameraForFix({
        intent: 'explicit_target',
        mode: 'idle',
        followPausedByPan: false,
        isManualLocateResponse: false,
      })
    ).toBe(false);

    expect(
      shouldMoveCameraForFix({
        intent: 'following',
        mode: 'following',
        followPausedByPan: true,
        isManualLocateResponse: false,
      })
    ).toBe(false);

    expect(
      shouldMoveCameraForFix({
        intent: 'following',
        mode: 'following',
        followPausedByPan: false,
        isManualLocateResponse: false,
      })
    ).toBe(true);

    // Explicit My location tap always recenters
    expect(
      shouldMoveCameraForFix({
        intent: 'user_panned',
        mode: 'idle',
        followPausedByPan: true,
        isManualLocateResponse: true,
      })
    ).toBe(true);
  });

  it('L02/L03/L05: formats staleness, coarse/approximate accuracy, and separate failure diagnostics', () => {
    const now = 1_700_000_120_000;
    const coarseStale: LiveLocationFix = {
      lat: 0.3456,
      lng: 32.5825,
      accuracyM: 850,
      altitudeM: null,
      headingDeg: null,
      speedMps: null,
      timestampMs: now - 95_000,
      source: 'browser-network',
    };
    expect(isLocationFixStale(coarseStale, now)).toBe(true);
    expect(isLocationFixApproximate(coarseStale)).toBe(true);
    expect(formatAccuracyLabel(coarseStale)).toContain('Approximate');
    expect(formatFixAge(coarseStale, now)).toBe('1m ago');
    expect(zoomForFixAccuracy(850)).toBe(14);
    expect(zoomForFixAccuracy(8)).toBe(19);

    expect(classifyGeolocationError({ code: 1, message: 'User denied Geolocation' }).kind).toBe(
      'permission_denied'
    );
    expect(
      classifyGeolocationError({
        code: 1,
        message: 'Geolocation has been disabled in this document by permissions policy.',
      }).kind
    ).toBe('embedded_blocked');
    expect(classifyGeolocationError({ code: 3, message: 'Timeout expired' }).kind).toBe('timeout');
    expect(classifyGeolocationError({ code: 2, message: 'Position unavailable' }).kind).toBe(
      'position_unavailable'
    );
  });
});

describe('V3.0 Priority 2 — Exact Polygon Overlap & Coverage Engine (G01–G06, G14, G17, G18)', () => {
  // Authoritative planar fixtures:
  // A = [0,10]x[0,10] (100 m²)
  // B = [6,16]x[0,10] (100 m²) -> A∩B = 40 m²
  // C = [6,16]x[6,16] (100 m²) -> B∩C = 40 m², A∩C = 16 m², A∩B∩C = 16 m²
  // D = [10,20]x[0,10] (100 m²) -> shares edge x=10 with A (0 m² shared area!)
  // E = [10,20]x[10,20] (100 m²) -> shares single corner (10,10) with A (0 m² shared area!)
  // OuterWithHole = [0,20]x[0,20] with hole [4,16]x[4,16] (400 - 144 = 256 m²)
  // H = [6,14]x[6,14] (64 m²) strictly inside OuterWithHole's hole -> 0 m² overlap!

  it('G01/G02: treats shared boundary edges and shared corners as 0 m² (NOT overlap conflicts)', () => {
    const A = makePlanarParcel('p-A', 'Plot A', [rectRing(0, 0, 10, 10)]);
    const D = makePlanarParcel('p-D', 'Plot D (Shared Edge)', [rectRing(10, 0, 20, 10)]);
    const E = makePlanarParcel('p-E', 'Plot E (Shared Corner)', [rectRing(10, 10, 20, 20)]);

    const analysis = analyzePortfolioOverlaps([A, D, E], { coordinateSpace: 'planar-meters' });
    expect(analysis.checkComplete).toBe(true);
    expect(analysis.findings).toHaveLength(0);
    expect(analysis.touches.some((t) => t.classification === 'shared_edge')).toBe(true);
    expect(analysis.touches.some((t) => t.classification === 'shared_point')).toBe(true);
    expect(analysis.summedNetAreaM2).toBeCloseTo(300, 3);
    expect(analysis.uniqueCoveredAreaM2).toBeCloseTo(300, 3);
    expect(analysis.multiplyCoveredAreaM2).toBeCloseTo(0, 3);
  });

  it('G04: parcel strictly inside another parcel exclusion hole is disjoint (0 overlap)', () => {
    const outer = makePlanarParcel('p-outer', 'Outer Estate With Hole', [
      rectRing(0, 0, 20, 20),
      rectRing(4, 4, 16, 16, true),
    ]);
    const insideHole = makePlanarParcel('p-H', 'Inner Plot In Hole', [rectRing(6, 6, 14, 14)]);

    const analysis = analyzePortfolioOverlaps([outer, insideHole], {
      coordinateSpace: 'planar-meters',
    });
    expect(analysis.findings).toHaveLength(0);
    expect(analysis.summedNetAreaM2).toBeCloseTo(256 + 64, 3);
    expect(analysis.uniqueCoveredAreaM2).toBeCloseTo(320, 3);
  });

  it('G03/G05/G06: computes exact partial overlap, containment, duplicate footprint, union coverage, multiply-covered, and triple-covered footprints', () => {
    const A = makePlanarParcel('p-A', 'Plot A', [rectRing(0, 0, 10, 10)]);
    const B = makePlanarParcel('p-B', 'Plot B', [rectRing(6, 0, 16, 10)]);
    const C = makePlanarParcel('p-C', 'Plot C', [rectRing(6, 6, 16, 16)]);

    // Pair A + B -> shared 40 m², unique 160 m²
    const ab = analyzePortfolioOverlaps([A, B], { coordinateSpace: 'planar-meters' });
    expect(ab.findings).toHaveLength(1);
    expect(ab.findings[0].classification).toBe('partial_overlap');
    expect(ab.findings[0].sharedAreaM2).toBeCloseTo(40, 3);
    expect(ab.findings[0].pctOfA).toBeCloseTo(40, 1);
    expect(ab.summedNetAreaM2).toBeCloseTo(200, 3);
    expect(ab.uniqueCoveredAreaM2).toBeCloseTo(160, 3);
    expect(ab.multiplyCoveredAreaM2).toBeCloseTo(40, 3);
    expect(ab.tripleCoveredAreaM2).toBeCloseTo(0, 3);

    // Triple A + B + C -> sum 300, unique 220, multiply (>=2) 64, triple (>=3) 16
    const abc = analyzePortfolioOverlaps([A, B, C], { coordinateSpace: 'planar-meters' });
    expect(abc.findings).toHaveLength(3);
    expect(abc.summedNetAreaM2).toBeCloseTo(300, 3);
    expect(abc.uniqueCoveredAreaM2).toBeCloseTo(220, 3);
    expect(abc.multiplyCoveredAreaM2).toBeCloseTo(64, 3);
    expect(abc.tripleCoveredAreaM2).toBeCloseTo(16, 3);
    expect(abc.excessOvercountedAreaM2).toBeCloseTo(80, 3);

    // Containment + identical duplicate
    const inner = makePlanarParcel('p-in', 'Inner Plot', [rectRing(2, 2, 8, 8)]);
    const dupA = makePlanarParcel('p-dup', 'Duplicate A', [rectRing(0, 0, 10, 10)]);
    const contain = analyzePortfolioOverlaps([A, inner], { coordinateSpace: 'planar-meters' });
    expect(contain.findings[0].classification).toBe('containment');
    expect(contain.findings[0].containedParcelId).toBe('p-in');
    expect(contain.findings[0].sharedAreaM2).toBeCloseTo(36, 3);

    const dup = analyzePortfolioOverlaps([A, dupA], { coordinateSpace: 'planar-meters' });
    expect(dup.findings[0].classification).toBe('duplicate_footprint');
    expect(dup.findings[0].sharedAreaM2).toBeCloseTo(100, 3);
  });

  it('G14/G18: invalidates findingSignature on geometry edit even when overlap count is unchanged, scopes workspaces/archives, and replaces draft base without self-collision', () => {
    const A = makePlanarParcel('p-A', 'Plot A', [rectRing(0, 0, 10, 10)], { workspaceId: 'ws-1' });
    const B1 = makePlanarParcel('p-B', 'Plot B', [rectRing(6, 0, 16, 10)], { workspaceId: 'ws-1' });
    const B2 = makePlanarParcel('p-B', 'Plot B', [rectRing(5, 0, 15, 10)], { workspaceId: 'ws-1' });
    const otherWs = makePlanarParcel('p-other', 'Other WS', [rectRing(0, 0, 10, 10)], {
      workspaceId: 'ws-2',
    });
    const archived = makePlanarParcel('p-arch', 'Archived', [rectRing(0, 0, 10, 10)], {
      workspaceId: 'ws-1',
      archived: true,
    });

    const res1 = analyzePortfolioOverlaps([A, B1, otherWs, archived], {
      coordinateSpace: 'planar-meters',
      workspaceId: 'ws-1',
    });
    const res2 = analyzePortfolioOverlaps([A, B2, otherWs, archived], {
      coordinateSpace: 'planar-meters',
      workspaceId: 'ws-1',
    });

    expect(res1.distinctParcelCount).toBe(2);
    expect(res1.excludedCount).toBe(2);
    expect(res1.findings).toHaveLength(1);
    expect(res2.findings).toHaveLength(1);
    expect(res1.findingSignature).not.toBe(res2.findingSignature);

    // Draft replacing A must NOT collide with A itself
    const draftA = makePlanarParcel('p-A', 'Plot A Draft', [rectRing(0, 0, 10, 10)], {
      workspaceId: 'ws-1',
    });
    const withDraft = analyzePortfolioOverlaps([A], {
      coordinateSpace: 'planar-meters',
      workspaceId: 'ws-1',
      draftReplacement: { replacesParcelId: 'p-A', record: draftA },
    });
    expect(withDraft.findings).toHaveLength(0);
  });

  it('G17: evaluates 1,000 non-overlapping plots rapidly via sweep-line spatial index', () => {
    const plots: LocalParcelRecord[] = [];
    for (let idx = 0; idx < 1000; idx++) {
      const col = idx % 50;
      const row = Math.floor(idx / 50);
      const x0 = col * 20;
      const y0 = row * 20;
      plots.push(makePlanarParcel(`p-${idx}`, `Plot ${idx}`, [rectRing(x0, y0, x0 + 18, y0 + 18)]));
    }
    const t0 = performance.now();
    const res = analyzePortfolioOverlaps(plots, { coordinateSpace: 'planar-meters' });
    const elapsedMs = performance.now() - t0;

    expect(res.checkedParcelCount).toBe(1000);
    expect(res.findings).toHaveLength(0);
    expect(res.summedNetAreaM2).toBeCloseTo(1000 * 324, 1);
    expect(elapsedMs).toBeLessThan(2000);
  });
});

describe('V3.0 Priority 2 — Shared Interactive Boundary Editor (G07–G13, G16)', () => {
  it('G07: vertex drag moves only that vertex and creates one undo/redo step', () => {
    const parcel = makePlanarParcel('p-edit', 'Editable Plot', [rectRing(0, 0, 10, 10)]);
    const session0 = createBoundaryEditSession(parcel, { coordinateSpace: 'planar-meters' });
    const v1 = session0.present.parts[0].rings[0].vertices[1]; // (10, 0)

    const moved = commitDragGesture(session0, v1.vertexId, 14, 0);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;

    expect(moved.session.past).toHaveLength(1);
    expect(moved.session.present.parts[0].rings[0].vertices[1].lon).toBe(14);
    expect(moved.session.present.parts[0].rings[0].vertices[2].lon).toBe(10); // untouched!

    const evalAfter = evaluateBoundarySession(moved.session, [parcel]);
    expect(evalAfter.areaM2).toBeCloseTo(120, 3); // trapezoid: base 14 + top 10 / 2 * 10 = 120

    const undone = undoBoundaryEdit(moved.session);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.session.present.parts[0].rings[0].vertices[1].lon).toBe(10);

    const redone = redoBoundaryEdit(undone.session);
    expect(redone.ok).toBe(true);
    if (!redone.ok) return;
    expect(redone.session.present.parts[0].rings[0].vertices[1].lon).toBe(14);
  });

  it('G08: insert point on segment preserves footprint area and existing stable vertex IDs', () => {
    const parcel = makePlanarParcel('p-ins', 'Insert Plot', [rectRing(0, 0, 10, 10)]);
    const session0 = createBoundaryEditSession(parcel, { coordinateSpace: 'planar-meters' });
    const origIds = session0.present.parts[0].rings[0].vertices.map((v) => v.vertexId);

    const inserted = insertPointOnBoundaryEdge(
      session0,
      { partIndex: 0, ringIndex: 0, edgeIndex: 0 },
      [5, 0]
    );
    expect(inserted.ok).toBe(true);
    if (!inserted.ok) return;

    const verts = inserted.session.present.parts[0].rings[0].vertices;
    expect(verts).toHaveLength(5);
    // Original vertex IDs remain stable!
    for (const id of origIds) {
      expect(verts.some((v) => v.vertexId === id)).toBe(true);
    }
    const evalRes = evaluateBoundarySession(inserted.session, [parcel]);
    expect(evalRes.areaM2).toBeCloseTo(100, 3);
    expect(evalRes.perimeterM).toBeCloseTo(40, 3);
  });

  it('G09/G10: parallel edge resize moves outward/inward along unit normal for both CCW and CW rings and blocks if either endpoint is locked', () => {
    // Test BOTH CCW and CW winding so Outward ALWAYS adds land and Inward ALWAYS removes land
    for (const cw of [false, true]) {
      const parcel = makePlanarParcel(`p-par-${cw}`, 'Parallel Plot', [rectRing(0, 0, 10, 10, cw)]);
      const session0 = createBoundaryEditSession(parcel, { coordinateSpace: 'planar-meters' });

      // Move edge 0 outward by +5 m -> area increases from 100 m² to 150 m²!
      const outRes = offsetBoundaryEdgeParallel(
        session0,
        { partIndex: 0, ringIndex: 0, edgeIndex: 0 },
        5,
        'outward'
      );
      expect(outRes.ok).toBe(true);
      if (!outRes.ok) return;
      const evalOut = evaluateBoundarySession(outRes.session, [parcel]);
      expect(evalOut.areaM2).toBeCloseTo(150, 2);

      // Move edge 0 inward by 3 m -> area decreases from 100 m² to 70 m²!
      const inRes = offsetBoundaryEdgeParallel(
        session0,
        { partIndex: 0, ringIndex: 0, edgeIndex: 0 },
        3,
        'inward'
      );
      expect(inRes.ok).toBe(true);
      if (!inRes.ok) return;
      const evalIn = evaluateBoundarySession(inRes.session, [parcel]);
      expect(evalIn.areaM2).toBeCloseTo(70, 2);

      // G10: Lock one endpoint -> parallel edge resize MUST be blocked!
      const lockedVertId = session0.present.parts[0].rings[0].vertices[1].vertexId;
      const lockedSession = setVerticesLocked(session0, [lockedVertId], true);
      const blocked = offsetBoundaryEdgeParallel(
        lockedSession,
        { partIndex: 0, ringIndex: 0, edgeIndex: 0 },
        5,
        'outward'
      );
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) {
        expect(blocked.code).toBe('edge_endpoint_locked');
      }
    }
  });

  it('G11: vertex locks persist across save/reload and block move, delete, and server-side updates', () => {
    const parcel = makeWgs84Parcel('p-lock', 'Locked Plot', 32.58, 0.34, 0.001, 0.001);
    const session0 = createBoundaryEditSession(parcel);
    const targetId = session0.present.parts[0].rings[0].vertices[0].vertexId;

    const lockedSession = setVerticesLocked(session0, [targetId], true);

    // Move blocked
    const moveAttempt = moveBoundaryVertex(lockedSession, targetId, 32.585, 0.345);
    expect(moveAttempt.ok).toBe(false);
    if (!moveAttempt.ok) expect(moveAttempt.code).toBe('vertex_locked');

    // Delete blocked
    const delAttempt = deleteBoundaryVertices(lockedSession, [targetId]);
    expect(delAttempt.ok).toBe(false);
    if (!delAttempt.ok) expect(delAttempt.code).toBe('vertex_locked');

    // Save revision -> persists vertexMeta with locked=true
    const saved = buildSavedRevisionFromSession({
      session: lockedSession,
      baseParcel: parcel,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.vertexMeta.find((m) => m.vertexId === targetId)?.locked).toBe(true);

    // Reload into a brand-new edit session -> lock survives via LocalParcelRecord.metadata (keeping ParcelRevision v1 pure!)
    const reloadedParcel: LocalParcelRecord = {
      ...parcel,
      revision: saved.revision,
      metadata: {
        ...(parcel.metadata ?? {}),
        vertexMeta: saved.vertexMeta,
      } as LocalParcelRecord['metadata'],
    };
    const reloadedSession = createBoundaryEditSession(reloadedParcel);
    expect(
      reloadedSession.present.parts[0].rings[0].vertices.find((v) => v.vertexId === targetId)?.locked
    ).toBe(true);

    // Server-side lock check rejects stale/tampered geometry moving the locked vertex
    const tamperedParts = snapshotToParts(reloadedSession.present);
    tamperedParts[0][0][0] = [32.599, 0.399];
    tamperedParts[0][0][tamperedParts[0][0].length - 1] = [32.599, 0.399];
    const serverCheck = assertVertexLocksPreserved({
      existingMeta: saved.vertexMeta,
      candidateParts: tamperedParts,
    });
    expect(serverCheck.ok).toBe(false);
  });

  it('G12/G13: validates numeric coordinate edits strictly (rejects blank/malformed/out-of-range, preserves 0) and rejects self-crossing topology', () => {
    expect(parseNumericCoordinate('', 'lat').ok).toBe(false);
    expect(parseNumericCoordinate('   ', 'lon').ok).toBe(false);
    expect(parseNumericCoordinate('95.2', 'lat').ok).toBe(false);
    expect(parseNumericCoordinate('-185', 'lon').ok).toBe(false);
    expect(parseNumericCoordinate('-1.2 N', 'lat').ok).toBe(false);
    expect(parseNumericCoordinate('0°75\'10"N', 'lat').ok).toBe(false);

    // Valid zero MUST be preserved (never rejected as blank/falsy)
    const zeroLat = parseNumericCoordinate('0', 'lat');
    expect(zeroLat.ok).toBe(true);
    if (zeroLat.ok) expect(zeroLat.value).toBe(0);

    const zeroLon = parseNumericCoordinate('0.0', 'lon');
    expect(zeroLon.ok).toBe(true);
    if (zeroLon.ok) expect(zeroLon.value).toBe(0);

    // Valid DMS & UTM
    const dms = parseNumericCoordinate(`0°20'44.16"N`, 'lat');
    expect(dms.ok).toBe(true);
    if (dms.ok) expect(dms.value).toBeCloseTo(0.3456, 4);

    const utm = parseUtmPairInput({
      eastingRaw: '453542.1',
      northingRaw: '38201.4',
      zone: 36,
      hemisphere: 'N',
    });
    expect(utm.ok).toBe(true);

    // Self-crossing bowtie rejection (G13)
    const parcel = makePlanarParcel('p-bow', 'Bowtie Test', [rectRing(0, 0, 10, 10)]);
    const session0 = createBoundaryEditSession(parcel, { coordinateSpace: 'planar-meters' });
    const v1 = session0.present.parts[0].rings[0].vertices[1]; // (10, 0)
    // Dragging (10,0) across to (2, 15) creates self-crossing bowtie crossing edge (10,10)->(0,10)
    const crossed = moveBoundaryVertex(session0, v1.vertexId, 2, 15);
    expect(crossed.ok).toBe(false);
    if (!crossed.ok) expect(crossed.code).toBe('invalid_topology');

    // Validating snapshot directly confirms untouched session remains valid
    expect(validateEditableSnapshot(session0.present).valid).toBe(true);
    expect(snapshotToPersistedVertexMeta(session0.present)).toHaveLength(4);
  });
});
