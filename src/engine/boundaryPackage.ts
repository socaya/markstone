import { computeInwardSetbackRing, wgs84ToUtm } from './advancedSurvey';
import {
  computeRingGeodesic,
  normalizeGeometryToParts,
  validateAndAnalyzeRevision,
} from './surveyEngine';
import type { BoundaryExportPackage, ParcelRevision, Position } from '../types/parcel';

const EARTH_RADIUS_M = 6378137;

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(bytes).digest('hex');
}

function interiorAngleDeg(
  prev: { xM: number; yM: number },
  curr: { xM: number; yM: number },
  next: { xM: number; yM: number }
): number | null {
  const v1x = prev.xM - curr.xM;
  const v1y = prev.yM - curr.yM;
  const v2x = next.xM - curr.xM;
  const v2y = next.yM - curr.yM;
  const mag = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (mag < 1e-9) return null;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / mag));
  return Number(((Math.acos(cos) * 180) / Math.PI).toFixed(2));
}

/**
 * Generates a generic, standards-based Markstone Boundary Package (`markstone-boundary-v1`)
 * containing WGS84 GeoJSON, projected UTM/EPSG metadata, local metric ENU coordinates,
 * optional inward setback envelope, and a deterministic SHA-256 integrity signature
 * suitable for any external CAD, GIS, BIM, or enterprise platform.
 */
export async function buildBoundaryExportPackage(
  revision: ParcelRevision,
  setbackM = 3
): Promise<BoundaryExportPackage> {
  const analysis = validateAndAnalyzeRevision(revision);
  const parts = normalizeGeometryToParts(revision.geometry);
  const primaryExt = parts[0]?.[0] ?? [];
  const origin: Position =
    analysis.centroid ?? primaryExt[0] ?? [32.5825, 0.3456];
  const utm = wgs84ToUtm(origin[0], origin[1]);

  const refLatRad = (origin[1] * Math.PI) / 180;
  const mPerDegLat = (Math.PI / 180) * EARTH_RADIUS_M;
  const mPerDegLon = mPerDegLat * Math.cos(refLatRad);

  const primaryEdges = analysis.edges.filter(
    (e) => e.partIndex === 1 && e.ringKind === 'exterior'
  );
  const rawLocal = primaryEdges.map((edge) => ({
    xM: Number(((edge.longitude - origin[0]) * mPerDegLon).toFixed(3)),
    yM: Number(((edge.latitude - origin[1]) * mPerDegLat).toFixed(3)),
    cornerSeq: edge.sequence,
    bearingDeg: Number(edge.trueBearingDeg.toFixed(2)),
    lengthM: Number(edge.outgoingLengthM.toFixed(3)),
  }));

  const localMetricEnvelopeM = rawLocal.map((pt, idx) => {
    const prev = rawLocal[(idx - 1 + rawLocal.length) % rawLocal.length];
    const next = rawLocal[(idx + 1) % rawLocal.length];
    return {
      ...pt,
      interiorAngleDeg: rawLocal.length >= 3 ? interiorAngleDeg(prev, pt, next) : null,
    };
  });

  const cleanSetbackM = Math.max(0, Math.min(50, setbackM));
  const setbackComputed =
    primaryExt.length >= 4 && cleanSetbackM > 0
      ? computeInwardSetbackRing(primaryExt, cleanSetbackM)
      : {
          ring: primaryExt,
          areaM2: primaryExt.length >= 4 ? computeRingGeodesic(primaryExt).absAreaM2 : 0,
        };
  const setbackRing = setbackComputed.ring;
  const buildableEnvelopeM2 = setbackComputed.areaM2;

  const basePayload = {
    schema: 'markstone-boundary-v1' as const,
    generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    source: {
      platform: 'Markstone' as const,
      parcelId: revision.parcelId,
      revisionId: revision.revisionId,
      alias: revision.alias,
      measurement: 'wgs84-geodesic-v1' as const,
      status: 'indicative' as const,
    },
    projection: {
      geographicCrs: 'EPSG:4326' as const,
      projectedUtmEpsg: utm.epsg,
      utmZone: `${utm.zone}${utm.hemisphere}`,
      localOriginWgs84: origin,
    },
    metrics: {
      ...revision.metrics,
      buildableEnvelopeM2: Number(buildableEnvelopeM2.toFixed(4)),
      setbackM: cleanSetbackM,
    },
    geojson: {
      type: 'Feature' as const,
      id: revision.parcelId,
      properties: {
        parcelId: revision.parcelId,
        revisionId: revision.revisionId,
        alias: revision.alias,
        methods: revision.methods,
        savedAt: revision.savedAt,
        netM2: revision.metrics.netM2,
        outerM: revision.metrics.outerM,
        projectedUtmEpsg: utm.epsg,
      },
      geometry: revision.geometry,
    },
    localMetricEnvelopeM,
    buildableSetbackRingWgs84: setbackRing,
  };

  const signatureSha256 = await sha256Hex(
    JSON.stringify({
      parcelId: revision.parcelId,
      revisionId: revision.revisionId,
      geometry: revision.geometry,
      metrics: basePayload.metrics,
    })
  );

  return {
    ...basePayload,
    signatureSha256,
  };
}
