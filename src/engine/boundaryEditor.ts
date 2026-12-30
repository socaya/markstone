// Markstone Shared Interactive Plot Boundary Editor Engine (V3.0 Priority 2 — G07–G13, G16).
// Pure TypeScript domain module shared across Satellite Map, Vector Canvas, Coordinates Panel,
// Inspector, and Server-Side Lock Enforcement.

import { utmToWgs84, wgs84ToUtm } from './advancedSurvey';
import {
  analyzePortfolioOverlaps,
  multiPolygonNetAreaM2,
  type PortfolioOverlapAnalysis,
} from './geodesyTools';
import { trimOverlapAgainstPortfolio } from './plotStandards';
import {
  buildRevisionFromParts,
  computeGeodesicLeg,
  normalizeGeometryToParts,
  pointInRing,
  validateAndAnalyzeRevision,
} from './surveyEngine';
import type { LocalParcelRecord, MapLayerRecord, ParcelRevision, Position } from '../types/parcel';

export type BoundaryEditorTool = 'select' | 'add_point' | 'move_edge';

export interface EditableVertex {
  vertexId: string;
  lon: number;
  lat: number;
  locked: boolean;
  label?: string;
}

export interface EditableRing {
  ringIndex: number; // 0 = exterior, >0 = hole
  vertices: EditableVertex[]; // open ring (closing point synced automatically)
}

export interface EditablePart {
  partIndex: number;
  rings: EditableRing[];
}

export interface EditableVertexSnapshot {
  parts: EditablePart[];
  coordinateSpace: 'wgs84' | 'planar-meters';
}

export interface PersistedVertexLockMeta {
  vertexId: string;
  partIndex: number;
  ringIndex: number;
  vertexIndex: number;
  lon: number;
  lat: number;
  locked: boolean;
}

export interface BoundaryEdgeRef {
  partIndex: number;
  ringIndex: number;
  edgeIndex: number; // edge from vertices[edgeIndex] -> vertices[(edgeIndex + 1) % n]
}

export interface BoundaryVertexRef {
  partIndex: number;
  ringIndex: number;
  vertexId: string;
}

export interface BoundaryEditSession {
  parcelId: string;
  baseRevisionId: string;
  alias: string;
  coordinateSpace: 'wgs84' | 'planar-meters';
  tool: BoundaryEditorTool;
  present: EditableVertexSnapshot;
  past: EditableVertexSnapshot[];
  future: EditableVertexSnapshot[];
  selectedVertexIds: string[];
  selectedEdge: BoundaryEdgeRef | null;
  dirty: boolean;
  lastError: string | null;
  nextVertexSeq: number;
  /** Baseline locked positions persisted before editing (for server & undo lock checks) */
  persistedLocks: Record<string, { lon: number; lat: number }>;
}

export interface BoundaryEditResult {
  ok: true;
  session: BoundaryEditSession;
}

export interface BoundaryEditError {
  ok: false;
  error: string;
  code:
    | 'vertex_locked'
    | 'edge_endpoint_locked'
    | 'invalid_coordinate'
    | 'invalid_topology'
    | 'min_vertices'
    | 'not_found';
}

export type BoundaryEditOutcome = BoundaryEditResult | BoundaryEditError;

const ZERO_LENGTH_EPS_M = 0.01;
const LOCK_TOLERANCE_DEG = 1e-8; // ~1.1 mm on Earth

function cloneSnapshot(snap: EditableVertexSnapshot): EditableVertexSnapshot {
  return {
    coordinateSpace: snap.coordinateSpace,
    parts: snap.parts.map((part) => ({
      partIndex: part.partIndex,
      rings: part.rings.map((ring) => ({
        ringIndex: ring.ringIndex,
        vertices: ring.vertices.map((v) => ({ ...v })),
      })),
    })),
  };
}

function getAllVertices(snap: EditableVertexSnapshot): EditableVertex[] {
  const out: EditableVertex[] = [];
  for (const part of snap.parts) {
    for (const ring of part.rings) {
      for (const v of ring.vertices) out.push(v);
    }
  }
  return out;
}

export function extractPersistedVertexMeta(parcel: LocalParcelRecord): PersistedVertexLockMeta[] {
  const revAny = parcel.revision as unknown as { vertexMeta?: PersistedVertexLockMeta[] };
  if (Array.isArray(revAny.vertexMeta) && revAny.vertexMeta.length > 0) {
    return revAny.vertexMeta;
  }
  const propAny = parcel.metadata as unknown as { vertexMeta?: PersistedVertexLockMeta[] } | undefined;
  if (Array.isArray(propAny?.vertexMeta) && propAny.vertexMeta.length > 0) {
    return propAny.vertexMeta;
  }
  return [];
}

export function snapshotToPersistedVertexMeta(snap: EditableVertexSnapshot): PersistedVertexLockMeta[] {
  const list: PersistedVertexLockMeta[] = [];
  for (const part of snap.parts) {
    for (const ring of part.rings) {
      ring.vertices.forEach((v, idx) => {
        list.push({
          vertexId: v.vertexId,
          partIndex: part.partIndex,
          ringIndex: ring.ringIndex,
          vertexIndex: idx,
          lon: v.lon,
          lat: v.lat,
          locked: v.locked,
        });
      });
    }
  }
  return list;
}

export function snapshotToParts(snap: EditableVertexSnapshot): Position[][][] {
  return snap.parts.map((part) =>
    part.rings.map((ring) => {
      const open: Position[] = ring.vertices.map((v) => [v.lon, v.lat]);
      if (open.length === 0) return [];
      return [...open, [open[0][0], open[0][1]]];
    })
  );
}

export function createBoundaryEditSession(
  parcel: LocalParcelRecord,
  options?: { coordinateSpace?: 'wgs84' | 'planar-meters' }
): BoundaryEditSession {
  const coordinateSpace = options?.coordinateSpace ?? 'wgs84';
  const rawParts = normalizeGeometryToParts(parcel.revision.geometry);
  const existingMeta = extractPersistedVertexMeta(parcel);
  let seq = 1;
  const persistedLocks: Record<string, { lon: number; lat: number }> = {};

  const parts: EditablePart[] = rawParts.map((poly, pIdx) => ({
    partIndex: pIdx,
    rings: poly.map((ring, rIdx) => {
      // Strip closing vertex if repeated
      const open =
        ring.length > 1 &&
        Math.abs(ring[0][0] - ring[ring.length - 1][0]) < 1e-12 &&
        Math.abs(ring[0][1] - ring[ring.length - 1][1]) < 1e-12
          ? ring.slice(0, -1)
          : ring.slice();

      const vertices: EditableVertex[] = open.map((pos, vIdx) => {
        const matched = existingMeta.find(
          (m) => m.partIndex === pIdx && m.ringIndex === rIdx && m.vertexIndex === vIdx
        );
        const vertexId = matched?.vertexId ?? `vtx-${pIdx}-${rIdx}-${seq}`;
        seq++;
        const locked = Boolean(matched?.locked);
        if (locked) {
          persistedLocks[vertexId] = { lon: pos[0], lat: pos[1] };
        }
        return {
          vertexId,
          lon: pos[0],
          lat: pos[1],
          locked,
        };
      });
      return { ringIndex: rIdx, vertices };
    }),
  }));

  return {
    parcelId: parcel.id,
    baseRevisionId: parcel.revision.revisionId,
    alias: parcel.revision.alias,
    coordinateSpace,
    tool: 'select',
    present: { parts, coordinateSpace },
    past: [],
    future: [],
    selectedVertexIds: [],
    selectedEdge: null,
    dirty: false,
    lastError: null,
    nextVertexSeq: seq + 1,
    persistedLocks,
  };
}

// ============================================================================
// Geometry Validation & Local Metric Tangent-Plane Projection
// ============================================================================
function segmentsProperlyIntersect2D(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number]
): boolean {
  const orient = (p: [number, number], q: [number, number], r: [number, number]) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const eps = 1e-12;
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  );
}

function edgeLengthMeters(
  a: [number, number],
  b: [number, number],
  coordinateSpace: 'wgs84' | 'planar-meters'
): number {
  if (coordinateSpace === 'planar-meters') {
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return computeGeodesicLeg(a, b).distanceM;
}

export function validateEditableSnapshot(snap: EditableVertexSnapshot): {
  valid: boolean;
  error?: string;
} {
  if (snap.parts.length === 0) {
    return { valid: false, error: 'Boundary must contain at least one polygon part.' };
  }
  for (const part of snap.parts) {
    if (part.rings.length === 0) {
      return { valid: false, error: 'Polygon part must have an exterior ring.' };
    }
    const outerClosed: Position[] = [];
    for (const ring of part.rings) {
      if (ring.vertices.length < 3) {
        return { valid: false, error: 'Each boundary ring must contain at least 3 distinct corners.' };
      }
      for (const v of ring.vertices) {
        if (!Number.isFinite(v.lon) || !Number.isFinite(v.lat)) {
          return { valid: false, error: 'Boundary contains non-finite coordinates.' };
        }
        if (snap.coordinateSpace === 'wgs84') {
          if (v.lat < -90 || v.lat > 90 || v.lon < -180 || v.lon > 180) {
            return { valid: false, error: 'WGS84 coordinates are out of valid bounds.' };
          }
        }
      }

      const n = ring.vertices.length;
      const pts: [number, number][] = ring.vertices.map((v) => [v.lon, v.lat]);
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        const lenM = edgeLengthMeters(pts[i], pts[next], snap.coordinateSpace);
        if (lenM < ZERO_LENGTH_EPS_M) {
          return {
            valid: false,
            error: `Edge P${i + 1}→P${next + 1} collapses to zero length (${lenM.toFixed(4)} m).`,
          };
        }
      }

      // Check self-intersection
      for (let i = 0; i < n; i++) {
        const a1 = pts[i];
        const a2 = pts[(i + 1) % n];
        for (let j = i + 2; j < n; j++) {
          if (i === 0 && j === n - 1) continue;
          const b1 = pts[j];
          const b2 = pts[(j + 1) % n];
          if (segmentsProperlyIntersect2D(a1, a2, b1, b2)) {
            return {
              valid: false,
              error: `Boundary edges P${i + 1}→P${((i + 1) % n) + 1} and P${j + 1}→P${((j + 1) % n) + 1} cross each other (self-intersection).`,
            };
          }
        }
      }

      const closedRing: Position[] = [...pts, pts[0]];
      if (ring.ringIndex === 0) {
        outerClosed.push(...closedRing);
      } else if (outerClosed.length >= 4) {
        // Ensure hole vertices remain strictly inside outer shell
        for (const hp of pts) {
          if (!pointInRing(hp, outerClosed)) {
            return {
              valid: false,
              error: `Exclusion hole #${ring.ringIndex} extends outside the exterior boundary.`,
            };
          }
        }
      }
    }
  }

  const netArea = multiPolygonNetAreaM2(snapshotToParts(snap), snap.coordinateSpace);
  if (!Number.isFinite(netArea) || netArea <= 1e-4) {
    return { valid: false, error: 'Net parcel area must be strictly positive.' };
  }

  return { valid: true };
}

// ============================================================================
// Server & Client Lock Enforcement (G11)
// ============================================================================
export function assertVertexLocksPreserved(params: {
  existingMeta: PersistedVertexLockMeta[];
  candidateParts: Position[][][];
  candidateMeta?: PersistedVertexLockMeta[];
  coordinateSpace?: 'wgs84' | 'planar-meters';
}): { ok: true } | { ok: false; error: string; violatedVertexIds: string[] } {
  const lockedExisting = params.existingMeta.filter((m) => m.locked);
  if (lockedExisting.length === 0) return { ok: true };

  const tol = params.coordinateSpace === 'planar-meters' ? 1e-4 : LOCK_TOLERANCE_DEG;
  const violated: string[] = [];

  for (const locked of lockedExisting) {
    // If candidate explicitly carries vertexMeta and unlocked it intentionally in the same request,
    // check whether caller explicitly unlocked or illegally moved while locked:
    const candMeta = params.candidateMeta?.find((m) => m.vertexId === locked.vertexId);
    if (candMeta && !candMeta.locked) {
      // Explicit unlock requested by user — allowed ONLY if coordinates did not simultaneously jump silently
      // (unlock + move should be two intentional steps, or coordinates match)
      const moved =
        Math.abs(candMeta.lon - locked.lon) > tol || Math.abs(candMeta.lat - locked.lat) > tol;
      if (moved) {
        violated.push(locked.vertexId);
      }
      continue;
    }

    // Security check (G11): ALWAYS verify locked coordinates directly against the submitted GeoJSON geometry
    // (never trust client-supplied vertexMeta coordinates alone if geometry was tampered with)
    const ring = params.candidateParts[locked.partIndex]?.[locked.ringIndex];
    const existsInGeometry = Boolean(
      ring?.some((pt) => Math.abs(pt[0] - locked.lon) <= tol && Math.abs(pt[1] - locked.lat) <= tol)
    );
    const metaMatches =
      !candMeta ||
      (Math.abs(candMeta.lon - locked.lon) <= tol && Math.abs(candMeta.lat - locked.lat) <= tol);
    if (!existsInGeometry || !metaMatches) {
      violated.push(locked.vertexId);
    }
  }

  if (violated.length > 0) {
    return {
      ok: false,
      error: `Locked boundary point(s) cannot be moved or deleted: ${violated.join(', ')}. Unlock them first.`,
      violatedVertexIds: violated,
    };
  }
  return { ok: true };
}

// ============================================================================
// Coordinate Input Parsing & Validation (G12)
// Rejects blank, NaN, malformed DMS, conflicting hemispheres, out-of-range.
// Preserves valid zero (0 / 0.0 / "0").
// ============================================================================
export function parseNumericCoordinate(
  raw: string,
  axis: 'lat' | 'lon' | 'planar'
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { ok: false, error: 'Coordinate cannot be blank.' };
  }

  // Try DMS format: e.g. 0°20'44.16"N or 32 34 57 E
  const dmsRegex =
    /^([+-]?)(\d{1,3})\s*[°d:\s]\s*(\d{1,2})(?:\s*['m:\s]\s*(\d{1,2}(?:\.\d+)?)\s*["s]?)?\s*([NSEW])?$/i;
  const dmsMatch = dmsRegex.exec(trimmed);
  if (dmsMatch && (trimmed.includes('°') || trimmed.includes("'") || /[NSEW]$/i.test(trimmed))) {
    const signStr = dmsMatch[1];
    const deg = Number(dmsMatch[2]);
    const min = Number(dmsMatch[3]);
    const sec = dmsMatch[4] ? Number(dmsMatch[4]) : 0;
    const hemi = dmsMatch[5]?.toUpperCase();

    if (min >= 60 || sec >= 60 || !Number.isFinite(deg) || !Number.isFinite(min) || !Number.isFinite(sec)) {
      return { ok: false, error: 'Invalid DMS minutes/seconds (must be < 60).' };
    }
    if (axis === 'lat' && hemi && hemi !== 'N' && hemi !== 'S') {
      return { ok: false, error: `Latitude cannot use hemisphere "${hemi}".` };
    }
    if (axis === 'lon' && hemi && hemi !== 'E' && hemi !== 'W') {
      return { ok: false, error: `Longitude cannot use hemisphere "${hemi}".` };
    }
    if (signStr === '-' && (hemi === 'N' || hemi === 'E')) {
      return { ok: false, error: 'Conflicting minus sign and positive hemisphere.' };
    }
    let dec = deg + min / 60 + sec / 3600;
    if (signStr === '-' || hemi === 'S' || hemi === 'W') dec = -dec;
    return validateAxisBounds(dec, axis);
  }

  // Decimal number with optional hemisphere suffix
  const decHemiMatch = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*([NSEW])?$/i.exec(trimmed);
  if (!decHemiMatch) {
    return { ok: false, error: `Invalid coordinate format: "${raw}".` };
  }

  const num = Number(decHemiMatch[1]);
  const hemi = decHemiMatch[2]?.toUpperCase();
  if (!Number.isFinite(num)) {
    return { ok: false, error: 'Coordinate must be a finite number.' };
  }
  if (hemi) {
    if (axis === 'lat' && hemi !== 'N' && hemi !== 'S') {
      return { ok: false, error: `Latitude cannot use hemisphere "${hemi}".` };
    }
    if (axis === 'lon' && hemi !== 'E' && hemi !== 'W') {
      return { ok: false, error: `Longitude cannot use hemisphere "${hemi}".` };
    }
    if (num < 0 && (hemi === 'N' || hemi === 'E')) {
      return { ok: false, error: 'Conflicting sign and hemisphere.' };
    }
    const signed = hemi === 'S' || hemi === 'W' ? -Math.abs(num) : Math.abs(num);
    return validateAxisBounds(signed, axis);
  }

  return validateAxisBounds(num, axis);
}

function validateAxisBounds(
  value: number,
  axis: 'lat' | 'lon' | 'planar'
): { ok: true; value: number } | { ok: false; error: string } {
  // Normalize -0 to 0
  const normalized = Object.is(value, -0) ? 0 : value;
  if (axis === 'lat' && (normalized < -90 || normalized > 90)) {
    return { ok: false, error: 'Latitude must be between -90° and +90°.' };
  }
  if (axis === 'lon' && (normalized < -180 || normalized > 180)) {
    return { ok: false, error: 'Longitude must be between -180° and +180°.' };
  }
  return { ok: true, value: normalized };
}

export function parseUtmPairInput(params: {
  eastingRaw: string;
  northingRaw: string;
  zone: number;
  hemisphere: 'N' | 'S';
}): { ok: true; lon: number; lat: number } | { ok: false; error: string } {
  const eStr = params.eastingRaw.trim();
  const nStr = params.northingRaw.trim();
  if (!eStr || !nStr) {
    return { ok: false, error: 'UTM Easting and Northing cannot be blank.' };
  }
  const easting = Number(eStr);
  const northing = Number(nStr);
  if (!Number.isFinite(easting) || !Number.isFinite(northing)) {
    return { ok: false, error: 'UTM Easting and Northing must be finite numbers.' };
  }
  if (params.zone < 1 || params.zone > 60) {
    return { ok: false, error: 'UTM zone must be between 1 and 60.' };
  }
  const [lon, lat] = utmToWgs84(easting, northing, params.zone, params.hemisphere);
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || lat < -84 || lat > 84) {
    return { ok: false, error: 'UTM coordinate falls outside valid WGS84 range.' };
  }
  return { ok: true, lon, lat };
}

// ============================================================================
// Editor Operations (Each pushes clean history entry on commit)
// ============================================================================
function pushHistory(
  session: BoundaryEditSession,
  nextPresent: EditableVertexSnapshot,
  extra?: Partial<BoundaryEditSession>
): BoundaryEditSession {
  return {
    ...session,
    ...extra,
    past: [...session.past.slice(-49), cloneSnapshot(session.present)],
    present: nextPresent,
    future: [],
    dirty: true,
    lastError: null,
  };
}

function findVertexLocation(
  snap: EditableVertexSnapshot,
  vertexId: string
): { part: EditablePart; ring: EditableRing; index: number; vertex: EditableVertex } | null {
  for (const part of snap.parts) {
    for (const ring of part.rings) {
      const idx = ring.vertices.findIndex((v) => v.vertexId === vertexId);
      if (idx >= 0) {
        return { part, ring, index: idx, vertex: ring.vertices[idx] };
      }
    }
  }
  return null;
}

/**
 * Move a single vertex (drag or typed coordinate edit — G07, G11, G12).
 * Rejects if locked or if resulting topology is invalid.
 */
export function moveBoundaryVertex(
  session: BoundaryEditSession,
  vertexId: string,
  nextLon: number,
  nextLat: number,
  options?: { recordHistory?: boolean }
): BoundaryEditOutcome {
  if (!Number.isFinite(nextLon) || !Number.isFinite(nextLat)) {
    return { ok: false, code: 'invalid_coordinate', error: 'Coordinates must be finite numbers.' };
  }
  const nextSnap = cloneSnapshot(session.present);
  const loc = findVertexLocation(nextSnap, vertexId);
  if (!loc) {
    return { ok: false, code: 'not_found', error: `Vertex ${vertexId} not found.` };
  }
  if (loc.vertex.locked) {
    return {
      ok: false,
      code: 'vertex_locked',
      error: `Point ${vertexId} is locked. Unlock it before moving or editing coordinates.`,
    };
  }

  loc.vertex.lon = Object.is(nextLon, -0) ? 0 : nextLon;
  loc.vertex.lat = Object.is(nextLat, -0) ? 0 : nextLat;

  const check = validateEditableSnapshot(nextSnap);
  if (!check.valid) {
    return {
      ok: false,
      code: 'invalid_topology',
      error: check.error ?? 'Invalid boundary topology.',
    };
  }

  if (options?.recordHistory === false) {
    return {
      ok: true,
      session: {
        ...session,
        present: nextSnap,
        dirty: true,
        lastError: null,
      },
    };
  }
  return { ok: true, session: pushHistory(session, nextSnap) };
}

/**
 * Commit a live drag gesture as a SINGLE undo/redo history step (G07).
 */
export function commitDragGesture(
  sessionBeforeDrag: BoundaryEditSession,
  draggedVertexId: string,
  finalLon: number,
  finalLat: number
): BoundaryEditOutcome {
  return moveBoundaryVertex(sessionBeforeDrag, draggedVertexId, finalLon, finalLat, {
    recordHistory: true,
  });
}

/**
 * Insert a new vertex on an existing edge (G08).
 * Projects click/requested point onto the exact segment so footprint & area remain unchanged.
 */
export function insertPointOnBoundaryEdge(
  session: BoundaryEditSession,
  edge: BoundaryEdgeRef,
  point?: Position
): BoundaryEditOutcome {
  const nextSnap = cloneSnapshot(session.present);
  const ring = nextSnap.parts[edge.partIndex]?.rings[edge.ringIndex];
  if (!ring || edge.edgeIndex < 0 || edge.edgeIndex >= ring.vertices.length) {
    return { ok: false, code: 'not_found', error: 'Selected edge not found.' };
  }
  const a = ring.vertices[edge.edgeIndex];
  const b = ring.vertices[(edge.edgeIndex + 1) % ring.vertices.length];

  let insertLon = (a.lon + b.lon) / 2;
  let insertLat = (a.lat + b.lat) / 2;

  if (point) {
    // Project onto segment [a, b] clamped to (0.05..0.95) so it never collides with endpoints
    const dx = b.lon - a.lon;
    const dy = b.lat - a.lat;
    const lenSq = dx * dx + dy * dy;
    if (lenSq > 1e-18) {
      const t = Math.max(
        0.05,
        Math.min(0.95, ((point[0] - a.lon) * dx + (point[1] - a.lat) * dy) / lenSq)
      );
      insertLon = a.lon + t * dx;
      insertLat = a.lat + t * dy;
    }
  }

  const newId = `vtx-${edge.partIndex}-${edge.ringIndex}-${session.nextVertexSeq}`;
  ring.vertices.splice(edge.edgeIndex + 1, 0, {
    vertexId: newId,
    lon: insertLon,
    lat: insertLat,
    locked: false,
  });

  const check = validateEditableSnapshot(nextSnap);
  if (!check.valid) {
    return { ok: false, code: 'invalid_topology', error: check.error ?? 'Invalid insertion.' };
  }

  return {
    ok: true,
    session: pushHistory(session, nextSnap, {
      nextVertexSeq: session.nextVertexSeq + 1,
      selectedVertexIds: [newId],
    }),
  };
}

/**
 * Delete selected vertex(es) — rejects locked vertices and rings with < 3 remaining corners (G11, G13).
 */
export function deleteBoundaryVertices(
  session: BoundaryEditSession,
  vertexIds: string[]
): BoundaryEditOutcome {
  if (vertexIds.length === 0) {
    return { ok: false, code: 'not_found', error: 'No vertices selected to delete.' };
  }
  const targetSet = new Set(vertexIds);
  const nextSnap = cloneSnapshot(session.present);

  for (const part of nextSnap.parts) {
    for (const ring of part.rings) {
      for (const v of ring.vertices) {
        if (targetSet.has(v.vertexId) && v.locked) {
          return {
            ok: false,
            code: 'vertex_locked',
            error: `Cannot delete locked point ${v.vertexId}. Unlock it first.`,
          };
        }
      }
      const remaining = ring.vertices.filter((v) => !targetSet.has(v.vertexId));
      if (remaining.length < 3) {
        return {
          ok: false,
          code: 'min_vertices',
          error: 'Cannot delete point: a boundary ring requires at least 3 corners.',
        };
      }
      ring.vertices = remaining;
    }
  }

  const check = validateEditableSnapshot(nextSnap);
  if (!check.valid) {
    return { ok: false, code: 'invalid_topology', error: check.error ?? 'Invalid topology after deletion.' };
  }

  return {
    ok: true,
    session: pushHistory(session, nextSnap, {
      selectedVertexIds: session.selectedVertexIds.filter((id) => !targetSet.has(id)),
      selectedEdge: null,
    }),
  };
}

/**
 * Toggle or explicitly set lock state on selected vertices (G11).
 * Note: locking/unlocking persists across save/reload/sync.
 */
export function setVerticesLocked(
  session: BoundaryEditSession,
  vertexIds: string[],
  locked: boolean
): BoundaryEditSession {
  if (vertexIds.length === 0) return session;
  const targetSet = new Set(vertexIds);
  const nextSnap = cloneSnapshot(session.present);
  let changed = false;
  for (const v of getAllVertices(nextSnap)) {
    if (targetSet.has(v.vertexId) && v.locked !== locked) {
      v.locked = locked;
      changed = true;
    }
  }
  if (!changed) return session;
  return pushHistory(session, nextSnap);
}

/**
 * Parallel Edge Resizing (G09, G10):
 * Moves BOTH endpoints of `edge` by the exact same vector along the local metric unit normal
 * perpendicular to the edge, keeping segment length & parallel direction constant!
 * - Outward = adds land (exterior ring) / shrinks hole
 * - Inward = removes land (exterior ring) / expands hole
 * - Resilient to clockwise OR counter-clockwise ring winding.
 * - Blocked if EITHER endpoint vertex is locked (G10).
 */
export function offsetBoundaryEdgeParallel(
  session: BoundaryEditSession,
  edge: BoundaryEdgeRef,
  distanceM: number,
  direction: 'outward' | 'inward',
  options?: { recordHistory?: boolean }
): BoundaryEditOutcome {
  if (!Number.isFinite(distanceM) || distanceM < 0) {
    return {
      ok: false,
      code: 'invalid_coordinate',
      error: 'Edge move distance must be a non-negative finite number in metres.',
    };
  }
  if (distanceM === 0) {
    return { ok: true, session };
  }

  const nextSnap = cloneSnapshot(session.present);
  const ring = nextSnap.parts[edge.partIndex]?.rings[edge.ringIndex];
  if (!ring || edge.edgeIndex < 0 || edge.edgeIndex >= ring.vertices.length) {
    return { ok: false, code: 'not_found', error: 'Selected edge not found.' };
  }

  const iA = edge.edgeIndex;
  const iB = (edge.edgeIndex + 1) % ring.vertices.length;
  const vA = ring.vertices[iA];
  const vB = ring.vertices[iB];

  // G10: Reject if either endpoint is locked!
  if (vA.locked || vB.locked) {
    const lockedLabels = [vA.locked ? `P${iA + 1}` : null, vB.locked ? `P${iB + 1}` : null].filter(
      Boolean
    );
    return {
      ok: false,
      code: 'edge_endpoint_locked',
      error: `Cannot move edge P${iA + 1}→P${iB + 1} because ${lockedLabels.join(' and ')} ${
        lockedLabels.length > 1 ? 'are' : 'is'
      } locked. Unlock endpoints first.`,
    };
  }

  // Local metric tangent plane centered at edge midpoint
  const midLat = (vA.lat + vB.lat) / 2;
  const metersPerDegLat =
    session.coordinateSpace === 'planar-meters' ? 1 : 111_132.92 - 559.82 * Math.cos((2 * midLat * Math.PI) / 180);
  const metersPerDegLon =
    session.coordinateSpace === 'planar-meters'
      ? 1
      : Math.max(1e-6, 111_412.84 * Math.cos((midLat * Math.PI) / 180));

  const toLocalM = (lon: number, lat: number): [number, number] => [
    (lon - vA.lon) * metersPerDegLon,
    (lat - vA.lat) * metersPerDegLat,
  ];

  // Compute signed area of ring in local metric coordinates:
  // > 0 means Counter-Clockwise (interior is to the LEFT of edge A->B, outward is to the RIGHT: (dy, -dx))
  // < 0 means Clockwise (interior is to the RIGHT of edge A->B, outward is to the LEFT: (-dy, dx))
  const localPts = ring.vertices.map((v) => toLocalM(v.lon, v.lat));
  let signedArea2 = 0;
  for (let i = 0; i < localPts.length; i++) {
    const [x1, y1] = localPts[i];
    const [x2, y2] = localPts[(i + 1) % localPts.length];
    signedArea2 += x1 * y2 - x2 * y1;
  }
  const isCcw = signedArea2 > 0;

  const [ax, ay] = localPts[iA];
  const [bx, by] = localPts[iB];
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < ZERO_LENGTH_EPS_M) {
    return { ok: false, code: 'invalid_topology', error: 'Cannot offset a zero-length edge.' };
  }

  // Unit outward normal for an exterior shell
  let nx = isCcw ? dy / len : -dy / len;
  let ny = isCcw ? -dx / len : dx / len;

  // For a hole ring, outward from parcel interior means moving INTO the hole center (opposite of shell outward)
  if (ring.ringIndex > 0) {
    nx = -nx;
    ny = -ny;
  }

  const sign = direction === 'outward' ? 1 : -1;
  const shiftEastM = nx * distanceM * sign;
  const shiftNorthM = ny * distanceM * sign;

  const dLon = shiftEastM / metersPerDegLon;
  const dLat = shiftNorthM / metersPerDegLat;

  vA.lon += dLon;
  vA.lat += dLat;
  vB.lon += dLon;
  vB.lat += dLat;

  const check = validateEditableSnapshot(nextSnap);
  if (!check.valid) {
    return {
      ok: false,
      code: 'invalid_topology',
      error: check.error ?? 'Edge move produces invalid parcel geometry.',
    };
  }

  if (options?.recordHistory === false) {
    return {
      ok: true,
      session: {
        ...session,
        present: nextSnap,
        dirty: true,
        lastError: null,
      },
    };
  }
  return { ok: true, session: pushHistory(session, nextSnap) };
}

/**
 * Compute perpendicular signed distance (m) and direction from an edge midpoint to a dragged pointer position.
 */
export function projectPointerToEdgeOffset(
  session: BoundaryEditSession,
  edge: BoundaryEdgeRef,
  pointerPos: Position
): { distanceM: number; direction: 'outward' | 'inward' } | null {
  const ring = session.present.parts[edge.partIndex]?.rings[edge.ringIndex];
  if (!ring || edge.edgeIndex < 0 || edge.edgeIndex >= ring.vertices.length) return null;
  const vA = ring.vertices[edge.edgeIndex];
  const vB = ring.vertices[(edge.edgeIndex + 1) % ring.vertices.length];
  const midLon = (vA.lon + vB.lon) / 2;
  const midLat = (vA.lat + vB.lat) / 2;

  const metersPerDegLat =
    session.coordinateSpace === 'planar-meters' ? 1 : 111_132.92 - 559.82 * Math.cos((2 * midLat * Math.PI) / 180);
  const metersPerDegLon =
    session.coordinateSpace === 'planar-meters'
      ? 1
      : Math.max(1e-6, 111_412.84 * Math.cos((midLat * Math.PI) / 180));

  const localPts = ring.vertices.map((v) => [
    (v.lon - vA.lon) * metersPerDegLon,
    (v.lat - vA.lat) * metersPerDegLat,
  ]);
  let signedArea2 = 0;
  for (let i = 0; i < localPts.length; i++) {
    const [x1, y1] = localPts[i];
    const [x2, y2] = localPts[(i + 1) % localPts.length];
    signedArea2 += x1 * y2 - x2 * y1;
  }
  const isCcw = signedArea2 > 0;
  const dx = (vB.lon - vA.lon) * metersPerDegLon;
  const dy = (vB.lat - vA.lat) * metersPerDegLat;
  const len = Math.hypot(dx, dy);
  if (len < ZERO_LENGTH_EPS_M) return null;

  let nx = isCcw ? dy / len : -dy / len;
  let ny = isCcw ? -dx / len : dx / len;
  if (ring.ringIndex > 0) {
    nx = -nx;
    ny = -ny;
  }

  const px = (pointerPos[0] - midLon) * metersPerDegLon;
  const py = (pointerPos[1] - midLat) * metersPerDegLat;
  const signedDist = px * nx + py * ny;
  return {
    distanceM: Math.abs(signedDist),
    direction: signedDist >= 0 ? 'outward' : 'inward',
  };
}

/**
 * Undo / Redo — respects current lock constraints so locked vertices are never silently moved (G07, G11).
 */
export function undoBoundaryEdit(session: BoundaryEditSession): BoundaryEditOutcome {
  if (session.past.length === 0) return { ok: true, session };
  const target = session.past[session.past.length - 1];
  const currentMeta = snapshotToPersistedVertexMeta(session.present);
  const targetMeta = snapshotToPersistedVertexMeta(target);

  // If a vertex is locked right now and was at a different coordinate in `target`, block moving it unless target only toggled lock itself
  const currentLocked = currentMeta.filter((m) => m.locked);
  for (const locked of currentLocked) {
    const prev = targetMeta.find((m) => m.vertexId === locked.vertexId);
    if (prev && prev.locked) {
      const tol = session.coordinateSpace === 'planar-meters' ? 1e-4 : LOCK_TOLERANCE_DEG;
      if (Math.abs(prev.lon - locked.lon) > tol || Math.abs(prev.lat - locked.lat) > tol) {
        return {
          ok: false,
          code: 'vertex_locked',
          error: `Undo blocked because ${locked.vertexId} is currently locked.`,
        };
      }
    }
  }

  return {
    ok: true,
    session: {
      ...session,
      past: session.past.slice(0, -1),
      present: cloneSnapshot(target),
      future: [cloneSnapshot(session.present), ...session.future.slice(0, 49)],
      dirty: session.past.length > 1,
      lastError: null,
    },
  };
}

export function redoBoundaryEdit(session: BoundaryEditSession): BoundaryEditOutcome {
  if (session.future.length === 0) return { ok: true, session };
  const target = session.future[0];
  return {
    ok: true,
    session: {
      ...session,
      past: [...session.past.slice(-49), cloneSnapshot(session.present)],
      present: cloneSnapshot(target),
      future: session.future.slice(1),
      dirty: true,
      lastError: null,
    },
  };
}

/**
 * Live metrics & portfolio overlap preview for an active editing session (replaces base parcel without self-collision).
 */
export function evaluateBoundarySession(
  session: BoundaryEditSession,
  portfolioParcels: LocalParcelRecord[],
  workspaceId?: string
): {
  valid: boolean;
  validationError?: string;
  areaM2: number;
  perimeterM: number;
  vertexCount: number;
  lockedCount: number;
  overlaps: PortfolioOverlapAnalysis;
} {
  const check = validateEditableSnapshot(session.present);
  const parts = snapshotToParts(session.present);
  const allVerts = getAllVertices(session.present);
  const lockedCount = allVerts.filter((v) => v.locked).length;
  const areaM2 = multiPolygonNetAreaM2(parts, session.coordinateSpace);

  let perimeterM = 0;
  for (const part of session.present.parts) {
    const ext = part.rings[0];
    if (!ext) continue;
    for (let i = 0; i < ext.vertices.length; i++) {
      const a = ext.vertices[i];
      const b = ext.vertices[(i + 1) % ext.vertices.length];
      perimeterM += edgeLengthMeters([a.lon, a.lat], [b.lon, b.lat], session.coordinateSpace);
    }
  }

  let overlaps: PortfolioOverlapAnalysis;
  if (check.valid) {
    const draftRec: LocalParcelRecord = {
      id: session.parcelId,
      workspaceId,
      origin: 'local-draft',
      sourceLabel: 'Interactive boundary editor draft',
      revision: {
        schemaVersion: 1,
        parcelId: session.parcelId,
        revisionId: `${session.baseRevisionId}-draft`,
        baseRevisionId: session.baseRevisionId,
        alias: session.alias,
        savedAt: new Date().toISOString(),
        methods: ['manual'],
        measurement: 'wgs84-geodesic-v1',
        status: 'indicative',
        geometry:
          parts.length === 1
            ? { type: 'Polygon', coordinates: parts[0] }
            : { type: 'MultiPolygon', coordinates: parts },
        metrics: {
          grossM2: areaM2,
          excludedM2: 0,
          netM2: areaM2,
          outerM: perimeterM,
          allEdgesM: perimeterM,
        },
      },
      history: [],
    };
    overlaps = analyzePortfolioOverlaps(portfolioParcels, {
      coordinateSpace: session.coordinateSpace,
      workspaceId,
      draftReplacement: {
        replacesParcelId: session.parcelId,
        record: draftRec,
      },
    });
  } else {
    overlaps = analyzePortfolioOverlaps([], { coordinateSpace: session.coordinateSpace });
  }

  return {
    valid: check.valid,
    validationError: check.error,
    areaM2,
    perimeterM,
    vertexCount: allVerts.length,
    lockedCount,
    overlaps,
  };
}

/**
 * Commit an edit session into a new validated immutable ParcelRevision (preserving stable vertex IDs & locks).
 */
export function buildSavedRevisionFromSession(params: {
  session: BoundaryEditSession;
  baseParcel: LocalParcelRecord;
  note?: string;
}): { ok: true; revision: ParcelRevision; vertexMeta: PersistedVertexLockMeta[] } | { ok: false; error: string } {
  const check = validateEditableSnapshot(params.session.present);
  if (!check.valid) {
    return { ok: false, error: check.error ?? 'Invalid parcel geometry.' };
  }

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const openParts: Position[][][] = params.session.present.parts.map((part) =>
    part.rings.map((ring) => ring.vertices.map((v) => [v.lon, v.lat] as Position))
  );
  const rawParcelId = params.baseParcel.revision.parcelId || params.baseParcel.id;
  const rawBaseRevId = params.baseParcel.revision.revisionId;
  const built = buildRevisionFromParts({
    parcelId: UUID_RE.test(rawParcelId) ? rawParcelId : undefined,
    alias: params.session.alias || params.baseParcel.revision.alias,
    parts: openParts,
    methods: ['map', 'manual'],
    baseRevisionId: UUID_RE.test(rawBaseRevId) ? rawBaseRevId : null,
  });
  const analysis = validateAndAnalyzeRevision(built.revision);
  if (!analysis.valid) {
    const firstErr = analysis.issues.find((i) => i.severity === 'error');
    return { ok: false, error: firstErr?.message ?? 'Boundary failed geodesic validation.' };
  }

  // Re-align vertexMeta indices to the canonicalized ring order so locks survive reload even if ring winding flipped.
  // Stored in LocalParcelRecord.metadata.vertexMeta (keeping ParcelRevision 100% v1-schema pure!).
  const rawMeta = snapshotToPersistedVertexMeta(params.session.present);
  const canonicalParts = normalizeGeometryToParts(built.revision.geometry);
  const alignedMeta: PersistedVertexLockMeta[] = [];
  const usedIds = new Set<string>();
  canonicalParts.forEach((poly, pIdx) => {
    poly.forEach((ring, rIdx) => {
      const open = ring.slice(0, -1);
      open.forEach((pt, vIdx) => {
        const match = rawMeta.find(
          (m) =>
            !usedIds.has(m.vertexId) &&
            m.partIndex === pIdx &&
            m.ringIndex === rIdx &&
            Math.abs(m.lon - pt[0]) < 1e-8 &&
            Math.abs(m.lat - pt[1]) < 1e-8
        );
        if (match) {
          usedIds.add(match.vertexId);
          alignedMeta.push({
            ...match,
            vertexIndex: vIdx,
            lon: pt[0],
            lat: pt[1],
          });
        }
      });
    });
  });

  const vertexMeta = alignedMeta.length > 0 ? alignedMeta : rawMeta;
  return { ok: true, revision: built.revision, vertexMeta };
}

/**
 * Format vertex coordinate for table display (WGS84 DD or UTM).
 */
export function formatVertexUtm(v: EditableVertex): {
  zone: number;
  hemisphere: 'N' | 'S';
  easting: string;
  northing: string;
} {
  const utm = wgs84ToUtm(v.lon, v.lat);
  return {
    zone: utm.zone,
    hemisphere: utm.hemisphere,
    easting: utm.easting.toFixed(2),
    northing: utm.northing.toFixed(2),
  };
}

/**
 * Automatically trims overlapping portions of the edited plot's exterior boundary against
 * neighboring parcels and visible road reserves. Strictly preserves locked monument vertices
 * (refuses trim if any locked vertex would be moved or removed) and pushes a single undoable step.
 */
export function trimSessionOverlapAgainstPortfolio(
  session: BoundaryEditSession,
  portfolioParcels: LocalParcelRecord[],
  mapLayers?: MapLayerRecord[]
): (BoundaryEditResult & { removedAreaM2: number }) | BoundaryEditError {
  const extRing = session.present.parts[0]?.rings[0];
  if (!extRing || extRing.vertices.length < 3) {
    return { ok: false, code: 'min_vertices', error: 'Boundary requires at least 3 corners.' };
  }

  const openCoords: Position[] = extRing.vertices.map((v) => [v.lon, v.lat]);
  const trimmed = trimOverlapAgainstPortfolio(openCoords, portfolioParcels, {
    excludeParcelId: session.parcelId,
    mapLayers,
  });

  if (!trimmed.ok) {
    return { ok: false, code: 'invalid_topology', error: trimmed.error };
  }
  if (trimmed.removedAreaM2 <= 0.05) {
    return { ok: true, session, removedAreaM2: 0 };
  }

  const tol = session.coordinateSpace === 'planar-meters' ? 1e-4 : 1e-5; // ~1 m match for existing vertex identity
  const lockTol = session.coordinateSpace === 'planar-meters' ? 1e-4 : LOCK_TOLERANCE_DEG;
  const existingVertices = extRing.vertices;
  const usedExistingIds = new Set<string>();
  let nextSeq = session.nextVertexSeq;

  const newVertices: EditableVertex[] = trimmed.trimmedOpenRing.map(([lon, lat]) => {
    // Preserve exact locked vertex coordinates & identity when coordinate matches within tolerance
    const lockedMatch = existingVertices.find(
      (ev) =>
        ev.locked &&
        !usedExistingIds.has(ev.vertexId) &&
        Math.abs(ev.lon - lon) <= Math.max(lockTol, 2e-6) &&
        Math.abs(ev.lat - lat) <= Math.max(lockTol, 2e-6)
    );
    if (lockedMatch) {
      usedExistingIds.add(lockedMatch.vertexId);
      return { ...lockedMatch };
    }
    const unlockedMatch = existingVertices.find(
      (ev) =>
        !ev.locked &&
        !usedExistingIds.has(ev.vertexId) &&
        Math.abs(ev.lon - lon) <= tol &&
        Math.abs(ev.lat - lat) <= tol
    );
    if (unlockedMatch) {
      usedExistingIds.add(unlockedMatch.vertexId);
      return { ...unlockedMatch, lon, lat };
    }
    return {
      vertexId: `v-${nextSeq++}`,
      lon,
      lat,
      locked: false,
    };
  });

  const nextSnap = cloneSnapshot(session.present);
  nextSnap.parts[0].rings[0].vertices = newVertices;

  // Enforce locked vertices strictly (G11)
  const existingMeta: PersistedVertexLockMeta[] = existingVertices.map((v, vertexIndex) => ({
    vertexId: v.vertexId,
    partIndex: 0,
    ringIndex: 0,
    vertexIndex,
    lon: v.lon,
    lat: v.lat,
    locked: v.locked,
  }));
  const lockCheck = assertVertexLocksPreserved({
    existingMeta,
    candidateParts: snapshotToParts(nextSnap),
    coordinateSpace: session.coordinateSpace,
  });
  if (!lockCheck.ok) {
    return {
      ok: false,
      code: 'vertex_locked',
      error:
        'Auto-trim would move or remove locked boundary point(s). Unlock overlapping points first before auto-trimming.',
    };
  }

  const topo = validateEditableSnapshot(nextSnap);
  if (!topo.valid) {
    return {
      ok: false,
      code: 'invalid_topology',
      error: topo.error ?? 'Trimmed boundary resulted in invalid geometry.',
    };
  }

  return {
    ok: true,
    removedAreaM2: trimmed.removedAreaM2,
    session: pushHistory(session, nextSnap, {
      selectedVertexIds: [],
      selectedEdge: null,
      nextVertexSeq: nextSeq,
    }),
  };
}

// ============================================================================
// Scoped Local Draft Auto-Recovery (G16)
// ============================================================================
function recoveryKey(accountKey: string, workspaceId: string, parcelId: string): string {
  return `markstone_boundary_draft_v3:${accountKey}:${workspaceId}:${parcelId}`;
}

export function saveEditorRecoveryDraft(
  accountKey: string,
  workspaceId: string,
  session: BoundaryEditSession
): void {
  try {
    window.localStorage.setItem(
      recoveryKey(accountKey, workspaceId, session.parcelId),
      JSON.stringify({
        savedAtUtc: new Date().toISOString(),
        parcelId: session.parcelId,
        baseRevisionId: session.baseRevisionId,
        present: session.present,
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadEditorRecoveryDraft(
  accountKey: string,
  workspaceId: string,
  parcelId: string
): { savedAtUtc: string; baseRevisionId: string; present: EditableVertexSnapshot } | null {
  try {
    const raw = window.localStorage.getItem(recoveryKey(accountKey, workspaceId, parcelId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAtUtc?: string;
      baseRevisionId?: string;
      present?: EditableVertexSnapshot;
    };
    if (!parsed.present || !Array.isArray(parsed.present.parts)) return null;
    return {
      savedAtUtc: parsed.savedAtUtc ?? new Date().toISOString(),
      baseRevisionId: parsed.baseRevisionId ?? '',
      present: parsed.present,
    };
  } catch {
    return null;
  }
}

export function clearEditorRecoveryDraft(
  accountKey: string,
  workspaceId: string,
  parcelId: string
): void {
  try {
    window.localStorage.removeItem(recoveryKey(accountKey, workspaceId, parcelId));
  } catch {
    // ignore
  }
}
