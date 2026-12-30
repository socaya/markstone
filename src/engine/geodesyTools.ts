// Markstone Geodesy, COGO, Arc 1960 CRS, Topology Overlap Detector,
// Target-Area Splitter, Area Discrepancy Parser, and AutoCAD DXF Exporter.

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
  pointInRing,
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
// 4. Cross-Parcel Topology Overlap & Encroachment Detector
// ============================================================================
export interface ParcelOverlapFinding {
  parcelAId: string;
  parcelAAlias: string;
  parcelBId: string;
  parcelBAlias: string;
  kind: 'edge-crossing' | 'containment';
  detail: string;
}

function getExteriorRings(record: LocalParcelRecord): Position[][] {
  const parts = normalizeGeometryToParts(record.revision.geometry);
  return parts
    .map((poly) => poly[0])
    .filter((ring): ring is Position[] => Array.isArray(ring) && ring.length >= 4);
}

function ringBounds(ring: Position[]) {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of ring) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return { minLon, maxLon, minLat, maxLat };
}

function ringCentroid(ring: Position[]): Position {
  const open = ring.slice(0, -1);
  if (open.length === 0) return [0, 0];
  let sumLon = 0;
  let sumLat = 0;
  for (const [lon, lat] of open) {
    sumLon += lon;
    sumLat += lat;
  }
  return [sumLon / open.length, sumLat / open.length];
}

export function detectPortfolioOverlaps(
  parcels: LocalParcelRecord[]
): ParcelOverlapFinding[] {
  const findings: ParcelOverlapFinding[] = [];
  const entries = parcels
    .map((p) => {
      const rings = getExteriorRings(p).map((ring) => ({
        ring,
        bounds: ringBounds(ring),
        centroid: ringCentroid(ring),
      }));
      return rings.length > 0 ? { p, rings } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const A = entries[i];
      const B = entries[j];
      let found: ParcelOverlapFinding | null = null;

      for (const rA of A.rings) {
        if (found) break;
        for (const rB of B.rings) {
          // Fast bbox reject
          if (
            rA.bounds.maxLon < rB.bounds.minLon ||
            rB.bounds.maxLon < rA.bounds.minLon ||
            rA.bounds.maxLat < rB.bounds.minLat ||
            rB.bounds.maxLat < rA.bounds.minLat
          ) {
            continue;
          }

          // Check proper edge intersections
          let crosses = false;
          for (let ei = 0; ei < rA.ring.length - 1 && !crosses; ei++) {
            for (let ej = 0; ej < rB.ring.length - 1; ej++) {
              if (
                segmentsProperlyIntersect(
                  rA.ring[ei],
                  rA.ring[ei + 1],
                  rB.ring[ej],
                  rB.ring[ej + 1]
                )
              ) {
                crosses = true;
                break;
              }
            }
          }

          if (crosses) {
            found = {
              parcelAId: A.p.id,
              parcelAAlias: A.p.revision.alias,
              parcelBId: B.p.id,
              parcelBAlias: B.p.revision.alias,
              kind: 'edge-crossing',
              detail: `Boundary edges of "${A.p.revision.alias}" and "${B.p.revision.alias}" cross and encroach on each other.`,
            };
            break;
          }

          // Check interior vertex containment OR identical/nested centroid overlap
          const aVertsInsideB = rA.ring
            .slice(0, -1)
            .filter((pt) => pointInRing(pt, rB.ring)).length;
          const bVertsInsideA = rB.ring
            .slice(0, -1)
            .filter((pt) => pointInRing(pt, rA.ring)).length;
          const aCenterInB = pointInRing(rA.centroid, rB.ring);
          const bCenterInA = pointInRing(rB.centroid, rA.ring);

          if (aVertsInsideB > 0 || bVertsInsideA > 0 || aCenterInB || bCenterInA) {
            const innerName =
              aVertsInsideB > 0 || aCenterInB ? A.p.revision.alias : B.p.revision.alias;
            const outerName =
              aVertsInsideB > 0 || aCenterInB ? B.p.revision.alias : A.p.revision.alias;
            found = {
              parcelAId: A.p.id,
              parcelAAlias: A.p.revision.alias,
              parcelBId: B.p.id,
              parcelBAlias: B.p.revision.alias,
              kind: 'containment',
              detail: `"${innerName}" overlaps inside "${outerName}". Adjust corners to prevent plot overlap.`,
            };
            break;
          }
        }
      }

      if (found) findings.push(found);
    }
  }
  return findings;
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
