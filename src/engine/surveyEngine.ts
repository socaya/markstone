import GeographicLib from 'geographiclib-geodesic';
import type {
  AreaUnit,
  CornerEdgeRow,
  LengthUnit,
  LinearRing,
  MetricDelta,
  MultiPolygonCoords,
  ParcelGeometry,
  ParcelMethod,
  ParcelMetrics,
  ParcelRevision,
  PartBreakdown,
  Position,
  SurveyAnalysis,
  ValidationIssue,
} from '../types/parcel';

const geod = GeographicLib.Geodesic.WGS84;

// Exact conversion divisors from docs/field-requirements.md (MET02)
export const M2_PER_KM2 = 1_000_000;
export const M2_PER_FT2 = 0.09290304;
export const M2_PER_YD2 = 0.83612736;
export const M2_PER_HECTARE = 10_000;
export const M2_PER_ACRE = 4046.8564224;
export const M2_PER_DECIMAL = 40.468564224;

export const METRES_PER_KM = 1000;
export const METRES_PER_FOOT = 0.3048;
export const METRES_PER_YARD = 0.9144;
export const METRES_PER_MILE = 1609.344;

const ALLOWED_METHODS: ReadonlySet<string> = new Set([
  'gps',
  'external',
  'map',
  'manual',
  'traverse',
  'walk',
  'import',
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const AREA_TOLERANCE_M2 = 0.05;
const LENGTH_TOLERANCE_M = 0.01;

export function normalizeGeometryToParts(geometry: ParcelGeometry): MultiPolygonCoords {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

export function computeGeodesicLeg(
  from: Position,
  to: Position
): { distanceM: number; bearingDeg: number; reverseBearingDeg: number } {
  const inv = geod.Inverse(from[1], from[0], to[1], to[0]);
  const bearingDeg = ((inv.azi1 % 360) + 360) % 360;
  const reverseBearingDeg = (((inv.azi2 + 180) % 360) + 360) % 360;
  return {
    distanceM: inv.s12,
    bearingDeg,
    reverseBearingDeg,
  };
}

export function computeGeodesicDirect(
  from: Position,
  bearingDeg: number,
  distanceM: number
): Position {
  const res = geod.Direct(from[1], from[0], bearingDeg, distanceM);
  return [res.lon2, res.lat2];
}

export function computeRingGeodesic(ring: LinearRing): {
  signedAreaM2: number;
  absAreaM2: number;
  perimeterM: number;
} {
  const poly = geod.Polygon(false);
  const count = ring.length - 1;
  for (let i = 0; i < count; i++) {
    poly.AddPoint(ring[i][1], ring[i][0]);
  }
  const result = poly.Compute(false, true);
  return {
    signedAreaM2: result.area,
    absAreaM2: Math.abs(result.area),
    perimeterM: result.perimeter,
  };
}

function pointsEqual(a: Position, b: Position): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

function orientation(p: Position, q: Position, r: Position): number {
  const val = (q[1] - p[1]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[1] - q[1]);
  if (Math.abs(val) < 1e-15) return 0;
  return val > 0 ? 1 : 2;
}

function onSegment(p: Position, q: Position, r: Position): boolean {
  return (
    q[0] <= Math.max(p[0], r[0]) + 1e-12 &&
    q[0] >= Math.min(p[0], r[0]) - 1e-12 &&
    q[1] <= Math.max(p[1], r[1]) + 1e-12 &&
    q[1] >= Math.min(p[1], r[1]) - 1e-12
  );
}

function segmentsIntersect(p1: Position, q1: Position, p2: Position, q2: Position): boolean {
  const o1 = orientation(p1, q1, p2);
  const o2 = orientation(p1, q1, q2);
  const o3 = orientation(p2, q2, p1);
  const o4 = orientation(p2, q2, q1);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(p1, p2, q1)) return true;
  if (o2 === 0 && onSegment(p1, q2, q1)) return true;
  if (o3 === 0 && onSegment(p2, p1, q2)) return true;
  if (o4 === 0 && onSegment(p2, q1, q2)) return true;
  return false;
}

function ringSelfIntersects(ring: LinearRing): boolean {
  const edgeCount = ring.length - 1;
  for (let i = 0; i < edgeCount; i++) {
    const a1 = ring[i];
    const a2 = ring[i + 1];
    for (let j = i + 2; j < edgeCount; j++) {
      if (i === 0 && j === edgeCount - 1) continue;
      const b1 = ring[j];
      const b2 = ring[j + 1];
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

function ringsCrossOrTouch(ringA: LinearRing, ringB: LinearRing): boolean {
  for (let i = 0; i < ringA.length - 1; i++) {
    for (let j = 0; j < ringB.length - 1; j++) {
      if (segmentsIntersect(ringA[i], ringA[i + 1], ringB[j], ringB[j + 1])) {
        return true;
      }
    }
  }
  return false;
}

export function pointInRing(pt: Position, ring: LinearRing): boolean {
  let inside = false;
  const x = pt[0];
  const y = pt[1];
  for (let i = 0, j = ring.length - 2; i < ring.length - 1; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function computeInteriorAngleDeg(
  prev: Position,
  curr: Position,
  next: Position,
  isCounterClockwise: boolean
): number {
  const backLeg = computeGeodesicLeg(curr, prev);
  const fwdLeg = computeGeodesicLeg(curr, next);
  // Bearing clockwise from North: interior on left for CCW ring
  const diff = isCounterClockwise
    ? (backLeg.bearingDeg - fwdLeg.bearingDeg + 360) % 360
    : (fwdLeg.bearingDeg - backLeg.bearingDeg + 360) % 360;
  return diff;
}

function computeWeightedCentroid(parts: MultiPolygonCoords): Position | null {
  let sumArea = 0;
  let sumLon = 0;
  let sumLat = 0;

  for (const poly of parts) {
    poly.forEach((ring, rIdx) => {
      let a2 = 0;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        const x0 = ring[i][0];
        const y0 = ring[i][1];
        const x1 = ring[i + 1][0];
        const y1 = ring[i + 1][1];
        const cross = x0 * y1 - x1 * y0;
        a2 += cross;
        cx += (x0 + x1) * cross;
        cy += (y0 + y1) * cross;
      }
      if (Math.abs(a2) > 1e-18) {
        const area = Math.abs(a2) * 0.5;
        const weight = rIdx === 0 ? area : -area;
        sumArea += weight;
        sumLon += (cx / (3 * a2)) * weight;
        sumLat += (cy / (3 * a2)) * weight;
      }
    });
  }

  if (Math.abs(sumArea) < 1e-18) return null;
  return [sumLon / sumArea, sumLat / sumArea];
}

export function validateAndAnalyzeRevision(input: unknown): SurveyAnalysis {
  const issues: ValidationIssue[] = [];

  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {
      valid: false,
      issues: [
        {
          code: 'INVALID_ROOT',
          severity: 'error',
          message: 'Parcel revision must be a JSON object.',
        },
      ],
      computedMetrics: null,
      metricDeltas: [],
      metricsMatch: false,
      parts: [],
      edges: [],
      centroid: null,
      bounds: null,
    };
  }

  const obj = input as Record<string, unknown>;

  const ALLOWED_ROOT_KEYS = new Set([
    'schemaVersion',
    'parcelId',
    'revisionId',
    'baseRevisionId',
    'alias',
    'savedAt',
    'methods',
    'measurement',
    'status',
    'geometry',
    'metrics',
  ]);
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_ROOT_KEYS.has(key)) {
      issues.push({
        code: 'ADDITIONAL_PROPERTY_FORBIDDEN',
        severity: 'error',
        message: `Unexpected root field "${key}" is forbidden by parcel-revision.schema.json (prevents leaking sensitive owner/private data).`,
        path: key,
      });
    }
  }

  if (obj.schemaVersion !== 1) {
    issues.push({
      code: 'SCHEMA_VERSION',
      severity: 'error',
      message: `Expected schemaVersion 1, received ${String(obj.schemaVersion)}.`,
      path: 'schemaVersion',
    });
  }

  if (typeof obj.parcelId !== 'string' || !UUID_REGEX.test(obj.parcelId)) {
    issues.push({
      code: 'INVALID_PARCEL_ID',
      severity: 'error',
      message: 'parcelId must be a valid UUID string.',
      path: 'parcelId',
    });
  }

  if (typeof obj.revisionId !== 'string' || !UUID_REGEX.test(obj.revisionId)) {
    issues.push({
      code: 'INVALID_REVISION_ID',
      severity: 'error',
      message: 'revisionId must be a valid UUID string.',
      path: 'revisionId',
    });
  }

  if (
    obj.baseRevisionId !== null &&
    (typeof obj.baseRevisionId !== 'string' || !UUID_REGEX.test(obj.baseRevisionId))
  ) {
    issues.push({
      code: 'INVALID_BASE_REVISION_ID',
      severity: 'error',
      message: 'baseRevisionId must be null or a valid UUID string.',
      path: 'baseRevisionId',
    });
  }

  if (
    typeof obj.alias !== 'string' ||
    obj.alias.trim().length === 0 ||
    obj.alias.length > 100
  ) {
    issues.push({
      code: 'INVALID_ALIAS',
      severity: 'error',
      message: 'alias must be a non-empty string up to 100 characters.',
      path: 'alias',
    });
  }

  if (typeof obj.savedAt !== 'string' || Number.isNaN(Date.parse(obj.savedAt))) {
    issues.push({
      code: 'INVALID_SAVED_AT',
      severity: 'error',
      message: 'savedAt must be a valid ISO 8601 date-time string.',
      path: 'savedAt',
    });
  }

  if (!Array.isArray(obj.methods) || obj.methods.length === 0) {
    issues.push({
      code: 'INVALID_METHODS',
      severity: 'error',
      message: 'methods must be a non-empty array of valid capture method categories.',
      path: 'methods',
    });
  } else {
    const seen = new Set<string>();
    for (const m of obj.methods) {
      if (typeof m !== 'string' || !ALLOWED_METHODS.has(m)) {
        issues.push({
          code: 'UNKNOWN_METHOD',
          severity: 'error',
          message: `Unsupported source method "${String(m)}".`,
          path: 'methods',
        });
      } else if (seen.has(m)) {
        issues.push({
          code: 'DUPLICATE_METHOD',
          severity: 'error',
          message: `Duplicate source method "${m}".`,
          path: 'methods',
        });
      } else {
        seen.add(m);
      }
    }
  }

  if (obj.measurement !== 'wgs84-geodesic-v1') {
    issues.push({
      code: 'UNSUPPORTED_MEASUREMENT',
      severity: 'error',
      message: `Expected measurement profile "wgs84-geodesic-v1", received "${String(obj.measurement)}".`,
      path: 'measurement',
    });
  }

  if (obj.status !== 'indicative') {
    issues.push({
      code: 'INVALID_STATUS',
      severity: 'error',
      message: 'status must be "indicative" to preserve non-cadastral disclosure.',
      path: 'status',
    });
  }

  const geom = obj.geometry as Record<string, unknown> | undefined;
  let rawParts: unknown[] = [];

  if (!geom || typeof geom !== 'object') {
    issues.push({
      code: 'MISSING_GEOMETRY',
      severity: 'error',
      message: 'geometry object is required.',
      path: 'geometry',
    });
  } else if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    rawParts = [geom.coordinates];
  } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    rawParts = geom.coordinates;
  } else {
    issues.push({
      code: 'INVALID_GEOMETRY_TYPE',
      severity: 'error',
      message: 'geometry.type must be "Polygon" or "MultiPolygon" with coordinate arrays.',
      path: 'geometry',
    });
  }

  if (rawParts.length === 0 && geom) {
    issues.push({
      code: 'EMPTY_GEOMETRY',
      severity: 'error',
      message: 'Geometry must contain at least one polygon part.',
      path: 'geometry.coordinates',
    });
  }

  const validParts: MultiPolygonCoords = [];
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let geometryStructurallyValid = rawParts.length > 0;

  rawParts.forEach((rawPoly, pIdx) => {
    const partLabel = `Part ${pIdx + 1}`;
    if (!Array.isArray(rawPoly) || rawPoly.length === 0) {
      geometryStructurallyValid = false;
      issues.push({
        code: 'INVALID_POLYGON',
        severity: 'error',
        message: `${partLabel} must contain at least an exterior ring.`,
        path: `geometry.coordinates[${pIdx}]`,
      });
      return;
    }

    const parsedRings: LinearRing[] = [];

    rawPoly.forEach((rawRing, rIdx) => {
      const ringLabel = rIdx === 0 ? `${partLabel} exterior` : `${partLabel} hole ${rIdx}`;
      if (!Array.isArray(rawRing) || rawRing.length < 4) {
        geometryStructurallyValid = false;
        issues.push({
          code: 'RING_TOO_SHORT',
          severity: 'error',
          message: `${ringLabel} requires at least 4 positions (3 unique vertices + closure).`,
          path: `geometry.coordinates[${pIdx}][${rIdx}]`,
        });
        return;
      }

      const ring: LinearRing = [];
      let ringCoordsOk = true;

      rawRing.forEach((rawPos, vIdx) => {
        if (!Array.isArray(rawPos) || rawPos.length !== 2) {
          ringCoordsOk = false;
          issues.push({
            code: 'INVALID_POSITION',
            severity: 'error',
            message: `${ringLabel} vertex ${vIdx + 1} must be a 2-element [lon, lat] pair.`,
          });
          return;
        }
        const [lon, lat] = rawPos;
        if (
          typeof lon !== 'number' ||
          typeof lat !== 'number' ||
          !Number.isFinite(lon) ||
          !Number.isFinite(lat)
        ) {
          ringCoordsOk = false;
          issues.push({
            code: 'NON_FINITE_COORDINATE',
            severity: 'error',
            message: `${ringLabel} vertex ${vIdx + 1} contains non-finite coordinate values.`,
          });
          return;
        }

        if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
          ringCoordsOk = false;
          const swappedHint =
            Math.abs(lat) > 90 && Math.abs(lat) <= 180 && Math.abs(lon) <= 90
              ? ' Coordinates appear swapped (expected [longitude, latitude]).'
              : '';
          issues.push({
            code: 'COORDINATE_OUT_OF_RANGE',
            severity: 'error',
            message: `${ringLabel} vertex ${vIdx + 1} [${lon}, ${lat}] is outside WGS84 bounds [-180..180, -90..90].${swappedHint}`,
          });
          return;
        }

        minLon = Math.min(minLon, lon);
        maxLon = Math.max(maxLon, lon);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
        ring.push([lon, lat]);
      });

      if (!ringCoordsOk) {
        geometryStructurallyValid = false;
        return;
      }

      if (!pointsEqual(ring[0], ring[ring.length - 1])) {
        geometryStructurallyValid = false;
        issues.push({
          code: 'UNCLOSED_RING',
          severity: 'error',
          message: `${ringLabel} is not closed (first and last positions must match exactly).`,
        });
      }

      const seenVertices = new Set<string>();
      for (let i = 0; i < ring.length - 1; i++) {
        const cur = ring[i];
        const next = ring[i + 1];
        if (pointsEqual(cur, next)) {
          geometryStructurallyValid = false;
          issues.push({
            code: 'REPEATED_CONSECUTIVE_VERTEX',
            severity: 'error',
            message: `${ringLabel} contains a zero-length edge at vertex ${i + 1}.`,
          });
        }
        if (Math.abs(next[0] - cur[0]) > 180) {
          geometryStructurallyValid = false;
          issues.push({
            code: 'ANTIMERIDIAN_UNSUPPORTED',
            severity: 'error',
            message: `${ringLabel} edge ${i + 1} crosses the antimeridian, which is rejected in v1.`,
          });
        }
        const key = `${cur[0]},${cur[1]}`;
        if (seenVertices.has(key)) {
          geometryStructurallyValid = false;
          issues.push({
            code: 'REPEATED_INTERIOR_VERTEX',
            severity: 'error',
            message: `${ringLabel} repeats vertex [${cur[0]}, ${cur[1]}] before ring closure.`,
          });
        }
        seenVertices.add(key);
      }

      if (ringSelfIntersects(ring)) {
        issues.push({
          code: 'SELF_INTERSECTING_RING',
          severity: 'error',
          message: `${ringLabel} self-intersects (bow-tie or crossed boundary edges).`,
        });
      }

      parsedRings.push(ring);
    });

    if (parsedRings.length > 0) {
      const exterior = parsedRings[0];
      for (let h = 1; h < parsedRings.length; h++) {
        const hole = parsedRings[h];
        const holeLabel = `${partLabel} hole ${h}`;
        const crosses = ringsCrossOrTouch(exterior, hole);
        const allInside = hole
          .slice(0, -1)
          .every((pt) => pointInRing(pt, exterior));

        if (crosses || !allInside) {
          issues.push({
            code: 'HOLE_OUTSIDE_EXTERIOR',
            severity: 'error',
            message: `${holeLabel} extends outside or intersects its parent exterior ring.`,
          });
        }

        for (let h2 = h + 1; h2 < parsedRings.length; h2++) {
          const otherHole = parsedRings[h2];
          if (
            ringsCrossOrTouch(hole, otherHole) ||
            pointInRing(hole[0], otherHole) ||
            pointInRing(otherHole[0], hole)
          ) {
            issues.push({
              code: 'OVERLAPPING_HOLES',
              severity: 'error',
              message: `${partLabel} holes ${h} and ${h2} overlap or intersect.`,
            });
          }
        }
      }

      validParts.push(parsedRings);
    }
  });

  for (let i = 0; i < validParts.length; i++) {
    for (let j = i + 1; j < validParts.length; j++) {
      const extA = validParts[i][0];
      const extB = validParts[j][0];
      if (
        ringsCrossOrTouch(extA, extB) ||
        pointInRing(extA[0], extB) ||
        pointInRing(extB[0], extA)
      ) {
        issues.push({
          code: 'OVERLAPPING_PARTS',
          severity: 'error',
          message: `Part ${i + 1} and Part ${j + 1} overlap; MultiPolygon parts must be disjoint.`,
        });
      }
    }
  }

  let computedMetrics: ParcelMetrics | null = null;
  const partsBreakdown: PartBreakdown[] = [];
  const edges: CornerEdgeRow[] = [];

  if (geometryStructurallyValid && validParts.length > 0) {
    let grossM2 = 0;
    let excludedM2 = 0;
    let outerM = 0;
    let allEdgesM = 0;

    validParts.forEach((poly, pIdx) => {
      const partNumber = pIdx + 1;
      const exteriorRing = poly[0];
      const extGeo = computeRingGeodesic(exteriorRing);
      const extCCW = extGeo.signedAreaM2 >= 0;

      if (extGeo.absAreaM2 < 1e-6) {
        issues.push({
          code: 'ZERO_AREA_RING',
          severity: 'error',
          message: `Part ${partNumber} exterior ring encloses zero area.`,
        });
      } else if (!extCCW) {
        issues.push({
          code: 'EXTERIOR_WINDING_CW',
          severity: 'warning',
          message: `Part ${partNumber} exterior ring is clockwise; canonical RFC 7946 winding is counter-clockwise.`,
        });
      }

      grossM2 += extGeo.absAreaM2;
      outerM += extGeo.perimeterM;
      allEdgesM += extGeo.perimeterM;

      const extCount = exteriorRing.length - 1;
      for (let v = 0; v < extCount; v++) {
        const prev = exteriorRing[(v - 1 + extCount) % extCount];
        const cur = exteriorRing[v];
        const next = exteriorRing[v + 1];
        const leg = computeGeodesicLeg(cur, next);
        edges.push({
          id: `p${partNumber}-r0-v${v + 1}`,
          partIndex: partNumber,
          ringIndex: 0,
          ringKind: 'exterior',
          sequence: v + 1,
          longitude: cur[0],
          latitude: cur[1],
          nextLongitude: next[0],
          nextLatitude: next[1],
          outgoingLengthM: leg.distanceM,
          trueBearingDeg: leg.bearingDeg,
          interiorAngleDeg: computeInteriorAngleDeg(prev, cur, next, extCCW),
        });
      }

      const holesBreakdown: PartBreakdown['holes'] = [];
      let partExcluded = 0;

      for (let h = 1; h < poly.length; h++) {
        const holeRing = poly[h];
        const holeGeo = computeRingGeodesic(holeRing);
        const holeCCW = holeGeo.signedAreaM2 >= 0;

        if (holeGeo.absAreaM2 < 1e-6) {
          issues.push({
            code: 'ZERO_AREA_HOLE',
            severity: 'error',
            message: `Part ${partNumber} hole ${h} encloses zero area.`,
          });
        } else if (holeCCW) {
          issues.push({
            code: 'HOLE_WINDING_CCW',
            severity: 'warning',
            message: `Part ${partNumber} hole ${h} is counter-clockwise; canonical RFC 7946 hole winding is clockwise.`,
          });
        }

        partExcluded += holeGeo.absAreaM2;
        excludedM2 += holeGeo.absAreaM2;
        allEdgesM += holeGeo.perimeterM;

        holesBreakdown.push({
          holeIndex: h,
          areaM2: holeGeo.absAreaM2,
          perimeterM: holeGeo.perimeterM,
          vertexCount: holeRing.length - 1,
        });

        const holeCount = holeRing.length - 1;
        for (let v = 0; v < holeCount; v++) {
          const prev = holeRing[(v - 1 + holeCount) % holeCount];
          const cur = holeRing[v];
          const next = holeRing[v + 1];
          const leg = computeGeodesicLeg(cur, next);
          edges.push({
            id: `p${partNumber}-r${h}-v${v + 1}`,
            partIndex: partNumber,
            ringIndex: h,
            ringKind: 'hole',
            sequence: v + 1,
            longitude: cur[0],
            latitude: cur[1],
            nextLongitude: next[0],
            nextLatitude: next[1],
            outgoingLengthM: leg.distanceM,
            trueBearingDeg: leg.bearingDeg,
            interiorAngleDeg: computeInteriorAngleDeg(prev, cur, next, holeCCW),
          });
        }
      }

      partsBreakdown.push({
        partIndex: partNumber,
        exteriorAreaM2: extGeo.absAreaM2,
        exteriorPerimeterM: extGeo.perimeterM,
        exteriorVertexCount: exteriorRing.length - 1,
        holes: holesBreakdown,
        netAreaM2: Math.max(0, extGeo.absAreaM2 - partExcluded),
      });
    });

    computedMetrics = {
      grossM2,
      excludedM2,
      netM2: Math.max(0, grossM2 - excludedM2),
      outerM,
      allEdgesM,
    };
  }

  const metricDeltas: MetricDelta[] = [];
  let metricsMatch = true;
  const declared = obj.metrics as Record<string, unknown> | undefined;

  if (!declared || typeof declared !== 'object') {
    metricsMatch = false;
    issues.push({
      code: 'MISSING_METRICS',
      severity: 'error',
      message: 'metrics summary object is required.',
      path: 'metrics',
    });
  } else {
    const fields: (keyof ParcelMetrics)[] = [
      'grossM2',
      'excludedM2',
      'netM2',
      'outerM',
      'allEdgesM',
    ];
    const allowedMetricsKeys = new Set<string>(fields);
    for (const key of Object.keys(declared)) {
      if (!allowedMetricsKeys.has(key)) {
        metricsMatch = false;
        issues.push({
          code: 'ADDITIONAL_PROPERTY_FORBIDDEN',
          severity: 'error',
          message: `Unexpected property "metrics.${key}" is forbidden by parcel-revision.schema.json (additionalProperties: false).`,
          path: `metrics.${key}`,
        });
      }
    }
    for (const field of fields) {
      const val = declared[field];
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        metricsMatch = false;
        issues.push({
          code: 'INVALID_METRIC',
          severity: 'error',
          message: `metrics.${field} must be a non-negative finite number.`,
          path: `metrics.${field}`,
        });
      } else if (computedMetrics) {
        const comp = computedMetrics[field];
        const diff = Math.abs(val - comp);
        const tol = field.endsWith('M2') ? AREA_TOLERANCE_M2 : LENGTH_TOLERANCE_M;
        const ok = diff <= tol;
        if (!ok) {
          metricsMatch = false;
          issues.push({
            code: 'METRIC_MISMATCH',
            severity: 'warning',
            message: `Declared ${field} (${val.toFixed(3)}) differs from computed wgs84-geodesic-v1 value (${comp.toFixed(3)}) by ${diff.toFixed(3)}.`,
            path: `metrics.${field}`,
          });
        }
        metricDeltas.push({
          field,
          declared: val,
          computed: comp,
          difference: diff,
          withinTolerance: ok,
        });
      }
    }
  }

  const hasErrors = issues.some((i) => i.severity === 'error');

  return {
    valid: !hasErrors,
    issues,
    computedMetrics,
    metricDeltas,
    metricsMatch: metricsMatch && computedMetrics !== null,
    parts: partsBreakdown,
    edges,
    centroid: validParts.length > 0 ? computeWeightedCentroid(validParts) : null,
    bounds:
      Number.isFinite(minLon) && Number.isFinite(maxLon)
        ? { minLon, maxLon, minLat, maxLat }
        : null,
  };
}

export function canonicalizeRing(openCorners: Position[], wantCCW: boolean): LinearRing {
  if (openCorners.length < 3) return [...openCorners];
  const base =
    openCorners.length > 3 && pointsEqual(openCorners[0], openCorners[openCorners.length - 1])
      ? openCorners.slice(0, -1)
      : openCorners;
  if (base.length < 3) return [...openCorners];
  const closed: LinearRing = [...base, [base[0][0], base[0][1]]];
  const geo = computeRingGeodesic(closed);
  const isCCW = geo.signedAreaM2 >= 0;
  if (isCCW === wantCCW) return closed;
  const rev = base.slice().reverse();
  return [...rev, [rev[0][0], rev[0][1]]];
}

export function buildRevisionFromParts(params: {
  alias: string;
  parts: Position[][][]; // open rings per part (ring 0 = exterior, ring 1+ = holes)
  methods: ParcelMethod[];
  parcelId?: string;
  baseRevisionId?: string | null;
}): { revision: ParcelRevision; analysis: SurveyAnalysis } {
  const canonicalParts: MultiPolygonCoords = params.parts
    .filter((p) => p.length > 0 && p[0].length >= 3)
    .map((poly) =>
      poly
        .filter((r) => r.length >= 3)
        .map((ring, rIdx) => canonicalizeRing(ring, rIdx === 0))
    );

  const geometry: ParcelGeometry =
    canonicalParts.length === 1
      ? { type: 'Polygon', coordinates: canonicalParts[0] }
      : { type: 'MultiPolygon', coordinates: canonicalParts };

  const draft: ParcelRevision = {
    schemaVersion: 1,
    parcelId: params.parcelId ?? crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    baseRevisionId: params.baseRevisionId ?? null,
    alias: params.alias.trim() || 'Untitled local plot',
    savedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    methods: params.methods.length > 0 ? Array.from(new Set(params.methods)) : ['manual'],
    measurement: 'wgs84-geodesic-v1',
    status: 'indicative',
    geometry,
    metrics: { grossM2: 0, excludedM2: 0, netM2: 0, outerM: 0, allEdgesM: 0 },
  };

  const pre = validateAndAnalyzeRevision(draft);
  if (pre.computedMetrics) {
    draft.metrics = {
      grossM2: Number(pre.computedMetrics.grossM2.toFixed(6)),
      excludedM2: Number(pre.computedMetrics.excludedM2.toFixed(6)),
      netM2: Number(pre.computedMetrics.netM2.toFixed(6)),
      outerM: Number(pre.computedMetrics.outerM.toFixed(6)),
      allEdgesM: Number(pre.computedMetrics.allEdgesM.toFixed(6)),
    };
  }
  const finalAnalysis = validateAndAnalyzeRevision(draft);
  return { revision: draft, analysis: finalAnalysis };
}

export function formatArea(m2: number, unit: AreaUnit): string {
  switch (unit) {
    case 'm2':
      return `${m2.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;
    case 'km2':
      return `${(m2 / M2_PER_KM2).toLocaleString(undefined, { minimumFractionDigits: 6, maximumFractionDigits: 6 })} km²`;
    case 'ft2':
      return `${(m2 / M2_PER_FT2).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} sq ft`;
    case 'yd2':
      return `${(m2 / M2_PER_YD2).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} sq yd`;
    case 'ha':
      return `${(m2 / M2_PER_HECTARE).toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 4 })} hectares`;
    case 'acres':
      return `${(m2 / M2_PER_ACRE).toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 4 })} acres`;
    case 'decimals':
      return `${(m2 / M2_PER_DECIMAL).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} decimals`;
  }
}

export function formatLength(metres: number, unit: LengthUnit): string {
  switch (unit) {
    case 'm':
      return `${metres.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} meters`;
    case 'km':
      return `${(metres / METRES_PER_KM).toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 4 })} km`;
    case 'ft':
      return `${(metres / METRES_PER_FOOT).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} feet`;
    case 'yd':
      return `${(metres / METRES_PER_YARD).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} yards`;
    case 'mi':
      return `${(metres / METRES_PER_MILE).toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 4 })} miles`;
  }
}

export function formatBearing(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = dirs[Math.round(normalized / 45) % 8];
  return `${normalized.toFixed(1)}° ${cardinal}`;
}

export function coerceGeoJsonToLocalRevision(
  raw: unknown,
  fallbackName: string
): { ok: true; revision: ParcelRevision; convertedFromGeoJson: boolean } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null) {
    return { ok: false, error: 'File does not contain a valid JSON object.' };
  }
  const obj = raw as Record<string, unknown>;

  if ('schemaVersion' in obj && 'geometry' in obj && 'metrics' in obj) {
    return {
      ok: true,
      revision: obj as unknown as ParcelRevision,
      convertedFromGeoJson: false,
    };
  }

  let geometry: ParcelGeometry | null = null;
  let alias = fallbackName.replace(/\.(geo)?json$/i, '') || 'Imported Local Parcel';

  if (obj.type === 'Feature' && typeof obj.geometry === 'object' && obj.geometry !== null) {
    geometry = obj.geometry as ParcelGeometry;
    const props = obj.properties as Record<string, unknown> | undefined;
    if (props && typeof props.alias === 'string' && props.alias.trim()) {
      alias = props.alias.trim();
    } else if (props && typeof props.name === 'string' && props.name.trim()) {
      alias = props.name.trim();
    }
  } else if (
    obj.type === 'FeatureCollection' &&
    Array.isArray(obj.features) &&
    obj.features.length > 0
  ) {
    const first = obj.features[0] as Record<string, unknown>;
    if (first && typeof first.geometry === 'object' && first.geometry !== null) {
      geometry = first.geometry as ParcelGeometry;
      const props = first.properties as Record<string, unknown> | undefined;
      if (props && typeof props.alias === 'string' && props.alias.trim()) {
        alias = props.alias.trim();
      } else if (props && typeof props.name === 'string' && props.name.trim()) {
        alias = props.name.trim();
      }
    }
  } else if (obj.type === 'Polygon' || obj.type === 'MultiPolygon') {
    geometry = obj as unknown as ParcelGeometry;
  }

  if (!geometry || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')) {
    return {
      ok: false,
      error:
        'Unsupported JSON file. Provide a Markstone Parcel Revision v1 JSON or a GeoJSON Polygon / MultiPolygon.',
    };
  }

  const draft: ParcelRevision = {
    schemaVersion: 1,
    parcelId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    baseRevisionId: null,
    alias,
    savedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    methods: ['import'],
    measurement: 'wgs84-geodesic-v1',
    status: 'indicative',
    geometry,
    metrics: { grossM2: 0, excludedM2: 0, netM2: 0, outerM: 0, allEdgesM: 0 },
  };

  const preCheck = validateAndAnalyzeRevision(draft);
  if (preCheck.computedMetrics) {
    draft.metrics = {
      grossM2: Number(preCheck.computedMetrics.grossM2.toFixed(6)),
      excludedM2: Number(preCheck.computedMetrics.excludedM2.toFixed(6)),
      netM2: Number(preCheck.computedMetrics.netM2.toFixed(6)),
      outerM: Number(preCheck.computedMetrics.outerM.toFixed(6)),
      allEdgesM: Number(preCheck.computedMetrics.allEdgesM.toFixed(6)),
    };
  }

  return {
    ok: true,
    revision: draft,
    convertedFromGeoJson: true,
  };
}
