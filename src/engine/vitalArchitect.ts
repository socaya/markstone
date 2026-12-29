import {
  computeInwardSetbackRing,
  wgs84ToUtm,
} from './advancedSurvey';
import { sha256Hex } from './localStore';
import {
  computeGeodesicLeg,
  normalizeGeometryToParts,
  validateAndAnalyzeRevision,
} from './surveyEngine';
import type {
  ParcelRevision,
  Position,
  VitalArchitectSitePackage,
} from '../types/parcel';

export async function buildVitalArchitectPackage(
  revision: ParcelRevision,
  setbackM = 3.0
): Promise<VitalArchitectSitePackage> {
  const analysis = validateAndAnalyzeRevision(revision);
  const parts = normalizeGeometryToParts(revision.geometry);
  const primaryExterior = parts[0]?.[0] ?? [];
  const origin: Position = primaryExterior[0] ?? [32.0, 0.0];
  const utm = wgs84ToUtm(origin[0], origin[1]);

  const mPerDegLat = computeGeodesicLeg(origin, [origin[0], origin[1] + 0.001]).distanceM * 1000;
  const mPerDegLon = computeGeodesicLeg(origin, [origin[0] + 0.001, origin[1]]).distanceM * 1000;

  const exteriorEdges = analysis.edges.filter(
    (e) => e.partIndex === 1 && e.ringKind === 'exterior'
  );

  const localMetricEnvelopeM = exteriorEdges.map((edge) => ({
    xM: Number(((edge.longitude - origin[0]) * mPerDegLon).toFixed(3)),
    yM: Number(((edge.latitude - origin[1]) * mPerDegLat).toFixed(3)),
    cornerSeq: edge.sequence,
    bearingDeg: Number(edge.trueBearingDeg.toFixed(2)),
    lengthM: Number(edge.outgoingLengthM.toFixed(3)),
    interiorAngleDeg:
      edge.interiorAngleDeg !== null ? Number(edge.interiorAngleDeg.toFixed(2)) : null,
  }));

  const inset = computeInwardSetbackRing(primaryExterior, Math.max(0, setbackM));

  const payloadCore = {
    schema: 'vitalarchitect-site-v1' as const,
    source: {
      platform: 'Markstone' as const,
      parcelId: revision.parcelId,
      revisionId: revision.revisionId,
      alias: revision.alias,
      measurement: revision.measurement,
      status: revision.status,
    },
    projection: {
      geographicCrs: 'EPSG:4326' as const,
      projectedUtmEpsg: utm.epsg,
      utmZone: `${utm.zone}${utm.hemisphere}`,
      localOriginWgs84: origin,
    },
    metrics: {
      ...revision.metrics,
      buildableEnvelopeM2: Number(inset.areaM2.toFixed(3)),
      setbackM: Math.max(0, setbackM),
    },
    geojson: {
      type: 'Feature' as const,
      id: revision.parcelId,
      properties: {
        alias: revision.alias,
        parcelId: revision.parcelId,
        revisionId: revision.revisionId,
        netM2: revision.metrics.netM2,
        outerM: revision.metrics.outerM,
        utmEpsg: utm.epsg,
        status: revision.status,
      },
      geometry: revision.geometry,
    },
    localMetricEnvelopeM,
    buildableSetbackRingWgs84: inset.ring,
  };

  const signatureSha256 = await sha256Hex(JSON.stringify(payloadCore));

  return {
    ...payloadCore,
    generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    signatureSha256,
  };
}
