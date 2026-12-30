// Markstone Uganda Standard Plot Templates, Satellite Road Reserve Builder,
// Magnetic Boundary Snapping & Exact Non-Overlapping Plot Trimming Engine.

import polygonClipping from 'polygon-clipping';
import {
  computeGeodesicLeg,
  computeRingGeodesic,
  METRES_PER_FOOT,
  normalizeGeometryToParts,
} from './surveyEngine';
import type { LocalParcelRecord, MapLayerRecord, Position } from '../types/parcel';

export interface StandardPlotPreset {
  id: string;
  label: string;
  widthFt: number;
  lengthFt: number;
  widthM: number;
  lengthM: number;
  areaM2: number;
  decimals: number;
  description: string;
}

export const UGANDA_PLOT_PRESETS: StandardPlotPreset[] = [
  {
    id: 'ug-50x100',
    label: '50 × 100 ft (Uganda Standard)',
    widthFt: 50,
    lengthFt: 100,
    widthM: 50 * METRES_PER_FOOT,
    lengthM: 100 * METRES_PER_FOOT,
    areaM2: 50 * METRES_PER_FOOT * (100 * METRES_PER_FOOT),
    decimals: (50 * METRES_PER_FOOT * (100 * METRES_PER_FOOT)) / 40.468564224,
    description: 'Standard Uganda urban residential plot (~11.5 decimals / 464.5 m²)',
  },
  {
    id: 'ug-100x100',
    label: '100 × 100 ft (Double Plot)',
    widthFt: 100,
    lengthFt: 100,
    widthM: 100 * METRES_PER_FOOT,
    lengthM: 100 * METRES_PER_FOOT,
    areaM2: 100 * METRES_PER_FOOT * (100 * METRES_PER_FOOT),
    decimals: (100 * METRES_PER_FOOT * (100 * METRES_PER_FOOT)) / 40.468564224,
    description: 'Double town plot (~23 decimals / 929 m²)',
  },
  {
    id: 'ug-50x50',
    label: '50 × 50 ft (Half Plot)',
    widthFt: 50,
    lengthFt: 50,
    widthM: 50 * METRES_PER_FOOT,
    lengthM: 50 * METRES_PER_FOOT,
    areaM2: 50 * METRES_PER_FOOT * (50 * METRES_PER_FOOT),
    decimals: (50 * METRES_PER_FOOT * (50 * METRES_PER_FOOT)) / 40.468564224,
    description: 'Compact urban half plot (~5.7 decimals / 232.3 m²)',
  },
  {
    id: 'ug-100x50',
    label: '100 × 50 ft (Wide Frontage)',
    widthFt: 100,
    lengthFt: 50,
    widthM: 100 * METRES_PER_FOOT,
    lengthM: 50 * METRES_PER_FOOT,
    areaM2: 100 * METRES_PER_FOOT * (50 * METRES_PER_FOOT),
    decimals: (100 * METRES_PER_FOOT * (50 * METRES_PER_FOOT)) / 40.468564224,
    description: 'Wide road frontage plot (~11.5 decimals / 464.5 m²)',
  },
];

export interface RoadWidthPreset {
  id: string;
  label: string;
  widthM: number;
}

export const UGANDA_ROAD_WIDTHS: RoadWidthPreset[] = [
  { id: 'road-6m', label: '6 m (~20 ft Access Lane)', widthM: 6 },
  { id: 'road-9m', label: '9 m (~30 ft Estate Road)', widthM: 9 },
  { id: 'road-12m', label: '12 m (~40 ft Main Road)', widthM: 12 },
  { id: 'road-15m', label: '15 m (~50 ft Arterial)', widthM: 15 },
];

function localMetersPerDeg(latDeg: number): { mPerDegLon: number; mPerDegLat: number } {
  const rad = (latDeg * Math.PI) / 180;
  const mPerDegLat = 111_132.92 - 559.82 * Math.cos(2 * rad) + 1.175 * Math.cos(4 * rad);
  const mPerDegLon = Math.max(1e-6, 111_412.84 * Math.cos(rad) - 93.5 * Math.cos(3 * rad));
  return { mPerDegLon, mPerDegLat };
}

/**
 * Generates a counter-clockwise 4-corner open WGS84 ring for a standard rectangular plot
 * centered on `centerPos` ([lon, lat]) with exact metric width & length and azimuth `bearingDeg`.
 * bearingDeg = 0° aligns the length axis North-South and width axis East-West.
 */
export function generateStandardPlotRing(
  centerPos: Position,
  widthM: number,
  lengthM: number,
  bearingDeg = 0
): Position[] {
  const [cLon, cLat] = centerPos;
  const { mPerDegLon, mPerDegLat } = localMetersPerDeg(cLat);
  const theta = (bearingDeg * Math.PI) / 180;
  // Unit vector along length (bearingDeg clockwise from North)
  const ux = Math.sin(theta);
  const uy = Math.cos(theta);
  // Unit vector along width (90° clockwise from length)
  const vx = Math.cos(theta);
  const vy = -Math.sin(theta);

  const hw = Math.max(1, widthM) / 2;
  const hl = Math.max(1, lengthM) / 2;

  // Counter-clockwise corners: SW -> SE -> NE -> NW in local frame
  const localOffsets: Array<[number, number]> = [
    [-hw * vx - hl * ux, -hw * vy - hl * uy],
    [hw * vx - hl * ux, hw * vy - hl * uy],
    [hw * vx + hl * ux, hw * vy + hl * uy],
    [-hw * vx + hl * ux, -hw * vy + hl * uy],
  ];

  return localOffsets.map(([eastM, northM]) => [
    Number((cLon + eastM / mPerDegLon).toFixed(7)),
    Number((cLat + northM / mPerDegLat).toFixed(7)),
  ]);
}

export interface RoadCorridorResult {
  corridorRing: Position[]; // closed WGS84 polygon ring
  centerline: Position[];
  lengthM: number;
  areaM2: number;
  widthM: number;
  geojson: NonNullable<MapLayerRecord['geojson']>;
}

/**
 * Converts a clicked satellite road centerline (2+ vertices) and total road width (m)
 * into a clean WGS84 buffered road corridor Polygon + LineString GeoJSON FeatureCollection.
 */
export function buildRoadCorridorFromCenterline(
  centerline: Position[],
  widthM: number,
  roadName = 'Marked Road Reserve'
): RoadCorridorResult | null {
  if (centerline.length < 2 || !Number.isFinite(widthM) || widthM <= 0) return null;

  // Deduplicate consecutive identical points
  const pts: Position[] = [centerline[0]];
  for (let i = 1; i < centerline.length; i++) {
    const prev = pts[pts.length - 1];
    const curr = centerline[i];
    if (Math.hypot(curr[0] - prev[0], curr[1] - prev[1]) > 1e-8) {
      pts.push(curr);
    }
  }
  if (pts.length < 2) return null;

  const avgLat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const originLon = pts[0][0];
  const originLat = pts[0][1];
  const { mPerDegLon, mPerDegLat } = localMetersPerDeg(avgLat);
  const halfW = widthM / 2;

  const toLocal = (p: Position): [number, number] => [
    (p[0] - originLon) * mPerDegLon,
    (p[1] - originLat) * mPerDegLat,
  ];
  const toWgs = (x: number, y: number): Position => [
    Number((originLon + x / mPerDegLon).toFixed(7)),
    Number((originLat + y / mPerDegLat).toFixed(7)),
  ];

  const localPts = pts.map(toLocal);
  const segNormals: Array<[number, number]> = [];
  let lengthM = 0;

  for (let i = 0; i < localPts.length - 1; i++) {
    const [x1, y1] = localPts[i];
    const [x2, y2] = localPts[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 1e-4) {
      segNormals.push([0, 1]);
    } else {
      // Left normal (-dy/len, dx/len)
      segNormals.push([-dy / segLen, dx / segLen]);
    }
    lengthM += computeGeodesicLeg(pts[i], pts[i + 1]).distanceM;
  }

  const leftSide: Position[] = [];
  const rightSide: Position[] = [];

  for (let i = 0; i < localPts.length; i++) {
    const [px, py] = localPts[i];
    let nx: number;
    let ny: number;
    let scale = halfW;

    if (i === 0) {
      [nx, ny] = segNormals[0];
    } else if (i === localPts.length - 1) {
      [nx, ny] = segNormals[segNormals.length - 1];
    } else {
      const [n1x, n1y] = segNormals[i - 1];
      const [n2x, n2y] = segNormals[i];
      const bx = n1x + n2x;
      const by = n1y + n2y;
      const bLen = Math.hypot(bx, by);
      if (bLen < 1e-4) {
        [nx, ny] = segNormals[i];
      } else {
        nx = bx / bLen;
        ny = by / bLen;
        const cosHalf = Math.max(0.4, nx * n1x + ny * n1y); // clamp miter spikes on sharp corners
        scale = Math.min(halfW * 2.2, halfW / cosHalf);
      }
    }

    leftSide.push(toWgs(px + nx * scale, py + ny * scale));
    rightSide.push(toWgs(px - nx * scale, py - ny * scale));
  }

  const corridorRing: Position[] = [...leftSide, ...rightSide.reverse(), leftSide[0]];
  const ringMetrics = computeRingGeodesic(corridorRing);

  const geojson: NonNullable<MapLayerRecord['geojson']> = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          kind: 'road_reserve',
          name: roadName,
          widthM,
          lengthM: Number(lengthM.toFixed(2)),
          areaM2: Number(ringMetrics.absAreaM2.toFixed(2)),
        },
        geometry: {
          type: 'Polygon',
          coordinates: [corridorRing],
        },
      },
      {
        type: 'Feature',
        properties: {
          kind: 'road_centerline',
          name: roadName,
          widthM,
        },
        geometry: {
          type: 'LineString',
          coordinates: pts,
        },
      },
    ],
  };

  return {
    corridorRing,
    centerline: pts,
    lengthM,
    areaM2: ringMetrics.absAreaM2,
    widthM,
    geojson,
  };
}

export interface SnapResult {
  position: Position;
  snapped: boolean;
  snapKind: 'none' | 'vertex' | 'edge';
  neighborAlias?: string;
  distanceM?: number;
}

/**
 * Magnetically snaps a clicked or dragged point to any neighboring parcel vertex or edge
 * within `thresholdM` metres so adjacent plots align flush with zero overlap or slivers.
 */
export function snapPointToNeighborBoundaries(
  pos: Position,
  parcels: LocalParcelRecord[],
  thresholdM = 2.0,
  excludeParcelId?: string
): SnapResult {
  const [lon, lat] = pos;
  const { mPerDegLon, mPerDegLat } = localMetersPerDeg(lat);

  let bestVertex: { pos: Position; distM: number; alias: string } | null = null;
  let bestEdge: { pos: Position; distM: number; alias: string } | null = null;

  for (const parcel of parcels) {
    if (parcel.id === excludeParcelId) continue;
    if (parcel.deletedAtUtc || parcel.metadata?.archived) continue;

    const parts = normalizeGeometryToParts(parcel.revision.geometry);
    for (const poly of parts) {
      for (const ring of poly) {
        const openCount = ring.length > 1 ? ring.length - 1 : ring.length;
        for (let i = 0; i < openCount; i++) {
          const a = ring[i];
          const b = ring[(i + 1) % openCount];

          // Vertex distance check
          const dvx = (a[0] - lon) * mPerDegLon;
          const dvy = (a[1] - lat) * mPerDegLat;
          const vDist = Math.hypot(dvx, dvy);
          if (vDist <= thresholdM && (!bestVertex || vDist < bestVertex.distM)) {
            bestVertex = { pos: [a[0], a[1]], distM: vDist, alias: parcel.revision.alias };
          }

          // Edge projection check
          const ax = (a[0] - lon) * mPerDegLon;
          const ay = (a[1] - lat) * mPerDegLat;
          const bx = (b[0] - lon) * mPerDegLon;
          const by = (b[1] - lat) * mPerDegLat;
          const ex = bx - ax;
          const ey = by - ay;
          const lenSq = ex * ex + ey * ey;
          if (lenSq > 1e-6) {
            const t = Math.max(0, Math.min(1, (-ax * ex - ay * ey) / lenSq));
            const px = ax + t * ex;
            const py = ay + t * ey;
            const eDist = Math.hypot(px, py);
            if (eDist <= thresholdM && (!bestEdge || eDist < bestEdge.distM)) {
              const snappedPos: Position = [
                Number((a[0] + t * (b[0] - a[0])).toFixed(7)),
                Number((a[1] + t * (b[1] - a[1])).toFixed(7)),
              ];
              bestEdge = { pos: snappedPos, distM: eDist, alias: parcel.revision.alias };
            }
          }
        }
      }
    }
  }

  // Prefer exact vertex snap over edge snap so plot corners share identical coordinates
  if (bestVertex) {
    return {
      position: bestVertex.pos,
      snapped: true,
      snapKind: 'vertex',
      neighborAlias: bestVertex.alias,
      distanceM: bestVertex.distM,
    };
  }
  if (bestEdge) {
    return {
      position: bestEdge.pos,
      snapped: true,
      snapKind: 'edge',
      neighborAlias: bestEdge.alias,
      distanceM: bestEdge.distM,
    };
  }
  return { position: pos, snapped: false, snapKind: 'none' };
}

function closeRing(openOrClosed: Position[]): [number, number][] {
  if (openOrClosed.length < 3) return [];
  const pts: [number, number][] = openOrClosed.map((p) => [p[0], p[1]]);
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (Math.abs(first[0] - last[0]) > 1e-11 || Math.abs(first[1] - last[1]) > 1e-11) {
    pts.push([first[0], first[1]]);
  }
  return pts;
}

function openRing(ring: [number, number][]): Position[] {
  if (ring.length < 4) return ring.map((p) => [p[0], p[1]]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  const sliced =
    Math.abs(first[0] - last[0]) <= 1e-11 && Math.abs(first[1] - last[1]) <= 1e-11
      ? ring.slice(0, -1)
      : ring;
  return sliced.map((p) => [Number(p[0].toFixed(7)), Number(p[1].toFixed(7))]);
}

function parcelToClipGeom(parcel: LocalParcelRecord): [number, number][][][] {
  const parts = normalizeGeometryToParts(parcel.revision.geometry);
  return parts.map((poly) => poly.map((r) => closeRing(r)));
}

function roadLayersToClipPolys(mapLayers: MapLayerRecord[]): [number, number][][][] {
  const out: [number, number][][][] = [];
  for (const layer of mapLayers) {
    if (!layer.visible || !layer.geojson) continue;
    for (const feat of layer.geojson.features) {
      if (feat.properties?.kind !== 'road_reserve') continue;
      if (feat.geometry.type === 'Polygon') {
        const coords = feat.geometry.coordinates as Position[][];
        if (Array.isArray(coords) && coords[0]?.length >= 4) {
          out.push(coords.map((r) => closeRing(r)));
        }
      }
    }
  }
  return out;
}

export interface CandidateOverlapSummary {
  hasOverlap: boolean;
  totalOverlapM2: number;
  overlappingNames: string[];
  overlapDetails: Array<{ id: string; name: string; overlapM2: number; kind: 'parcel' | 'road' }>;
}

/**
 * Computes exact boolean overlap of a candidate open ring against active portfolio parcels
 * and visible marked road reserves.
 */
export function checkCandidateRingOverlaps(
  candidateOpenRing: Position[],
  parcels: LocalParcelRecord[],
  options?: { excludeParcelId?: string; mapLayers?: MapLayerRecord[] }
): CandidateOverlapSummary {
  if (candidateOpenRing.length < 3) {
    return { hasOverlap: false, totalOverlapM2: 0, overlappingNames: [], overlapDetails: [] };
  }
  const candClosed = closeRing(candidateOpenRing);
  const candPoly: [number, number][][][] = [[candClosed]];

  const details: Array<{ id: string; name: string; overlapM2: number; kind: 'parcel' | 'road' }> = [];
  let total = 0;

  for (const p of parcels) {
    if (p.id === options?.excludeParcelId) continue;
    if (p.deletedAtUtc || p.metadata?.archived) continue;
    try {
      const inter = polygonClipping.intersection(candPoly, parcelToClipGeom(p));
      let area = 0;
      for (const poly of inter) {
        if (poly[0]?.length >= 4) {
          area += computeRingGeodesic(poly[0]).absAreaM2;
        }
        for (let h = 1; h < poly.length; h++) {
          if (poly[h]?.length >= 4) {
            area -= computeRingGeodesic(poly[h]).absAreaM2;
          }
        }
      }
      if (area > 0.05) {
        total += area;
        details.push({ id: p.id, name: p.revision.alias, overlapM2: area, kind: 'parcel' });
      }
    } catch {
      // ignore degenerate transient draft polygon
    }
  }

  for (const layer of options?.mapLayers ?? []) {
    if (!layer.visible || !layer.geojson) continue;
    for (const feat of layer.geojson.features) {
      if (feat.properties?.kind !== 'road_reserve' || feat.geometry.type !== 'Polygon') continue;
      const coords = feat.geometry.coordinates as Position[][];
      if (!Array.isArray(coords) || !coords[0] || coords[0].length < 4) continue;
      try {
        const inter = polygonClipping.intersection(candPoly, [coords.map((r) => closeRing(r))]);
        let area = 0;
        for (const poly of inter) {
          if (poly[0]?.length >= 4) area += computeRingGeodesic(poly[0]).absAreaM2;
        }
        if (area > 0.05) {
          total += area;
          details.push({
            id: layer.id,
            name: String(feat.properties?.name || layer.name),
            overlapM2: area,
            kind: 'road',
          });
        }
      } catch {
        // ignore transient errors
      }
    }
  }

  return {
    hasOverlap: details.length > 0,
    totalOverlapM2: total,
    overlappingNames: details.map((d) => d.name),
    overlapDetails: details,
  };
}

/**
 * Automatically clips/subtracts overlapping portions of neighboring plots (and visible road reserves)
 * from a candidate open ring so the resulting plot sits flush with 0.00 m² overlap.
 */
export function trimOverlapAgainstPortfolio(
  candidateOpenRing: Position[],
  parcels: LocalParcelRecord[],
  options?: { excludeParcelId?: string; mapLayers?: MapLayerRecord[] }
):
  | {
      ok: true;
      trimmedOpenRing: Position[];
      removedAreaM2: number;
      remainingAreaM2: number;
    }
  | { ok: false; error: string } {
  if (candidateOpenRing.length < 3) {
    return { ok: false, error: 'At least 3 corners are required to trim overlaps.' };
  }

  const candClosed = closeRing(candidateOpenRing);
  const originalArea = computeRingGeodesic(candClosed).absAreaM2;
  const clipSubjects: [number, number][][][] = [];

  for (const p of parcels) {
    if (p.id === options?.excludeParcelId) continue;
    if (p.deletedAtUtc || p.metadata?.archived) continue;
    clipSubjects.push(...parcelToClipGeom(p));
  }
  if (options?.mapLayers?.length) {
    clipSubjects.push(...roadLayersToClipPolys(options.mapLayers));
  }

  if (clipSubjects.length === 0) {
    return {
      ok: true,
      trimmedOpenRing: candidateOpenRing,
      removedAreaM2: 0,
      remainingAreaM2: originalArea,
    };
  }

  try {
    const diff = polygonClipping.difference([[candClosed]], clipSubjects);
    if (!diff || diff.length === 0) {
      return {
        ok: false,
        error: 'Plot falls completely inside existing plots or road reserves — move it to open land.',
      };
    }

    // Select the largest remaining outer ring
    let bestRing: [number, number][] | null = null;
    let bestArea = 0;
    for (const poly of diff) {
      const ext = poly[0];
      if (!ext || ext.length < 4) continue;
      const area = computeRingGeodesic(ext).absAreaM2;
      if (area > bestArea) {
        bestArea = area;
        bestRing = ext;
      }
    }

    if (!bestRing || bestArea < 2.0) {
      return {
        ok: false,
        error: 'Remaining non-overlapping footprint is too small (< 2 m²). Reposition the plot.',
      };
    }

    const trimmedOpen = openRing(bestRing);
    if (trimmedOpen.length < 3) {
      return { ok: false, error: 'Trimmed boundary has fewer than 3 vertices.' };
    }

    return {
      ok: true,
      trimmedOpenRing: trimmedOpen,
      removedAreaM2: Math.max(0, originalArea - bestArea),
      remainingAreaM2: bestArea,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to trim overlap on this geometry.',
    };
  }
}
