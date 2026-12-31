// Markstone Uganda Survey Database, Primary Markstone Control Tie Engine &
// District Land Board / MLHUD (NLIS) Process Compliance Module.
// Pure TypeScript domain module — synthetic/indicative reference data only (no private cadastral records).

import { solveCogoInverse, wgs84ToArc1960Utm } from './geodesyTools';
import { computeGeodesicLeg, formatArea, normalizeGeometryToParts } from './surveyEngine';
import type {
  LocalParcelRecord,
  Position,
  SurveyAnalysis,
  SurveyPointRecord,
  UgandaLandBoardStage,
} from '../types/parcel';

export interface PrimaryMarkstoneTemplate {
  code: string;
  name: string;
  district: string;
  region: string;
  controlOrder: 'primary_order_1' | 'secondary_order_2' | 'tertiary_cadastral';
  monumentType: 'brass_plaque' | 'concrete_markstone';
  lon: number;
  lat: number;
  elevationM: number;
  accuracyM: number;
  authority: string;
  datum: 'Arc1960_UTM36N' | 'Arc1960_UTM36S';
  notes: string;
}

export type SurveyPointProvenanceKind =
  | 'synthetic_sample'
  | 'verified_authoritative'
  | 'unverified_review';

export interface SurveyPointProvenance {
  kind: SurveyPointProvenanceKind;
  label: string;
  showOfficialBadge: boolean;
  showFieldAccuracy: boolean;
}

const SYNTHETIC_PROVENANCE_RX = /\b(synthetic|sample\s+ref|indicative\s+ref|example\s+station)\b/i;

/**
 * Returns true whenever a survey point originates from a known synthetic / sample reference
 * source (by authority, name, notes, or matching a synthetic catalog code without independent
 * non-synthetic authority evidence). Known synthetic origin ALWAYS overrides verified-looking flags (A04).
 */
export function isKnownSyntheticPoint(
  pt: Pick<SurveyPointRecord, 'code' | 'name' | 'authority' | 'notes'>
): boolean {
  const combined = `${pt.name ?? ''} ${pt.authority ?? ''} ${pt.notes ?? ''}`;
  if (SYNTHETIC_PROVENANCE_RX.test(combined)) return true;
  const codeUpper = (pt.code ?? '').trim().toUpperCase();
  const catalogMatch = UGANDA_PRIMARY_MARKSTONE_CATALOG.find(
    (st) => st.code.toUpperCase() === codeUpper
  );
  if (catalogMatch && !pt.authority?.trim()) return true;
  return false;
}

/**
 * Canonical provenance classification for lists, map markers, ties, Land Board panels, and print (A04).
 * Never mutates stored records — guarantees synthetic samples always present as "Sample reference · unverified".
 */
export function classifySurveyPointProvenance(pt: SurveyPointRecord): SurveyPointProvenance {
  if (isKnownSyntheticPoint(pt)) {
    return {
      kind: 'synthetic_sample',
      label: 'Sample reference · unverified',
      showOfficialBadge: false,
      showFieldAccuracy: false,
    };
  }
  const hasAuthority = Boolean(pt.authority && pt.authority.trim().length > 0);
  if (pt.isOfficialPrimary && pt.status === 'verified' && hasAuthority) {
    return {
      kind: 'verified_authoritative',
      label: 'Verified authority station',
      showOfficialBadge: true,
      showFieldAccuracy: pt.accuracyM != null && pt.accuracyM > 0,
    };
  }
  if (pt.status === 'verified' && !hasAuthority && pt.pointType === 'primary_markstone') {
    return {
      kind: 'unverified_review',
      label: 'Review required · authority unverified',
      showOfficialBadge: false,
      showFieldAccuracy: pt.accuracyM != null && pt.accuracyM > 0,
    };
  }
  return {
    kind: 'unverified_review',
    label: pt.status === 'verified' ? 'Field observed · verified' : 'Field observation · unverified',
    showOfficialBadge: false,
    showFieldAccuracy: pt.accuracyM != null && pt.accuracyM > 0,
  };
}

/**
 * Public-safe synthetic Uganda Primary Markstone reference stations aligned to Uganda's
 * Arc 1960 / UTM Zone 36N & 36S geodetic framework. Licensed surveyors should verify
 * official station coordinates against MLHUD Dept. of Surveys & Mapping (Entebbe) before filing JRJ.
 */
export const UGANDA_PRIMARY_MARKSTONE_CATALOG: PrimaryMarkstoneTemplate[] = [
  {
    code: 'PM-KMP-01',
    name: 'Ntinda–Kololo Primary Trig Pillar (Synthetic Ref)',
    district: 'Kampala',
    region: 'Central',
    controlOrder: 'primary_order_1',
    monumentType: 'brass_plaque',
    lon: 32.58348,
    lat: 0.34692,
    elevationM: 1218.42,
    accuracyM: 0.008,
    authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
    datum: 'Arc1960_UTM36N',
    notes: 'Order-1 Primary Markstone reference pillar with brass plate & witness trenches for Kampala Block surveys.',
  },
  {
    code: 'PM-ENT-01',
    name: 'Entebbe Geodetic Datum Origin Pillar (Synthetic Ref)',
    district: 'Wakiso',
    region: 'Central',
    controlOrder: 'primary_order_1',
    monumentType: 'brass_plaque',
    lon: 32.4637,
    lat: 0.0512,
    elevationM: 1186.1,
    accuracyM: 0.005,
    authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
    datum: 'Arc1960_UTM36N',
    notes: 'Primary national geodetic control markstone for Wakiso & Entebbe cadastral control ties.',
  },
  {
    code: 'PM-WKS-04',
    name: 'Kira–Gayaza Secondary Control Pillar (Synthetic Ref)',
    district: 'Wakiso',
    region: 'Central',
    controlOrder: 'secondary_order_2',
    monumentType: 'concrete_markstone',
    lon: 32.6342,
    lat: 0.3985,
    elevationM: 1204.75,
    accuracyM: 0.015,
    authority: 'Wakiso District Staff Surveyor — Synthetic Ref',
    datum: 'Arc1960_UTM36N',
    notes: 'Standard 300×300 mm reinforced concrete primary reference markstone serving Kyadondo blocks.',
  },
  {
    code: 'PM-MKN-02',
    name: 'Mukono Ridge Primary Control Markstone (Synthetic Ref)',
    district: 'Mukono',
    region: 'Central',
    controlOrder: 'primary_order_1',
    monumentType: 'brass_plaque',
    lon: 32.7524,
    lat: 0.3533,
    elevationM: 1212.3,
    accuracyM: 0.01,
    authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
    datum: 'Arc1960_UTM36N',
    notes: 'Primary reference pillar for Kyaggwe block Mailo and Freehold subdivisions.',
  },
  {
    code: 'PM-JNJ-01',
    name: 'Jinja Nile Primary Control Markstone (Synthetic Ref)',
    district: 'Jinja',
    region: 'Eastern',
    controlOrder: 'primary_order_1',
    monumentType: 'brass_plaque',
    lon: 33.2041,
    lat: 0.4244,
    elevationM: 1175.6,
    accuracyM: 0.01,
    authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
    datum: 'Arc1960_UTM36N',
    notes: 'Order-1 primary control markstone for Busoga / Jinja municipal cadastral plans.',
  },
  {
    code: 'PM-MBR-01',
    name: 'Mbarara Kamukuzi Primary Markstone (Synthetic Ref)',
    district: 'Mbarara',
    region: 'Western',
    controlOrder: 'primary_order_1',
    monumentType: 'brass_plaque',
    lon: 30.6545,
    lat: -0.6072,
    elevationM: 1432.8,
    accuracyM: 0.01,
    authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
    datum: 'Arc1960_UTM36S',
    notes: 'Arc 1960 UTM 36S primary trig control pillar for Ankole / Mbarara Land Board plans.',
  },
  {
    code: 'PM-KBL-01',
    name: 'Kabale Makanga Primary Trig Markstone (Synthetic Ref)',
    district: 'Kabale',
    region: 'Western',
    controlOrder: 'primary_order_1',
    monumentType: 'concrete_markstone',
    lon: 29.9894,
    lat: -1.2485,
    elevationM: 1864.5,
    accuracyM: 0.012,
    authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
    datum: 'Arc1960_UTM36S',
    notes: 'Primary reference pillar for Kigezi hillside Freehold & Customary CCO surveys.',
  },
  {
    code: 'PM-GLU-01',
    name: 'Gulu Boma Primary Control Markstone (Synthetic Ref)',
    district: 'Gulu',
    region: 'Northern',
    controlOrder: 'primary_order_1',
    monumentType: 'brass_plaque',
    lon: 32.2989,
    lat: 2.7724,
    elevationM: 1105.2,
    accuracyM: 0.01,
    authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
    datum: 'Arc1960_UTM36N',
    notes: 'Order-1 primary control markstone for Acholi / Gulu District Land Board surveys.',
  },
];

export const UGANDA_DISTRICTS: string[] = [
  'Kampala',
  'Wakiso',
  'Mukono',
  'Mpigi',
  'Luweero',
  'Jinja',
  'Mbale',
  'Gulu',
  'Lira',
  'Mbarara',
  'Kabale',
  'Fort Portal',
  'Hoima',
  'Masaka',
  'Arua',
  'Soroti',
  'Tororo',
  'Entebbe Municipality',
];

export interface UgandaLandBoardStageMeta {
  id: UgandaLandBoardStage;
  step: number;
  label: string;
  authority: string;
  policyNote: string;
}

export const UGANDA_LAND_BOARD_STAGES: UgandaLandBoardStageMeta[] = [
  {
    id: 'instruction_issued',
    step: 1,
    label: 'Instruction to Survey (IS) & NLIS Search',
    authority: 'District Staff Surveyor / MLHUD MZOs',
    policyNote:
      'Verify official title status via NLIS Search Statement and obtain signed Instruction to Survey (IS) before demarcation.',
  },
  {
    id: 'alc_demarcation',
    step: 2,
    label: 'Area Land Committee (ALC) & Neighbour Consent',
    authority: 'Sub-County ALC & LC1 Chairperson',
    policyNote:
      'Demarcate boundaries in presence of adjoining owners, LC1, and Area Land Committee (Land Act Cap 227).',
  },
  {
    id: 'control_tied',
    step: 3,
    label: 'Primary Markstone Control Tie & Field Survey',
    authority: 'Registered Surveyor (SRB)',
    policyNote:
      'Tie parcel corners to an official Primary Markstone / Trig Station on Arc 1960 UTM 36N/36S and plant standard concrete markstones.',
  },
  {
    id: 'jrj_submitted',
    step: 4,
    label: 'Job Record Jacket (JRJ) & Deed Plan Check',
    authority: 'District Staff Surveyor / Entebbe Surveys & Mapping',
    policyNote:
      'Submit computation sheets, coordinate schedule, overlap-free cadastral plot, and Deed Plan for technical check.',
  },
  {
    id: 'dlb_approved',
    step: 5,
    label: 'District Land Board (DLB) Minute Approval',
    authority: 'District Land Board',
    policyNote:
      'Record DLB Minute approving Freehold/Leasehold conversion, subdivision, or public land allocation under the Land Act.',
  },
  {
    id: 'nlis_registered',
    step: 6,
    label: 'MLHUD Registration & Title Issuance (NLIS)',
    authority: 'Registrar of Titles (MZO / NLIS)',
    policyNote:
      'Register Instrument/Mutation on NLIS and issue Certificate of Title (FRV/LRV/Mailo Block & Plot) or CCO.',
  },
];

export interface UgandaTenurePolicyInfo {
  tenure: string;
  governingLaw: string;
  typicalIdFormat: string;
  boardRequirement: string;
}

export const UGANDA_TENURE_POLICIES: Record<string, UgandaTenurePolicyInfo> = {
  Mailo: {
    tenure: 'Mailo (Private / Official)',
    governingLaw: 'Land Act Cap 227 & Registration of Titles Act Cap 230',
    typicalIdFormat: 'County + Block No. + Plot No. (e.g. Kyadondo Block 216 Plot 1420)',
    boardRequirement: 'Mutation Form & Instruction to Survey checked by MZO Staff Surveyor & Registrar.',
  },
  Freehold: {
    tenure: 'Freehold',
    governingLaw: 'Land Act Cap 227 & Registration of Titles Act Cap 230',
    typicalIdFormat: 'FRV Volume / Folio + Plot No. (e.g. FRV 412 Folio 18)',
    boardRequirement: 'Area Land Committee inspection + District Land Board Minute + Deed Plan.',
  },
  Leasehold: {
    tenure: 'Leasehold',
    governingLaw: 'Land Act Cap 227 & Registration of Titles Act Cap 230',
    typicalIdFormat: 'LRV Volume / Folio + Lease Term (e.g. LRV 3091 Folio 7)',
    boardRequirement: 'Lessor / District Land Board / KCCA lease offer + Deed Plan & IS approval.',
  },
  Customary: {
    tenure: 'Customary (CCO)',
    governingLaw: 'Land Act Cap 227 (Sections 4–8)',
    typicalIdFormat: 'Sub-County Recorder CCO No. + Parish + Village',
    boardRequirement: 'Area Land Committee demarcation report + District Land Board recommendation + Sub-County Recorder CCO.',
  },
};

export function isPrimaryMarkstonePoint(pt: SurveyPointRecord): boolean {
  return (
    pt.pointType === 'primary_markstone' ||
    Boolean(pt.isOfficialPrimary) ||
    pt.controlOrder === 'primary_order_1' ||
    pt.pointType === 'control_benchmark'
  );
}

export interface PrimaryMarkstoneTieSummary {
  station: SurveyPointRecord;
  stationArc1960: { zone: number; hemisphere: 'N' | 'S'; easting: number; northing: number };
  anchorCornerPos: Position;
  anchorArc1960: { zone: number; hemisphere: 'N' | 'S'; easting: number; northing: number };
  tieDistanceM: number;
  forwardBearingDeg: number;
  backBearingDeg: number;
  deltaArcEastingM: number;
  deltaArcNorthingM: number;
  centroidDistanceM: number;
  withinUrbanControlGuidance: boolean; // <= 2500 m direct GNSS/traverse tie guidance
  selectionMode: 'linked' | 'nearest_auto';
}

/**
 * Computes an exact geodetic control tie vector between a parcel's starting corner (P1)
 * and either its linked Primary Markstone or the nearest available Primary Markstone.
 */
export function computePrimaryMarkstoneTie(
  parcel: LocalParcelRecord,
  allPoints: SurveyPointRecord[],
  preferredPrimaryId?: string
): PrimaryMarkstoneTieSummary | null {
  const primaries = allPoints.filter(isPrimaryMarkstonePoint);
  if (primaries.length === 0) return null;

  const parts = normalizeGeometryToParts(parcel.revision.geometry);
  const extRing = parts[0]?.[0];
  if (!extRing || extRing.length < 4) return null;

  const anchorCornerPos: Position = extRing[0];
  const open = extRing.slice(0, -1);
  const centroid: Position = [
    open.reduce((s, p) => s + p[0], 0) / open.length,
    open.reduce((s, p) => s + p[1], 0) / open.length,
  ];

  const linkedId = preferredPrimaryId ?? parcel.metadata?.primaryMarkstoneId;
  let chosen: SurveyPointRecord | null =
    (linkedId ? primaries.find((p) => p.id === linkedId) : null) ?? null;
  let selectionMode: 'linked' | 'nearest_auto' = chosen ? 'linked' : 'nearest_auto';

  if (!chosen) {
    // Prefer official primary_markstone points first if within reasonable range, else nearest control
    let bestDist = Infinity;
    for (const pt of primaries) {
      const d = computeGeodesicLeg([pt.lon, pt.lat], anchorCornerPos).distanceM;
      const weighted = pt.pointType === 'primary_markstone' ? d : d * 1.15;
      if (weighted < bestDist) {
        bestDist = weighted;
        chosen = pt;
      }
    }
    selectionMode = 'nearest_auto';
  }

  if (!chosen) return null;

  const stationPos: Position = [chosen.lon, chosen.lat];
  const inverse = solveCogoInverse(stationPos, anchorCornerPos);
  const centroidDist = computeGeodesicLeg(stationPos, centroid).distanceM;
  const stationArc = wgs84ToArc1960Utm(chosen.lon, chosen.lat);
  const anchorArc = wgs84ToArc1960Utm(anchorCornerPos[0], anchorCornerPos[1]);

  return {
    station: chosen,
    stationArc1960: {
      zone: stationArc.zone,
      hemisphere: stationArc.hemisphere,
      easting: stationArc.easting,
      northing: stationArc.northing,
    },
    anchorCornerPos,
    anchorArc1960: {
      zone: anchorArc.zone,
      hemisphere: anchorArc.hemisphere,
      easting: anchorArc.easting,
      northing: anchorArc.northing,
    },
    tieDistanceM: inverse.distanceM,
    forwardBearingDeg: inverse.forwardBearingDeg,
    backBearingDeg: inverse.backBearingDeg,
    deltaArcEastingM: anchorArc.easting - stationArc.easting,
    deltaArcNorthingM: anchorArc.northing - stationArc.northing,
    centroidDistanceM: centroidDist,
    withinUrbanControlGuidance: inverse.distanceM <= 2500,
    selectionMode,
  };
}

export interface ComplianceCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warning' | 'missing';
  detail: string;
  policyRef: string;
}

export interface UgandaComplianceAudit {
  readinessPct: number;
  passedCount: number;
  totalCount: number;
  stage: UgandaLandBoardStage;
  checks: ComplianceCheckItem[];
  recommendedNextAction: string;
}

/**
 * Evaluates a parcel against Uganda Survey Act (Cap 232), Land Act (Cap 227),
 * MLHUD/NLIS cadastral identifiers, Primary Markstone tie, and District Land Board standards.
 */
export function evaluateUgandaLandBoardCompliance(
  parcel: LocalParcelRecord,
  analysis: SurveyAnalysis | null,
  allPoints: SurveyPointRecord[],
  options?: { hasOverlap?: boolean; overlapAreaM2?: number }
): UgandaComplianceAudit {
  const meta = parcel.metadata ?? {};
  const tie = computePrimaryMarkstoneTie(parcel, allPoints);
  const hasExplicitTie = Boolean(meta.primaryMarkstoneId && tie && tie.selectionMode === 'linked');

  const checks: ComplianceCheckItem[] = [
    {
      id: 'primary_markstone_tie',
      label: 'Primary Markstone Control Tie',
      status: hasExplicitTie
        ? tie!.withinUrbanControlGuidance
          ? 'pass'
          : 'warning'
        : 'missing',
      detail: hasExplicitTie
        ? `Tied to ${tie!.station.code} (${tie!.tieDistanceM.toFixed(1)} m @ ${tie!.forwardBearingDeg.toFixed(2)}°)`
        : tie
          ? `Nearest primary reference is ${tie.station.code} (${tie.tieDistanceM.toFixed(0)} m away) — link explicitly to record control tie.`
          : 'No Primary Markstone registered in workspace yet.',
      policyRef: 'Survey Act Cap 232 — Control Tie Regulations',
    },
    {
      id: 'cadastral_identifiers',
      label: 'Uganda Cadastral Identifiers (District / Block / Plot)',
      status:
        meta.district && (meta.blockNo || meta.frvLrvFolio) && (meta.plotNo || meta.reference)
          ? 'pass'
          : meta.district || meta.location
            ? 'warning'
            : 'missing',
      detail:
        meta.district && (meta.blockNo || meta.frvLrvFolio)
          ? `${meta.district}${meta.county ? `, ${meta.county}` : ''} · ${meta.blockNo ? `Block ${meta.blockNo}` : meta.frvLrvFolio} · Plot ${meta.plotNo || meta.reference || 'TBD'}`
          : 'Enter District, Sub-County/County, Block/FRV-LRV & Plot number for NLIS alignment.',
      policyRef: 'MLHUD / NLIS Cadastral Parcel Identification',
    },
    {
      id: 'tenure_policy',
      label: 'Tenure Regime & Instruction to Survey (IS)',
      status:
        meta.tenure && meta.instructionToSurveyNo
          ? 'pass'
          : meta.tenure
            ? 'warning'
            : 'missing',
      detail:
        meta.tenure && meta.instructionToSurveyNo
          ? `${meta.tenure} tenure · IS No. ${meta.instructionToSurveyNo}`
          : meta.tenure
            ? `${meta.tenure} selected — add Instruction to Survey (IS) number.`
            : 'Specify tenure (Mailo, Freehold, Leasehold, or Customary CCO) and IS number.',
      policyRef: 'Land Act Cap 227 & MLHUD MZO Guidelines',
    },
    {
      id: 'alc_nlis_checks',
      label: 'ALC Neighbour Demarcation & NLIS Title Search',
      status:
        meta.alcWitnessed && meta.nlisSearchVerified
          ? 'pass'
          : meta.alcWitnessed || meta.nlisSearchVerified
            ? 'warning'
            : 'missing',
      detail:
        meta.alcWitnessed && meta.nlisSearchVerified
          ? 'ALC/LC1 neighbour demarcation witnessed and NLIS registry search verified.'
          : 'Confirm both NLIS title search statement and Area Land Committee / neighbour consent.',
      policyRef: 'District Land Board & Area Land Committee Policy',
    },
    {
      id: 'overlap_free',
      label: 'Overlap-Free Cadastral Topology',
      status: options?.hasOverlap ? 'missing' : analysis?.valid ? 'pass' : 'warning',
      detail: options?.hasOverlap
        ? `Overlaps neighboring boundary/road reserve by ${(options.overlapAreaM2 ?? 0).toFixed(1)} m² — resolve before JRJ submission.`
        : analysis?.valid
          ? `Closed valid polygon (${analysis.edges.length} corners, Arc 1960 UTM ready).`
          : 'Boundary geometry has validation warnings to resolve.',
      policyRef: 'Commissioner Surveys & Mapping — Deed Plan Check',
    },
    {
      id: 'jrj_and_dlb',
      label: 'Registered Surveyor (SRB) & JRJ / DLB Record',
      status:
        meta.surveyorRegNo && (meta.jobRecordJacketNo || meta.landBoardMinuteRef)
          ? 'pass'
          : meta.surveyorRegNo || meta.jobRecordJacketNo || meta.landBoardMinuteRef
            ? 'warning'
            : 'missing',
      detail:
        meta.surveyorRegNo && (meta.jobRecordJacketNo || meta.landBoardMinuteRef)
          ? `SRB ${meta.surveyorRegNo}${meta.jobRecordJacketNo ? ` · JRJ ${meta.jobRecordJacketNo}` : ''}${meta.landBoardMinuteRef ? ` · DLB ${meta.landBoardMinuteRef}` : ''}`
          : 'Add Registered Surveyor (SRB) registration number and JRJ / District Land Board Minute reference.',
      policyRef: 'Surveyors Registration Act & District Land Board',
    },
  ];

  const passedCount = checks.filter((c) => c.status === 'pass').length;
  const partialCount = checks.filter((c) => c.status === 'warning').length;
  const readinessPct = Math.round(((passedCount + partialCount * 0.45) / checks.length) * 100);

  const stage: UgandaLandBoardStage =
    meta.landBoardStage ??
    (passedCount >= 5
      ? 'dlb_approved'
      : hasExplicitTie && meta.jobRecordJacketNo
        ? 'jrj_submitted'
        : hasExplicitTie
          ? 'control_tied'
          : meta.alcWitnessed
            ? 'alc_demarcation'
            : 'instruction_issued');

  const firstGap = checks.find((c) => c.status === 'missing') ?? checks.find((c) => c.status === 'warning');
  const recommendedNextAction = firstGap
    ? `${firstGap.label}: ${firstGap.detail}`
    : 'Ready for District Staff Surveyor / MLHUD Deed Plan & District Land Board submission.';

  return {
    readinessPct,
    passedCount,
    totalCount: checks.length,
    stage,
    checks,
    recommendedNextAction,
  };
}

/**
 * Generates a structured Uganda JRJ / Deed Plan & Land Board summary block for sharing or filing.
 */
export function buildUgandaDeedPlanSummaryText(
  parcel: LocalParcelRecord,
  analysis: SurveyAnalysis | null,
  tie: PrimaryMarkstoneTieSummary | null,
  audit: UgandaComplianceAudit
): string {
  const m = parcel.metadata ?? {};
  const areaM2 = analysis?.computedMetrics?.netM2 ?? parcel.revision.metrics.netM2;
  const acres = areaM2 / 4046.8564224;
  const decimals = areaM2 / 40.468564224;
  const lines = [
    `MARKSTONE — UGANDA CADASTRAL & LAND BOARD SUMMARY (INDICATIVE)`,
    `Parcel: ${parcel.revision.alias}${m.reference ? ` (${m.reference})` : ''}`,
    `Location: ${[m.district, m.county, m.subCounty, m.parish].filter(Boolean).join(' / ') || m.location || 'Unspecified'}`,
    `Cadastral Ref: ${[m.blockNo ? `Block ${m.blockNo}` : '', m.plotNo ? `Plot ${m.plotNo}` : '', m.frvLrvFolio || ''].filter(Boolean).join(' · ') || 'Pending'}`,
    `Tenure: ${m.tenure || 'Unspecified'} | IS No.: ${m.instructionToSurveyNo || 'Pending'} | JRJ: ${m.jobRecordJacketNo || 'Pending'}`,
    `DLB Minute: ${m.landBoardMinuteRef || 'Pending'} | SRB Surveyor: ${m.surveyorRegNo || 'Pending'}`,
    `Area: ${formatArea(areaM2, 'm2')} (${acres.toFixed(4)} acres / ${decimals.toFixed(2)} decimals)`,
    tie
      ? `Primary Markstone Tie: ${tie.station.code} (${tie.station.name}) -> P1: ${tie.tieDistanceM.toFixed(2)} m @ ${tie.forwardBearingDeg.toFixed(2)}° | Arc1960 Zone ${tie.stationArc1960.zone}${tie.stationArc1960.hemisphere} ΔE=${tie.deltaArcEastingM.toFixed(2)}m, ΔN=${tie.deltaArcNorthingM.toFixed(2)}m`
      : `Primary Markstone Tie: Not linked`,
    `Land Board Readiness: ${audit.readinessPct}% (${audit.passedCount}/${audit.totalCount} checks passed)`,
    `Note: Indicative digital record — official legal title requires MLHUD / NLIS & licensed SRB survey filing.`,
  ];
  return lines.join('\n');
}
