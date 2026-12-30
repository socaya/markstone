// Markstone Geodesy, COGO, Arc 1960 CRS, Topology Overlap Detector,
// Target-Area Splitter, Area Discrepancy Parser, and AutoCAD DXF Exporter.

import polygonClipping, {
  type MultiPolygon as ClipMultiPolygon,
  type Pair as ClipPair,
  type Ring as ClipRing,
} from 'polygon-clipping';
import {
  utmToWgs84,
  wgs84ToUtm,
  type UtmCoordinate,
} from './advancedSurvey';
import {
  buildRevisionFromParts,
  computeGeodesicDirect,
  computeGeodesicLeg,
  computeRingGeodesic,
  normalizeGeometryToParts,
} from './surveyEngine';
import type { LocalParcelRecord, ParcelRevision, Position } from '../types/parcel';

function segmentsProperlyIntersect(a: Position, b: Position, c: Position, d: Position): boolean {
  const orient = (p: Position, q: Position, r: Position) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const eps = 1e-12;
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps));
}

// ============================================================================
// 1. Arc 1960 (Clarke 1880 Mod) <-> WGS84 (East Africa 3-Parameter Molodensky/Helmert)
// EPSG:4210 (Arc 1960 Geographic) & EPSG:21096 (Arc 1960 / UTM Zone 36N)
// Standard NIMA/EPSG East Africa mean shift: dX = -160 m, dY = -6 m, dZ = -302 m
// ============================================================================
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);

const CLARKE_A = 6378249.145;
const CLARKE_F = 1 / 293.465;
const CLARKE_E2 = CLARKE_F * (2 - CLARKE_F);

// Arc 1960 -> WGS84 shifts (meters)
const ARC1960_DX = -160.0;
const ARC1960_DY = -6.0;
const ARC1960_DZ = -302.0;

function geodeticToEcef(lonDeg: number, latDeg: number, h: number, a: number, e2: number) {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
  return {
    x: (N + h) * cosLat * Math.cos(lon),
    y: (N + h) * cosLat * Math.sin(lon),
    z: (N * (1 - e2) + h) * sinLat,
  };
}

function ecefToGeodetic(x: number, y: number, z: number, a: number, e2: number) {
  const lon = Math.atan2(y, x);
  const p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - e2));
  for (let i = 0; i < 6; i++) {
    const sinLat = Math.sin(lat);
    const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
    lat = Math.atan2(z + e2 * N * sinLat, p);
  }
  return {
    lon: (lon * 180) / Math.PI,
    lat: (lat * 180) / Math.PI,
  };
}

export function wgs84ToArc1960Geo(lon: number, lat: number): { lon: number; lat: number } {
  const ecef = geodeticToEcef(lon, lat, 0, WGS84_A, WGS84_E2);
  return ecefToGeodetic(
    ecef.x - ARC1960_DX,
    ecef.y - ARC1960_DY,
    ecef.z - ARC1960_DZ,
    CLARKE_A,
    CLARKE_E2
  );
}

export function arc1960GeoToWgs84(lon: number, lat: number): { lon: number; lat: number } {
  const ecef = geodeticToEcef(lon, lat, 0, CLARKE_A, CLARKE_E2);
  return ecefToGeodetic(
    ecef.x + ARC1960_DX,
    ecef.y + ARC1960_DY,
    ecef.z + ARC1960_DZ,
    WGS84_A,
    WGS84_E2
  );
}

export function wgs84ToArc1960Utm(lon: number, lat: number): UtmCoordinate {
  const arcGeo = wgs84ToArc1960Geo(lon, lat);
  const utm = wgs84ToUtm(arcGeo.lon, arcGeo.lat);
  const epsg = utm.hemisphere === 'N' ? 21060 + utm.zone : 21000 + utm.zone;
  return { ...utm, epsg };
}

export function arc1960UtmToWgs84(
  easting: number,
  northing: number,
  zone: number,
  hemisphere: 'N' | 'S'
): Position {
  const [arcLon, arcLat] = utmToWgs84(easting, northing, zone, hemisphere);
  const wgs = arc1960GeoToWgs84(arcLon, arcLat);
  return [Number(wgs.lon.toFixed(7)), Number(wgs.lat.toFixed(7))];
}

// ============================================================================
// 2. COGO Solvers: Inverse, Direct, Bearing-Bearing & Distance-Distance
//    Intersection, and 3-Point Tienstra Resection
// ============================================================================
export interface CogoInverseResult {
  distanceM: number;
  forwardBearingDeg: number;
  backBearingDeg: number;
  deltaEastingM: number;
  deltaNorthingM: number;
}

export function solveCogoInverse(from: Position, to: Position): CogoInverseResult {
  const leg = computeGeodesicLeg(from, to);
  const backBearingDeg = (leg.bearingDeg + 180) % 360;
  const u1 = wgs84ToUtm(from[0], from[1]);
  const u2 = wgs84ToUtm(to[0], to[1]);
  return {
    distanceM: leg.distanceM,
    forwardBearingDeg: leg.bearingDeg,
    backBearingDeg,
    deltaEastingM: u2.easting - u1.easting,
    deltaNorthingM: u2.northing - u1.northing,
  };
}

export function solveCogoDirect(
  from: Position,
  bearingDeg: number,
  distanceM: number
): Position {
  return computeGeodesicDirect(from, bearingDeg, distanceM);
}

export interface CogoIntersectionResult {
  ok: boolean;
  point?: Position;
  pointAlt?: Position;
  utm?: UtmCoordinate;
  error?: string;
}

export function solveBearingBearingIntersection(
  p1: Position,
  bearing1Deg: number,
  p2: Position,
  bearing2Deg: number
): CogoIntersectionResult {
  const u1 = wgs84ToUtm(p1[0], p1[1]);
  const u2 = wgs84ToUtm(p2[0], p2[1]);
  const a1 = (bearing1Deg * Math.PI) / 180;
  const a2 = (bearing2Deg * Math.PI) / 180;
  const dx1 = Math.sin(a1);
  const dy1 = Math.cos(a1);
  const dx2 = Math.sin(a2);
  const dy2 = Math.cos(a2);

  const det = dx1 * (-dy2) - dy1 * (-dx2);
  if (Math.abs(det) < 1e-8) {
    return { ok: false, error: 'Bearings are parallel or collinear — no unique intersection.' };
  }
  const rx = u2.easting - u1.easting;
  const ry = u2.northing - u1.northing;
  const t = (rx * (-dy2) - ry * (-dx2)) / det;
  const easting = u1.easting + t * dx1;
  const northing = u1.northing + t * dy1;
  const pt = utmToWgs84(easting, northing, u1.zone, u1.hemisphere);
  return {
    ok: true,
    point: pt,
    utm: { easting, northing, zone: u1.zone, hemisphere: u1.hemisphere, epsg: u1.epsg },
  };
}

export function solveDistanceDistanceIntersection(
  p1: Position,
  r1M: number,
  p2: Position,
  r2M: number
): CogoIntersectionResult {
  const u1 = wgs84ToUtm(p1[0], p1[1]);
  const u2 = wgs84ToUtm(p2[0], p2[1]);
  const dx = u2.easting - u1.easting;
  const dy = u2.northing - u1.northing;
  const d = Math.hypot(dx, dy);

  if (d < 1e-6) {
    return { ok: false, error: 'Control points are identical.' };
  }
  if (d > r1M + r2M || d < Math.abs(r1M - r2M)) {
    return { ok: false, error: `Circles do not intersect (baseline ${d.toFixed(2)} m).` };
  }

  const a = (r1M * r1M - r2M * r2M + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1M * r1M - a * a));
  const xm = u1.easting + (a * dx) / d;
  const ym = u1.northing + (a * dy) / d;

  const e1 = xm + (h * dy) / d;
  const n1 = ym - (h * dx) / d;
  const e2 = xm - (h * dy) / d;
  const n2 = ym + (h * dx) / d;

  const pt1 = utmToWgs84(e1, n1, u1.zone, u1.hemisphere);
  const pt2 = utmToWgs84(e2, n2, u1.zone, u1.hemisphere);
  return {
    ok: true,
    point: pt1,
    pointAlt: pt2,
    utm: { easting: e1, northing: n1, zone: u1.zone, hemisphere: u1.hemisphere, epsg: u1.epsg },
  };
}

// 3-Point Resection using two observed horizontal angles (alpha = angle A-P-B, beta = angle B-P-C)
// Solved via Tienstra's formula in local UTM plane
export function solveThreePointResection(
  ptA: Position,
  ptB: Position,
  ptC: Position,
  angleAPB_Deg: number,
  angleBPC_Deg: number
): CogoIntersectionResult {
  const uA = wgs84ToUtm(ptA[0], ptA[1]);
  const uB = wgs84ToUtm(ptB[0], ptB[1]);
  const uC = wgs84ToUtm(ptC[0], ptC[1]);

  const alpha = (angleAPB_Deg * Math.PI) / 180;
  const beta = (angleBPC_Deg * Math.PI) / 180;
  if (alpha <= 0 || beta <= 0 || alpha + beta >= Math.PI * 2) {
    return { ok: false, error: 'Observed horizontal angles must be positive and < 360°.' };
  }

  // Interior angles of triangle ABC
  const vAB = [uB.easting - uA.easting, uB.northing - uA.northing];
  const vAC = [uC.easting - uA.easting, uC.northing - uA.northing];
  const vBA = [-vAB[0], -vAB[1]];
  const vBC = [uC.easting - uB.easting, uC.northing - uB.northing];
  const vCA = [-vAC[0], -vAC[1]];
  const vCB = [-vBC[0], -vBC[1]];

  const angleBetween = (u: number[], v: number[]) => {
    const dot = u[0] * v[0] + u[1] * v[1];
    const mag = Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]);
    if (mag < 1e-9) return 0;
    return Math.acos(Math.max(-1, Math.min(1, dot / mag)));
  };

  const A = angleBetween(vAB, vAC);
  const B = angleBetween(vBA, vBC);
  const C = angleBetween(vCA, vCB);

  const gamma = 2 * Math.PI - alpha - beta;
  const cot = (x: number) => 1 / Math.tan(x);

  const denom1 = cot(A) - cot(beta);
  const denom2 = cot(B) - cot(gamma);
  const denom3 = cot(C) - cot(alpha);

  if (Math.abs(denom1) < 1e-7 || Math.abs(denom2) < 1e-7 || Math.abs(denom3) < 1e-7) {
    return {
      ok: false,
      error: 'Station lies on or near the danger circle passing through A, B, and C.',
    };
  }

  const k1 = 1 / denom1;
  const k2 = 1 / denom2;
  const k3 = 1 / denom3;
  const kSum = k1 + k2 + k3;

  if (Math.abs(kSum) < 1e-9) {
    return { ok: false, error: 'Degenerate resection geometry (danger circle).' };
  }

  const easting = (k1 * uA.easting + k2 * uB.easting + k3 * uC.easting) / kSum;
  const northing = (k1 * uA.northing + k2 * uB.northing + k3 * uC.northing) / kSum;
  const pt = utmToWgs84(easting, northing, uA.zone, uA.hemisphere);
  return {
    ok: true,
    point: pt,
    utm: { easting, northing, zone: uA.zone, hemisphere: uA.hemisphere, epsg: uA.epsg },
  };
}

// ============================================================================
// 3. Target-Area Parcel Splitter (Exact Binary Search Clipping in Local UTM)
// ============================================================================
function clipPolygonHalfPlane(
  poly: [number, number][],
  axis: 'x' | 'y',
  cutVal: number,
  keepLess: boolean
): [number, number][] {
  if (poly.length < 3) return [];
  const inside = (p: [number, number]) =>
    axis === 'x' ? (keepLess ? p[0] <= cutVal : p[0] >= cutVal) : keepLess ? p[1] <= cutVal : p[1] >= cutVal;
  const intersect = (a: [number, number], b: [number, number]): [number, number] => {
    if (axis === 'x') {
      const t = Math.abs(b[0] - a[0]) < 1e-12 ? 0 : (cutVal - a[0]) / (b[0] - a[0]);
      return [cutVal, a[1] + t * (b[1] - a[1])];
    }
    const t = Math.abs(b[1] - a[1]) < 1e-12 ? 0 : (cutVal - a[1]) / (b[1] - a[1]);
    return [a[0] + t * (b[0] - a[0]), cutVal];
  };

  const out: [number, number][] = [];
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const currIn = inside(curr);
    const prevIn = inside(prev);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
  }
  return out;
}

function planarArea(poly: [number, number][]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) * 0.5;
}

export interface TargetAreaSplitResult {
  ok: boolean;
  error?: string;
  carvedRevision?: ParcelRevision;
  remainderRevision?: ParcelRevision;
  carvedAreaM2?: number;
  remainderAreaM2?: number;
  errorPct?: number;
}

export function splitParcelByTargetArea(
  parent: ParcelRevision,
  targetAreaM2: number,
  axis: 'east-west' | 'north-south',
  carveLabel = 'Carved Lot A',
  remainderLabel = 'Remainder Lot B'
): TargetAreaSplitResult {
  const parts = normalizeGeometryToParts(parent.geometry);
  if (parts.length === 0 || parts[0][0].length < 4) {
    return { ok: false, error: 'Parent parcel has no valid exterior ring.' };
  }
  const ring = parts[0][0].slice(0, -1);
  const utmPts = ring.map(([lon, lat]) => wgs84ToUtm(lon, lat));
  const zone = utmPts[0].zone;
  const hemisphere = utmPts[0].hemisphere;
  const poly: [number, number][] = utmPts.map((u) => [u.easting, u.northing]);
  const totalArea = planarArea(poly);

  if (targetAreaM2 <= 1 || targetAreaM2 >= totalArea - 1) {
    return {
      ok: false,
      error: `Target area must be strictly between 1 m² and ${(totalArea - 1).toFixed(1)} m².`,
    };
  }

  const clipAxis: 'x' | 'y' = axis === 'north-south' ? 'x' : 'y';
  const coords = poly.map((p) => (clipAxis === 'x' ? p[0] : p[1]));
  let lo = Math.min(...coords);
  let hi = Math.max(...coords);

  for (let iter = 0; iter < 48; iter++) {
    const mid = (lo + hi) * 0.5;
    const clipped = clipPolygonHalfPlane(poly, clipAxis, mid, true);
    const area = planarArea(clipped);
    if (area < targetAreaM2) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const cut = (lo + hi) * 0.5;
  const partA = clipPolygonHalfPlane(poly, clipAxis, cut, true);
  const partB = clipPolygonHalfPlane(poly, clipAxis, cut, false);
  if (partA.length < 3 || partB.length < 3) {
    return { ok: false, error: 'Split produced a degenerate polygon.' };
  }

  const toOpenWgs = (pts: [number, number][]): Position[] =>
    pts.map(([e, n]) => utmToWgs84(e, n, zone, hemisphere));

  const openA = toOpenWgs(partA);
  const openB = toOpenWgs(partB);

  const builtA = buildRevisionFromParts({
    alias: carveLabel,
    methods: ['manual'],
    parts: [[openA]],
  });
  const builtB = buildRevisionFromParts({
    alias: remainderLabel,
    methods: ['manual'],
    parts: [[openB]],
  });

  const carvedAreaM2 = computeRingGeodesic([...openA, openA[0]]).absAreaM2;
  const remainderAreaM2 = computeRingGeodesic([...openB, openB[0]]).absAreaM2;
  const errorPct = (Math.abs(carvedAreaM2 - targetAreaM2) / targetAreaM2) * 100;

  return {
    ok: true,
    carvedRevision: builtA.revision,
    remainderRevision: builtB.revision,
    carvedAreaM2,
    remainderAreaM2,
    errorPct,
  };
}

// ============================================================================
// 4. Exact Cross-Parcel Polygon Overlap & Coverage Engine (V3.0 G01–G06, G14, G17, G18)
// Uses exact Martinez-Rueda polygon boolean clipping (shells + holes + MultiPolygon)
// ============================================================================
export type ExactOverlapClassification =
  | 'partial_overlap'
  | 'containment'
  | 'duplicate_footprint';

export type BoundaryTouchClassification = 'shared_edge' | 'shared_point';

export interface ParcelOverlapFinding {
  id: string;
  parcelAId: string;
  parcelAAlias: string;
  parcelBId: string;
  parcelBAlias: string;
  /** Legacy compatibility tag */
  kind: 'edge-crossing' | 'containment';
  /** Exact V3.0 geometric classification */
  classification: ExactOverlapClassification;
  containedParcelId?: string | null;
  sharedAreaM2: number;
  pctOfA: number;
  pctOfB: number;
  /** Exact clipped intersection MultiPolygon parts for restrained map highlight */
  intersectionParts: Position[][][];
  detail: string;
}

export interface ParcelBoundaryTouchInfo {
  parcelAId: string;
  parcelBId: string;
  classification: BoundaryTouchClassification;
  sharedAreaM2: 0;
}

export interface InvalidOverlapParcelInfo {
  parcelId: string;
  alias: string;
  reason: string;
}

export interface PortfolioOverlapAnalysis {
  coordinateSpace: 'wgs84' | 'planar-meters';
  distinctParcelCount: number;
  checkedParcelCount: number;
  excludedCount: number;
  invalidParcels: InvalidOverlapParcelInfo[];
  checkComplete: boolean;
  findings: ParcelOverlapFinding[];
  touches: ParcelBoundaryTouchInfo[];
  /** Sum of individual valid parcel net areas (outer minus holes) */
  summedNetAreaM2: number;
  /** Exact area of the union of all valid parcels */
  uniqueCoveredAreaM2: number;
  /** Exact area covered by >= 2 distinct parcels (union of pairwise intersections) */
  multiplyCoveredAreaM2: number;
  /** Exact area covered by >= 3 distinct parcels */
  tripleCoveredAreaM2: number;
  /** Summed area minus unique union area */
  excessOvercountedAreaM2: number;
  /** Deterministic geometry+finding signature to invalidate stale dismissals (G14) */
  findingSignature: string;
}

export interface OverlapAnalysisOptions {
  coordinateSpace?: 'wgs84' | 'planar-meters';
  workspaceId?: string;
  includeArchived?: boolean;
  /** Exclude parent/child subdivision lineage pairs from conflict alerts */
  ignoreParentChildLineage?: boolean;
  /** Replace an existing parcel with an active draft revision without self-collision */
  draftReplacement?: {
    replacesParcelId?: string;
    record: LocalParcelRecord;
  };
  /** Skip expensive exact union computation only if caller explicitly opts out */
  computeCoverageTotals?: boolean;
}

const OVERLAP_AREA_EPSILON_M2 = 1e-4; // 1 cm² noise floor for floating-point edge touching
const CONTAINMENT_RATIO_THRESHOLD = 0.999;

function planarRingAbsArea(ring: readonly Position[]): number {
  if (ring.length < 4) return 0;
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

function ringAbsAreaM2(
  ring: readonly Position[],
  coordinateSpace: 'wgs84' | 'planar-meters'
): number {
  if (ring.length < 4) return 0;
  if (coordinateSpace === 'planar-meters') {
    return planarRingAbsArea(ring);
  }
  return computeRingGeodesic(ring as Position[]).absAreaM2;
}

export function multiPolygonNetAreaM2(
  parts: readonly Position[][][],
  coordinateSpace: 'wgs84' | 'planar-meters' = 'wgs84'
): number {
  let total = 0;
  for (const poly of parts) {
    if (!poly || poly.length === 0) continue;
    const outer = ringAbsAreaM2(poly[0], coordinateSpace);
    let holes = 0;
    for (let h = 1; h < poly.length; h++) {
      holes += ringAbsAreaM2(poly[h], coordinateSpace);
    }
    total += Math.max(0, outer - holes);
  }
  return total;
}

function clipGeomAreaM2(
  mp: ClipMultiPolygon,
  coordinateSpace: 'wgs84' | 'planar-meters'
): number {
  let total = 0;
  for (const poly of mp) {
    if (!poly || poly.length === 0) continue;
    const outer = ringAbsAreaM2(poly[0] as unknown as Position[], coordinateSpace);
    let holes = 0;
    for (let h = 1; h < poly.length; h++) {
      holes += ringAbsAreaM2(poly[h] as unknown as Position[], coordinateSpace);
    }
    total += Math.max(0, outer - holes);
  }
  return total;
}

function toClosedClipRing(ring: Position[]): ClipRing | null {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const pts: ClipPair[] = [];
  for (const p of ring) {
    if (!Array.isArray(p) || p.length < 2) return null;
    const x = Number(p[0]);
    const y = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const prev = pts[pts.length - 1];
    if (!prev || Math.abs(prev[0] - x) > 1e-12 || Math.abs(prev[1] - y) > 1e-12) {
      pts.push([x, y]);
    }
  }
  if (pts.length < 3) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (Math.abs(first[0] - last[0]) > 1e-12 || Math.abs(first[1] - last[1]) > 1e-12) {
    pts.push([first[0], first[1]]);
  }
  if (pts.length < 4) return null;
  return pts;
}

function ringSelfIntersects(ring: ClipRing): boolean {
  const n = ring.length - 1;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (
        segmentsProperlyIntersect(
          ring[i] as Position,
          ring[i + 1] as Position,
          ring[j] as Position,
          ring[j + 1] as Position
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

function toClipMultiPolygon(
  parts: Position[][][],
  coordinateSpace: 'wgs84' | 'planar-meters'
): { ok: true; geom: ClipMultiPolygon; areaM2: number; bounds: { minX: number; maxX: number; minY: number; maxY: number } } | { ok: false; reason: string } {
  if (!parts || parts.length === 0) {
    return { ok: false, reason: 'Empty geometry' };
  }
  const mp: ClipMultiPolygon = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const poly of parts) {
    if (!poly || poly.length === 0) continue;
    const outer = toClosedClipRing(poly[0]);
    if (!outer) {
      return { ok: false, reason: 'Invalid or non-finite exterior ring' };
    }
    if (ringSelfIntersects(outer)) {
      return { ok: false, reason: 'Self-intersecting exterior ring' };
    }
    if (ringAbsAreaM2(outer as unknown as Position[], coordinateSpace) <= OVERLAP_AREA_EPSILON_M2) {
      return { ok: false, reason: 'Zero-area exterior ring' };
    }
    const rings: ClipRing[] = [outer];
    for (const [x, y] of outer) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    for (let h = 1; h < poly.length; h++) {
      const hole = toClosedClipRing(poly[h]);
      if (!hole) {
        return { ok: false, reason: `Invalid hole ring #${h}` };
      }
      if (ringSelfIntersects(hole)) {
        return { ok: false, reason: `Self-intersecting hole ring #${h}` };
      }
      rings.push(hole);
    }
    mp.push(rings);
  }

  if (mp.length === 0) {
    return { ok: false, reason: 'No valid polygon parts' };
  }
  const areaM2 = clipGeomAreaM2(mp, coordinateSpace);
  if (!Number.isFinite(areaM2) || areaM2 <= OVERLAP_AREA_EPSILON_M2) {
    return { ok: false, reason: 'Non-positive net parcel area' };
  }
  return { ok: true, geom: mp, areaM2, bounds: { minX, maxX, minY, maxY } };
}

function pointOnSegmentDistSq(p: ClipPair, a: ClipPair, b: ClipPair): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-24) {
    const px = p[0] - a[0];
    const py = p[1] - a[1];
    return px * px + py * py;
  }
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  const projX = a[0] + t * dx;
  const projY = a[1] + t * dy;
  const ex = p[0] - projX;
  const ey = p[1] - projY;
  return ex * ex + ey * ey;
}

function classifyZeroAreaTouch(
  geomA: ClipMultiPolygon,
  geomB: ClipMultiPolygon
): BoundaryTouchClassification | null {
  const EPS_SQ = 1e-14;
  let sharedPointFound = false;

  const segsOf = (g: ClipMultiPolygon): [ClipPair, ClipPair][] => {
    const out: [ClipPair, ClipPair][] = [];
    for (const poly of g) {
      for (const ring of poly) {
        for (let i = 0; i < ring.length - 1; i++) {
          out.push([ring[i], ring[i + 1]]);
        }
      }
    }
    return out;
  };

  const segsA = segsOf(geomA);
  const segsB = segsOf(geomB);

  for (const [a1, a2] of segsA) {
    const aMinX = Math.min(a1[0], a2[0]) - 1e-7;
    const aMaxX = Math.max(a1[0], a2[0]) + 1e-7;
    const aMinY = Math.min(a1[1], a2[1]) - 1e-7;
    const aMaxY = Math.max(a1[1], a2[1]) + 1e-7;

    for (const [b1, b2] of segsB) {
      if (
        Math.max(b1[0], b2[0]) < aMinX ||
        Math.min(b1[0], b2[0]) > aMaxX ||
        Math.max(b1[1], b2[1]) < aMinY ||
        Math.min(b1[1], b2[1]) > aMaxY
      ) {
        continue;
      }

      // Collinear overlap check -> shared_edge (length > 0)
      const dxA = a2[0] - a1[0];
      const dyA = a2[1] - a1[1];
      const lenA = Math.hypot(dxA, dyA);
      if (lenA <= 1e-12) continue;

      const cross1 = Math.abs((b1[0] - a1[0]) * dyA - (b1[1] - a1[1]) * dxA) / lenA;
      const cross2 = Math.abs((b2[0] - a1[0]) * dyA - (b2[1] - a1[1]) * dxA) / lenA;

      if (cross1 < 1e-7 && cross2 < 1e-7) {
        // Project onto segment A's unit direction
        const ux = dxA / lenA;
        const uy = dyA / lenA;
        const tB1 = (b1[0] - a1[0]) * ux + (b1[1] - a1[1]) * uy;
        const tB2 = (b2[0] - a1[0]) * ux + (b2[1] - a1[1]) * uy;
        const lo = Math.max(0, Math.min(tB1, tB2));
        const hi = Math.min(lenA, Math.max(tB1, tB2));
        if (hi - lo > 1e-7) {
          return 'shared_edge';
        }
        if (hi - lo >= -1e-7) {
          sharedPointFound = true;
        }
      } else if (
        pointOnSegmentDistSq(b1, a1, a2) <= EPS_SQ ||
        pointOnSegmentDistSq(b2, a1, a2) <= EPS_SQ ||
        pointOnSegmentDistSq(a1, b1, b2) <= EPS_SQ ||
        pointOnSegmentDistSq(a2, b1, b2) <= EPS_SQ
      ) {
        sharedPointFound = true;
      }
    }
  }

  return sharedPointFound ? 'shared_point' : null;
}

function balancedUnion(geoms: ClipMultiPolygon[]): ClipMultiPolygon {
  if (geoms.length === 0) return [];
  if (geoms.length === 1) return geoms[0];
  let current: ClipMultiPolygon[] = geoms;
  while (current.length > 1) {
    const next: ClipMultiPolygon[] = [];
    for (let i = 0; i < current.length; i += 2) {
      if (i + 1 < current.length) {
        next.push(polygonClipping.union(current[i], current[i + 1]));
      } else {
        next.push(current[i]);
      }
    }
    current = next;
  }
  return current[0];
}

function isParentChildLineage(a: LocalParcelRecord, b: LocalParcelRecord): boolean {
  const aParent = (a.revision as unknown as { parentParcelId?: string }).parentParcelId;
  const bParent = (b.revision as unknown as { parentParcelId?: string }).parentParcelId;
  if (aParent && aParent === b.id) return true;
  if (bParent && bParent === a.id) return true;
  if (a.revision.parcelId && a.revision.parcelId === b.revision.parcelId && a.id !== b.id) {
    return true;
  }
  return false;
}

export function analyzePortfolioOverlaps(
  parcels: LocalParcelRecord[],
  options: OverlapAnalysisOptions = {}
): PortfolioOverlapAnalysis {
  const coordinateSpace = options.coordinateSpace ?? 'wgs84';
  const ignoreParentChildLineage = options.ignoreParentChildLineage ?? true;
  const computeCoverageTotals = options.computeCoverageTotals ?? true;

  // 1. Canonical scope & deduplication (one active revision per parcel; draft replaces its base — G18)
  const byId = new Map<string, LocalParcelRecord>();
  let excludedCount = 0;
  for (const p of parcels) {
    if (options.workspaceId && p.workspaceId && p.workspaceId !== options.workspaceId) {
      excludedCount++;
      continue;
    }
    const archived = Boolean(
      (p as unknown as { archivedAtUtc?: string | null; status?: string }).archivedAtUtc ||
        (p as unknown as { status?: string }).status === 'archived'
    );
    if (archived && !options.includeArchived) {
      excludedCount++;
      continue;
    }
    byId.set(p.id, p);
  }
  if (options.draftReplacement) {
    if (options.draftReplacement.replacesParcelId) {
      byId.delete(options.draftReplacement.replacesParcelId);
    }
    byId.set(options.draftReplacement.record.id, options.draftReplacement.record);
  }

  const scopedParcels = Array.from(byId.values());
  const invalidParcels: InvalidOverlapParcelInfo[] = [];

  interface PreparedEntry {
    parcel: LocalParcelRecord;
    geom: ClipMultiPolygon;
    areaM2: number;
    bounds: { minX: number; maxX: number; minY: number; maxY: number };
  }

  const entries: PreparedEntry[] = [];
  let summedNetAreaM2 = 0;

  for (const p of scopedParcels) {
    const parts = normalizeGeometryToParts(p.revision.geometry);
    const prepared = toClipMultiPolygon(parts, coordinateSpace);
    if (!prepared.ok) {
      invalidParcels.push({
        parcelId: p.id,
        alias: p.revision.alias || p.id,
        reason: prepared.reason,
      });
      continue;
    }
    summedNetAreaM2 += prepared.areaM2;
    entries.push({
      parcel: p,
      geom: prepared.geom,
      areaM2: prepared.areaM2,
      bounds: prepared.bounds,
    });
  }

  // 2. Sweep-and-prune spatial index on minX for fast O(n log n + k) pair detection (G17)
  entries.sort((a, b) => a.bounds.minX - b.bounds.minX);

  const findings: ParcelOverlapFinding[] = [];
  const touches: ParcelBoundaryTouchInfo[] = [];
  const pairwiseClipGeoms: { i: number; j: number; geom: ClipMultiPolygon }[] = [];

  for (let i = 0; i < entries.length; i++) {
    const A = entries[i];
    for (let j = i + 1; j < entries.length; j++) {
      const B = entries[j];
      // Sweep-line break: no subsequent entry can overlap A in X
      if (B.bounds.minX > A.bounds.maxX + 1e-9) break;
      // Y-axis bbox reject
      if (B.bounds.maxY < A.bounds.minY - 1e-9 || B.bounds.minY > A.bounds.maxY + 1e-9) {
        continue;
      }
      if (ignoreParentChildLineage && isParentChildLineage(A.parcel, B.parcel)) {
        continue;
      }

      let clipped: ClipMultiPolygon = [];
      try {
        clipped = polygonClipping.intersection(A.geom, B.geom);
      } catch (err) {
        invalidParcels.push({
          parcelId: A.parcel.id,
          alias: A.parcel.revision.alias,
          reason: `Intersection failed against ${B.parcel.revision.alias}: ${
            err instanceof Error ? err.message : 'topology error'
          }`,
        });
        continue;
      }

      const sharedAreaM2 = clipGeomAreaM2(clipped, coordinateSpace);

      if (sharedAreaM2 <= OVERLAP_AREA_EPSILON_M2) {
        // Distinguish shared edge vs shared corner vs strictly disjoint (e.g., parcel inside a hole!)
        const touch = classifyZeroAreaTouch(A.geom, B.geom);
        if (touch) {
          touches.push({
            parcelAId: A.parcel.id,
            parcelBId: B.parcel.id,
            classification: touch,
            sharedAreaM2: 0,
          });
        }
        continue;
      }

      pairwiseClipGeoms.push({ i, j, geom: clipped });
      const ratioA = Math.min(1, sharedAreaM2 / A.areaM2);
      const ratioB = Math.min(1, sharedAreaM2 / B.areaM2);
      const pctOfA = Number((ratioA * 100).toFixed(2));
      const pctOfB = Number((ratioB * 100).toFixed(2));

      let classification: ExactOverlapClassification;
      let containedParcelId: string | null = null;
      let detail: string;

      if (ratioA >= CONTAINMENT_RATIO_THRESHOLD && ratioB >= CONTAINMENT_RATIO_THRESHOLD) {
        classification = 'duplicate_footprint';
        detail = `"${A.parcel.revision.alias}" and "${B.parcel.revision.alias}" have an identical footprint (${sharedAreaM2.toFixed(1)} m² shared).`;
      } else if (ratioA >= CONTAINMENT_RATIO_THRESHOLD) {
        classification = 'containment';
        containedParcelId = A.parcel.id;
        detail = `"${A.parcel.revision.alias}" lies completely inside "${B.parcel.revision.alias}" (${sharedAreaM2.toFixed(1)} m², ${pctOfB}% of "${B.parcel.revision.alias}").`;
      } else if (ratioB >= CONTAINMENT_RATIO_THRESHOLD) {
        classification = 'containment';
        containedParcelId = B.parcel.id;
        detail = `"${B.parcel.revision.alias}" lies completely inside "${A.parcel.revision.alias}" (${sharedAreaM2.toFixed(1)} m², ${pctOfA}% of "${A.parcel.revision.alias}").`;
      } else {
        classification = 'partial_overlap';
        detail = `"${A.parcel.revision.alias}" and "${B.parcel.revision.alias}" share ${sharedAreaM2.toFixed(1)} m² (${pctOfA}% of A, ${pctOfB}% of B).`;
      }

      const sortedIds = [A.parcel.id, B.parcel.id].sort();
      findings.push({
        id: `ovl:${sortedIds[0]}:${sortedIds[1]}`,
        parcelAId: A.parcel.id,
        parcelAAlias: A.parcel.revision.alias,
        parcelBId: B.parcel.id,
        parcelBAlias: B.parcel.revision.alias,
        kind: classification === 'partial_overlap' ? 'edge-crossing' : 'containment',
        classification,
        containedParcelId,
        sharedAreaM2,
        pctOfA,
        pctOfB,
        intersectionParts: clipped as unknown as Position[][][],
        detail,
      });
    }
  }

  // 3. Exact union coverage & multiply/triple-covered footprint math (G05, G06)
  let uniqueCoveredAreaM2 = summedNetAreaM2;
  let multiplyCoveredAreaM2 = 0;
  let tripleCoveredAreaM2 = 0;

  if (computeCoverageTotals && pairwiseClipGeoms.length > 0) {
    // Only need polygon union on connected components with overlaps — disjoint parcels add directly!
    const overlappingIndices = new Set<number>();
    for (const pair of pairwiseClipGeoms) {
      overlappingIndices.add(pair.i);
      overlappingIndices.add(pair.j);
    }

    let disjointAreaM2 = 0;
    const overlapEntryGeoms: ClipMultiPolygon[] = [];
    for (let idx = 0; idx < entries.length; idx++) {
      if (overlappingIndices.has(idx)) {
        overlapEntryGeoms.push(entries[idx].geom);
      } else {
        disjointAreaM2 += entries[idx].areaM2;
      }
    }

    const overlapUnion = balancedUnion(overlapEntryGeoms);
    uniqueCoveredAreaM2 = disjointAreaM2 + clipGeomAreaM2(overlapUnion, coordinateSpace);

    const multiplyUnion = balancedUnion(pairwiseClipGeoms.map((p) => p.geom));
    multiplyCoveredAreaM2 = clipGeomAreaM2(multiplyUnion, coordinateSpace);

    // Exact triple-covered footprint (area covered by >= 3 parcels)
    if (pairwiseClipGeoms.length >= 2) {
      const triplePieces: ClipMultiPolygon[] = [];
      for (let a = 0; a < pairwiseClipGeoms.length; a++) {
        const pA = pairwiseClipGeoms[a];
        for (let b = a + 1; b < pairwiseClipGeoms.length; b++) {
          const pB = pairwiseClipGeoms[b];
          // Two pairwise intersections only yield >=3 distinct parcels if their parcel sets contain >= 3 unique indices
          const distinct = new Set([pA.i, pA.j, pB.i, pB.j]);
          if (distinct.size < 3) continue;
          const tri = polygonClipping.intersection(pA.geom, pB.geom);
          if (clipGeomAreaM2(tri, coordinateSpace) > OVERLAP_AREA_EPSILON_M2) {
            triplePieces.push(tri);
          }
        }
      }
      if (triplePieces.length > 0) {
        const tripleUnion = balancedUnion(triplePieces);
        tripleCoveredAreaM2 = clipGeomAreaM2(tripleUnion, coordinateSpace);
      }
    }
  }

  const excessOvercountedAreaM2 = Math.max(0, summedNetAreaM2 - uniqueCoveredAreaM2);

  // Deterministic finding signature so geometry changes always invalidate stale dismissals (G14)
  const findingSignature = [
    ...findings
      .map(
        (f) =>
          `${f.id}:${f.classification}:${Math.round(f.sharedAreaM2 * 100)}`
      )
      .sort(),
    ...invalidParcels.map((inv) => `inv:${inv.parcelId}`).sort(),
  ].join('|');

  return {
    coordinateSpace,
    distinctParcelCount: scopedParcels.length,
    checkedParcelCount: entries.length,
    excludedCount,
    invalidParcels,
    checkComplete: invalidParcels.length === 0,
    findings,
    touches,
    summedNetAreaM2,
    uniqueCoveredAreaM2,
    multiplyCoveredAreaM2,
    tripleCoveredAreaM2,
    excessOvercountedAreaM2,
    findingSignature,
  };
}

export function detectPortfolioOverlaps(
  parcels: LocalParcelRecord[],
  options?: OverlapAnalysisOptions
): ParcelOverlapFinding[] {
  return analyzePortfolioOverlaps(parcels, options).findings;
}

// ============================================================================
// 5. Declared Title Area vs Measured WGS84 Discrepancy Parser
// ============================================================================
export interface AreaDiscrepancyResult {
  parsedDeclaredM2: number | null;
  measuredM2: number;
  diffM2: number | null;
  variancePct: number | null;
  status: 'unknown' | 'reconciled' | 'minor_variance' | 'material_discrepancy';
}

export function evaluateDeclaredAreaDiscrepancy(
  declaredAreaText: string | undefined,
  measuredM2: number,
  tolerancePct = 2.0
): AreaDiscrepancyResult {
  if (!declaredAreaText || !declaredAreaText.trim() || measuredM2 <= 0) {
    return {
      parsedDeclaredM2: null,
      measuredM2,
      diffM2: null,
      variancePct: null,
      status: 'unknown',
    };
  }

  const raw = declaredAreaText.toLowerCase().replace(/,/g, '').trim();
  const match = /(\d+(?:\.\d+)?)\s*(ha|hectares?|acres?|ac|decimals?|dec|m2|m²|sq\.?\s*m|ft2|ft²|sq\.?\s*ft)/i.exec(
    raw
  );
  if (!match) {
    return {
      parsedDeclaredM2: null,
      measuredM2,
      diffM2: null,
      variancePct: null,
      status: 'unknown',
    };
  }

  const val = Number(match[1]);
  const unit = match[2].toLowerCase();
  let declaredM2 = val;
  if (unit.startsWith('ha') || unit.startsWith('hectare')) {
    declaredM2 = val * 10000;
  } else if (unit.startsWith('ac')) {
    declaredM2 = val * 4046.8564224;
  } else if (unit.startsWith('dec')) {
    declaredM2 = val * 40.468564224;
  } else if (unit.startsWith('ft') || unit.includes('ft')) {
    declaredM2 = val * 0.09290304;
  }

  const diffM2 = measuredM2 - declaredM2;
  const variancePct = (Math.abs(diffM2) / declaredM2) * 100;
  const status =
    variancePct <= tolerancePct
      ? 'reconciled'
      : variancePct <= tolerancePct * 2.5
        ? 'minor_variance'
        : 'material_discrepancy';

  return {
    parsedDeclaredM2: declaredM2,
    measuredM2,
    diffM2,
    variancePct,
    status,
  };
}

// ============================================================================
// 6. AutoCAD R12 / 2000 ASCII DXF Exporter (UTM Projected Coordinates)
// ============================================================================
export function exportParcelsToDxf(records: LocalParcelRecord[]): {
  dxfText: string;
  fileName: string;
  utmZoneLabel: string;
} {
  const lines: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1009',
    '9',
    '$INSUNITS',
    '70',
    '6', // Meters
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    '3',
    '0',
    'LAYER',
    '2',
    'PARCEL_BOUNDARY',
    '70',
    '0',
    '62',
    '5', // Blue
    '6',
    'CONTINUOUS',
    '0',
    'LAYER',
    '2',
    'PARCEL_EXCLUSIONS',
    '70',
    '0',
    '62',
    '1', // Red
    '6',
    'DASHED',
    '0',
    'LAYER',
    '2',
    'PARCEL_LABELS',
    '70',
    '0',
    '62',
    '7', // White/Black
    '6',
    'CONTINUOUS',
    '0',
    'ENDTAB',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
  ];

  let utmZoneLabel = 'UTM 36N';

  for (const record of records) {
    const parts = normalizeGeometryToParts(record.revision.geometry);
    parts.forEach((part, partIdx) => {
      part.forEach((ring, ringIdx) => {
        const layer = ringIdx === 0 ? 'PARCEL_BOUNDARY' : 'PARCEL_EXCLUSIONS';
        const openRing = ring.slice(0, -1);
        if (openRing.length < 3) return;
        const utms = openRing.map(([lon, lat]) => wgs84ToUtm(lon, lat));
        utmZoneLabel = `UTM ${utms[0].zone}${utms[0].hemisphere} (EPSG:${utms[0].epsg})`;

        lines.push('0', 'POLYLINE', '8', layer, '66', '1', '70', '1'); // 70=1 closed polyline
        for (const u of utms) {
          lines.push(
            '0',
            'VERTEX',
            '8',
            layer,
            '10',
            u.easting.toFixed(4),
            '20',
            u.northing.toFixed(4),
            '30',
            '0.0'
          );
        }
        lines.push('0', 'SEQEND');

        if (ringIdx === 0 && partIdx === 0) {
          const cx = utms.reduce((s, u) => s + u.easting, 0) / utms.length;
          const cy = utms.reduce((s, u) => s + u.northing, 0) / utms.length;
          const labelText = `${record.revision.alias} (${record.revision.metrics.netM2.toFixed(1)} m2)`;
          lines.push(
            '0',
            'TEXT',
            '8',
            'PARCEL_LABELS',
            '10',
            cx.toFixed(4),
            '20',
            cy.toFixed(4),
            '30',
            '0.0',
            '40',
            '2.5',
            '1',
            labelText.replace(/[\r\n]/g, ' ')
          );
        }
      });
    });
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  const slug =
    records.length === 1
      ? records[0].revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)
      : `markstone-portfolio-${records.length}`;
  return {
    dxfText: lines.join('\n'),
    fileName: `${slug || 'markstone'}.dxf`,
    utmZoneLabel,
  };
}
