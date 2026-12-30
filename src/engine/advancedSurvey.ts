import {
  computeGeodesicDirect,
  computeGeodesicLeg,
  computeRingGeodesic,
  normalizeGeometryToParts,
  pointInRing,
} from './surveyEngine';
import type {
  CornerEdgeRow,
  GnssSample,
  GnssWindowEvaluation,
  ParcelGeometry,
  ParcelRevision,
  Position,
  SubdivisionLot,
  SubdivisionResult,
  TraverseLegInput,
  TraverseSolution,
} from '../types/parcel';

// ============================================================================
// 1. WGS84 <-> UTM (Transverse Mercator, WGS84 Ellipsoid) & DMS Conversions
// ============================================================================
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const UTM_K0 = 0.9996;

export interface UtmCoordinate {
  easting: number;
  northing: number;
  zone: number;
  hemisphere: 'N' | 'S';
  epsg: number;
}

export function wgs84ToUtm(lon: number, lat: number): UtmCoordinate {
  const zone = Math.floor((lon + 180) / 6) + 1;
  const hemisphere: 'N' | 'S' = lat >= 0 ? 'N' : 'S';
  const epsg = (hemisphere === 'N' ? 32600 : 32700) + zone;

  const latRad = (lat * Math.PI) / 180;
  const lonRad = (lon * Math.PI) / 180;
  const lonOrigin = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const tanLat = Math.tan(latRad);

  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = WGS84_EP2 * cosLat * cosLat;
  const A = cosLat * (lonRad - lonOrigin);

  const M =
    WGS84_A *
    ((1 - WGS84_E2 / 4 - (3 * WGS84_E2 ** 2) / 64 - (5 * WGS84_E2 ** 3) / 256) * latRad -
      ((3 * WGS84_E2) / 8 + (3 * WGS84_E2 ** 2) / 32 + (45 * WGS84_E2 ** 3) / 1024) *
        Math.sin(2 * latRad) +
      ((15 * WGS84_E2 ** 2) / 256 + (45 * WGS84_E2 ** 3) / 1024) * Math.sin(4 * latRad) -
      ((35 * WGS84_E2 ** 3) / 3072) * Math.sin(6 * latRad));

  const easting =
    UTM_K0 *
      N *
      (A +
        ((1 - T + C) * A ** 3) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * WGS84_EP2) * A ** 5) / 120) +
    500000.0;

  let northing =
    UTM_K0 *
    (M +
      N *
        tanLat *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * A ** 4) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * WGS84_EP2) * A ** 6) / 720));

  if (lat < 0) northing += 10000000.0;

  return { easting, northing, zone, hemisphere, epsg };
}

export function utmToWgs84(
  easting: number,
  northing: number,
  zone: number,
  hemisphere: 'N' | 'S'
): Position {
  const x = easting - 500000.0;
  const y = hemisphere === 'S' ? northing - 10000000.0 : northing;
  const lonOrigin = (zone - 1) * 6 - 180 + 3;

  const M = y / UTM_K0;
  const mu =
    M /
    (WGS84_A *
      (1 - WGS84_E2 / 4 - (3 * WGS84_E2 ** 2) / 64 - (5 * WGS84_E2 ** 3) / 256));

  const e1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);

  const sinP = Math.sin(phi1);
  const cosP = Math.cos(phi1);
  const tanP = Math.tan(phi1);

  const N1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinP * sinP);
  const T1 = tanP * tanP;
  const C1 = WGS84_EP2 * cosP * cosP;
  const R1 = (WGS84_A * (1 - WGS84_E2)) / Math.pow(1 - WGS84_E2 * sinP * sinP, 1.5);
  const D = x / (N1 * UTM_K0);

  const latRad =
    phi1 -
    ((N1 * tanP) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * WGS84_EP2) * D ** 4) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * WGS84_EP2 - 3 * C1 * C1) *
          D ** 6) /
          720);

  const lonRad =
    (D -
      ((1 + 2 * T1 + C1) * D ** 3) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * WGS84_EP2 + 24 * T1 * T1) * D ** 5) /
        120) /
    cosP;

  return [lonOrigin + (lonRad * 180) / Math.PI, (latRad * 180) / Math.PI];
}

export function formatDms(deg: number, isLat: boolean): string {
  const hemi = isLat ? (deg >= 0 ? 'N' : 'S') : deg >= 0 ? 'E' : 'W';
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const minFloat = (abs - d) * 60;
  const m = Math.floor(minFloat);
  const s = (minFloat - m) * 60;
  return `${d}° ${String(m).padStart(2, '0')}' ${s.toFixed(2).padStart(5, '0')}" ${hemi}`;
}

export function dmsToDecimal(
  degrees: number,
  minutes: number,
  seconds: number,
  hemisphere: 'N' | 'S' | 'E' | 'W'
): number {
  const abs = Math.abs(degrees) + Math.abs(minutes) / 60 + Math.abs(seconds) / 3600;
  return hemisphere === 'S' || hemisphere === 'W' ? -abs : abs;
}

// ============================================================================
// 2. Stationary GNSS Occupation Window Evaluator (GPS03–GPS05)
// ============================================================================
export function evaluateGnssWindow(
  samples: GnssSample[],
  maxRadiusGateM: number
): GnssWindowEvaluation {
  if (samples.length === 0) {
    return {
      state: 'idle',
      acceptedCount: 0,
      totalCount: 0,
      inlierCount: 0,
      inlierRatio: 0,
      coverageSec: 0,
      medianRadiusM: null,
      maxResidualM: null,
      radialRmsM: null,
      endpointDriftM: null,
      center: null,
      reason: 'Start a stationary occupation over the marker to collect qualifying fixes.',
      inlierSampleIds: new Set(),
    };
  }

  // Screen valid samples within 15s window and max 10 samples (GPS04)
  const valid = samples.filter(
    (s) =>
      !s.mock &&
      Number.isFinite(s.lon) &&
      Number.isFinite(s.lat) &&
      s.reportedRadiusM > 0 &&
      s.reportedRadiusM <= maxRadiusGateM &&
      !s.rejectedReason
  );

  if (valid.length === 0) {
    return {
      state: 'acquiring',
      acceptedCount: 0,
      totalCount: samples.length,
      inlierCount: 0,
      inlierRatio: 0,
      coverageSec: 0,
      medianRadiusM: null,
      maxResidualM: null,
      radialRmsM: null,
      endpointDriftM: null,
      center: null,
      reason: `Waiting for fresh fixes within the ${maxRadiusGateM} m screening gate.`,
      inlierSampleIds: new Set(),
    };
  }

  const windowSamples = valid.slice(-10);
  const coverageSec =
    windowSamples.length >= 2
      ? (windowSamples[windowSamples.length - 1].elapsedMs - windowSamples[0].elapsedMs) /
        1000
      : 0;

  // Geodesic medoid: point minimizing summed geodesic distance to all others
  let medoidIdx = 0;
  let bestSum = Infinity;
  for (let i = 0; i < windowSamples.length; i++) {
    let sum = 0;
    for (let j = 0; j < windowSamples.length; j++) {
      if (i === j) continue;
      sum += computeGeodesicLeg(
        [windowSamples[i].lon, windowSamples[i].lat],
        [windowSamples[j].lon, windowSamples[j].lat]
      ).distanceM;
    }
    if (sum < bestSum) {
      bestSum = sum;
      medoidIdx = i;
    }
  }
  const medoid = windowSamples[medoidIdx];

  // Inliers within 2.5 m of medoid (GPS04)
  const inliers: GnssSample[] = [];
  const inlierIds = new Set<number>();
  for (const s of windowSamples) {
    const d = computeGeodesicLeg([medoid.lon, medoid.lat], [s.lon, s.lat]).distanceM;
    if (d <= 2.5) {
      inliers.push(s);
      inlierIds.add(s.id);
    }
  }

  const latestIncluded = inlierIds.has(windowSamples[windowSamples.length - 1].id);
  const inlierRatio = inliers.length / windowSamples.length;
  const inlierCoverageSec =
    inliers.length >= 2
      ? (inliers[inliers.length - 1].elapsedMs - inliers[0].elapsedMs) / 1000
      : 0;

  // Circular longitude mean & arithmetic latitude mean over inliers
  let sinLon = 0;
  let cosLon = 0;
  let sumLat = 0;
  for (const s of inliers) {
    const rad = (s.lon * Math.PI) / 180;
    sinLon += Math.sin(rad);
    cosLon += Math.cos(rad);
    sumLat += s.lat;
  }
  const center: Position | null =
    inliers.length > 0
      ? [(Math.atan2(sinLon, cosLon) * 180) / Math.PI, sumLat / inliers.length]
      : null;

  const residuals =
    center !== null
      ? inliers.map((s) => computeGeodesicLeg(center, [s.lon, s.lat]).distanceM)
      : [];
  const maxResidualM = residuals.length > 0 ? Math.max(...residuals) : null;
  const radialRmsM =
    residuals.length > 0
      ? Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / residuals.length)
      : null;

  const endpointDriftM =
    inliers.length >= 2
      ? computeGeodesicLeg(
          [inliers[0].lon, inliers[0].lat],
          [inliers[inliers.length - 1].lon, inliers[inliers.length - 1].lat]
        ).distanceM
      : 0;

  const sortedRadii = windowSamples.map((s) => s.reportedRadiusM).sort((a, b) => a - b);
  const medianRadiusM = sortedRadii[Math.floor(sortedRadii.length / 2)];

  let reason = 'Ready to mark corner. Hold steady or commit occupation.';
  let ready = true;

  if (inliers.length < 6) {
    ready = false;
    reason = `Hold still — ${inliers.length}/6 qualifying inliers collected.`;
  } else if (inlierRatio < 0.8) {
    ready = false;
    reason = `Cluster spread too wide (${Math.round(inlierRatio * 100)}% inliers; >= 80% required).`;
  } else if (inlierCoverageSec < 5) {
    ready = false;
    reason = `Hold still — ${inlierCoverageSec.toFixed(1)}s / 5.0s minimum coverage.`;
  } else if (!latestIncluded) {
    ready = false;
    reason = 'Latest fix fell outside 2.5 m medoid gate — awaiting steady reading.';
  } else if ((maxResidualM ?? 99) > 2.5 || endpointDriftM > 2.5) {
    ready = false;
    reason = 'Excessive drift detected (> 2.5 m) — remain stationary over beacon.';
  }

  return {
    state: ready ? 'ready' : 'sampling',
    acceptedCount: windowSamples.length,
    totalCount: samples.length,
    inlierCount: inliers.length,
    inlierRatio,
    coverageSec,
    medianRadiusM,
    maxResidualM,
    radialRmsM,
    endpointDriftM,
    center,
    reason,
    inlierSampleIds: inlierIds,
  };
}

// ============================================================================
// 3. Geodesic Traverse & Bowditch / Compass Rule Adjustment (CAP05)
// ============================================================================
export function solveGeodesicTraverse(
  start: Position,
  legs: TraverseLegInput[],
  declinationDeg: number
): TraverseSolution {
  const points: Position[] = [start];
  let current = start;
  let totalDistanceM = 0;

  for (const leg of legs) {
    if (!Number.isFinite(leg.distanceM) || leg.distanceM <= 0) continue;
    const trueBearing = (((leg.bearingDeg + declinationDeg) % 360) + 360) % 360;
    const next = computeGeodesicDirect(current, trueBearing, leg.distanceM);
    points.push(next);
    current = next;
    totalDistanceM += leg.distanceM;
  }

  const end = points[points.length - 1];
  const mis = computeGeodesicLeg(end, start);
  const misclosureM = points.length >= 2 ? mis.distanceM : 0;
  const precisionRatio =
    misclosureM > 0.0001 && totalDistanceM > 0
      ? `1 : ${Math.round(totalDistanceM / misclosureM).toLocaleString()}`
      : 'Closed (exact)';

  // Bowditch (Compass Rule) proportional adjustment for polygon corners
  const adjustedPoints: Position[] = [start];
  if (points.length >= 4 && totalDistanceM > 0) {
    const errLon = start[0] - end[0];
    const errLat = start[1] - end[1];
    let cumDist = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const legLen = computeGeodesicLeg(points[i - 1], points[i]).distanceM;
      cumDist += legLen;
      const frac = cumDist / totalDistanceM;
      adjustedPoints.push([points[i][0] + errLon * frac, points[i][1] + errLat * frac]);
    }
  } else {
    adjustedPoints.push(...points.slice(1));
  }

  return {
    points,
    misclosureM,
    misclosureBearingDeg: mis.bearingDeg,
    totalDistanceM,
    precisionRatio,
    adjustedPoints,
  };
}

// ============================================================================
// 4. Subdivision & Land-Use Planner Engine (SUB01, SUB02, V15)
// ============================================================================
export interface SubdivisionParams {
  mode: 'rectangular' | 'equal-area';
  lotWidthM: number;
  lotDepthM: number;
  targetCount: number;
  roadWidthM: number;
  feederRoadWidthM?: number;
  roadSide: 'none' | 'south' | 'north' | 'west' | 'east';
  roadNetworkMode?: 'perimeter-only' | 'auto-network';
  orientation: 'east-west' | 'north-south';
}

export function buildV15BenchmarkParcel(origin: Position = [32.5836, 0.34638]): ParcelRevision {
  // Exact 200 x 200 ft engineering square (60.96 m x 60.96 m) in Block B-North for V15 verification
  const sideM = 200 * 0.3048; // 60.96 m
  const p0: Position = origin;
  const p1 = computeGeodesicDirect(p0, 90, sideM);
  const p2 = computeGeodesicDirect(p1, 0, sideM);
  const p3 = computeGeodesicDirect(p0, 0, sideM);
  const ring: Position[] = [p0, p1, p2, p3, p0];
  const geo = computeRingGeodesic(ring);
  return {
    schemaVersion: 1,
    parcelId: '10ac1111-2222-4333-8444-555555555599',
    revisionId: '20ac1111-2222-4333-8444-555555555599',
    baseRevisionId: null,
    alias: 'V15 Benchmark (200 × 200 ft)',
    savedAt: '2026-12-29T09:30:00Z',
    methods: ['manual'],
    measurement: 'wgs84-geodesic-v1',
    status: 'indicative',
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
    metrics: {
      grossM2: Number(geo.absAreaM2.toFixed(6)),
      excludedM2: 0,
      netM2: Number(geo.absAreaM2.toFixed(6)),
      outerM: Number(geo.perimeterM.toFixed(6)),
      allEdgesM: Number(geo.perimeterM.toFixed(6)),
    },
  };
}

export function buildLargeEstateBenchmarkParcel(): ParcelRevision {
  // Synthetic 4.5-hectare estate (~240 m x 190 m) for large land survey & multi-row road network demonstration
  const widthM = 240;
  const depthM = 190;
  const p0: Position = [32.5812, 0.3452];
  const p1 = computeGeodesicDirect(p0, 90, widthM);
  const p2 = computeGeodesicDirect(p1, 0, depthM);
  const p3 = computeGeodesicDirect(p0, 0, depthM);
  const ring: Position[] = [p0, p1, p2, p3, p0];
  const geo = computeRingGeodesic(ring);
  return {
    schemaVersion: 1,
    parcelId: '30ac1111-2222-4333-8444-555555555577',
    revisionId: '40ac1111-2222-4333-8444-555555555577',
    baseRevisionId: null,
    alias: 'Ntinda Ridge Estate (4.56 ha)',
    savedAt: '2026-12-29T10:15:00Z',
    methods: ['gps', 'traverse'],
    measurement: 'wgs84-geodesic-v1',
    status: 'indicative',
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
    metrics: {
      grossM2: Number(geo.absAreaM2.toFixed(6)),
      excludedM2: 0,
      netM2: Number(geo.absAreaM2.toFixed(6)),
      outerM: Number(geo.perimeterM.toFixed(6)),
      allEdgesM: Number(geo.perimeterM.toFixed(6)),
    },
  };
}

// Sutherland-Hodgman polygon clipping against an axis-aligned rectangle in local ENU metres
function clipPolygonToRect(
  poly: [number, number][],
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): [number, number][] {
  const clipEdge = (
    pts: [number, number][],
    inside: (p: [number, number]) => boolean,
    intersect: (a: [number, number], b: [number, number]) => [number, number]
  ): [number, number][] => {
    if (pts.length === 0) return [];
    const out: [number, number][] = [];
    let s = pts[pts.length - 1];
    for (const e of pts) {
      const eIn = inside(e);
      const sIn = inside(s);
      if (eIn) {
        if (!sIn) out.push(intersect(s, e));
        out.push(e);
      } else if (sIn) {
        out.push(intersect(s, e));
      }
      s = e;
    }
    return out;
  };

  let res = poly;
  res = clipEdge(
    res,
    (p) => p[0] >= minX,
    (a, b) => [minX, a[1] + ((minX - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]
  );
  res = clipEdge(
    res,
    (p) => p[0] <= maxX,
    (a, b) => [maxX, a[1] + ((maxX - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]
  );
  res = clipEdge(
    res,
    (p) => p[1] >= minY,
    (a, b) => [a[0] + ((minY - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), minY]
  );
  res = clipEdge(
    res,
    (p) => p[1] <= maxY,
    (a, b) => [a[0] + ((maxY - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), maxY]
  );
  return res;
}

function polygonArea2D(pts: [number, number][]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

// Compute shared collinear boundary length (metres) between two polygons in ENU space
function sharedEdgeOverlapM(
  polyA: [number, number][],
  polyB: [number, number][]
): number {
  const EPS = 0.08;
  let overlap = 0;
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    const adx = a2[0] - a1[0];
    const ady = a2[1] - a1[1];
    const alen = Math.hypot(adx, ady);
    if (alen < 1e-4) continue;
    const ux = adx / alen;
    const uy = ady / alen;

    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      const bdx = b2[0] - b1[0];
      const bdy = b2[1] - b1[1];
      const blen = Math.hypot(bdx, bdy);
      if (blen < 1e-4) continue;

      // Parallel check
      const crossDir = Math.abs(ux * (bdy / blen) - uy * (bdx / blen));
      if (crossDir > 0.02) continue;

      // Perpendicular distance from b1 to line a1-a2
      const perpDist = Math.abs((b1[0] - a1[0]) * uy - (b1[1] - a1[1]) * ux);
      if (perpDist > EPS) continue;

      // Project b1 and b2 onto a1->a2
      const t1 = (b1[0] - a1[0]) * ux + (b1[1] - a1[1]) * uy;
      const t2 = (b2[0] - a1[0]) * ux + (b2[1] - a1[1]) * uy;
      const lo = Math.max(0, Math.min(t1, t2));
      const hi = Math.min(alen, Math.max(t1, t2));
      if (hi - lo > 0.05) {
        overlap += hi - lo;
      }
    }
  }
  return overlap;
}

export function runSubdivisionPlanner(
  geometry: ParcelGeometry,
  params: SubdivisionParams
): SubdivisionResult {
  const parts = normalizeGeometryToParts(geometry);
  const warnings: string[] = [];

  if (parts.length === 0 || parts[0].length === 0) {
    return {
      parentAreaM2: 0,
      roadAreaM2: 0,
      developableAreaM2: 0,
      allocatedLotsAreaM2: 0,
      residualAreaM2: 0,
      reconciliationDiffM2: 0,
      reconciliationToleranceM2: 0.01,
      reconciled: false,
      lots: [],
      accessAudit: {
        totalBuildableLots: 0,
        lotsWithRoadAccess: 0,
        landlockedCount: 0,
        allLotsServed: true,
        roadSegmentCount: 0,
        roadSharePct: 0,
      },
      warnings: ['Parent parcel has no valid exterior ring.'],
    };
  }

  if (parts.length > 1) {
    warnings.push(
      'Subdivision planner operates on Part 1 exterior envelope; additional parts are excluded from this scenario.'
    );
  }
  if (parts[0].length > 1) {
    warnings.push(
      'Parent parcel contains exclusion holes; confirm setback clearances against holes before adoption.'
    );
  }

  const ext = parts[0][0].slice(0, -1);
  const origin = ext[0];
  const mPerDegLat = computeGeodesicLeg(origin, [origin[0], origin[1] + 0.001]).distanceM * 1000;
  const mPerDegLon = computeGeodesicLeg(origin, [origin[0] + 0.001, origin[1]]).distanceM * 1000;

  const toEnu = (p: Position): [number, number] => [
    (p[0] - origin[0]) * mPerDegLon,
    (p[1] - origin[1]) * mPerDegLat,
  ];
  const fromEnu = (xy: [number, number]): Position => [
    origin[0] + xy[0] / mPerDegLon,
    origin[1] + xy[1] / mPerDegLat,
  ];

  const parentEnu = ext.map(toEnu);
  const parentAreaM2 = polygonArea2D(parentEnu);

  const xs = parentEnu.map((p) => p[0]);
  const ys = parentEnu.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const networkMode = params.roadNetworkMode ?? 'perimeter-only';
  const lots: SubdivisionLot[] = [];
  const roadEnuRecords: { label: string; poly: [number, number][] }[] = [];
  const lotEnuRecords: { lotIndex: number; poly: [number, number][] }[] = [];

  let devMinX = minX;
  let devMaxX = maxX;
  let devMinY = minY;
  let devMaxY = maxY;
  let roadAreaM2 = 0;

  const addRoadSegment = (
    id: string,
    label: string,
    role: 'spine' | 'feeder' | 'perimeter',
    rMinX: number,
    rMinY: number,
    rMaxX: number,
    rMaxY: number,
    sourcePoly: [number, number][]
  ): number => {
    const clipped = clipPolygonToRect(sourcePoly, rMinX, rMinY, rMaxX, rMaxY);
    const area = polygonArea2D(clipped);
    if (clipped.length >= 3 && area > 0.01) {
      const closed = [...clipped.map(fromEnu), fromEnu(clipped[0])];
      lots.push({
        id,
        label,
        kind: 'road',
        roadRole: role,
        corners: closed,
        areaM2: area,
        widthM: rMaxX - rMinX,
        depthM: rMaxY - rMinY,
        hasRoadAccess: true,
        roadFrontageM: 0,
        accessRoadLabel: null,
      });
      roadEnuRecords.push({ label, poly: clipped });
      roadAreaM2 += area;
      return area;
    }
    return 0;
  };

  // 1. Primary Access Road / Collector Spine Reservation
  const effectiveRoadSide =
    networkMode === 'auto-network' && params.roadSide === 'none'
      ? 'west'
      : params.roadSide;
  const spineW =
    networkMode === 'auto-network'
      ? Math.max(3.5, params.roadWidthM > 0 ? params.roadWidthM : 6.096)
      : Math.max(0, params.roadWidthM);

  if (effectiveRoadSide !== 'none' && spineW > 0) {
    let rMinX = minX;
    let rMaxX = maxX;
    let rMinY = minY;
    let rMaxY = maxY;

    if (effectiveRoadSide === 'south') {
      rMaxY = Math.min(maxY, minY + spineW);
      devMinY = rMaxY;
    } else if (effectiveRoadSide === 'north') {
      rMinY = Math.max(minY, maxY - spineW);
      devMaxY = rMinY;
    } else if (effectiveRoadSide === 'west') {
      rMaxX = Math.min(maxX, minX + spineW);
      devMinX = rMaxX;
    } else if (effectiveRoadSide === 'east') {
      rMinX = Math.max(minX, maxX - spineW);
      devMaxX = rMinX;
    }

    const role = networkMode === 'auto-network' ? 'spine' : 'perimeter';
    const label =
      networkMode === 'auto-network'
        ? `Main Spine Road (${spineW.toFixed(1)} m)`
        : `Access Road Reserve (${spineW.toFixed(2)} m)`;

    addRoadSegment('road-spine', label, role, rMinX, rMinY, rMaxX, rMaxY, parentEnu);
  }

  const devPoly = clipPolygonToRect(parentEnu, devMinX, devMinY, devMaxX, devMaxY);
  let allocatedLotsAreaM2 = 0;
  let residualAreaM2 = 0;
  let lotCounter = 1;
  let resCounter = 1;

  const pushParcelCell = (
    clipped: [number, number][],
    w: number,
    d: number,
    isFullPlot: boolean
  ) => {
    const area = polygonArea2D(clipped);
    if (clipped.length < 3 || area < 0.05) return;
    const closed = [...clipped.map(fromEnu), fromEnu(clipped[0])];
    const idx = lots.length;
    if (isFullPlot) {
      allocatedLotsAreaM2 += area;
      lots.push({
        id: `lot-${lotCounter}`,
        label: `Lot ${lotCounter}`,
        kind: 'lot',
        corners: closed,
        areaM2: area,
        widthM: w,
        depthM: d,
        hasRoadAccess: false,
        roadFrontageM: 0,
        accessRoadLabel: null,
      });
      lotCounter++;
    } else {
      residualAreaM2 += area;
      lots.push({
        id: `res-${resCounter}`,
        label: `Residual ${resCounter}`,
        kind: 'residual',
        corners: closed,
        areaM2: area,
        widthM: w,
        depthM: d,
        hasRoadAccess: false,
        roadFrontageM: 0,
        accessRoadLabel: null,
      });
      resCounter++;
    }
    lotEnuRecords.push({ lotIndex: idx, poly: clipped });
  };

  const remainingPolyArea = polygonArea2D(devPoly);

  if (remainingPolyArea <= 0.01) {
    warnings.push('Road reservation consumes the entire developable envelope.');
  } else if (params.mode === 'rectangular') {
    const cellW = Math.max(1, params.lotWidthM);
    const cellD = Math.max(1, params.lotDepthM);
    const targetFullArea = cellW * cellD;

    if (networkMode === 'auto-network') {
      // Universal Double-Loaded Road Network: guarantees 100% direct road frontage for every lot row/column
      const feederW = Math.max(3.5, params.feederRoadWidthM ?? 6.096);
      const horizontalFeeders =
        effectiveRoadSide === 'west' || effectiveRoadSide === 'east';

      if (horizontalFeeders) {
        // Horizontal feeder lanes branch orthogonally from West/East Spine Road
        const cols = Math.ceil((devMaxX - devMinX - 1e-4) / cellW);
        let y = devMinY;
        let prevWasRoad = false;
        let feederIdx = 1;

        while (y < devMaxY - 0.05) {
          const rem = devMaxY - y;
          if (!prevWasRoad) {
            if (rem > cellD + feederW + 0.5) {
              // Emit a full lot row, immediately followed by a feeder lane serving both sides
              const yRowEnd = y + cellD;
              for (let c = 0; c < cols; c++) {
                const x0 = devMinX + c * cellW;
                const x1 = Math.min(devMaxX, x0 + cellW);
                if (x1 - x0 < 0.01) continue;
                const clipped = clipPolygonToRect(devPoly, x0, y, x1, yRowEnd);
                const area = polygonArea2D(clipped);
                const w = x1 - x0;
                const d = yRowEnd - y;
                const isFull =
                  area >= targetFullArea * 0.992 &&
                  w >= cellW * 0.995 &&
                  d >= cellD * 0.995;
                pushParcelCell(clipped, w, d, isFull);
              }
              const yRoadEnd = Math.min(devMaxY, yRowEnd + feederW);
              addRoadSegment(
                `road-feeder-${feederIdx}`,
                `Feeder Lane ${feederIdx} (${feederW.toFixed(1)} m)`,
                'feeder',
                devMinX,
                yRowEnd,
                devMaxX,
                yRoadEnd,
                devPoly
              );
              feederIdx++;
              y = yRoadEnd;
              prevWasRoad = true;
            } else if (rem > feederW + 1.0) {
              // Place feeder lane first so the final lot row/residual strip fronts it cleanly
              const yRoadEnd = y + feederW;
              addRoadSegment(
                `road-feeder-${feederIdx}`,
                `Feeder Lane ${feederIdx} (${feederW.toFixed(1)} m)`,
                'feeder',
                devMinX,
                y,
                devMaxX,
                yRoadEnd,
                devPoly
              );
              feederIdx++;
              for (let c = 0; c < cols; c++) {
                const x0 = devMinX + c * cellW;
                const x1 = Math.min(devMaxX, x0 + cellW);
                if (x1 - x0 < 0.01) continue;
                const clipped = clipPolygonToRect(devPoly, x0, yRoadEnd, x1, devMaxY);
                const area = polygonArea2D(clipped);
                const w = x1 - x0;
                const d = devMaxY - yRoadEnd;
                const isFull =
                  area >= targetFullArea * 0.992 &&
                  w >= cellW * 0.995 &&
                  d >= cellD * 0.995;
                pushParcelCell(clipped, w, d, isFull);
              }
              y = devMaxY;
              prevWasRoad = false;
            } else {
              // Narrow perimeter strip <= feederW + 1 m -> designate as road/utility verge so no landlocked lot is created
              addRoadSegment(
                `road-verge-${feederIdx}`,
                `Perimeter Access Verge (${rem.toFixed(1)} m)`,
                'feeder',
                devMinX,
                y,
                devMaxX,
                devMaxY,
                devPoly
              );
              y = devMaxY;
              prevWasRoad = true;
            }
          } else {
            // Directly north of an existing Feeder Lane -> this row already has south road frontage
            const yRowEnd = Math.min(devMaxY, y + cellD);
            for (let c = 0; c < cols; c++) {
              const x0 = devMinX + c * cellW;
              const x1 = Math.min(devMaxX, x0 + cellW);
              if (x1 - x0 < 0.01) continue;
              const clipped = clipPolygonToRect(devPoly, x0, y, x1, yRowEnd);
              const area = polygonArea2D(clipped);
              const w = x1 - x0;
              const d = yRowEnd - y;
              const isFull =
                area >= targetFullArea * 0.992 &&
                w >= cellW * 0.995 &&
                d >= cellD * 0.995;
              pushParcelCell(clipped, w, d, isFull);
            }
            y = yRowEnd;
            prevWasRoad = false;
          }
        }
      } else {
        // Vertical feeder lanes branch orthogonally from South/North Spine Road
        const rows = Math.ceil((devMaxY - devMinY - 1e-4) / cellD);
        let x = devMinX;
        let prevWasRoad = false;
        let feederIdx = 1;

        while (x < devMaxX - 0.05) {
          const rem = devMaxX - x;
          if (!prevWasRoad) {
            if (rem > cellW + feederW + 0.5) {
              const xColEnd = x + cellW;
              for (let r = 0; r < rows; r++) {
                const y0 = devMinY + r * cellD;
                const y1 = Math.min(devMaxY, y0 + cellD);
                if (y1 - y0 < 0.01) continue;
                const clipped = clipPolygonToRect(devPoly, x, y0, xColEnd, y1);
                const area = polygonArea2D(clipped);
                const w = xColEnd - x;
                const d = y1 - y0;
                const isFull =
                  area >= targetFullArea * 0.992 &&
                  w >= cellW * 0.995 &&
                  d >= cellD * 0.995;
                pushParcelCell(clipped, w, d, isFull);
              }
              const xRoadEnd = Math.min(devMaxX, xColEnd + feederW);
              addRoadSegment(
                `road-feeder-${feederIdx}`,
                `Feeder Lane ${feederIdx} (${feederW.toFixed(1)} m)`,
                'feeder',
                xColEnd,
                devMinY,
                xRoadEnd,
                devMaxY,
                devPoly
              );
              feederIdx++;
              x = xRoadEnd;
              prevWasRoad = true;
            } else if (rem > feederW + 1.0) {
              const xRoadEnd = x + feederW;
              addRoadSegment(
                `road-feeder-${feederIdx}`,
                `Feeder Lane ${feederIdx} (${feederW.toFixed(1)} m)`,
                'feeder',
                x,
                devMinY,
                xRoadEnd,
                devMaxY,
                devPoly
              );
              feederIdx++;
              for (let r = 0; r < rows; r++) {
                const y0 = devMinY + r * cellD;
                const y1 = Math.min(devMaxY, y0 + cellD);
                if (y1 - y0 < 0.01) continue;
                const clipped = clipPolygonToRect(devPoly, xRoadEnd, y0, devMaxX, y1);
                const area = polygonArea2D(clipped);
                const w = devMaxX - xRoadEnd;
                const d = y1 - y0;
                const isFull =
                  area >= targetFullArea * 0.992 &&
                  w >= cellW * 0.995 &&
                  d >= cellD * 0.995;
                pushParcelCell(clipped, w, d, isFull);
              }
              x = devMaxX;
              prevWasRoad = false;
            } else {
              addRoadSegment(
                `road-verge-${feederIdx}`,
                `Perimeter Access Verge (${rem.toFixed(1)} m)`,
                'feeder',
                x,
                devMinY,
                devMaxX,
                devMaxY,
                devPoly
              );
              x = devMaxX;
              prevWasRoad = true;
            }
          } else {
            const xColEnd = Math.min(devMaxX, x + cellW);
            for (let r = 0; r < rows; r++) {
              const y0 = devMinY + r * cellD;
              const y1 = Math.min(devMaxY, y0 + cellD);
              if (y1 - y0 < 0.01) continue;
              const clipped = clipPolygonToRect(devPoly, x, y0, xColEnd, y1);
              const area = polygonArea2D(clipped);
              const w = xColEnd - x;
              const d = y1 - y0;
              const isFull =
                area >= targetFullArea * 0.992 &&
                w >= cellW * 0.995 &&
                d >= cellD * 0.995;
              pushParcelCell(clipped, w, d, isFull);
            }
            x = xColEnd;
            prevWasRoad = false;
          }
        }
      }
    } else {
      // Standard perimeter-only rectangular grid (used for V15 benchmark verification)
      const cols = Math.ceil((devMaxX - devMinX - 1e-4) / cellW);
      const rows = Math.ceil((devMaxY - devMinY - 1e-4) / cellD);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x0 = devMinX + c * cellW;
          const x1 = Math.min(devMaxX, x0 + cellW);
          const y0 = devMinY + r * cellD;
          const y1 = Math.min(devMaxY, y0 + cellD);
          if (x1 - x0 < 0.01 || y1 - y0 < 0.01) continue;

          const clipped = clipPolygonToRect(devPoly, x0, y0, x1, y1);
          const area = polygonArea2D(clipped);
          if (clipped.length < 3 || area < 0.05) continue;

          const w = x1 - x0;
          const d = y1 - y0;
          const isFullPlot =
            area >= targetFullArea * 0.992 &&
            w >= cellW * 0.995 &&
            d >= cellD * 0.995;

          pushParcelCell(clipped, w, d, isFullPlot);
        }
      }
    }

    if (lotCounter === 1) {
      warnings.push(
        `No full ${cellW.toFixed(2)} m × ${cellD.toFixed(2)} m footprint fits inside the developable area; all fragments marked as residuals.`
      );
    }
  } else {
    // Equal-area strip sweep with bounded bisection (SUB02 step 3)
    // In auto-network mode, align sweep perpendicular to spine road so EVERY strip fronts the spine road!
    const count = Math.max(2, Math.min(24, Math.round(params.targetCount)));
    const isEW =
      networkMode === 'auto-network'
        ? effectiveRoadSide === 'south' || effectiveRoadSide === 'north'
        : params.orientation === 'east-west';
    const targetPerLot = remainingPolyArea / count;
    let prevCut = isEW ? devMinX : devMinY;
    const endBound = isEW ? devMaxX : devMaxY;

    for (let i = 1; i <= count; i++) {
      let cut = endBound;
      if (i < count) {
        let lo = prevCut;
        let hi = endBound;
        for (let iter = 0; iter < 32; iter++) {
          const mid = (lo + hi) / 2;
          const strip = isEW
            ? clipPolygonToRect(devPoly, prevCut, devMinY, mid, devMaxY)
            : clipPolygonToRect(devPoly, devMinX, prevCut, devMaxX, mid);
          const a = polygonArea2D(strip);
          if (a < targetPerLot) lo = mid;
          else hi = mid;
        }
        cut = (lo + hi) / 2;
      }

      const strip = isEW
        ? clipPolygonToRect(devPoly, prevCut, devMinY, cut, devMaxY)
        : clipPolygonToRect(devPoly, devMinX, prevCut, devMaxX, cut);
      const area = polygonArea2D(strip);
      if (strip.length >= 3 && area > 0.05) {
        pushParcelCell(
          strip,
          isEW ? cut - prevCut : devMaxX - devMinX,
          isEW ? devMaxY - devMinY : cut - prevCut,
          true
        );
      }
      prevCut = cut;
    }
  }

  // Geometric Road Frontage Audit for every buildable lot and residual
  let totalBuildableLots = 0;
  let lotsWithRoadAccess = 0;
  for (const rec of lotEnuRecords) {
    const lot = lots[rec.lotIndex];
    let bestFrontage = 0;
    let bestRoadLabel: string | null = null;
    let totalFrontage = 0;
    for (const road of roadEnuRecords) {
      const shared = sharedEdgeOverlapM(rec.poly, road.poly);
      if (shared >= 0.4) {
        totalFrontage += shared;
        if (shared > bestFrontage) {
          bestFrontage = shared;
          bestRoadLabel = road.label;
        }
      }
    }
    lot.roadFrontageM = Number(totalFrontage.toFixed(2));
    lot.hasRoadAccess = totalFrontage >= 0.4;
    lot.accessRoadLabel = bestRoadLabel;
    totalBuildableLots++;
    if (lot.hasRoadAccess) lotsWithRoadAccess++;
  }

  const landlockedCount = Math.max(0, totalBuildableLots - lotsWithRoadAccess);
  if (landlockedCount > 0 && networkMode !== 'auto-network') {
    warnings.push(
      `${landlockedCount} lot${landlockedCount === 1 ? '' : 's'} have no direct road frontage. Switch to Universal Road Network to guarantee road access to every plot.`
    );
  }

  const developableAreaM2 = Math.max(0, parentAreaM2 - roadAreaM2);
  const totalAccounted = roadAreaM2 + allocatedLotsAreaM2 + residualAreaM2;
  const reconciliationDiffM2 = Math.abs(parentAreaM2 - totalAccounted);
  const reconciliationToleranceM2 = Math.max(0.01, 0.000001 * parentAreaM2);

  return {
    parentAreaM2,
    roadAreaM2,
    developableAreaM2,
    allocatedLotsAreaM2,
    residualAreaM2,
    reconciliationDiffM2,
    reconciliationToleranceM2,
    reconciled: reconciliationDiffM2 <= reconciliationToleranceM2,
    lots,
    accessAudit: {
      totalBuildableLots,
      lotsWithRoadAccess,
      landlockedCount,
      allLotsServed: landlockedCount === 0 && totalBuildableLots > 0,
      roadSegmentCount: roadEnuRecords.length,
      roadSharePct: parentAreaM2 > 0 ? (roadAreaM2 / parentAreaM2) * 100 : 0,
    },
    warnings,
  };
}

// ============================================================================
// 4B. Architectural Setback / Inward Buffer Generator (CAD & GIS)
// ============================================================================
export function computeInwardSetbackRing(
  exteriorRing: Position[],
  setbackM: number
): { ring: Position[]; areaM2: number } {
  const open =
    exteriorRing.length > 1 &&
    exteriorRing[0][0] === exteriorRing[exteriorRing.length - 1][0] &&
    exteriorRing[0][1] === exteriorRing[exteriorRing.length - 1][1]
      ? exteriorRing.slice(0, -1)
      : exteriorRing;
  if (open.length < 3 || setbackM <= 0) {
    const closed = open.length >= 3 ? [...open, open[0]] : [];
    return {
      ring: closed,
      areaM2: closed.length >= 4 ? computeRingGeodesic(closed).absAreaM2 : 0,
    };
  }

  const origin = open[0];
  const mPerDegLat = computeGeodesicLeg(origin, [origin[0], origin[1] + 0.001]).distanceM * 1000;
  const mPerDegLon = computeGeodesicLeg(origin, [origin[0] + 0.001, origin[1]]).distanceM * 1000;

  const enu: [number, number][] = open.map((p) => [
    (p[0] - origin[0]) * mPerDegLon,
    (p[1] - origin[1]) * mPerDegLat,
  ]);

  // Ensure CCW winding in ENU for inward left-normal calculation
  let signed = 0;
  for (let i = 0; i < enu.length; i++) {
    const a = enu[i];
    const b = enu[(i + 1) % enu.length];
    signed += a[0] * b[1] - b[0] * a[1];
  }
  const ccw = signed >= 0 ? enu : enu.slice().reverse();

  // Compute offset lines and intersect consecutive shifted edges
  const n = ccw.length;
  const offsetEdges: { p1: [number, number]; p2: [number, number] }[] = [];
  for (let i = 0; i < n; i++) {
    const a = ccw[i];
    const b = ccw[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    // Left-hand inward normal for CCW polygon
    const nx = -dy / len;
    const ny = dx / len;
    offsetEdges.push({
      p1: [a[0] + nx * setbackM, a[1] + ny * setbackM],
      p2: [b[0] + nx * setbackM, b[1] + ny * setbackM],
    });
  }

  if (offsetEdges.length < 3) return { ring: [], areaM2: 0 };

  const inset: [number, number][] = [];
  for (let i = 0; i < offsetEdges.length; i++) {
    const e1 = offsetEdges[(i - 1 + offsetEdges.length) % offsetEdges.length];
    const e2 = offsetEdges[i];
    const x1 = e1.p1[0];
    const y1 = e1.p1[1];
    const x2 = e1.p2[0];
    const y2 = e1.p2[1];
    const x3 = e2.p1[0];
    const y3 = e2.p1[1];
    const x4 = e2.p2[0];
    const y4 = e2.p2[1];
    const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(denom) < 1e-8) {
      inset.push(e2.p1);
    } else {
      const px =
        ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / denom;
      const py =
        ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / denom;
      inset.push([px, py]);
    }
  }

  // Verify inset polygon didn't invert (setback larger than parcel half-width)
  let insetSigned = 0;
  for (let i = 0; i < inset.length; i++) {
    const a = inset[i];
    const b = inset[(i + 1) % inset.length];
    insetSigned += a[0] * b[1] - b[0] * a[1];
  }
  if (insetSigned <= 1e-3) return { ring: [], areaM2: 0 };

  const ringWgs: Position[] = inset.map(([x, y]) => [
    origin[0] + x / mPerDegLon,
    origin[1] + y / mPerDegLat,
  ]);
  const closed = [...ringWgs, ringWgs[0]];
  return {
    ring: closed,
    areaM2: computeRingGeodesic(closed).absAreaM2,
  };
}

// ============================================================================
// 4C. NMEA-0183 GNSS / RTK Receiver Sentence Parser ($GPGGA / $GNGGA)
// ============================================================================
export function parseNmeaSentence(raw: string): import('../types/parcel').NmeaFixSummary | null {
  const line = raw.trim();
  if (!line.startsWith('$')) return null;

  // Verify optional XOR checksum (*XX)
  const starIdx = line.indexOf('*');
  let body = line.slice(1);
  if (starIdx !== -1) {
    body = line.slice(1, starIdx);
    const expectedHex = line.slice(starIdx + 1, starIdx + 3).toUpperCase();
    let xor = 0;
    for (let i = 0; i < body.length; i++) xor ^= body.charCodeAt(i);
    const actualHex = xor.toString(16).toUpperCase().padStart(2, '0');
    if (expectedHex.length === 2 && actualHex !== expectedHex) {
      return null;
    }
  }

  const fields = body.split(',');
  const talkerType = fields[0]?.toUpperCase() ?? '';
  if (!talkerType.endsWith('GGA') || fields.length < 12) return null;

  const parseNmeaDeg = (val: string, hemi: string): number | null => {
    if (!val || !hemi) return null;
    const dot = val.indexOf('.');
    const degDigits = dot >= 4 ? dot - 2 : 2;
    const deg = Number(val.slice(0, degDigits));
    const mins = Number(val.slice(degDigits));
    if (!Number.isFinite(deg) || !Number.isFinite(mins)) return null;
    const dec = deg + mins / 60;
    return hemi === 'S' || hemi === 'W' ? -dec : dec;
  };

  const lat = parseNmeaDeg(fields[2], fields[3]);
  const lon = parseNmeaDeg(fields[4], fields[5]);
  if (lat === null || lon === null) return null;

  const qCode = Number(fields[6]) || 0;
  const qualityMap: Record<number, import('../types/parcel').NmeaFixSummary['fixQuality']> = {
    0: 'Invalid',
    1: 'GPS SPS',
    2: 'DGPS',
    3: 'PPS',
    4: 'RTK Fixed',
    5: 'RTK Float',
    6: 'Estimated',
  };
  const fixQuality = qualityMap[qCode] ?? 'Invalid';
  const satellites = Number(fields[7]) || 0;
  const hdop = fields[8] ? Number(fields[8]) : null;
  const altitudeM = fields[9] ? Number(fields[9]) : null;
  const geoidSepM = fields[11] ? Number(fields[11]) : null;

  // Indicative horizontal accuracy estimate based on NMEA quality indicator & HDOP
  const baseSigma =
    qCode === 4 ? 0.02 : qCode === 5 ? 0.35 : qCode === 2 ? 0.8 : qCode === 1 ? 3.2 : 15;
  const estimatedAccuracyM = Number((baseSigma * Math.max(0.7, hdop ?? 1)).toFixed(3));

  const rawTime = fields[1] ?? '';
  const utcTime =
    rawTime.length >= 6
      ? `${rawTime.slice(0, 2)}:${rawTime.slice(2, 4)}:${rawTime.slice(4, 6)} UTC`
      : 'Unknown';

  return {
    valid: qCode > 0,
    sentenceType: 'GGA',
    lon,
    lat,
    fixQuality,
    fixQualityCode: qCode,
    satellites,
    hdop: Number.isFinite(hdop) ? hdop : null,
    altitudeM: Number.isFinite(altitudeM) ? altitudeM : null,
    geoidSepM: Number.isFinite(geoidSepM) ? geoidSepM : null,
    estimatedAccuracyM,
    utcTime,
  };
}

// ============================================================================
// 5. Multi-Format Local File Exchange (GeoJSON, KML, Formula-Safe CSV)
// ============================================================================
function escapeCsvCell(val: string | number): string {
  const s = String(val);
  // Defend against spreadsheet formula injection (IO04)
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportRevisionToCsv(revision: ParcelRevision, edges: CornerEdgeRow[]): string {
  const header = [
    'ParcelAlias',
    'ParcelID',
    'RevisionID',
    'Part',
    'Ring',
    'CornerSeq',
    'Longitude_WGS84',
    'Latitude_WGS84',
    'UTM_Zone',
    'UTM_Easting_m',
    'UTM_Northing_m',
    'OutgoingLength_m',
    'TrueBearing_deg',
    'InteriorAngle_deg',
    'Methods',
    'Status',
  ];
  const rows = edges.map((e) => {
    const utm = wgs84ToUtm(e.longitude, e.latitude);
    return [
      revision.alias,
      revision.parcelId,
      revision.revisionId,
      e.partIndex,
      e.ringKind === 'exterior' ? 'exterior' : `hole_${e.ringIndex}`,
      e.sequence,
      e.longitude.toFixed(7),
      e.latitude.toFixed(7),
      `${utm.zone}${utm.hemisphere}`,
      utm.easting.toFixed(3),
      utm.northing.toFixed(3),
      e.outgoingLengthM.toFixed(3),
      e.trueBearingDeg.toFixed(2),
      e.interiorAngleDeg !== null ? e.interiorAngleDeg.toFixed(2) : '',
      revision.methods.join(';'),
      revision.status,
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [header.join(','), ...rows].join('\n');
}

export function exportRevisionToGeoJson(revision: ParcelRevision): string {
  return JSON.stringify(
    {
      type: 'Feature',
      id: revision.parcelId,
      properties: {
        schemaVersion: revision.schemaVersion,
        parcelId: revision.parcelId,
        revisionId: revision.revisionId,
        alias: revision.alias,
        savedAt: revision.savedAt,
        methods: revision.methods,
        measurement: revision.measurement,
        status: revision.status,
        ...revision.metrics,
      },
      geometry: revision.geometry,
    },
    null,
    2
  );
}

export function exportRevisionToKml(revision: ParcelRevision): string {
  const parts = normalizeGeometryToParts(revision.geometry);
  const escapeXml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const ringToCoords = (ring: Position[]) =>
    ring.map((p) => `${p[0].toFixed(7)},${p[1].toFixed(7)},0`).join(' ');

  const polygonsXml = parts
    .map((poly) => {
      const outer = `<outerBoundaryIs><LinearRing><coordinates>${ringToCoords(poly[0])}</coordinates></LinearRing></outerBoundaryIs>`;
      const inners = poly
        .slice(1)
        .map(
          (hole) =>
            `<innerBoundaryIs><LinearRing><coordinates>${ringToCoords(hole)}</coordinates></LinearRing></innerBoundaryIs>`
        )
        .join('\n          ');
      return `        <Polygon>\n          ${outer}${inners ? `\n          ${inners}` : ''}\n        </Polygon>`;
    })
    .join('\n');

  const geomXml =
    parts.length > 1
      ? `<MultiGeometry>\n${polygonsXml}\n      </MultiGeometry>`
      : polygonsXml.trim();

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(revision.alias)}</name>
    <description>Markstone indicative measurement (${revision.measurement}) · Net Area: ${revision.metrics.netM2.toFixed(2)} m²</description>
    <Placemark>
      <name>${escapeXml(revision.alias)}</name>
      ${geomXml}
    </Placemark>
  </Document>
</kml>`;
}

export function parseKmlToGeometry(xmlText: string): { ok: true; geometry: ParcelGeometry; name?: string } | { ok: false; error: string } {
  // Reject external entities / DOCTYPE per IO safety rules
  if (/<!DOCTYPE|<!ENTITY/i.test(xmlText)) {
    return { ok: false, error: 'XML DOCTYPE/ENTITY declarations are rejected for security.' };
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    return { ok: false, error: 'Malformed KML XML document.' };
  }

  const name = doc.querySelector('Placemark > name')?.textContent?.trim() || doc.querySelector('Document > name')?.textContent?.trim();
  const polyEls = Array.from(doc.getElementsByTagName('Polygon'));
  if (polyEls.length === 0) {
    return { ok: false, error: 'No <Polygon> elements found in KML file.' };
  }

  const parseCoords = (text: string): Position[] =>
    text
      .trim()
      .split(/\s+/)
      .map((tuple) => {
        const [lonS, latS] = tuple.split(',');
        return [Number(lonS), Number(latS)] as Position;
      })
      .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));

  const parts: Position[][][] = [];
  for (const polyEl of polyEls) {
    const outerEl = polyEl.getElementsByTagName('outerBoundaryIs')[0];
    const outerCoordsEl = outerEl?.getElementsByTagName('coordinates')[0];
    if (!outerCoordsEl?.textContent) continue;
    const rings: Position[][] = [parseCoords(outerCoordsEl.textContent)];
    const innerEls = Array.from(polyEl.getElementsByTagName('innerBoundaryIs'));
    for (const inner of innerEls) {
      const cEl = inner.getElementsByTagName('coordinates')[0];
      if (cEl?.textContent) rings.push(parseCoords(cEl.textContent));
    }
    parts.push(rings);
  }

  if (parts.length === 0) {
    return { ok: false, error: 'KML polygons contained no parseable coordinates.' };
  }

  return {
    ok: true,
    name,
    geometry:
      parts.length === 1
        ? { type: 'Polygon', coordinates: parts[0] }
        : { type: 'MultiPolygon', coordinates: parts },
  };
}

export function parseCsvToCorners(csvText: string): { ok: true; corners: Position[] } | { ok: false; error: string } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) {
    return { ok: false, error: 'CSV requires at least 3 coordinate rows.' };
  }

  const firstCells = lines[0].split(',').map((c) => c.trim().replace(/^"|"$/g, '').toLowerCase());
  const hasHeader = firstCells.some((c) => c.includes('lon') || c.includes('lat') || c.includes('x'));
  let lonIdx = 0;
  let latIdx = 1;
  let startRow = 0;

  if (hasHeader) {
    startRow = 1;
    const foundLon = firstCells.findIndex((c) => c.includes('lon') || c === 'x');
    const foundLat = firstCells.findIndex((c) => c.includes('lat') || c === 'y');
    if (foundLon >= 0 && foundLat >= 0) {
      lonIdx = foundLon;
      latIdx = foundLat;
    }
  }

  const corners: Position[] = [];
  for (let i = startRow; i < lines.length; i++) {
    const cells = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const lon = Number(cells[lonIdx]);
    const lat = Number(cells[latIdx]);
    if (Number.isFinite(lon) && Number.isFinite(lat)) {
      corners.push([lon, lat]);
    }
  }

  if (corners.length < 3) {
    return { ok: false, error: 'Could not parse at least 3 finite [longitude, latitude] rows from CSV.' };
  }
  // Drop redundant closing row if identical to first
  if (
    corners.length > 3 &&
    corners[0][0] === corners[corners.length - 1][0] &&
    corners[0][1] === corners[corners.length - 1][1]
  ) {
    corners.pop();
  }
  return { ok: true, corners };
}

export function isPointInsideRing(pt: Position, ring: Position[]): boolean {
  return pointInRing(pt, ring);
}
