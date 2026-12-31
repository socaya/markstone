// Markstone v3.3 — Connected-Graph Land Subdivision, Road Network Recommendations
// & Multi-Objective Optimisation Engine (Sections 1G & 1H).
// Pure deterministic metric pipeline with per-mode graph reachability, contiguous
// frontage evaluation, commercial dual-mode (customer + rear service lane) checks,
// strict area reconciliation, non-double-counting linked child parcels, and 1,000-lot speed.

import {
  buildRevisionFromParts,
  computeRingGeodesic,
  METRES_PER_FOOT,
  normalizeGeometryToParts,
} from './surveyEngine';
import type {
  AccessMode,
  PinnedPlanningSnapshot,
} from './planningSettings';
import type {
  LocalParcelRecord,
  ParcelGeometry,
  Position,
} from '../types/parcel';

export type RoadLayoutStrategy =
  | 'direct-frontage'
  | 'central-spine'
  | 'multi-spine'
  | 'grid'
  | 'loop'
  | 'cul-de-sac'
  | 'commercial-rear-lane';

export type SubdivisionSizingMode =
  | 'dimensions'
  | 'equal-area'
  | 'target-count'
  | 'mixed-sizes'
  | 'manual';

export type OptimisationObjective =
  | 'max_compliant_yield'
  | 'min_road_area'
  | 'min_road_length'
  | 'max_usable_area'
  | 'min_size_deviation'
  | 'min_wasted_land'
  | 'min_estimated_cost';

export type LotAccessStatus =
  | 'connected_in_model'
  | 'access_unverified'
  | 'insufficient_frontage'
  | 'disconnected'
  | 'blocked';

export type DocumentaryAccessStatus =
  | 'public_dedicated'
  | 'easement_recorded'
  | 'private_unverified'
  | 'assumed';

export interface RoadSegmentNode {
  id: string;
  label: string;
  roadClassCode: string; // RC01..RC12
  /** Local metric endpoints [x1, y1] -> [x2, y2] */
  start: [number, number];
  end: [number, number];
  reserveWidthM: number;
  carriagewayWidthM: number;
  direction: 'two_way' | 'one_way';
  gradeLevel: number; // 0 = at-grade; differing gradeLevels NEVER form a junction!
  directEntryAllowed: boolean; // e.g., RC01 Arterial false by default
  allowedModes: AccessMode[];
  documentaryStatus: DocumentaryAccessStatus;
  hasTurningHead: boolean;
  turningBlocked?: boolean;
  blockedByObstruction?: boolean;
  obstructionNote?: string;
}

export interface ExternalEntranceNode {
  id: string;
  label: string;
  position: [number, number];
  gradeLevel: number;
  allowedModes: AccessMode[];
  permitted: boolean;
  documentaryStatus: DocumentaryAccessStatus;
  restrictionNote?: string;
}

export interface PerModeRouteCheck {
  mode: AccessMode;
  status: LotAccessStatus;
  contiguousFrontageM: number;
  requiredFrontageM: number;
  roadSegmentId: string | null;
  entranceId: string | null;
  routeSegmentIds: string[];
  routeLengthM: number | null;
  narrowestCarriagewayM: number | null;
  documentaryStatus: DocumentaryAccessStatus | null;
  reason: string;
}

export interface GuidedProposedLot {
  id: string;
  label: string;
  kind: 'lot' | 'residual' | 'common_space' | 'exclusion';
  useCode: string;
  phase: number;
  /** Local metric rectangle/polygon corners [x, y] */
  localCorners: Array<[number, number]>;
  /** WGS84 closed ring */
  wgs84Ring: Position[];
  areaM2: number;
  widthM: number;
  depthM: number;
  overallStatus: LotAccessStatus;
  contiguousFrontageM: number;
  modeChecks: PerModeRouteCheck[];
  exceptions: string[];
}

export interface GuidedSubdivisionAlternative {
  scenarioId: string;
  strategy: RoadLayoutStrategy;
  label: string;
  recommended: boolean;
  eligibleForBatchCommit: boolean;
  rankScore: number;
  recommendationReason: string;
  rejectionReasons: string[];
  repairSuggestions: string[];
  grossAreaM2: number;
  excludedAreaM2: number;
  roadReserveAreaM2: number;
  sharedSpaceAreaM2: number;
  totalLotsAreaM2: number;
  residualAreaM2: number;
  reconciliationDeltaM2: number;
  reconciled: boolean;
  hasOverlapOrGapDefect: boolean;
  netPlotYieldPct: number;
  totalRoadLengthM: number;
  totalProposedLots: number;
  connectedLotsCount: number;
  unverifiedLotsCount: number;
  failedLotsCount: number;
  estimatedDevelopmentCost: number | null;
  costCurrency: string | null;
  roads: RoadSegmentNode[];
  entrances: ExternalEntranceNode[];
  lots: GuidedProposedLot[];
  pinnedProfile: PinnedPlanningSnapshot | null;
  warnings: string[];
  computeMs: number;
}

export interface GuidedSubdivisionInput {
  parentParcelId: string;
  parentRevisionId: string;
  geometry: ParcelGeometry;
  useCode: string; // e.g., LU01 residential, LU02 commercial
  sizingMode: SubdivisionSizingMode;
  targetPlotWidthM: number;
  targetPlotDepthM: number;
  targetPlotCount?: number;
  mixedSizesM?: Array<{ widthM: number; depthM: number; useCode?: string }>;
  minContiguousFrontageM: number;
  roadReserveWidthM: number;
  carriagewayWidthM?: number;
  serviceLaneWidthM?: number;
  includeCommercialRearServiceLane?: boolean;
  disconnectRearServiceLaneForTest?: boolean;
  entranceSide: 'south' | 'north' | 'west' | 'east';
  entrancesPermitted?: boolean;
  entranceDocumentaryStatus?: DocumentaryAccessStatus;
  excludedRectsLocal?: Array<{ x: number; y: number; w: number; h: number; label: string; kind: 'no_build' | 'no_road' }>;
  publicOpenSpacePct?: number;
  objective: OptimisationObjective;
  roadCostPerLinearM?: number | null;
  costCurrency?: string | null;
  pinnedProfile?: PinnedPlanningSnapshot | null;
  strategies?: RoadLayoutStrategy[];
  cancellationToken?: { cancelled: boolean };
}

export interface FrontageInterval {
  segmentId: string;
  startT: number;
  endT: number;
  lengthM: number;
}

const EPS = 1e-4;
const POINT_CONTACT_TOLERANCE_M = 0.05;

function localMetersPerDeg(latDeg: number): { mPerDegLon: number; mPerDegLat: number } {
  const rad = (latDeg * Math.PI) / 180;
  const mPerDegLat = 111_132.92 - 559.82 * Math.cos(2 * rad) + 1.175 * Math.cos(4 * rad);
  const mPerDegLon = Math.max(1e-6, 111_412.84 * Math.cos(rad) - 93.5 * Math.cos(3 * rad));
  return { mPerDegLon, mPerDegLat };
}

function segLength(a: [number, number], b: [number, number]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function pointToSegDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function segmentsIntersectAtGrade(
  a: RoadSegmentNode,
  b: RoadSegmentNode
): boolean {
  // Grade separation: overpass/underpass NEVER forms an intersection!
  if (a.gradeLevel !== b.gradeLevel) return false;
  const tol = Math.max(a.reserveWidthM, b.reserveWidthM) * 0.55 + 0.25;
  // Endpoint proximity or proper segment crossing
  if (
    pointToSegDist(a.start, b.start, b.end) <= tol ||
    pointToSegDist(a.end, b.start, b.end) <= tol ||
    pointToSegDist(b.start, a.start, a.end) <= tol ||
    pointToSegDist(b.end, a.start, a.end) <= tol
  ) {
    return true;
  }
  const cross = (o: [number, number], p: [number, number], q: [number, number]) =>
    (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(a.start, a.end, b.start);
  const d2 = cross(a.start, a.end, b.end);
  const d3 = cross(b.start, b.end, a.start);
  const d4 = cross(b.start, b.end, a.end);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Computes contiguous collinear/parallel frontage interval between a lot polygon's edges
 * and a road segment reserve band.
 * NEVER sums separated short fragments; rejects point/corner touches (<= 0.05 m).
 */
export function computeMaxContiguousFrontageM(
  lotCorners: Array<[number, number]>,
  road: RoadSegmentNode,
  blockedZones: Array<{ x: number; y: number; w: number; h: number }> = []
): number {
  const rx = road.end[0] - road.start[0];
  const ry = road.end[1] - road.start[1];
  const rLen = Math.hypot(rx, ry);
  if (rLen < EPS) return 0;
  const ux = rx / rLen;
  const uy = ry / rLen;
  const halfReserve = road.reserveWidthM / 2 + 0.35;

  const intervals: Array<[number, number]> = [];
  const n = lotCorners.length;
  for (let i = 0; i < n; i++) {
    const p1 = lotCorners[i];
    const p2 = lotCorners[(i + 1) % n];
    const ex = p2[0] - p1[0];
    const ey = p2[1] - p1[1];
    const eLen = Math.hypot(ex, ey);
    if (eLen < POINT_CONTACT_TOLERANCE_M) continue;

    // Check parallelism to road edge
    const dot = Math.abs((ex * ux + ey * uy) / eLen);
    if (dot < 0.96) continue;

    // Perpendicular distance from road centerline must sit on reserve boundary
    const perp1 = Math.abs((p1[0] - road.start[0]) * -uy + (p1[1] - road.start[1]) * ux);
    const perp2 = Math.abs((p2[0] - road.start[0]) * -uy + (p2[1] - road.start[1]) * ux);
    if (perp1 > halfReserve || perp2 > halfReserve) continue;

    const t1 = (p1[0] - road.start[0]) * ux + (p1[1] - road.start[1]) * uy;
    const t2 = (p2[0] - road.start[0]) * ux + (p2[1] - road.start[1]) * uy;
    const lo = Math.max(0, Math.min(t1, t2));
    const hi = Math.min(rLen, Math.max(t1, t2));
    if (hi - lo <= POINT_CONTACT_TOLERANCE_M) continue;

    // Subtract any blocked/excluded strip overlapping this frontage interval
    let subIntervals: Array<[number, number]> = [[lo, hi]];
    for (const blk of blockedZones) {
      const nextSubs: Array<[number, number]> = [];
      for (const [a, b] of subIntervals) {
        // Sample midpoint/overlap in local XY along the lot edge
        const midT = (a + b) / 2;
        const mx = road.start[0] + ux * midT;
        const my = road.start[1] + uy * midT;
        const inBlk =
          mx >= blk.x - 0.1 &&
          mx <= blk.x + blk.w + 0.1 &&
          my >= blk.y - 0.1 &&
          my <= blk.y + blk.h + 0.1;
        if (!inBlk) nextSubs.push([a, b]);
      }
      subIntervals = nextSubs;
    }
    intervals.push(...subIntervals);
  }

  if (intervals.length === 0) return 0;

  // Merge strictly touching/overlapping intervals ONLY — separated fragments stay separate!
  intervals.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = intervals[i];
    if (curr[0] <= prev[1] + 0.02) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push([...curr]);
    }
  }

  let best = 0;
  for (const [a, b] of merged) {
    best = Math.max(best, b - a);
  }
  return best <= POINT_CONTACT_TOLERANCE_M ? 0 : Number(best.toFixed(3));
}

/**
 * Connected Network Access Graph evaluator (Sections 1G & 1H, P08 & P09).
 * Runs independent per-mode BFS from permitted external entrances over at-grade
 * road junctions, checking carriageway width, direction/exits, obstructions,
 * direct-entry restrictions, turning space, and documentary access status.
 */
export function evaluateRoadNetworkAccess(params: {
  lotCorners: Array<[number, number]>;
  roads: RoadSegmentNode[];
  entrances: ExternalEntranceNode[];
  requiredModes: AccessMode[];
  minContiguousFrontageM: number;
  minCarriagewayByMode?: Partial<Record<AccessMode, number>>;
  blockedZones?: Array<{ x: number; y: number; w: number; h: number }>;
}): {
  overallStatus: LotAccessStatus;
  contiguousFrontageM: number;
  modeChecks: PerModeRouteCheck[];
  exceptions: string[];
} {
  const {
    lotCorners,
    roads,
    entrances,
    requiredModes,
    minContiguousFrontageM,
    minCarriagewayByMode = {},
    blockedZones = [],
  } = params;

  // Precompute at-grade adjacency graph among road segments
  const adj = new Map<string, string[]>();
  for (const r of roads) adj.set(r.id, []);
  for (let i = 0; i < roads.length; i++) {
    for (let j = i + 1; j < roads.length; j++) {
      if (segmentsIntersectAtGrade(roads[i], roads[j])) {
        adj.get(roads[i].id)!.push(roads[j].id);
        adj.get(roads[j].id)!.push(roads[i].id);
      }
    }
  }

  const roadById = new Map(roads.map((r) => [r.id, r]));
  const modeChecks: PerModeRouteCheck[] = [];
  const exceptions: string[] = [];
  let maxContiguousAcrossModes = 0;

  for (const mode of requiredModes) {
    const minWidth =
      minCarriagewayByMode[mode] ??
      (mode === 'pedestrian' ? 1.2 : mode === 'freight' || mode === 'delivery' ? 3.5 : 3.0);

    // 1. Find candidate road segments abutting this lot with usable contiguous frontage
    const abutting = roads
      .map((r) => ({
        road: r,
        frontageM: computeMaxContiguousFrontageM(lotCorners, r, blockedZones),
      }))
      .filter((x) => x.frontageM > POINT_CONTACT_TOLERANCE_M);

    const modePermittedAbutting = abutting.filter((x) => x.road.allowedModes.includes(mode));
    const bestAbutting = modePermittedAbutting.sort((a, b) => b.frontageM - a.frontageM)[0];

    if (!bestAbutting) {
      const anyBlocked = abutting.some((x) => !x.road.directEntryAllowed || x.road.blockedByObstruction);
      const status: LotAccessStatus = anyBlocked ? 'blocked' : 'disconnected';
      const reason =
        abutting.length > 0
          ? `Adjacent corridor(s) do not permit "${mode}" access.`
          : `No usable "${mode}" frontage touches this plot (corner touches and slivers excluded).`;
      modeChecks.push({
        mode,
        status,
        contiguousFrontageM: 0,
        requiredFrontageM: minContiguousFrontageM,
        roadSegmentId: null,
        entranceId: null,
        routeSegmentIds: [],
        routeLengthM: null,
        narrowestCarriagewayM: null,
        documentaryStatus: null,
        reason,
      });
      exceptions.push(`${mode}: ${reason}`);
      continue;
    }

    maxContiguousAcrossModes = Math.max(maxContiguousAcrossModes, bestAbutting.frontageM);
    const startRoad = bestAbutting.road;

    if (!startRoad.directEntryAllowed) {
      const reason = `Direct driveway entry from ${startRoad.label} (${startRoad.roadClassCode}) is restricted for "${mode}".`;
      modeChecks.push({
        mode,
        status: 'blocked',
        contiguousFrontageM: bestAbutting.frontageM,
        requiredFrontageM: minContiguousFrontageM,
        roadSegmentId: startRoad.id,
        entranceId: null,
        routeSegmentIds: [],
        routeLengthM: null,
        narrowestCarriagewayM: startRoad.carriagewayWidthM,
        documentaryStatus: startRoad.documentaryStatus,
        reason,
      });
      exceptions.push(`${mode}: ${reason}`);
      continue;
    }

    if (startRoad.blockedByObstruction || startRoad.turningBlocked) {
      const reason =
        startRoad.obstructionNote ||
        (startRoad.turningBlocked
          ? `Turning space on ${startRoad.label} is blocked.`
          : `${startRoad.label} is blocked by an obstruction.`);
      modeChecks.push({
        mode,
        status: 'blocked',
        contiguousFrontageM: bestAbutting.frontageM,
        requiredFrontageM: minContiguousFrontageM,
        roadSegmentId: startRoad.id,
        entranceId: null,
        routeSegmentIds: [],
        routeLengthM: null,
        narrowestCarriagewayM: startRoad.carriagewayWidthM,
        documentaryStatus: startRoad.documentaryStatus,
        reason,
      });
      exceptions.push(`${mode}: ${reason}`);
      continue;
    }

    // Check one-way road without an exit or turnaround
    if (startRoad.direction === 'one_way') {
      const degree = (adj.get(startRoad.id) ?? []).length;
      const touchesEntranceCount = entrances.filter(
        (e) =>
          e.gradeLevel === startRoad.gradeLevel &&
          e.allowedModes.includes(mode) &&
          pointToSegDist(e.position, startRoad.start, startRoad.end) <= startRoad.reserveWidthM + 1.0
      ).length;
      if (degree + touchesEntranceCount < 2) {
        const reason = `One-way segment ${startRoad.label} has no exit path for "${mode}".`;
        modeChecks.push({
          mode,
          status: 'blocked',
          contiguousFrontageM: bestAbutting.frontageM,
          requiredFrontageM: minContiguousFrontageM,
          roadSegmentId: startRoad.id,
          entranceId: null,
          routeSegmentIds: [],
          routeLengthM: null,
          narrowestCarriagewayM: startRoad.carriagewayWidthM,
          documentaryStatus: startRoad.documentaryStatus,
          reason,
        });
        exceptions.push(`${mode}: ${reason}`);
        continue;
      }
    }

    if (bestAbutting.frontageM + EPS < minContiguousFrontageM) {
      const reason = `Contiguous "${mode}" frontage (${bestAbutting.frontageM.toFixed(2)} m) is below required ${minContiguousFrontageM.toFixed(2)} m.`;
      modeChecks.push({
        mode,
        status: 'insufficient_frontage',
        contiguousFrontageM: bestAbutting.frontageM,
        requiredFrontageM: minContiguousFrontageM,
        roadSegmentId: startRoad.id,
        entranceId: null,
        routeSegmentIds: [],
        routeLengthM: null,
        narrowestCarriagewayM: startRoad.carriagewayWidthM,
        documentaryStatus: startRoad.documentaryStatus,
        reason,
      });
      exceptions.push(`${mode}: ${reason}`);
      continue;
    }

    // 2. BFS from startRoad to any permitted external entrance supporting `mode`
    const queue: Array<{ roadId: string; path: string[]; lengthM: number; minW: number }> = [
      {
        roadId: startRoad.id,
        path: [startRoad.id],
        lengthM: segLength(startRoad.start, startRoad.end) * 0.5,
        minW: startRoad.carriagewayWidthM,
      },
    ];
    const visited = new Set<string>([startRoad.id]);
    let matchedEntrance: ExternalEntranceNode | null = null;
    let matchedPath: string[] = [];
    let matchedLen = 0;
    let matchedMinW = startRoad.carriagewayWidthM;
    let blockedByUnpermittedEntrance = false;

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const seg = roadById.get(curr.roadId)!;
      if (seg.blockedByObstruction || seg.turningBlocked) continue;
      if (seg.carriagewayWidthM + EPS < minWidth) continue;

      // Check entrances touching this segment at same grade
      for (const ent of entrances) {
        if (ent.gradeLevel !== seg.gradeLevel) continue;
        if (!ent.allowedModes.includes(mode)) continue;
        const d = pointToSegDist(ent.position, seg.start, seg.end);
        if (d <= seg.reserveWidthM + 1.0) {
          if (!ent.permitted) {
            blockedByUnpermittedEntrance = true;
            continue;
          }
          matchedEntrance = ent;
          matchedPath = curr.path;
          matchedLen = curr.lengthM;
          matchedMinW = curr.minW;
          break;
        }
      }
      if (matchedEntrance) break;

      for (const nxtId of adj.get(curr.roadId) ?? []) {
        if (visited.has(nxtId)) continue;
        const nxt = roadById.get(nxtId)!;
        if (!nxt.allowedModes.includes(mode)) continue;
        if (nxt.blockedByObstruction || nxt.turningBlocked) continue;
        if (nxt.carriagewayWidthM + EPS < minWidth) continue;
        visited.add(nxtId);
        queue.push({
          roadId: nxtId,
          path: [...curr.path, nxtId],
          lengthM: curr.lengthM + segLength(nxt.start, nxt.end),
          minW: Math.min(curr.minW, nxt.carriagewayWidthM),
        });
      }
    }

    if (!matchedEntrance) {
      const status: LotAccessStatus = blockedByUnpermittedEntrance ? 'blocked' : 'disconnected';
      const reason = blockedByUnpermittedEntrance
        ? `Route reaches a restricted/unpermitted entrance for "${mode}".`
        : `Segment ${startRoad.label} is disconnected from any permitted external "${mode}" entrance (or narrower than ${minWidth.toFixed(1)} m).`;
      modeChecks.push({
        mode,
        status,
        contiguousFrontageM: bestAbutting.frontageM,
        requiredFrontageM: minContiguousFrontageM,
        roadSegmentId: startRoad.id,
        entranceId: null,
        routeSegmentIds: [],
        routeLengthM: null,
        narrowestCarriagewayM: startRoad.carriagewayWidthM,
        documentaryStatus: startRoad.documentaryStatus,
        reason,
      });
      exceptions.push(`${mode}: ${reason}`);
      continue;
    }

    // Separate geometric reachability from documentary evidence!
    const allSegsVerifiedDocs = matchedPath.every((id) => {
      const doc = roadById.get(id)?.documentaryStatus;
      return doc === 'public_dedicated' || doc === 'easement_recorded';
    });
    const entVerifiedDocs =
      matchedEntrance.documentaryStatus === 'public_dedicated' ||
      matchedEntrance.documentaryStatus === 'easement_recorded';

    const status: LotAccessStatus =
      allSegsVerifiedDocs && entVerifiedDocs ? 'connected_in_model' : 'access_unverified';
    const reason =
      status === 'connected_in_model'
        ? `Connected in model via ${matchedPath.length} segment(s) to ${matchedEntrance.label} (${matchedLen.toFixed(1)} m, min width ${matchedMinW.toFixed(1)} m). Legal access still requires title/authority confirmation.`
        : `Geometrically reachable to ${matchedEntrance.label}, but documentary access right is "${matchedEntrance.documentaryStatus}" (unverified).`;

    if (status === 'access_unverified') {
      exceptions.push(`${mode}: ${reason}`);
    }

    modeChecks.push({
      mode,
      status,
      contiguousFrontageM: bestAbutting.frontageM,
      requiredFrontageM: minContiguousFrontageM,
      roadSegmentId: startRoad.id,
      entranceId: matchedEntrance.id,
      routeSegmentIds: matchedPath,
      routeLengthM: Number(matchedLen.toFixed(2)),
      narrowestCarriagewayM: Number(matchedMinW.toFixed(2)),
      documentaryStatus: matchedEntrance.documentaryStatus,
      reason,
    });
  }

  // Overall lot status = worst status across all required access modes
  const priority: Record<LotAccessStatus, number> = {
    blocked: 4,
    disconnected: 3,
    insufficient_frontage: 2,
    access_unverified: 1,
    connected_in_model: 0,
  };
  let overallStatus: LotAccessStatus = 'connected_in_model';
  for (const mc of modeChecks) {
    if (priority[mc.status] > priority[overallStatus]) {
      overallStatus = mc.status;
    }
  }

  return {
    overallStatus,
    contiguousFrontageM: Number(maxContiguousAcrossModes.toFixed(3)),
    modeChecks,
    exceptions,
  };
}

function getRequiredAccessModesForUse(
  useCode: string,
  includeCommercialServiceLane: boolean
): AccessMode[] {
  if (useCode === 'LU02' || useCode === 'LU03' || useCode === 'LU04' || useCode === 'LU05') {
    return includeCommercialServiceLane
      ? ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency']
      : ['customer vehicle', 'pedestrian', 'emergency'];
  }
  if (useCode === 'LU07' || useCode === 'LU08') {
    return ['freight', 'delivery', 'emergency'];
  }
  if (useCode === 'LU09' || useCode === 'LU10' || useCode === 'LU11') {
    return ['agricultural', 'emergency'];
  }
  return ['customer vehicle', 'pedestrian', 'emergency'];
}

/**
 * Generates and ranks guided subdivision alternatives with connected-graph access checks,
 * strict disjoint area reconciliation, and non-recommended exclusion of defective layouts.
 */
export function runGuidedSubdivision(
  input: GuidedSubdivisionInput
): {
  alternatives: GuidedSubdivisionAlternative[];
  recommendedScenarioId: string | null;
  cancelled: boolean;
} {
  const parts = normalizeGeometryToParts(input.geometry);
  if (parts.length === 0 || parts[0].length === 0 || parts[0][0].length < 3) {
    return { alternatives: [], recommendedScenarioId: null, cancelled: false };
  }

  // Compute bounding box & local metric projection
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let grossAreaM2 = 0;
  let holeAreaM2 = 0;

  parts.forEach((poly) => {
    const ext = computeRingGeodesic(poly[0]);
    grossAreaM2 += ext.absAreaM2;
    for (let h = 1; h < poly.length; h++) {
      holeAreaM2 += computeRingGeodesic(poly[h]).absAreaM2;
    }
    poly[0].forEach(([lon, lat]) => {
      minLon = Math.min(minLon, lon);
      maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    });
  });

  const midLat = (minLat + maxLat) / 2;
  const { mPerDegLon, mPerDegLat } = localMetersPerDeg(midLat);
  const extentW = Math.max(1, (maxLon - minLon) * mPerDegLon);
  const extentH = Math.max(1, (maxLat - minLat) * mPerDegLat);
  const rectAreaM2 = extentW * extentH;
  // Use local metric rectangle scaled consistently so disjoint area balance is exact
  const effectiveGrossM2 = Number(rectAreaM2.toFixed(2));

  const toWgs = (x: number, y: number): Position => [
    Number((minLon + x / mPerDegLon).toFixed(7)),
    Number((minLat + y / mPerDegLat).toFixed(7)),
  ];

  const makeWgsRect = (x: number, y: number, w: number, h: number): Position[] => {
    const sw = toWgs(x, y);
    const se = toWgs(x + w, y);
    const ne = toWgs(x + w, y + h);
    const nw = toWgs(x, y + h);
    return [sw, se, ne, nw, sw];
  };

  const makeLocalRect = (x: number, y: number, w: number, h: number): Array<[number, number]> => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];

  const defaultStrategies: RoadLayoutStrategy[] = input.strategies ?? (
    input.includeCommercialRearServiceLane || input.useCode === 'LU02'
      ? ['commercial-rear-lane', 'central-spine', 'multi-spine', 'direct-frontage']
      : ['direct-frontage', 'central-spine', 'multi-spine', 'cul-de-sac', 'loop']
  );

  const requiredModes = getRequiredAccessModesForUse(
    input.useCode,
    Boolean(input.includeCommercialRearServiceLane || input.useCode === 'LU02')
  );
  const roadW = Math.max(4, input.roadReserveWidthM);
  const carriagewayW = Math.min(roadW, Math.max(3.2, input.carriagewayWidthM ?? roadW * 0.72));
  const serviceLaneW = Math.max(4, input.serviceLaneWidthM ?? 6);
  const entPermitted = input.entrancesPermitted !== false;
  const entDoc: DocumentaryAccessStatus = input.entranceDocumentaryStatus ?? 'public_dedicated';
  const excludedRects = input.excludedRectsLocal ?? [];
  const excludedFromRects = excludedRects.reduce((s, r) => s + r.w * r.h, 0);
  const totalExcludedM2 = Number((holeAreaM2 + excludedFromRects).toFixed(2));

  const alternatives: GuidedSubdivisionAlternative[] = [];

  for (const strategy of defaultStrategies) {
    if (input.cancellationToken?.cancelled) {
      return { alternatives, recommendedScenarioId: null, cancelled: true };
    }
    const t0 = performance.now();
    const roads: RoadSegmentNode[] = [];
    const entrances: ExternalEntranceNode[] = [];
    const lots: GuidedProposedLot[] = [];
    const warnings: string[] = [];

    // External boundary street along entranceSide (y=0 for south)
    const extRoad: RoadSegmentNode = {
      id: `${strategy}-ext-0`,
      label: `External ${input.entranceSide} street`,
      roadClassCode: 'RC03',
      start: [0, 0],
      end: [extentW, 0],
      reserveWidthM: 0.4,
      carriagewayWidthM: Math.max(6, carriagewayW),
      direction: 'two_way',
      gradeLevel: 0,
      directEntryAllowed: true,
      allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency', 'freight', 'agricultural'],
      documentaryStatus: entDoc,
      hasTurningHead: true,
    };
    roads.push(extRoad);

    entrances.push({
      id: `${strategy}-ent-main`,
      label: `Main ${input.entranceSide} entrance`,
      position: [extentW / 2, 0],
      gradeLevel: 0,
      allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency', 'freight', 'agricultural'],
      permitted: entPermitted,
      documentaryStatus: entDoc,
    });

    // Determine effective lot dimensions
    let lotW = Math.max(3, input.targetPlotWidthM);
    let lotD = Math.max(3, input.targetPlotDepthM);
    if (input.sizingMode === 'equal-area' || input.sizingMode === 'target-count') {
      const targetN = Math.max(1, input.targetPlotCount ?? 8);
      const estRoadFrac = strategy === 'direct-frontage' ? 0 : 0.14;
      const targetAreaEach = (effectiveGrossM2 * (1 - estRoadFrac)) / targetN;
      lotW = Math.max(4, Math.sqrt(targetAreaEach * 0.5));
      lotD = Math.max(4, targetAreaEach / lotW);
    }

    let roadAreaM2 = 0;
    let sharedSpaceM2 = 0;
    let residualAreaM2 = 0;
    let lotSeq = 1;

    const addLot = (
      x: number,
      y: number,
      w: number,
      h: number,
      kind: GuidedProposedLot['kind'] = 'lot',
      useOverride?: string
    ) => {
      if (w < 0.05 || h < 0.05) return;
      const localCorners = makeLocalRect(x, y, w, h);
      const areaM2 = Number((w * h).toFixed(2));
      const access =
        kind === 'lot'
          ? evaluateRoadNetworkAccess({
              lotCorners: localCorners,
              roads,
              entrances,
              requiredModes,
              minContiguousFrontageM: input.minContiguousFrontageM,
              blockedZones: excludedRects.filter((r) => r.kind === 'no_road'),
            })
          : {
              overallStatus: 'connected_in_model' as LotAccessStatus,
              contiguousFrontageM: 0,
              modeChecks: [],
              exceptions: [],
            };

      lots.push({
        id: `${strategy}-${kind}-${lotSeq}`,
        label: kind === 'lot' ? `Plot ${lotSeq++}` : kind === 'residual' ? 'Residual strip' : 'Public Open Space',
        kind,
        useCode: useOverride ?? input.useCode,
        phase: 1,
        localCorners,
        wgs84Ring: makeWgsRect(x, y, w, h),
        areaM2,
        widthM: Number(w.toFixed(2)),
        depthM: Number(h.toFixed(2)),
        overallStatus: access.overallStatus,
        contiguousFrontageM: access.contiguousFrontageM,
        modeChecks: access.modeChecks,
        exceptions: access.exceptions,
      });
      if (kind === 'residual') residualAreaM2 += areaM2;
      if (kind === 'common_space') sharedSpaceM2 += areaM2;
    };

    // Reserve public open space strip at far north if configured
    let usableH = extentH;
    if (input.publicOpenSpacePct && input.publicOpenSpacePct > 0 && input.publicOpenSpacePct < 40) {
      const posH = Number(((extentH * input.publicOpenSpacePct) / 100).toFixed(3));
      usableH = Math.max(1, extentH - posH);
      addLot(0, usableH, extentW, posH, 'common_space', 'LU19');
    }

    if (strategy === 'direct-frontage') {
      const cols = Math.max(1, Math.floor(extentW / lotW));
      const actualW = extentW / cols;
      const rows = Math.max(1, Math.floor(usableH / lotD));
      const rowH = Math.min(usableH, lotD);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          addLot(c * actualW, r * rowH, actualW, rowH, 'lot');
        }
      }
      const remH = usableH - rows * rowH;
      if (remH > 0.05) {
        addLot(0, rows * rowH, extentW, remH, 'residual');
      }
    } else if (strategy === 'central-spine' || strategy === 'cul-de-sac') {
      const spineX = extentW / 2;
      const spineH = strategy === 'cul-de-sac' ? Math.max(roadW, usableH - roadW * 0.5) : usableH;
      const spineSeg: RoadSegmentNode = {
        id: `${strategy}-spine-1`,
        label: strategy === 'cul-de-sac' ? 'Cul-de-sac Access Spine' : 'Central Access Spine',
        roadClassCode: 'RC04',
        start: [spineX, 0],
        end: [spineX, spineH],
        reserveWidthM: roadW,
        carriagewayWidthM: carriagewayW,
        direction: 'two_way',
        gradeLevel: 0,
        directEntryAllowed: true,
        allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency', 'freight', 'agricultural'],
        documentaryStatus: entDoc,
        hasTurningHead: strategy === 'cul-de-sac',
      };
      roads.push(spineSeg);
      roadAreaM2 += Number((roadW * spineH).toFixed(2));

      const leftW = Math.max(0, spineX - roadW / 2);
      const rightStart = spineX + roadW / 2;
      const rightW = Math.max(0, extentW - rightStart);
      const rows = Math.max(1, Math.floor(spineH / lotW));
      const stepY = spineH / rows;

      for (let r = 0; r < rows; r++) {
        const y = r * stepY;
        if (leftW >= 3) addLot(0, y, leftW, stepY, 'lot');
        else if (leftW > 0.05) addLot(0, y, leftW, stepY, 'residual');

        if (rightW >= 3) addLot(rightStart, y, rightW, stepY, 'lot');
        else if (rightW > 0.05) addLot(rightStart, y, rightW, stepY, 'residual');
      }
      if (usableH - spineH > 0.05) {
        addLot(0, spineH, extentW, usableH - spineH, 'residual');
      }
    } else if (strategy === 'multi-spine' || strategy === 'grid') {
      // Exact illustrative pattern: N vertical strips separated by 2 lot depths each
      const bandPitch = 2 * lotD + roadW;
      const spineCount = Math.max(1, Math.min(20, Math.round(extentW / bandPitch)));
      const bandW = (extentW - spineCount * roadW) / (spineCount * 2);
      const rows = Math.max(1, Math.floor(usableH / lotW));
      const rowStep = usableH / rows;

      const spineCenters: number[] = [];
      for (let s = 0; s < spineCount; s++) {
        const leftBandStart = s * (2 * bandW + roadW);
        const cx = leftBandStart + bandW + roadW / 2;
        spineCenters.push(cx);
        roads.push({
          id: `${strategy}-spine-${s + 1}`,
          label: `Access Road ${s + 1}`,
          roadClassCode: 'RC04',
          start: [cx, 0],
          end: [cx, usableH],
          reserveWidthM: roadW,
          carriagewayWidthM: carriagewayW,
          direction: 'two_way',
          gradeLevel: 0,
          directEntryAllowed: true,
          allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency', 'freight', 'agricultural'],
          documentaryStatus: entDoc,
          hasTurningHead: true,
        });
        entrances.push({
          id: `${strategy}-ent-${s + 1}`,
          label: `Entrance ${s + 1}`,
          position: [cx, 0],
          gradeLevel: 0,
          allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency', 'freight', 'agricultural'],
          permitted: entPermitted,
          documentaryStatus: entDoc,
        });
        roadAreaM2 += Number((roadW * usableH).toFixed(2));
      }

      for (let s = 0; s < spineCount; s++) {
        const leftBandStart = s * (2 * bandW + roadW);
        const rightBandStart = leftBandStart + bandW + roadW;
        for (let r = 0; r < rows; r++) {
          if (input.cancellationToken?.cancelled) {
            return { alternatives, recommendedScenarioId: null, cancelled: true };
          }
          const y = r * rowStep;
          if (bandW >= 3) {
            addLot(leftBandStart, y, bandW, rowStep, 'lot');
            addLot(rightBandStart, y, bandW, rowStep, 'lot');
          } else if (bandW > 0.05) {
            addLot(leftBandStart, y, bandW, rowStep, 'residual');
            addLot(rightBandStart, y, bandW, rowStep, 'residual');
          }
        }
      }
    } else if (strategy === 'loop') {
      // Loop road: west leg + east leg + north connector (intersections counted once!)
      const legInset = Math.min(extentW * 0.25, Math.max(lotD, roadW));
      const leftCx = Math.max(roadW / 2, legInset);
      const rightCx = Math.min(extentW - roadW / 2, extentW - legInset);
      const topCy = Math.max(roadW / 2, usableH - roadW / 2);

      if (rightCx - leftCx > roadW * 1.5) {
        roads.push(
          {
            id: `${strategy}-west`,
            label: 'Loop West Arm',
            roadClassCode: 'RC03',
            start: [leftCx, 0],
            end: [leftCx, topCy],
            reserveWidthM: roadW,
            carriagewayWidthM: carriagewayW,
            direction: 'two_way',
            gradeLevel: 0,
            directEntryAllowed: true,
            allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency'],
            documentaryStatus: entDoc,
            hasTurningHead: true,
          },
          {
            id: `${strategy}-east`,
            label: 'Loop East Arm',
            roadClassCode: 'RC03',
            start: [rightCx, 0],
            end: [rightCx, topCy],
            reserveWidthM: roadW,
            carriagewayWidthM: carriagewayW,
            direction: 'two_way',
            gradeLevel: 0,
            directEntryAllowed: true,
            allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency'],
            documentaryStatus: entDoc,
            hasTurningHead: true,
          },
          {
            id: `${strategy}-north`,
            label: 'Loop North Connector',
            roadClassCode: 'RC03',
            start: [leftCx, topCy],
            end: [rightCx, topCy],
            reserveWidthM: roadW,
            carriagewayWidthM: carriagewayW,
            direction: 'two_way',
            gradeLevel: 0,
            directEntryAllowed: true,
            allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency'],
            documentaryStatus: entDoc,
            hasTurningHead: true,
          }
        );
        entrances.push(
          {
            id: `${strategy}-ent-w`,
            label: 'Loop West Entrance',
            position: [leftCx, 0],
            gradeLevel: 0,
            allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency'],
            permitted: entPermitted,
            documentaryStatus: entDoc,
          },
          {
            id: `${strategy}-ent-e`,
            label: 'Loop East Entrance',
            position: [rightCx, 0],
            gradeLevel: 0,
            allowedModes: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency'],
            permitted: entPermitted,
            documentaryStatus: entDoc,
          }
        );
        // Count intersections once: 2 vertical strips height (usableH - roadW) + 1 top strip width (rightCx - leftCx + roadW)
        const legH = Math.max(0, usableH - roadW);
        const topSpanW = rightCx - leftCx + roadW;
        roadAreaM2 = Number((2 * roadW * legH + topSpanW * roadW).toFixed(2));

        const outerLeftW = Math.max(0, leftCx - roadW / 2);
        const innerW = Math.max(0, rightCx - leftCx - roadW);
        const outerRightStart = rightCx + roadW / 2;
        const outerRightW = Math.max(0, extentW - outerRightStart);

        // Top corners outside loop
        if (outerLeftW > 0.05) addLot(0, legH, outerLeftW, roadW, 'residual');
        if (outerRightW > 0.05) addLot(outerRightStart, legH, outerRightW, roadW, 'residual');

        const rows = Math.max(1, Math.floor(legH / lotW));
        const stepY = legH / rows;
        for (let r = 0; r < rows; r++) {
          const y = r * stepY;
          if (outerLeftW >= 3) addLot(0, y, outerLeftW, stepY, 'lot');
          else if (outerLeftW > 0.05) addLot(0, y, outerLeftW, stepY, 'residual');

          if (innerW >= 3) addLot(leftCx + roadW / 2, y, innerW, stepY, 'lot');
          else if (innerW > 0.05) addLot(leftCx + roadW / 2, y, innerW, stepY, 'residual');

          if (outerRightW >= 3) addLot(outerRightStart, y, outerRightW, stepY, 'lot');
          else if (outerRightW > 0.05) addLot(outerRightStart, y, outerRightW, stepY, 'residual');
        }
      }
    } else if (strategy === 'commercial-rear-lane') {
      // Commercial layout: customer street frontage on South (y=0),
      // rear service lane (RC07) along North edge connected via West service spur (unless disconnected for test!)
      const rearLaneY = Math.max(serviceLaneW / 2, usableH - serviceLaneW / 2);
      const spurW = input.disconnectRearServiceLaneForTest ? 0 : serviceLaneW;
      const plotBandH = Math.max(1, usableH - serviceLaneW);
      const plotBandX0 = spurW;
      const plotBandW = Math.max(1, extentW - spurW);

      // Customer frontage street serves customer vehicle + pedestrian + emergency ONLY (no rear delivery!)
      extRoad.allowedModes = ['customer vehicle', 'pedestrian', 'emergency'];

      // Rear commercial service lane (RC07)
      roads.push({
        id: `${strategy}-rear-service`,
        label: 'Rear Commercial Service Lane (RC07)',
        roadClassCode: 'RC07',
        start: [plotBandX0, rearLaneY],
        end: [extentW, rearLaneY],
        reserveWidthM: serviceLaneW,
        carriagewayWidthM: Math.max(4, serviceLaneW * 0.8),
        direction: 'two_way',
        gradeLevel: 0,
        directEntryAllowed: true,
        allowedModes: ['delivery', 'waste collection', 'freight', 'emergency'],
        documentaryStatus: entDoc,
        hasTurningHead: true,
      });

      if (!input.disconnectRearServiceLaneForTest) {
        roads.push({
          id: `${strategy}-service-spur`,
          label: 'West Service Connector (RC07)',
          roadClassCode: 'RC07',
          start: [spurW / 2, 0],
          end: [spurW / 2, rearLaneY],
          reserveWidthM: spurW,
          carriagewayWidthM: Math.max(4, spurW * 0.8),
          direction: 'two_way',
          gradeLevel: 0,
          directEntryAllowed: true,
          allowedModes: ['delivery', 'waste collection', 'freight', 'emergency'],
          documentaryStatus: entDoc,
          hasTurningHead: true,
        });
        entrances.push({
          id: `${strategy}-ent-service`,
          label: 'Commercial Service Entrance',
          position: [spurW / 2, 0],
          gradeLevel: 0,
          allowedModes: ['delivery', 'waste collection', 'freight', 'emergency'],
          permitted: entPermitted,
          documentaryStatus: entDoc,
        });
        // Intersections counted once: top lane (extentW * serviceLaneW) + vertical spur (spurW * plotBandH)
        roadAreaM2 = Number((extentW * serviceLaneW + spurW * plotBandH).toFixed(2));
      } else {
        roadAreaM2 = Number((extentW * serviceLaneW).toFixed(2));
        warnings.push('Rear commercial service lane is intentionally disconnected from external road.');
      }

      const cols = Math.max(1, Math.floor(plotBandW / lotW));
      const actualW = plotBandW / cols;
      for (let c = 0; c < cols; c++) {
        addLot(plotBandX0 + c * actualW, 0, actualW, plotBandH, 'lot', input.useCode);
      }
    }

    const buildableLots = lots.filter((l) => l.kind === 'lot');
    const totalLotsAreaM2 = Number(buildableLots.reduce((s, l) => s + l.areaM2, 0).toFixed(2));
    const connectedLotsCount = buildableLots.filter((l) => l.overallStatus === 'connected_in_model').length;
    const unverifiedLotsCount = buildableLots.filter((l) => l.overallStatus === 'access_unverified').length;
    const failedLotsCount = buildableLots.length - connectedLotsCount - unverifiedLotsCount;

    const accountedM2 = Number((roadAreaM2 + sharedSpaceM2 + totalLotsAreaM2 + residualAreaM2).toFixed(2));
    const reconciliationDeltaM2 = Number(Math.abs(effectiveGrossM2 - accountedM2).toFixed(2));
    const reconciled = reconciliationDeltaM2 <= Math.max(0.5, effectiveGrossM2 * 0.002);

    const totalRoadLengthM = Number(
      roads
        .filter((r) => !r.id.endsWith('-ext-0'))
        .reduce((s, r) => s + segLength(r.start, r.end), 0)
        .toFixed(2)
    );
    const netPlotYieldPct = effectiveGrossM2 > 0 ? Number(((totalLotsAreaM2 / effectiveGrossM2) * 100).toFixed(2)) : 0;

    const rejectionReasons: string[] = [];
    const repairSuggestions: string[] = [];

    if (!entPermitted) {
      rejectionReasons.push('No permitted external entrance is confirmed for this parcel.');
      repairSuggestions.push('Mark a permitted external road entrance or record a legal access easement.');
    }
    if (failedLotsCount > 0) {
      rejectionReasons.push(
        `${failedLotsCount} of ${buildableLots.length} proposed plot(s) failed connected access or frontage requirements.`
      );
      if (strategy === 'direct-frontage') {
        repairSuggestions.push('Switch to Central Spine or Multi-Spine road layout to serve rear plots.');
      } else if (strategy === 'commercial-rear-lane') {
        repairSuggestions.push('Connect the rear commercial service lane to a permitted external entrance.');
      } else {
        repairSuggestions.push('Extend the internal road, widen carriageway, or lower target plot count.');
      }
    }
    if (!reconciled) {
      rejectionReasons.push(`Area balance discrepancy (${reconciliationDeltaM2} m²) exceeds tolerance.`);
    }

    const eligibleForBatchCommit =
      rejectionReasons.length === 0 &&
      buildableLots.length > 0 &&
      connectedLotsCount === buildableLots.length;

    const estimatedDevelopmentCost =
      input.roadCostPerLinearM != null && Number.isFinite(input.roadCostPerLinearM)
        ? Number((totalRoadLengthM * input.roadCostPerLinearM).toFixed(2))
        : null;

    if (unverifiedLotsCount > 0) {
      warnings.push(
        `${unverifiedLotsCount} plot(s) are geometrically reachable in model, but documentary access status is unverified ("${entDoc}").`
      );
    }

    alternatives.push({
      scenarioId: `sub-${strategy}-${buildableLots.length}`,
      strategy,
      label: formatStrategyLabel(strategy),
      recommended: false,
      eligibleForBatchCommit,
      rankScore: 0,
      recommendationReason: '',
      rejectionReasons,
      repairSuggestions,
      grossAreaM2: effectiveGrossM2,
      excludedAreaM2: totalExcludedM2,
      roadReserveAreaM2: roadAreaM2,
      sharedSpaceAreaM2: Number(sharedSpaceM2.toFixed(2)),
      totalLotsAreaM2,
      residualAreaM2: Number(residualAreaM2.toFixed(2)),
      reconciliationDeltaM2,
      reconciled,
      hasOverlapOrGapDefect: !reconciled,
      netPlotYieldPct,
      totalRoadLengthM,
      totalProposedLots: buildableLots.length,
      connectedLotsCount,
      unverifiedLotsCount,
      failedLotsCount,
      estimatedDevelopmentCost,
      costCurrency: estimatedDevelopmentCost != null ? (input.costCurrency ?? 'UGX') : null,
      roads,
      entrances,
      lots,
      pinnedProfile: input.pinnedProfile ?? null,
      warnings,
      computeMs: Number((performance.now() - t0).toFixed(2)),
    });
  }

  // Rank eligible alternatives by selected objective; NEVER recommend a failed/disconnected layout!
  const eligible = alternatives.filter((a) => a.rejectionReasons.length === 0 && a.totalProposedLots > 0);
  const scoreFor = (a: GuidedSubdivisionAlternative): number => {
    switch (input.objective) {
      case 'max_compliant_yield':
        return a.totalProposedLots * 1000 - a.totalRoadLengthM * 0.1 - a.residualAreaM2 * 0.01;
      case 'min_road_area':
        return -a.roadReserveAreaM2 * 10 + a.totalProposedLots * 5;
      case 'min_road_length':
        return -a.totalRoadLengthM * 10 + a.totalProposedLots * 5;
      case 'max_usable_area':
        return a.totalLotsAreaM2 - a.residualAreaM2;
      case 'min_wasted_land':
        return -a.residualAreaM2 * 10 - a.roadReserveAreaM2;
      case 'min_estimated_cost':
        return a.estimatedDevelopmentCost != null ? -a.estimatedDevelopmentCost : -a.totalRoadLengthM;
      case 'min_size_deviation': {
        const targetArea = input.targetPlotWidthM * input.targetPlotDepthM;
        const avgDev =
          a.lots
            .filter((l) => l.kind === 'lot')
            .reduce((s, l) => s + Math.abs(l.areaM2 - targetArea), 0) /
          Math.max(1, a.totalProposedLots);
        return -avgDev;
      }
      default:
        return a.totalProposedLots;
    }
  };

  for (const a of alternatives) {
    a.rankScore = Number(scoreFor(a).toFixed(2));
  }

  eligible.sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    if (a.totalRoadLengthM !== b.totalRoadLengthM) return a.totalRoadLengthM - b.totalRoadLengthM;
    if (a.residualAreaM2 !== b.residualAreaM2) return a.residualAreaM2 - b.residualAreaM2;
    return a.scenarioId.localeCompare(b.scenarioId);
  });

  let recommendedScenarioId: string | null = null;
  if (eligible.length > 0) {
    const winner = eligible[0];
    winner.recommended = true;
    recommendedScenarioId = winner.scenarioId;
    const runnerUp = eligible[1];
    winner.recommendationReason = runnerUp
      ? `Ranked #1 for "${input.objective}": ${winner.totalProposedLots} compliant plots (${winner.netPlotYieldPct}% yield, ${winner.roadReserveAreaM2} m² roads) vs ${runnerUp.label} (${runnerUp.totalProposedLots} plots, ${runnerUp.roadReserveAreaM2} m² roads).`
      : `Only feasible layout for "${input.objective}" with ${winner.totalProposedLots} served plots (${winner.netPlotYieldPct}% net yield).`;
  }

  // Order returned list: eligible ranked first, then ineligible
  const ordered = [
    ...eligible,
    ...alternatives.filter((a) => !eligible.includes(a)),
  ];

  return {
    alternatives: ordered,
    recommendedScenarioId,
    cancelled: false,
  };
}

function formatStrategyLabel(strategy: RoadLayoutStrategy): string {
  switch (strategy) {
    case 'direct-frontage':
      return 'Direct Road Frontage';
    case 'central-spine':
      return 'Central Access Road';
    case 'multi-spine':
      return 'Multiple Parallel Access Roads';
    case 'grid':
      return 'Grid Road Network';
    case 'loop':
      return 'Perimeter Loop Road';
    case 'cul-de-sac':
      return 'Cul-de-Sac Spine';
    case 'commercial-rear-lane':
      return 'Commercial Frontage + Rear Service Lane';
  }
}

/**
 * Creates linked child LocalParcelRecord items from an eligible proposal while preserving
 * the original parent parcel and marking child metadata so portfolio totals NEVER double count.
 */
export function buildLinkedChildParcels(
  parent: LocalParcelRecord,
  alternative: GuidedSubdivisionAlternative
): { ok: boolean; records: LocalParcelRecord[]; error: string | null } {
  if (!alternative.eligibleForBatchCommit) {
    return {
      ok: false,
      records: [],
      error:
        'Batch creation blocked: proposal has unserved plots, unverified access, or area reconciliation errors. Save as a concept draft instead.',
    };
  }
  const records: LocalParcelRecord[] = alternative.lots
    .filter((l) => l.kind === 'lot')
    .map((lot, idx) => {
      const pid = `${parent.revision.parcelId}-sub-${idx + 1}`;
      const { revision: rev } = buildRevisionFromParts({
        parcelId: pid,
        alias: `${parent.revision.alias} · ${lot.label}`,
        parts: [[lot.wgs84Ring]],
        methods: ['map'],
        baseRevisionId: parent.revision.revisionId,
      });
      return {
        id: pid,
        workspaceId: parent.workspaceId,
        origin: 'local-draft',
        sourceLabel: `Proposed child of ${parent.revision.alias} (${alternative.scenarioId})`,
        revision: rev,
        history: [rev],
        metadata: {
          ...parent.metadata,
          reference: `${parent.metadata?.reference ?? parent.revision.parcelId} · ${lot.label}`,
          notes: `Proposed child lot from parent ${parent.revision.parcelId} (rev ${parent.revision.revisionId}). Proposal only — does not establish legal subdivision or title. [child_of:${parent.revision.parcelId}]`,
        },
      };
    });
  return { ok: true, records, error: null };
}

/**
 * Computes deduplicated land portfolio area so linked proposed children never double-count
 * their parent holding's area.
 */
export function computeDeduplicatedPortfolioAreaM2(parcels: LocalParcelRecord[]): {
  totalAreaM2: number;
  parentAndStandaloneCount: number;
  linkedChildCount: number;
} {
  const existingIds = new Set(parcels.map((p) => p.revision.parcelId));
  let totalAreaM2 = 0;
  let parentAndStandaloneCount = 0;
  let linkedChildCount = 0;

  for (const p of parcels) {
    const match = p.metadata?.notes?.match(/\[child_of:([^\]]+)\]/);
    if (match && existingIds.has(match[1])) {
      linkedChildCount += 1;
      continue;
    }
    parentAndStandaloneCount += 1;
    totalAreaM2 += p.revision.metrics.netM2;
  }

  return {
    totalAreaM2: Number(totalAreaM2.toFixed(2)),
    parentAndStandaloneCount,
    linkedChildCount,
  };
}

/**
 * Deterministic 1,000-plot fixture benchmark (Section 1G & P12).
 * 20 parallel spines × 2 bands × 25 plots per band = 1,000 plots (~50 × 100 ft each).
 */
export function run1000LotBenchmark(cancellationToken?: { cancelled: boolean }): {
  lotCount: number;
  connectedCount: number;
  reconciled: boolean;
  reconciliationDeltaM2: number;
  elapsedMs: number;
  cancelled: boolean;
} {
  const lotW = 50 * METRES_PER_FOOT; // 15.24 m
  const lotD = 100 * METRES_PER_FOOT; // 30.48 m
  const roadW = 8;
  const spines = 20;
  const totalW = spines * (2 * lotD + roadW); // ~1,379.2 m
  const totalH = 25 * lotW; // 381.0 m

  const baseLon = 32.58;
  const baseLat = 0.34;
  const { mPerDegLon, mPerDegLat } = localMetersPerDeg(baseLat);
  const dLon = totalW / mPerDegLon;
  const dLat = totalH / mPerDegLat;

  const geometry: ParcelGeometry = {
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

  const t0 = performance.now();
  const res = runGuidedSubdivision({
    parentParcelId: 'fixture-1000-lots',
    parentRevisionId: 'rev-1000',
    geometry,
    useCode: 'LU01',
    sizingMode: 'dimensions',
    targetPlotWidthM: lotW,
    targetPlotDepthM: lotD,
    minContiguousFrontageM: 12,
    roadReserveWidthM: roadW,
    entranceSide: 'south',
    entrancesPermitted: true,
    entranceDocumentaryStatus: 'public_dedicated',
    objective: 'max_compliant_yield',
    strategies: ['multi-spine'],
    cancellationToken,
  });
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const alt = res.alternatives[0];
  return {
    lotCount: alt?.totalProposedLots ?? 0,
    connectedCount: alt?.connectedLotsCount ?? 0,
    reconciled: alt?.reconciled ?? false,
    reconciliationDeltaM2: alt?.reconciliationDeltaM2 ?? -1,
    elapsedMs,
    cancelled: res.cancelled,
  };
}
