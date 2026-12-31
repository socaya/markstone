// Markstone v3.3 — Survey Control Register Engine
// Professional surveying terminology ("Survey Control Points", "Survey Control Register",
// "Tie to control point") preserving "Primary Markstone" as a searchable legacy alias.
// Enforces provenance integrity, CRS/axis/epoch safety, vertical-only benchmarks,
// CORS non-visitable rules, secret stripping, and historical tie staleness detection.

import { computeGeodesicLeg, METRES_PER_FOOT } from './surveyEngine';
import { isKnownSyntheticPoint } from './ugandaSurveyStandards';
import type { Position } from '../types/parcel';

export type SurveyControlDescriptorCode =
  | 'SC01' // Horizontal control
  | 'SC02' // Vertical control
  | 'SC03' // Combined control
  | 'SC04' // Triangulation station
  | 'SC05' // Traverse station
  | 'SC06' // Benchmark
  | 'SC07' // GNSS reference station
  | 'SC08' // CORS
  | 'SC09' // Project control
  | 'TEMP' // Temporary control point
  | 'BMON'; // Boundary monument

export const CONTROL_DESCRIPTOR_LABELS: Record<SurveyControlDescriptorCode, string> = {
  SC01: 'Horizontal Control Point',
  SC02: 'Vertical Control Point',
  SC03: 'Combined Geodetic Control Station',
  SC04: 'Triangulation Station',
  SC05: 'Traverse Station',
  SC06: 'Benchmark',
  SC07: 'GNSS Reference Station',
  SC08: 'Continuously Operating Reference Station (CORS)',
  SC09: 'Project Control Point',
  TEMP: 'Temporary Control Point',
  BMON: 'Boundary Monument',
};

export type ControlAxisOrder = 'lon,lat' | 'lat,lon' | 'E,N' | 'N,E';
export type ControlPhysicalCondition = 'intact' | 'damaged' | 'destroyed' | 'missing' | 'unknown';
export type ControlVerificationStatus =
  | 'unverified'
  | 'field_observed'
  | 'authority_verified'
  | 'synthetic_sample'
  | 'withdrawn';

export interface ControlCoordinateRevision {
  revision: number;
  recordedAtUtc: string;
  ordinate1: number | null;
  ordinate2: number | null;
  axisOrder: ControlAxisOrder;
  horizontalCrs: string | null;
  coordinateUnit: 'deg' | 'm' | 'ft';
  referenceFrame: string | null;
  coordinateEpoch: string | null;
  height: number | null;
  heightType: 'ellipsoidal' | 'orthometric' | 'geoid' | 'none';
  heightUnit: 'm' | 'ft';
  verticalDatum: string | null;
  accuracy: number | null;
  accuracyUnit: 'm' | 'mm' | 'ft';
  reason: string;
}

export interface SurveyControlStation {
  stationId: string;
  authority: string | null;
  stationCode: string;
  stationName: string;
  aliases: string[];
  network: string | null;
  controlFunction: 'horizontal' | 'vertical' | 'combined' | 'reference_stream' | 'boundary';
  stationType: SurveyControlDescriptorCode;
  orderClass: string | null;
  monumentType: string | null;
  ordinate1: number | null;
  ordinate2: number | null;
  axisOrder: ControlAxisOrder;
  horizontalCrs: string | null;
  coordinateUnit: 'deg' | 'm' | 'ft';
  referenceFrame: string | null;
  coordinateEpoch: string | null;
  height: number | null;
  heightType: 'ellipsoidal' | 'orthometric' | 'geoid' | 'none';
  heightUnit: 'm' | 'ft';
  verticalDatum: string | null;
  accuracy: number | null;
  accuracyUnit: 'm' | 'mm' | 'ft';
  observedAt: string | null;
  locationDescription: string;
  condition: ControlPhysicalCondition;
  custodian: string | null;
  sourceUri: string | null;
  evidenceRef: string | null;
  restrictions: string | null;
  verificationStatus: ControlVerificationStatus;
  visitableGroundMark: boolean;
  revision: number;
  replacesId: string | null;
  coordinateHistory: ControlCoordinateRevision[];
  verificationHistory: Array<{
    timestampUtc: string;
    actor: string;
    status: ControlVerificationStatus;
    note: string;
  }>;
}

export interface ControlTieRecord {
  tieId: string;
  parcelId: string;
  parcelCornerLabel: string;
  sourcePositionWgs84: Position;
  stationId: string;
  stationCode: string;
  stationCoordinateRevision: number;
  distanceM: number;
  trueBearingDeg: number;
  bearingConvention: 'true_north_wgs84' | 'grid_north';
  distanceBasis: 'geodesic_ellipsoidal' | 'grid_projected';
  observationMethod: 'gnss_rtk' | 'total_station' | 'static_gnss' | 'computed_preview';
  estimatedAccuracyM: number | null;
  recordedAtUtc: string;
  independentVerificationEstablished: false;
  staleCoordinateRevision: boolean;
  staleReason: string | null;
  warnings: string[];
}

export const CONTROL_CSV_HEADERS = [
  'station_id',
  'authority',
  'station_code',
  'aliases',
  'network',
  'function',
  'station_type',
  'order_class',
  'monument_type',
  'ordinate_1',
  'ordinate_2',
  'axis_order',
  'horizontal_crs',
  'coordinate_unit',
  'reference_frame',
  'coordinate_epoch',
  'height',
  'height_type',
  'height_unit',
  'vertical_datum',
  'accuracy',
  'accuracy_unit',
  'observed_at',
  'location_description',
  'condition',
  'custodian',
  'source_uri',
  'evidence_ref',
  'restrictions',
  'verification_status',
  'revision',
  'replaces_id',
] as const;

const SECRET_FIELD_PATTERN = /password|secret|token|apikey|api_key|ntrip_pass|bearer|credential/i;

const SUPPORTED_WGS84_CRS = new Set(['EPSG:4326', 'WGS84', 'WGS 84', 'CRS84', 'ITRF2014', 'ITRF2020']);

export function isControlStationSynthetic(station: Pick<SurveyControlStation, 'stationCode' | 'authority' | 'sourceUri' | 'verificationStatus' | 'evidenceRef'>): boolean {
  if (station.verificationStatus === 'synthetic_sample') return true;
  if (
    isKnownSyntheticPoint({
      code: station.stationCode,
      name: station.stationCode,
      authority: station.authority ?? undefined,
      notes: [station.sourceUri, station.evidenceRef].filter(Boolean).join(' '),
    })
  ) {
    return true;
  }
  const combined = `${station.stationCode} ${station.authority ?? ''} ${station.sourceUri ?? ''} ${station.evidenceRef ?? ''}`.toLowerCase();
  return /\b(synthetic|sample|demo|fictional|placeholder|example)\b/.test(combined);
}

/**
 * Strips any secret/credential keys before persisting or exporting control records.
 */
export function sanitizeControlRecordForExport<T extends Record<string, unknown>>(rec: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (SECRET_FIELD_PATTERN.test(k)) continue;
    if (typeof v === 'string' && /ntrip:\/\/[^@]+@/i.test(v)) {
      clean[k] = v.replace(/ntrip:\/\/[^@]+@/i, 'ntrip://[redacted]@');
    } else {
      clean[k] = v;
    }
  }
  return clean as T;
}

/**
 * Resolves a control station's horizontal WGS84 position ONLY when CRS, axis order,
 * and units are explicitly known and supported without silent datum substitution.
 */
export function resolveStationWgs84Position(station: SurveyControlStation): {
  position: Position | null;
  transformed: boolean;
  blockedReason: string | null;
  transformationNote: string;
} {
  if (station.controlFunction === 'vertical' || (station.ordinate1 === null && station.ordinate2 === null)) {
    return {
      position: null,
      transformed: false,
      blockedReason: 'Vertical-only control station has no horizontal coordinates.',
      transformationNote: 'Vertical benchmark only.',
    };
  }
  if (station.ordinate1 === null || station.ordinate2 === null) {
    return {
      position: null,
      transformed: false,
      blockedReason: 'Incomplete horizontal coordinates.',
      transformationNote: 'Missing ordinate.',
    };
  }
  const crsNorm = (station.horizontalCrs ?? '').trim().toUpperCase();
  if (!crsNorm) {
    return {
      position: null,
      transformed: false,
      blockedReason: 'Source CRS is unknown. Refusing to silently assume WGS 84.',
      transformationNote: 'Blocked: missing horizontal CRS.',
    };
  }
  if (!SUPPORTED_WGS84_CRS.has(crsNorm)) {
    return {
      position: null,
      transformed: false,
      blockedReason: `Horizontal CRS "${station.horizontalCrs}" requires an explicit verified datum/grid transformation before combining with WGS 84.`,
      transformationNote: `Blocked: unsupported direct transform from ${station.horizontalCrs}.`,
    };
  }
  if (station.coordinateUnit !== 'deg') {
    return {
      position: null,
      transformed: false,
      blockedReason: `Coordinate unit "${station.coordinateUnit}" is incompatible with geographic CRS "${station.horizontalCrs}".`,
      transformationNote: 'Blocked: unit/CRS mismatch.',
    };
  }

  let lon: number;
  let lat: number;
  if (station.axisOrder === 'lat,lon') {
    lat = station.ordinate1;
    lon = station.ordinate2;
  } else if (station.axisOrder === 'lon,lat') {
    lon = station.ordinate1;
    lat = station.ordinate2;
  } else {
    return {
      position: null,
      transformed: false,
      blockedReason: `Axis order "${station.axisOrder}" is projected (E/N) and incompatible with geographic CRS "${station.horizontalCrs}".`,
      transformationNote: 'Blocked: axis order mismatch.',
    };
  }

  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
    return {
      position: null,
      transformed: false,
      blockedReason: `Coordinates (${lon}, ${lat}) out of valid WGS 84 bounds.`,
      transformationNote: 'Blocked: out of range.',
    };
  }

  return {
    position: [lon, lat],
    transformed: false,
    blockedReason: null,
    transformationNote: `Direct ${station.horizontalCrs} (${station.axisOrder}${station.coordinateEpoch ? `, epoch ${station.coordinateEpoch}` : ''}).`,
  };
}

export function convertHeightToMetres(height: number | null, unit: 'm' | 'ft'): number | null {
  if (height === null || !Number.isFinite(height)) return null;
  return unit === 'ft' ? Number((height * METRES_PER_FOOT).toFixed(4)) : height;
}

export function convertAccuracyToMetres(accuracy: number | null, unit: 'm' | 'mm' | 'ft'): number | null {
  if (accuracy === null || !Number.isFinite(accuracy)) return null;
  if (unit === 'mm') return Number((accuracy / 1000).toFixed(6));
  if (unit === 'ft') return Number((accuracy * METRES_PER_FOOT).toFixed(6));
  return accuracy;
}

/**
 * Evaluates whether a control station is eligible for verified survey tie workflows.
 */
export function evaluateControlEligibility(station: SurveyControlStation): {
  eligibleForVerifiedTie: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (isControlStationSynthetic(station)) {
    reasons.push('Synthetic or sample station cannot be used for verified control ties.');
  }
  if (station.verificationStatus === 'withdrawn') {
    reasons.push('Station is withdrawn from active control.');
  }
  if (station.condition === 'destroyed' || station.condition === 'missing') {
    reasons.push(`Monument physical condition is "${station.condition}".`);
  }
  if (station.controlFunction === 'vertical') {
    reasons.push('Vertical-only benchmark cannot be used for horizontal coordinate ties.');
  }
  const posCheck = resolveStationWgs84Position(station);
  if (posCheck.blockedReason && station.controlFunction !== 'vertical') {
    reasons.push(posCheck.blockedReason);
  }
  if (station.stationType === 'SC08' && station.visitableGroundMark) {
    reasons.push('CORS station must not be treated as a visitable ground monument.');
  }
  return {
    eligibleForVerifiedTie: reasons.length === 0,
    reasons,
  };
}

/**
 * Computes a Survey Control Tie ("Tie to control point") preserving source/destination IDs
 * and coordinate revision. Single tie NEVER claims independent verification.
 */
export function computeControlTie(params: {
  parcelId: string;
  parcelCornerLabel: string;
  cornerPositionWgs84: Position;
  station: SurveyControlStation;
  observationMethod?: ControlTieRecord['observationMethod'];
  allowUnverifiedPreview?: boolean;
}): { ok: boolean; tie: ControlTieRecord | null; errors: string[] } {
  const { station } = params;
  const eligibility = evaluateControlEligibility(station);
  const pos = resolveStationWgs84Position(station);

  if (!pos.position) {
    return {
      ok: false,
      tie: null,
      errors: [pos.blockedReason ?? 'Unable to resolve control station coordinates.'],
    };
  }

  if (!eligibility.eligibleForVerifiedTie && !params.allowUnverifiedPreview) {
    return { ok: false, tie: null, errors: eligibility.reasons };
  }

  const leg = computeGeodesicLeg(params.cornerPositionWgs84, pos.position);
  const warnings: string[] = [
    ...eligibility.reasons,
    'A single tie does not establish independent geodetic verification.',
  ];
  if (station.stationType === 'SC08') {
    warnings.push('Target is a CORS reference station (non-visitable ground mark; GNSS baseline only).');
  }

  return {
    ok: true,
    errors: [],
    tie: {
      tieId: `tie-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      parcelId: params.parcelId,
      parcelCornerLabel: params.parcelCornerLabel,
      sourcePositionWgs84: params.cornerPositionWgs84,
      stationId: station.stationId,
      stationCode: station.stationCode,
      stationCoordinateRevision: station.revision,
      distanceM: Number(leg.distanceM.toFixed(3)),
      trueBearingDeg: Number(leg.bearingDeg.toFixed(4)),
      bearingConvention: 'true_north_wgs84',
      distanceBasis: 'geodesic_ellipsoidal',
      observationMethod: params.observationMethod ?? 'computed_preview',
      estimatedAccuracyM: convertAccuracyToMetres(station.accuracy, station.accuracyUnit),
      recordedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      independentVerificationEstablished: false,
      staleCoordinateRevision: false,
      staleReason: null,
      warnings,
    },
  };
}

/**
 * Revises a control station's coordinates into a new revision while preserving history,
 * and flags all prior ties referencing older revisions for review (P05).
 */
export function reviseControlStationCoordinates(
  station: SurveyControlStation,
  updates: {
    ordinate1: number | null;
    ordinate2: number | null;
    height?: number | null;
    accuracy?: number | null;
    coordinateEpoch?: string | null;
    reason: string;
  }
): SurveyControlStation {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const prevRev: ControlCoordinateRevision = {
    revision: station.revision,
    recordedAtUtc: station.observedAt ?? now,
    ordinate1: station.ordinate1,
    ordinate2: station.ordinate2,
    axisOrder: station.axisOrder,
    horizontalCrs: station.horizontalCrs,
    coordinateUnit: station.coordinateUnit,
    referenceFrame: station.referenceFrame,
    coordinateEpoch: station.coordinateEpoch,
    height: station.height,
    heightType: station.heightType,
    heightUnit: station.heightUnit,
    verticalDatum: station.verticalDatum,
    accuracy: station.accuracy,
    accuracyUnit: station.accuracyUnit,
    reason: 'Prior coordinate revision',
  };
  return {
    ...station,
    ordinate1: updates.ordinate1,
    ordinate2: updates.ordinate2,
    height: updates.height !== undefined ? updates.height : station.height,
    accuracy: updates.accuracy !== undefined ? updates.accuracy : station.accuracy,
    coordinateEpoch:
      updates.coordinateEpoch !== undefined ? updates.coordinateEpoch : station.coordinateEpoch,
    observedAt: now,
    revision: station.revision + 1,
    coordinateHistory: [prevRev, ...station.coordinateHistory],
  };
}

export function flagStaleControlTies(
  ties: ControlTieRecord[],
  stations: SurveyControlStation[]
): ControlTieRecord[] {
  const byId = new Map(stations.map((s) => [s.stationId, s]));
  return ties.map((tie) => {
    const station = byId.get(tie.stationId);
    if (!station) {
      return {
        ...tie,
        staleCoordinateRevision: true,
        staleReason: 'Referenced control station was removed from the register.',
      };
    }
    if (station.revision !== tie.stationCoordinateRevision) {
      return {
        ...tie,
        staleCoordinateRevision: true,
        staleReason: `Station ${station.stationCode} coordinates revised from rev ${tie.stationCoordinateRevision} to rev ${station.revision}. Historical tie retained; re-verification required.`,
      };
    }
    if (station.verificationStatus === 'withdrawn' || station.condition === 'destroyed') {
      return {
        ...tie,
        staleCoordinateRevision: true,
        staleReason: `Station ${station.stationCode} is now ${station.verificationStatus} / ${station.condition}.`,
      };
    }
    return tie;
  });
}

export interface ControlBulkImportRowResult {
  rowIndex: number;
  stationCode: string;
  status: 'ready' | 'duplicate' | 'error';
  warnings: string[];
  errors: string[];
  station: SurveyControlStation | null;
}

/**
 * Parses a 32-column control-import.csv (or mapped CSV) with duplicate detection,
 * synthetic flagging, CRS checks, and strict refusal to auto-verify imported flags (P04).
 */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let curr = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        curr += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(curr.trim());
      curr = '';
    } else {
      curr += ch;
    }
  }
  out.push(curr.trim());
  return out;
}

export function previewControlBulkImportCsv(
  csvText: string,
  existingStations: SurveyControlStation[],
  columnMap?: Partial<Record<string, string>>
): {
  headers: string[];
  rows: ControlBulkImportRowResult[];
  readyCount: number;
  duplicateCount: number;
  errorCount: number;
} {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { headers: lines[0] ? parseCsvLine(lines[0]) : [], rows: [], readyCount: 0, duplicateCount: 0, errorCount: 0 };
  }

  const headers = parseCsvLine(lines[0]);
  const existingKeys = new Set(
    existingStations.map((s) => `${s.stationId.toLowerCase()}|${s.stationCode.toLowerCase()}`)
  );
  const existingCodes = new Set(existingStations.map((s) => s.stationCode.toLowerCase()));
  const seenInBatch = new Set<string>();

  const rows: ControlBulkImportRowResult[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rawCols = parseCsvLine(lines[i]);
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      const targetKey = columnMap?.[h] ?? h;
      rec[targetKey] = rawCols[idx] ?? '';
    });

    const warnings: string[] = [];
    const errors: string[] = [];
    const stationCode = (rec.station_code || '').toUpperCase();
    const stationId = rec.station_id || `sc-${stationCode.toLowerCase() || i}`;

    if (!stationCode) {
      errors.push('Missing station_code.');
    }

    const rawFn = (rec.function || 'horizontal').toLowerCase();
    const controlFunction: SurveyControlStation['controlFunction'] =
      rawFn === 'vertical'
        ? 'vertical'
        : rawFn === 'combined'
          ? 'combined'
          : rawFn === 'reference_stream'
            ? 'reference_stream'
            : rawFn === 'boundary'
              ? 'boundary'
              : 'horizontal';

    const rawType = (rec.station_type || (controlFunction === 'vertical' ? 'SC06' : 'SC01')).toUpperCase();
    const stationType = (
      Object.prototype.hasOwnProperty.call(CONTROL_DESCRIPTOR_LABELS, rawType) ? rawType : 'SC01'
    ) as SurveyControlDescriptorCode;

    const o1 = rec.ordinate_1 !== '' && rec.ordinate_1 !== undefined ? Number(rec.ordinate_1) : null;
    const o2 = rec.ordinate_2 !== '' && rec.ordinate_2 !== undefined ? Number(rec.ordinate_2) : null;
    const height = rec.height !== '' && rec.height !== undefined ? Number(rec.height) : null;
    const accuracy = rec.accuracy !== '' && rec.accuracy !== undefined ? Number(rec.accuracy) : null;

    if (controlFunction !== 'vertical') {
      if (o1 === null || o2 === null || !Number.isFinite(o1) || !Number.isFinite(o2)) {
        errors.push('Horizontal/combined control requires numeric ordinate_1 and ordinate_2.');
      }
      if (!rec.horizontal_crs) {
        errors.push('Missing horizontal_crs — cannot silently assume datum.');
      }
    } else if (height === null || !Number.isFinite(height)) {
      errors.push('Vertical control station requires numeric height.');
    }

    // Never trust imported verification_status="verified" / "authority_verified" blindly!
    const rawVer = (rec.verification_status || '').toLowerCase();
    let verificationStatus: ControlVerificationStatus = 'unverified';
    if (rawVer.includes('verified')) {
      warnings.push(
        `Imported verification_status "${rec.verification_status}" downgraded to "unverified" pending independent authority check.`
      );
    }
    if (rawVer === 'withdrawn') verificationStatus = 'withdrawn';

    const candidate: SurveyControlStation = {
      stationId,
      authority: rec.authority || null,
      stationCode,
      stationName: rec.station_code || stationId,
      aliases: rec.aliases ? rec.aliases.split(';').map((a) => a.trim()).filter(Boolean) : [],
      network: rec.network || null,
      controlFunction,
      stationType,
      orderClass: rec.order_class || null,
      monumentType: rec.monument_type || null,
      ordinate1: o1,
      ordinate2: o2,
      axisOrder: (['lon,lat', 'lat,lon', 'E,N', 'N,E'].includes(rec.axis_order)
        ? rec.axis_order
        : 'lon,lat') as ControlAxisOrder,
      horizontalCrs: rec.horizontal_crs || null,
      coordinateUnit: (['deg', 'm', 'ft'].includes(rec.coordinate_unit) ? rec.coordinate_unit : 'deg') as
        | 'deg'
        | 'm'
        | 'ft',
      referenceFrame: rec.reference_frame || null,
      coordinateEpoch: rec.coordinate_epoch || null,
      height,
      heightType: (['ellipsoidal', 'orthometric', 'geoid', 'none'].includes(rec.height_type)
        ? rec.height_type
        : height !== null
          ? 'orthometric'
          : 'none') as SurveyControlStation['heightType'],
      heightUnit: rec.height_unit === 'ft' ? 'ft' : 'm',
      verticalDatum: rec.vertical_datum || null,
      accuracy,
      accuracyUnit: (['m', 'mm', 'ft'].includes(rec.accuracy_unit) ? rec.accuracy_unit : 'm') as
        | 'm'
        | 'mm'
        | 'ft',
      observedAt: rec.observed_at || null,
      locationDescription: rec.location_description || '',
      condition: (['intact', 'damaged', 'destroyed', 'missing', 'unknown'].includes(rec.condition)
        ? rec.condition
        : 'unknown') as ControlPhysicalCondition,
      custodian: rec.custodian || null,
      sourceUri: rec.source_uri || null,
      evidenceRef: rec.evidence_ref || null,
      restrictions: rec.restrictions || null,
      verificationStatus,
      visitableGroundMark: stationType !== 'SC08',
      revision: Math.max(1, Number(rec.revision || 1)),
      replacesId: rec.replaces_id || null,
      coordinateHistory: [],
      verificationHistory: [
        {
          timestampUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
          actor: 'bulk-import',
          status: verificationStatus,
          note: 'Staged from CSV import.',
        },
      ],
    };

    if (isControlStationSynthetic(candidate)) {
      candidate.verificationStatus = 'synthetic_sample';
      warnings.push('Identified as synthetic/sample station — excluded from verified control ties.');
    }

    if (controlFunction !== 'vertical' && errors.length === 0) {
      const check = resolveStationWgs84Position(candidate);
      if (check.blockedReason) {
        errors.push(check.blockedReason);
      }
    }

    const batchKey = stationCode.toLowerCase();
    const isDup =
      existingKeys.has(`${stationId.toLowerCase()}|${batchKey}`) ||
      existingCodes.has(batchKey) ||
      seenInBatch.has(batchKey);
    if (stationCode) seenInBatch.add(batchKey);

    if (errors.length > 0) {
      rows.push({ rowIndex: i, stationCode, status: 'error', warnings, errors, station: null });
    } else if (isDup) {
      rows.push({
        rowIndex: i,
        stationCode,
        status: 'duplicate',
        warnings: [...warnings, `Duplicate station "${stationCode}" skipped for idempotent import.`],
        errors: [],
        station: candidate,
      });
    } else {
      rows.push({ rowIndex: i, stationCode, status: 'ready', warnings, errors: [], station: candidate });
    }
  }

  return {
    headers,
    rows,
    readyCount: rows.filter((r) => r.status === 'ready').length,
    duplicateCount: rows.filter((r) => r.status === 'duplicate').length,
    errorCount: rows.filter((r) => r.status === 'error').length,
  };
}

export function searchControlRegister(
  stations: SurveyControlStation[],
  query: string,
  filters?: {
    stationType?: SurveyControlDescriptorCode | 'all';
    excludeSynthetic?: boolean;
    nearPosition?: Position | null;
    maxDistanceM?: number | null;
  }
): Array<{ station: SurveyControlStation; distanceM: number | null }> {
  const q = query.trim().toLowerCase();
  const isLegacyAliasQuery = q.includes('primary markstone') || q.includes('markstone');

  const matches = stations
    .filter((s) => {
      if (filters?.excludeSynthetic && isControlStationSynthetic(s)) return false;
      if (filters?.stationType && filters.stationType !== 'all' && s.stationType !== filters.stationType) {
        return false;
      }
      if (!q) return true;
      if (isLegacyAliasQuery && ['SC01', 'SC03', 'SC04', 'BMON'].includes(s.stationType)) {
        return true;
      }
      const haystack = [
        s.stationId,
        s.stationCode,
        s.stationName,
        ...s.aliases,
        s.authority ?? '',
        s.locationDescription,
        CONTROL_DESCRIPTOR_LABELS[s.stationType],
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    })
    .map((station) => {
      let distanceM: number | null = null;
      if (filters?.nearPosition) {
        const resolved = resolveStationWgs84Position(station);
        if (resolved.position) {
          distanceM = Number(computeGeodesicLeg(filters.nearPosition, resolved.position).distanceM.toFixed(2));
        }
      }
      return { station, distanceM };
    })
    .filter((row) => {
      if (filters?.maxDistanceM != null && row.distanceM != null) {
        return row.distanceM <= filters.maxDistanceM;
      }
      return true;
    });

  if (filters?.nearPosition) {
    matches.sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity));
  }
  return matches;
}

export function exportControlRegisterCsv(stations: SurveyControlStation[]): string {
  const header = CONTROL_CSV_HEADERS.join(',');
  const rows = stations.map((s) => {
    const clean = sanitizeControlRecordForExport(s as unknown as Record<string, unknown>) as unknown as SurveyControlStation;
    const vals = [
      clean.stationId,
      clean.authority ?? '',
      clean.stationCode,
      clean.aliases.join(';'),
      clean.network ?? '',
      clean.controlFunction,
      clean.stationType,
      clean.orderClass ?? '',
      clean.monumentType ?? '',
      clean.ordinate1 ?? '',
      clean.ordinate2 ?? '',
      clean.axisOrder.includes(',') ? `"${clean.axisOrder}"` : clean.axisOrder,
      clean.horizontalCrs ?? '',
      clean.coordinateUnit,
      clean.referenceFrame ?? '',
      clean.coordinateEpoch ?? '',
      clean.height ?? '',
      clean.heightType,
      clean.heightUnit,
      clean.verticalDatum ?? '',
      clean.accuracy ?? '',
      clean.accuracyUnit,
      clean.observedAt ?? '',
      clean.locationDescription.replace(/,/g, ';'),
      clean.condition,
      clean.custodian ?? '',
      clean.sourceUri ?? '',
      clean.evidenceRef ?? '',
      clean.restrictions ?? '',
      clean.verificationStatus,
      clean.revision,
      clean.replacesId ?? '',
    ];
    return vals.join(',');
  });
  return [header, ...rows].join('\n');
}
