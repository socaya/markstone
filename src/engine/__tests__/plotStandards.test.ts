import { describe, expect, it } from 'vitest';
import {
  createBoundaryEditSession,
  setVerticesLocked,
  trimSessionOverlapAgainstPortfolio,
  undoBoundaryEdit,
} from '../boundaryEditor';
import {
  UGANDA_PLOT_PRESETS,
  buildRoadCorridorFromCenterline,
  checkCandidateRingOverlaps,
  generateStandardPlotRing,
  snapPointToNeighborBoundaries,
  trimOverlapAgainstPortfolio,
} from '../plotStandards';
import {
  METRES_PER_FOOT,
  buildRevisionFromParts,
  computeGeodesicLeg,
  computeRingGeodesic,
} from '../surveyEngine';
import type { LocalParcelRecord, MapLayerRecord, Position } from '../../types/parcel';

function makeParcel(id: string, alias: string, openRing: Position[]): LocalParcelRecord {
  const closed = [...openRing, openRing[0]];
  const { revision } = buildRevisionFromParts({
    parcelId: id,
    alias,
    parts: [[closed]],
    methods: ['map'],
  });
  return {
    id,
    workspaceId: 'ws-uganda-test',
    origin: 'local-draft',
    sourceLabel: 'Synthetic Test Fixture',
    revision,
    history: [revision],
  };
}

describe('Uganda Standard Plots, Road Marking & Overlap Prevention', () => {
  const kampalaCenter: Position = [32.5825, 0.3136];

  it('generates an accurate Uganda 50 x 100 ft standard plot (~464.5 m² / 11.5 decimals)', () => {
    const preset = UGANDA_PLOT_PRESETS.find((p) => p.id === 'ug-50x100');
    expect(preset).toBeDefined();
    const ring = generateStandardPlotRing(
      kampalaCenter,
      preset!.widthFt * METRES_PER_FOOT,
      preset!.lengthFt * METRES_PER_FOOT,
      0
    );
    expect(ring).toHaveLength(4);
    const closed = [...ring, ring[0]];
    const geom = computeRingGeodesic(closed);
    // 50 ft * 100 ft = 15.24 m * 30.48 m = 464.5152 m²
    expect(geom.absAreaM2).toBeGreaterThan(460);
    expect(geom.absAreaM2).toBeLessThan(469);

    const leg0 = computeGeodesicLeg(ring[0], ring[1]).distanceM;
    const leg1 = computeGeodesicLeg(ring[1], ring[2]).distanceM;
    const lengths = [leg0, leg1].sort((a, b) => a - b);
    expect(lengths[0]).toBeCloseTo(15.24, 1);
    expect(lengths[1]).toBeCloseTo(30.48, 1);
  });

  it('preserves edge lengths and area when rotated to 45° bearing', () => {
    const ring45 = generateStandardPlotRing(
      kampalaCenter,
      50 * METRES_PER_FOOT,
      100 * METRES_PER_FOOT,
      45
    );
    const geom = computeRingGeodesic([...ring45, ring45[0]]);
    expect(geom.absAreaM2).toBeGreaterThan(460);
    expect(geom.absAreaM2).toBeLessThan(469);
  });

  it('builds a valid buffered road corridor polygon and centerline GeoJSON', () => {
    const roadCenterline: Position[] = [
      [32.5820, 0.3136],
      [32.5825, 0.3136],
      [32.5828, 0.3139],
    ];
    const corridor = buildRoadCorridorFromCenterline(roadCenterline, 9, 'Access Road');
    expect(corridor).not.toBeNull();
    expect(corridor!.lengthM).toBeGreaterThan(80);
    expect(corridor!.areaM2).toBeGreaterThan(700);
    expect(corridor!.corridorRing.length).toBeGreaterThanOrEqual(5);
    expect(corridor!.geojson.features).toHaveLength(2);
    expect(corridor!.geojson.features[0].geometry.type).toBe('Polygon');
    expect(corridor!.geojson.features[1].geometry.type).toBe('LineString');
  });

  it('snaps points within 2.0 m to neighboring plot vertices or edges and ignores distant points', () => {
    const neighborRing = generateStandardPlotRing(
      kampalaCenter,
      50 * METRES_PER_FOOT,
      100 * METRES_PER_FOOT,
      0
    );
    const neighbor = makeParcel('p-neighbor', 'Plot A', neighborRing);

    // 0.8 m north of corner 0 (~0.000007 deg)
    const nearCorner: Position = [neighborRing[0][0], neighborRing[0][1] + 0.000007];
    const snapHit = snapPointToNeighborBoundaries(nearCorner, [neighbor], 2.0);
    expect(snapHit.snapped).toBe(true);
    expect(snapHit.snapKind).toBe('vertex');
    expect(snapHit.neighborAlias).toBe('Plot A');
    expect(snapHit.position[0]).toBeCloseTo(neighborRing[0][0], 6);

    // 25 m away (~0.00022 deg)
    const farPoint: Position = [neighborRing[0][0] + 0.00022, neighborRing[0][1] + 0.00022];
    const snapMiss = snapPointToNeighborBoundaries(farPoint, [neighbor], 2.0);
    expect(snapMiss.snapped).toBe(false);
    expect(snapMiss.snapKind).toBe('none');
  });

  it('detects and trims exact overlaps against both neighbor parcels and marked road reserves', () => {
    const plotA = makeParcel(
      'p-a',
      'Plot A',
      generateStandardPlotRing(kampalaCenter, 15.24, 30.48, 0)
    );

    // Shift Plot B east by 10 m so it overlaps Plot A by ~5.24 m × 30.48 m (~160 m²)
    const shiftedCenter: Position = [kampalaCenter[0] + 10 / 111320, kampalaCenter[1]];
    const candidateB = generateStandardPlotRing(shiftedCenter, 15.24, 30.48, 0);

    const before = checkCandidateRingOverlaps(candidateB, [plotA]);
    expect(before.hasOverlap).toBe(true);
    expect(before.totalOverlapM2).toBeGreaterThan(100);

    const trimmed = trimOverlapAgainstPortfolio(candidateB, [plotA]);
    expect(trimmed.ok).toBe(true);
    if (!trimmed.ok) return;
    expect(trimmed.removedAreaM2).toBeGreaterThan(100);

    const after = checkCandidateRingOverlaps(trimmed.trimmedOpenRing, [plotA]);
    expect(after.hasOverlap).toBe(false);
    expect(after.totalOverlapM2).toBeLessThan(0.05);

    // Now test against a marked road reserve GeoJSON layer cutting across the top edge
    const roadCorridor = buildRoadCorridorFromCenterline(
      [
        [shiftedCenter[0] - 0.0003, shiftedCenter[1] + 14 / 111320],
        [shiftedCenter[0] + 0.0003, shiftedCenter[1] + 14 / 111320],
      ],
      6,
      'Estate Road'
    );
    const roadLayer: MapLayerRecord = {
      id: 'layer-road-1',
      workspaceId: 'ws-uganda-test',
      name: 'Estate Road (6 m)',
      layerType: 'geojson',
      sourceUrl: '',
      visible: true,
      opacity: 0.55,
      color: '#475569',
      offlineCachedTiles: 0,
      createdAtUtc: '2026-06-01T00:00:00Z',
      geojson: roadCorridor!.geojson,
    };

    const roadOverlap = checkCandidateRingOverlaps(trimmed.trimmedOpenRing, [plotA], {
      mapLayers: [roadLayer],
    });
    expect(roadOverlap.hasOverlap).toBe(true);

    const trimmedRoad = trimOverlapAgainstPortfolio(trimmed.trimmedOpenRing, [plotA], {
      mapLayers: [roadLayer],
    });
    expect(trimmedRoad.ok).toBe(true);
    if (trimmedRoad.ok) {
      const cleanCheck = checkCandidateRingOverlaps(trimmedRoad.trimmedOpenRing, [plotA], {
        mapLayers: [roadLayer],
      });
      expect(cleanCheck.hasOverlap).toBe(false);
    }
  });

  it('trimSessionOverlapAgainstPortfolio supports undo and protects locked monuments', () => {
    const plotA = makeParcel(
      'p-a',
      'Plot A',
      generateStandardPlotRing(kampalaCenter, 15.24, 30.48, 0)
    );
    const shiftedCenter: Position = [kampalaCenter[0] + 10 / 111320, kampalaCenter[1]];
    const plotB = makeParcel(
      'p-b',
      'Plot B',
      generateStandardPlotRing(shiftedCenter, 15.24, 30.48, 0)
    );

    const session = createBoundaryEditSession(plotB);
    const unlockedTrim = trimSessionOverlapAgainstPortfolio(session, [plotA, plotB]);
    expect(unlockedTrim.ok).toBe(true);
    if (unlockedTrim.ok) {
      expect(unlockedTrim.session.past.length).toBe(1);
      const undone = undoBoundaryEdit(unlockedTrim.session);
      expect(undone.ok).toBe(true);
    }

    // Lock all vertices on Plot B — trimming would move locked corners and must be blocked
    const allVertexIds = session.present.parts[0].rings[0].vertices.map((v) => v.vertexId);
    const lockedSession = setVerticesLocked(session, allVertexIds, true);
    const blockedTrim = trimSessionOverlapAgainstPortfolio(lockedSession, [plotA, plotB]);
    expect(blockedTrim.ok).toBe(false);
    if (!blockedTrim.ok) {
      expect(blockedTrim.code).toBe('vertex_locked');
    }
  });
});
