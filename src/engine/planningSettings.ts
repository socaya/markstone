// Markstone v3.3 — Country-Specific Surveying & Land Planning Settings Engine
// Pure, deterministic, offline-capable configuration model with versioned rules,
// multi-level jurisdiction precedence, explicit conflict flagging, and scenario pinning.
// Never invents statutory values or silently activates unverified rules.

import catalogueSeed from '../data/planning/catalogue.json';
import ugDraftSeed from '../data/planning/UG-draft.json';
import testDraftSeed from '../data/planning/TEST-draft.json';
import { METRES_PER_FOOT } from './surveyEngine';

export type JurisdictionLevel =
  | 'country'
  | 'region'
  | 'district'
  | 'municipality'
  | 'authority'
  | 'zone'
  | 'overlay'
  | 'organisation'
  | 'project';

export type RuleReviewState = 'draft' | 'reviewed' | 'active' | 'superseded' | 'withdrawn';

export type RuleOutcome =
  | 'required'
  | 'conditional'
  | 'optional'
  | 'prohibited'
  | 'unknown'
  | 'inapplicable';

export type RuleSeverity = 'binding' | 'advisory' | 'assumption';

export type RuleComparator = '>=' | '<=' | '>' | '<' | '==' | 'between' | 'in';

export type AccessMode =
  | 'customer vehicle'
  | 'pedestrian'
  | 'delivery'
  | 'waste collection'
  | 'emergency'
  | 'freight'
  | 'cycle'
  | 'agricultural';

export type CanonicalUnit = 'm' | 'm2' | 'ft' | 'ft2' | 'pct' | 'ratio' | 'count' | 'deg' | 'unitless';

export interface CatalogueItem {
  code: string;
  label: string;
  localCodes: string[];
  authorityStatus: 'unmapped' | 'draft' | 'reviewed' | 'verified';
  parentCode?: string | null;
  isOverlay?: boolean;
  isCustom?: boolean;
  notes?: string;
}

export interface LandUseCategoryStandards {
  useCode: string;
  minPlotAreaM2: number | null;
  maxPlotAreaM2: number | null;
  minFrontageM: number | null;
  minDepthM: number | null;
  maxAspectRatio: number | null;
  frontSetbackM: number | null;
  rearSetbackM: number | null;
  sideSetbackM: number | null;
  maxCoveragePct: number | null;
  maxFloorAreaRatio: number | null;
  maxHeightM: number | null;
  maxDensityUnitsPerHa: number | null;
  minParkingSpacesPerUnit: number | null;
  loadingBayRequired: RuleOutcome;
  rearOrSideServiceLane: RuleOutcome;
  emergencyAccessRequired: RuleOutcome;
  publicOpenSpacePct: number | null;
  environmentalBufferM: number | null;
  utilityCorridorWidthM: number | null;
  easementNotes: string;
  subdivisionPermitted: RuleOutcome;
  sourceStatus: 'unset' | 'sandbox_assumption' | 'reviewed' | 'authority_verified';
  sourceCitation: string;
}

export interface RoadClassConfig {
  code: string;
  label: string;
  localAliases: string[];
  legalRightOfWayM: number | null;
  reserveWidthM: number | null;
  carriagewayWidthM: number | null;
  laneWidthM: number | null;
  shoulderWidthM: number | null;
  footpathWidthM: number | null;
  drainageWidthM: number | null;
  utilityCorridorM: number | null;
  minTurningRadiusM: number | null;
  maxDeadEndLengthM: number | null;
  maxGradientPct: number | null;
  directPlotEntry: RuleOutcome;
  oneWayPermitted: boolean;
  allowedAccessModes: AccessMode[];
  sourceStatus: 'unset' | 'sandbox_assumption' | 'reviewed' | 'authority_verified';
  sourceCitation: string;
}

export interface ParcelLandUseRecord {
  existingLandUseCode: string | null;
  proposedLandUseCode: string | null;
  secondaryUseCodes: string[];
  zoningDesignation: string | null;
  overlayCodes: string[];
  tenure: string | null;
  ownershipSummary: string | null;
  developmentPermissionStatus: 'none' | 'applied' | 'conditional' | 'granted' | 'unknown';
}

export interface PlanningRule {
  id: string;
  profileId: string;
  scopeLevel: JurisdictionLevel;
  jurisdictionId: string;
  zoneCode: string | null;
  overlayCode: string | null;
  useCode: string | null;
  roadClassCode: string | null;
  accessMode: AccessMode | null;
  parameter: string;
  operator: RuleComparator;
  value: number | string | null;
  rangeMax?: number | null;
  unit: CanonicalUnit;
  outcome: RuleOutcome;
  severity: RuleSeverity;
  authority: string | null;
  instrumentTitle: string | null;
  clause: string | null;
  page: string | null;
  sourceUrl: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  version: number;
  reviewState: RuleReviewState;
  evidenceNote: string;
}

export interface PlanningExemption {
  id: string;
  ruleId: string;
  scopeDescription: string;
  approver: string;
  evidenceRef: string;
  approvedAtUtc: string;
  expiresAtUtc: string | null;
  reason: string;
}

export interface JurisdictionScopeNode {
  id: string;
  level: JurisdictionLevel;
  code: string;
  localName: string;
  parentId: string | null;
  bounds?: { minLon: number; maxLon: number; minLat: number; maxLat: number } | null;
}

export interface PlanningAuditEntry {
  id: string;
  timestampUtc: string;
  actor: string;
  role: string;
  action: string;
  profileId: string;
  version: number;
  summary: string;
}

export interface PlanningProfileVersion {
  profileId: string;
  version: number;
  label: string;
  countryCode: string | null;
  fixture: boolean;
  status: RuleReviewState;
  allowActivation: boolean;
  authority: string | null;
  areaOfApplication: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  displayUnit: 'm' | 'ft';
  scopes: JurisdictionScopeNode[];
  landUseStandards: Record<string, LandUseCategoryStandards>;
  roadClasses: Record<string, RoadClassConfig>;
  rules: PlanningRule[];
  exemptions: PlanningExemption[];
  referenceSources: Array<{
    title: string;
    url: string;
    authority: string;
    status: 'historical_research' | 'reference_only' | 'verified';
    note: string;
  }>;
  updatedAtUtc: string;
  updatedBy: string;
}

export interface PinnedPlanningSnapshot {
  profileId: string;
  version: number;
  label: string;
  countryCode: string | null;
  reviewState: RuleReviewState;
  displayUnit: 'm' | 'ft';
  pinnedAtUtc: string;
  resolvedRules: PlanningRule[];
  unresolvedWarnings: string[];
}

export interface PlanningSettingsStore {
  schemaVersion: number;
  activeProfileId: string;
  confirmedJurisdiction: boolean;
  profiles: PlanningProfileVersion[];
  revisionHistory: PlanningProfileVersion[];
  customLandUseCatalogue: CatalogueItem[];
  customRoadClasses: CatalogueItem[];
  auditLog: PlanningAuditEntry[];
  previousSnapshotForRollback?: string | null;
}

export const PLANNING_STORE_KEY = 'markstone_planning_settings_v1';
export const PLANNING_SCHEMA_VERSION = 1;

export const STARTER_LAND_USE_CATALOGUE: CatalogueItem[] = (
  catalogueSeed.landUse as Array<{
    code: string;
    label: string;
    localCodes: string[];
    authorityStatus: string;
  }>
).map((item) => ({
  code: item.code,
  label: item.label,
  localCodes: [...item.localCodes],
  authorityStatus: (item.authorityStatus as CatalogueItem['authorityStatus']) || 'unmapped',
  isOverlay: ['LU24', 'LU25', 'LU26', 'LU27', 'LU28'].includes(item.code),
}));

export const STARTER_ROAD_CLASSES: CatalogueItem[] = (
  catalogueSeed.roadClasses as Array<{
    code: string;
    label: string;
    localCodes: string[];
    authorityStatus: string;
  }>
).map((item) => ({
  code: item.code,
  label: item.label,
  localCodes: [...item.localCodes],
  authorityStatus: (item.authorityStatus as CatalogueItem['authorityStatus']) || 'unmapped',
}));

export const STARTER_CONTROL_DESCRIPTORS: CatalogueItem[] = (
  catalogueSeed.controlDescriptors as Array<{
    code: string;
    label: string;
    localCodes: string[];
    authorityStatus: string;
  }>
).map((item) => ({
  code: item.code,
  label: item.label,
  localCodes: [...item.localCodes],
  authorityStatus: (item.authorityStatus as CatalogueItem['authorityStatus']) || 'unmapped',
}));

export const ALL_ACCESS_MODES: AccessMode[] = [...(catalogueSeed.accessModes as AccessMode[])];
export const ALL_RULE_OUTCOMES: RuleOutcome[] = [...(catalogueSeed.ruleOutcomes as RuleOutcome[])];

export const JURISDICTION_PRECEDENCE: Record<JurisdictionLevel, number> = {
  country: 1,
  region: 2,
  district: 3,
  municipality: 4,
  authority: 5,
  zone: 6,
  overlay: 7,
  organisation: 8,
  project: 9,
};

export function createEmptyLandUseStandards(useCode: string): LandUseCategoryStandards {
  return {
    useCode,
    minPlotAreaM2: null,
    maxPlotAreaM2: null,
    minFrontageM: null,
    minDepthM: null,
    maxAspectRatio: null,
    frontSetbackM: null,
    rearSetbackM: null,
    sideSetbackM: null,
    maxCoveragePct: null,
    maxFloorAreaRatio: null,
    maxHeightM: null,
    maxDensityUnitsPerHa: null,
    minParkingSpacesPerUnit: null,
    loadingBayRequired: 'unknown',
    rearOrSideServiceLane: 'unknown',
    emergencyAccessRequired: 'unknown',
    publicOpenSpacePct: null,
    environmentalBufferM: null,
    utilityCorridorWidthM: null,
    easementNotes: '',
    subdivisionPermitted: 'unknown',
    sourceStatus: 'unset',
    sourceCitation: '',
  };
}

export function createDefaultRoadClassConfig(code: string, label: string): RoadClassConfig {
  const modesByClass: Record<string, AccessMode[]> = {
    RC01: ['customer vehicle', 'freight', 'emergency'],
    RC02: ['customer vehicle', 'delivery', 'freight', 'emergency', 'pedestrian', 'cycle'],
    RC03: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency', 'cycle'],
    RC04: ['customer vehicle', 'pedestrian', 'delivery', 'waste collection', 'emergency'],
    RC05: ['customer vehicle', 'pedestrian', 'emergency'],
    RC06: ['customer vehicle', 'delivery', 'waste collection', 'emergency'],
    RC07: ['delivery', 'waste collection', 'freight', 'emergency'],
    RC08: ['freight', 'delivery', 'emergency'],
    RC09: ['emergency'],
    RC10: ['agricultural', 'emergency'],
    RC11: ['pedestrian'],
    RC12: ['cycle', 'pedestrian'],
  };
  const directEntry: RuleOutcome =
    code === 'RC01'
      ? 'prohibited'
      : code === 'RC11' || code === 'RC12'
        ? 'conditional'
        : 'unknown';

  return {
    code,
    label,
    localAliases: [],
    legalRightOfWayM: null,
    reserveWidthM: null,
    carriagewayWidthM: null,
    laneWidthM: null,
    shoulderWidthM: null,
    footpathWidthM: null,
    drainageWidthM: null,
    utilityCorridorM: null,
    minTurningRadiusM: null,
    maxDeadEndLengthM: null,
    maxGradientPct: null,
    directPlotEntry: directEntry,
    oneWayPermitted: ['RC06', 'RC07', 'RC03'].includes(code),
    allowedAccessModes: modesByClass[code] ?? ['customer vehicle', 'pedestrian'],
    sourceStatus: 'unset',
    sourceCitation: '',
  };
}

export function buildUgandaDraftProfile(): PlanningProfileVersion {
  const landUseStandards: Record<string, LandUseCategoryStandards> = {};
  for (const item of STARTER_LAND_USE_CATALOGUE) {
    landUseStandards[item.code] = createEmptyLandUseStandards(item.code);
  }
  const roadClasses: Record<string, RoadClassConfig> = {};
  for (const rc of STARTER_ROAD_CLASSES) {
    roadClasses[rc.code] = createDefaultRoadClassConfig(rc.code, rc.label);
  }

  return {
    profileId: ugDraftSeed.profileId,
    version: ugDraftSeed.version,
    label: ugDraftSeed.label,
    countryCode: ugDraftSeed.countryCode,
    fixture: false,
    status: 'draft',
    allowActivation: false,
    authority: null,
    areaOfApplication: 'Republic of Uganda (draft template — verify district/municipal plan)',
    effectiveFrom: null,
    effectiveTo: null,
    displayUnit: 'm',
    scopes: [
      { id: 'scope-ug', level: 'country', code: 'UG', localName: 'Uganda', parentId: null },
      {
        id: 'scope-ug-central',
        level: 'region',
        code: 'UG-C',
        localName: 'Central Region',
        parentId: 'scope-ug',
      },
      {
        id: 'scope-ug-kcca',
        level: 'authority',
        code: 'UG-KLA',
        localName: 'Kampala / Metropolitan Planning Authority (Unverified draft)',
        parentId: 'scope-ug-central',
        bounds: { minLon: 32.45, maxLon: 32.72, minLat: 0.22, maxLat: 0.44 },
      },
    ],
    landUseStandards,
    roadClasses,
    rules: [],
    exemptions: [],
    referenceSources: [
      {
        title: 'Department of Surveys and Mapping (MLHUD Uganda)',
        url: 'https://mlhud.go.ug/lands-managment/department-of-surveys-and-mapping/',
        authority: 'Ministry of Lands, Housing and Urban Development',
        status: 'reference_only',
        note: 'Official starting reference for geodetic control and survey governance. No coordinates imported automatically.',
      },
      {
        title: 'National Workshop on Uganda Geodetic Reference Framework (2024)',
        url: 'https://mlhud.go.ug/national-workshop-on-ugandas-geodetic-reference-framework-2024/',
        authority: 'MLHUD Uganda',
        status: 'reference_only',
        note: 'Geodetic reference framework modernization input. Verify current datum parameters before activating.',
      },
      {
        title: 'National Physical Planning Standards and Guidelines (2011)',
        url: 'https://mlhud.go.ug/wp-content/uploads/2015/10/National-Physical-Planning-Standards-and-Guidelines_-2011.pdf',
        authority: 'National Physical Planning Board / MLHUD Uganda',
        status: 'historical_research',
        note: 'Historical research input only pending verification against newer statutory instruments and local physical development plans.',
      },
    ],
    updatedAtUtc: '2026-12-31T00:00:00Z',
    updatedBy: 'system-seed',
  };
}

export function buildTestDraftProfile(): PlanningProfileVersion {
  const landUseStandards: Record<string, LandUseCategoryStandards> = {};
  for (const item of STARTER_LAND_USE_CATALOGUE) {
    landUseStandards[item.code] = createEmptyLandUseStandards(item.code);
  }
  const roadClasses: Record<string, RoadClassConfig> = {};
  for (const rc of STARTER_ROAD_CLASSES) {
    roadClasses[rc.code] = createDefaultRoadClassConfig(rc.code, rc.label);
  }
  const seedRule = testDraftSeed.rules[0];
  return {
    profileId: testDraftSeed.profileId,
    version: testDraftSeed.version,
    label: testDraftSeed.label,
    countryCode: null,
    fixture: true,
    status: 'draft',
    allowActivation: false,
    authority: null,
    areaOfApplication: 'Synthetic QA Fixture Only (Excluded from Production)',
    effectiveFrom: null,
    effectiveTo: null,
    displayUnit: 'ft',
    scopes: [
      {
        id: 'scope-test',
        level: 'country',
        code: 'TEST',
        localName: 'Fictional QA Jurisdiction',
        parentId: null,
      },
    ],
    landUseStandards,
    roadClasses,
    rules: [
      {
        id: seedRule.id,
        profileId: testDraftSeed.profileId,
        scopeLevel: 'country',
        jurisdictionId: 'scope-test',
        zoneCode: null,
        overlayCode: null,
        useCode: seedRule.use,
        roadClassCode: null,
        accessMode: 'customer vehicle',
        parameter: seedRule.parameter,
        operator: seedRule.operator as RuleComparator,
        value: seedRule.value,
        unit: seedRule.unit as CanonicalUnit,
        outcome: 'required',
        severity: 'assumption',
        authority: null,
        instrumentTitle: seedRule.source,
        clause: null,
        page: null,
        sourceUrl: null,
        effectiveFrom: null,
        effectiveTo: null,
        version: 1,
        reviewState: 'draft',
        evidenceNote: 'Synthetic QA unit conversion test only (40 ft = 12.192 m).',
      },
    ],
    exemptions: [],
    referenceSources: [],
    updatedAtUtc: '2026-12-31T00:00:00Z',
    updatedBy: 'qa-fixture',
  };
}

export function createInitialPlanningSettingsStore(
  includeFixtures = false
): PlanningSettingsStore {
  const profiles = includeFixtures
    ? [buildUgandaDraftProfile(), buildTestDraftProfile()]
    : [buildUgandaDraftProfile()];
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    activeProfileId: 'UG-draft-01',
    confirmedJurisdiction: false,
    profiles,
    revisionHistory: [],
    customLandUseCatalogue: [],
    customRoadClasses: [],
    auditLog: [],
    previousSnapshotForRollback: null,
  };
}

/**
 * Exact canonical metric conversion helper. Never treats null as 0.
 */
export function convertValueToMetric(
  value: number | null | undefined,
  unit: CanonicalUnit
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  if (unit === 'ft') return Number((value * METRES_PER_FOOT).toFixed(6));
  if (unit === 'ft2') return Number((value * METRES_PER_FOOT * METRES_PER_FOOT).toFixed(6));
  return value;
}

/**
 * Suggests a profile from a map coordinate WITHOUT silently applying it.
 * Caller must present a confirmation prompt before changing activeProfileId.
 */
export function suggestProfileForCoordinate(
  store: PlanningSettingsStore,
  lon: number,
  lat: number
): { profileId: string; label: string; scopeName: string; requiresConfirmation: true } | null {
  for (const profile of store.profiles) {
    if (profile.fixture) continue;
    for (const scope of profile.scopes) {
      if (
        scope.bounds &&
        lon >= scope.bounds.minLon &&
        lon <= scope.bounds.maxLon &&
        lat >= scope.bounds.minLat &&
        lat <= scope.bounds.maxLat
      ) {
        return {
          profileId: profile.profileId,
          label: profile.label,
          scopeName: scope.localName,
          requiresConfirmation: true,
        };
      }
    }
  }
  return null;
}

export interface RuleEvaluationResult {
  ruleId: string;
  parameter: string;
  status: 'pass' | 'fail' | 'unknown' | 'expired' | 'exempted' | 'inapplicable';
  actualValueM: number | null;
  limitValueM: number | null;
  severity: RuleSeverity;
  source: string;
  message: string;
}

export interface CrossBoundaryZoneEvaluation {
  zonesEvaluated: string[];
  hasUnresolvedOverlap: boolean;
  conflicts: Array<{
    parameter: string;
    zoneA: string;
    zoneB: string;
    valueA: number | string | null;
    valueB: number | string | null;
    reason: string;
  }>;
  ruleResults: RuleEvaluationResult[];
  missingRules: string[];
}

export function isRuleExpired(rule: PlanningRule, asOfIso: string): boolean {
  if (rule.effectiveTo && asOfIso > rule.effectiveTo) return true;
  if (rule.effectiveFrom && asOfIso < rule.effectiveFrom) return true;
  return false;
}

/**
 * Evaluates a single declarative rule against a metric measurement without eval/formulas.
 * Explicitly distinguishes null/unknown/expired/exempted/inapplicable.
 */
export function evaluateDeclarativeRule(
  rule: PlanningRule,
  actualValueInMetric: number | null | undefined,
  exemptions: PlanningExemption[] = [],
  asOfIso = new Date().toISOString().slice(0, 10)
): RuleEvaluationResult {
  const source = [rule.authority, rule.instrumentTitle, rule.clause].filter(Boolean).join(' · ') || 'Unverified / Draft rule';

  if (rule.outcome === 'inapplicable') {
    return {
      ruleId: rule.id,
      parameter: rule.parameter,
      status: 'inapplicable',
      actualValueM: actualValueInMetric ?? null,
      limitValueM: null,
      severity: rule.severity,
      source,
      message: `Rule ${rule.id} is marked inapplicable.`,
    };
  }

  if (rule.outcome === 'unknown' || rule.value === null || rule.value === undefined) {
    return {
      ruleId: rule.id,
      parameter: rule.parameter,
      status: 'unknown',
      actualValueM: actualValueInMetric ?? null,
      limitValueM: null,
      severity: rule.severity,
      source,
      message: `Rule ${rule.id} (${rule.parameter}) has no verified value; left unknown rather than assuming zero.`,
    };
  }

  if (isRuleExpired(rule, asOfIso)) {
    return {
      ruleId: rule.id,
      parameter: rule.parameter,
      status: 'expired',
      actualValueM: actualValueInMetric ?? null,
      limitValueM: typeof rule.value === 'number' ? convertValueToMetric(rule.value, rule.unit) : null,
      severity: rule.severity,
      source,
      message: `Rule ${rule.id} is outside its effective period (${rule.effectiveFrom ?? 'open'} to ${rule.effectiveTo ?? 'open'}).`,
    };
  }

  const activeExemption = exemptions.find(
    (ex) => ex.ruleId === rule.id && (!ex.expiresAtUtc || ex.expiresAtUtc.slice(0, 10) >= asOfIso)
  );
  if (activeExemption) {
    return {
      ruleId: rule.id,
      parameter: rule.parameter,
      status: 'exempted',
      actualValueM: actualValueInMetric ?? null,
      limitValueM: typeof rule.value === 'number' ? convertValueToMetric(rule.value, rule.unit) : null,
      severity: rule.severity,
      source,
      message: `Exempted under ${activeExemption.evidenceRef} (approved by ${activeExemption.approver}).`,
    };
  }

  if (actualValueInMetric === null || actualValueInMetric === undefined || !Number.isFinite(actualValueInMetric)) {
    return {
      ruleId: rule.id,
      parameter: rule.parameter,
      status: 'unknown',
      actualValueM: null,
      limitValueM: typeof rule.value === 'number' ? convertValueToMetric(rule.value, rule.unit) : null,
      severity: rule.severity,
      source,
      message: `Actual measurement for ${rule.parameter} is unavailable.`,
    };
  }

  const limitM =
    typeof rule.value === 'number' ? convertValueToMetric(rule.value, rule.unit) : null;
  if (limitM === null) {
    return {
      ruleId: rule.id,
      parameter: rule.parameter,
      status: 'unknown',
      actualValueM: actualValueInMetric,
      limitValueM: null,
      severity: rule.severity,
      source,
      message: `Rule ${rule.id} limit is non-numeric.`,
    };
  }

  let passed = false;
  switch (rule.operator) {
    case '>=':
      passed = actualValueInMetric >= limitM - 1e-6;
      break;
    case '>':
      passed = actualValueInMetric > limitM;
      break;
    case '<=':
      passed = actualValueInMetric <= limitM + 1e-6;
      break;
    case '<':
      passed = actualValueInMetric < limitM;
      break;
    case '==':
      passed = Math.abs(actualValueInMetric - limitM) <= 1e-6;
      break;
    case 'between': {
      const upperM =
        rule.rangeMax !== undefined && rule.rangeMax !== null
          ? convertValueToMetric(rule.rangeMax, rule.unit)
          : null;
      passed =
        upperM !== null &&
        actualValueInMetric >= limitM - 1e-6 &&
        actualValueInMetric <= upperM + 1e-6;
      break;
    }
    default:
      passed = false;
  }

  return {
    ruleId: rule.id,
    parameter: rule.parameter,
    status: passed ? 'pass' : 'fail',
    actualValueM: Number(actualValueInMetric.toFixed(4)),
    limitValueM: Number(limitM.toFixed(4)),
    severity: rule.severity,
    source,
    message: passed
      ? `${rule.parameter} (${actualValueInMetric.toFixed(2)}) satisfies ${rule.operator} ${limitM.toFixed(2)} (${rule.unit} canonical).`
      : `${rule.parameter} (${actualValueInMetric.toFixed(2)}) fails ${rule.operator} ${limitM.toFixed(2)} (${source}).`,
  };
}

/**
 * Evaluates a holding that may span multiple planning zones.
 * Flags overlapping/conflicting rules explicitly instead of picking one centroid's zone.
 */
export function evaluateCrossBoundaryHolding(
  profile: PlanningProfileVersion,
  zoneCodes: string[],
  useCode: string,
  measurements: Record<string, number | null>,
  asOfIso = new Date().toISOString().slice(0, 10)
): CrossBoundaryZoneEvaluation {
  const uniqueZones = Array.from(new Set(zoneCodes.filter(Boolean)));
  const applicableRules = profile.rules.filter(
    (r) =>
      r.reviewState !== 'withdrawn' &&
      r.reviewState !== 'superseded' &&
      (!r.useCode || r.useCode === useCode) &&
      (!r.zoneCode || uniqueZones.includes(r.zoneCode))
  );

  const conflicts: CrossBoundaryZoneEvaluation['conflicts'] = [];
  const byParam = new Map<string, PlanningRule[]>();
  for (const r of applicableRules) {
    const arr = byParam.get(r.parameter) ?? [];
    arr.push(r);
    byParam.set(r.parameter, arr);
  }

  for (const [param, list] of byParam.entries()) {
    if (list.length > 1) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          const samePrec = JURISDICTION_PRECEDENCE[a.scopeLevel] === JURISDICTION_PRECEDENCE[b.scopeLevel];
          if (samePrec && a.zoneCode !== b.zoneCode && a.value !== b.value) {
            conflicts.push({
              parameter: param,
              zoneA: a.zoneCode ?? a.scopeLevel,
              zoneB: b.zoneCode ?? b.scopeLevel,
              valueA: a.value,
              valueB: b.value,
              reason: `Overlapping peer zones (${a.zoneCode ?? a.scopeLevel} vs ${b.zoneCode ?? b.scopeLevel}) specify conflicting ${param} values. Explicit conflict review required.`,
            });
          }
        }
      }
    }
  }

  const ruleResults = applicableRules.map((rule) =>
    evaluateDeclarativeRule(rule, measurements[rule.parameter] ?? null, profile.exemptions, asOfIso)
  );

  const missingRules: string[] = [];
  for (const param of Object.keys(measurements)) {
    if (!byParam.has(param)) {
      missingRules.push(param);
    }
  }

  return {
    zonesEvaluated: uniqueZones,
    hasUnresolvedOverlap: conflicts.length > 0,
    conflicts,
    ruleResults,
    missingRules,
  };
}

/**
 * Prevents local project/organisation preferences from weakening a binding active rule.
 * Tightening (stricter limit) is permitted; weakening is rejected unless an exemption exists.
 */
export function validateLocalRuleOverride(
  bindingRule: PlanningRule,
  proposedRule: PlanningRule,
  exemptions: PlanningExemption[] = []
): { allowed: boolean; reason: string } {
  if (bindingRule.severity !== 'binding') {
    return { allowed: true, reason: 'Base rule is advisory/assumption and may be customised.' };
  }
  const hasExemption = exemptions.some((ex) => ex.ruleId === bindingRule.id);
  if (hasExemption) {
    return { allowed: true, reason: 'Permitted under recorded exemption.' };
  }
  if (typeof bindingRule.value !== 'number' || typeof proposedRule.value !== 'number') {
    return { allowed: false, reason: 'Cannot override numeric binding rule with non-numeric value.' };
  }
  const baseM = convertValueToMetric(bindingRule.value, bindingRule.unit);
  const propM = convertValueToMetric(proposedRule.value, proposedRule.unit);
  if (baseM === null || propM === null) {
    return { allowed: false, reason: 'Cannot verify unit conversion against binding rule.' };
  }

  if (bindingRule.operator === '>=' || bindingRule.operator === '>') {
    if (propM < baseM - 1e-6) {
      return {
        allowed: false,
        reason: `Local override (${propM.toFixed(2)} m) weakens binding minimum (${baseM.toFixed(2)} m) from ${bindingRule.authority ?? 'authority'}. Record a formal exemption instead.`,
      };
    }
    return { allowed: true, reason: 'Local override tightens or matches the binding minimum.' };
  }
  if (bindingRule.operator === '<=' || bindingRule.operator === '<') {
    if (propM > baseM + 1e-6) {
      return {
        allowed: false,
        reason: `Local override (${propM.toFixed(2)} m) weakens binding maximum (${baseM.toFixed(2)} m).`,
      };
    }
    return { allowed: true, reason: 'Local override tightens or matches the binding maximum.' };
  }
  if (Math.abs(propM - baseM) > 1e-6) {
    return { allowed: false, reason: 'Cannot alter an exact binding rule without a recorded exemption.' };
  }
  return { allowed: true, reason: 'Matches binding rule.' };
}

/**
 * Governance & permission enforcement at service boundary.
 * Publishing an internal profile configuration is explicitly distinct from governmental approval.
 */
export function canManagePlanningProfile(
  role: string,
  action: 'edit' | 'review' | 'activate' | 'restore'
): { allowed: boolean; reason: string } {
  const adminRoles = new Set(['org_owner', 'workspace_admin', 'lead_surveyor', 'reviewer']);
  if (action === 'edit') {
    if (['org_owner', 'workspace_admin', 'lead_surveyor', 'surveyor', 'editor'].includes(role)) {
      return { allowed: true, reason: 'Authorised to draft planning configuration.' };
    }
    return { allowed: false, reason: `Role "${role}" is read-only for planning configuration.` };
  }
  if (adminRoles.has(role)) {
    return {
      allowed: true,
      reason: 'Authorised for internal configuration workflow (does not constitute governmental approval).',
    };
  }
  return {
    allowed: false,
    reason: `Role "${role}" lacks permission to ${action} planning rule versions.`,
  };
}

export function transitionProfileStatus(
  store: PlanningSettingsStore,
  profileId: string,
  targetStatus: RuleReviewState,
  actor: string,
  role: string,
  reason: string
): { store: PlanningSettingsStore; ok: boolean; message: string } {
  const perm = canManagePlanningProfile(role, targetStatus === 'active' ? 'activate' : 'review');
  if (!perm.allowed) {
    return { store, ok: false, message: perm.reason };
  }
  const idx = store.profiles.findIndex((p) => p.profileId === profileId);
  if (idx < 0) return { store, ok: false, message: `Profile ${profileId} not found.` };

  const current = store.profiles[idx];
  if (targetStatus === 'active') {
    if (current.fixture) {
      return { store, ok: false, message: 'Fixture profiles (TEST) cannot be activated in production.' };
    }
    if (!current.allowActivation) {
      return {
        store,
        ok: false,
        message:
          'This draft profile has allowActivation=false and unverified statutory inputs. Verify authoritative sources and enable activation before publishing internally.',
      };
    }
  }

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const nextVersion: PlanningProfileVersion = {
    ...current,
    version: current.version + 1,
    status: targetStatus,
    updatedAtUtc: now,
    updatedBy: actor,
  };
  const nextProfiles = [...store.profiles];
  nextProfiles[idx] = nextVersion;

  return {
    ok: true,
    message: `Profile ${profileId} moved to ${targetStatus} (v${nextVersion.version}). Internal configuration only — not governmental approval.`,
    store: {
      ...store,
      profiles: nextProfiles,
      revisionHistory: [current, ...store.revisionHistory].slice(0, 50),
      auditLog: [
        {
          id: `plaud-${Date.now().toString(36)}`,
          timestampUtc: now,
          actor,
          role,
          action: `profile.${targetStatus}`,
          profileId,
          version: nextVersion.version,
          summary: reason || `Transitioned ${profileId} to ${targetStatus}.`,
        },
        ...store.auditLog,
      ].slice(0, 200),
    },
  };
}

export function restoreProfileRevision(
  store: PlanningSettingsStore,
  profileId: string,
  targetVersion: number,
  actor: string,
  role: string
): { store: PlanningSettingsStore; ok: boolean; message: string } {
  const perm = canManagePlanningProfile(role, 'restore');
  if (!perm.allowed) return { store, ok: false, message: perm.reason };
  const historical = store.revisionHistory.find(
    (h) => h.profileId === profileId && h.version === targetVersion
  );
  const idx = store.profiles.findIndex((p) => p.profileId === profileId);
  if (!historical || idx < 0) {
    return { store, ok: false, message: `Revision v${targetVersion} for ${profileId} not found.` };
  }
  const current = store.profiles[idx];
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const restored: PlanningProfileVersion = {
    ...historical,
    version: current.version + 1,
    status: 'draft',
    updatedAtUtc: now,
    updatedBy: actor,
  };
  const nextProfiles = [...store.profiles];
  nextProfiles[idx] = restored;

  return {
    ok: true,
    message: `Restored ${profileId} v${targetVersion} as new draft revision v${restored.version}.`,
    store: {
      ...store,
      profiles: nextProfiles,
      revisionHistory: [current, ...store.revisionHistory].slice(0, 50),
      auditLog: [
        {
          id: `plaud-${Date.now().toString(36)}`,
          timestampUtc: now,
          actor,
          role,
          action: 'profile.restored',
          profileId,
          version: restored.version,
          summary: `Restored v${targetVersion} as new revision v${restored.version}.`,
        },
        ...store.auditLog,
      ].slice(0, 200),
    },
  };
}

export function diffPlanningProfiles(
  before: PlanningProfileVersion,
  after: PlanningProfileVersion
): Array<{ kind: 'added' | 'removed' | 'changed'; key: string; beforeVal: string; afterVal: string }> {
  const diffs: Array<{ kind: 'added' | 'removed' | 'changed'; key: string; beforeVal: string; afterVal: string }> = [];
  if (before.status !== after.status) {
    diffs.push({ kind: 'changed', key: 'status', beforeVal: before.status, afterVal: after.status });
  }
  if (before.displayUnit !== after.displayUnit) {
    diffs.push({
      kind: 'changed',
      key: 'displayUnit',
      beforeVal: before.displayUnit,
      afterVal: after.displayUnit,
    });
  }
  const beforeRules = new Map(before.rules.map((r) => [r.id, r]));
  const afterRules = new Map(after.rules.map((r) => [r.id, r]));
  for (const [id, r] of afterRules.entries()) {
    const prev = beforeRules.get(id);
    if (!prev) {
      diffs.push({
        kind: 'added',
        key: `rule:${id}`,
        beforeVal: '—',
        afterVal: `${r.parameter} ${r.operator} ${r.value ?? 'unknown'} ${r.unit}`,
      });
    } else if (prev.value !== r.value || prev.unit !== r.unit || prev.operator !== r.operator) {
      diffs.push({
        kind: 'changed',
        key: `rule:${id}`,
        beforeVal: `${prev.parameter} ${prev.operator} ${prev.value ?? 'unknown'} ${prev.unit}`,
        afterVal: `${r.parameter} ${r.operator} ${r.value ?? 'unknown'} ${r.unit}`,
      });
    }
  }
  for (const [id, prev] of beforeRules.entries()) {
    if (!afterRules.has(id)) {
      diffs.push({
        kind: 'removed',
        key: `rule:${id}`,
        beforeVal: `${prev.parameter} ${prev.operator} ${prev.value ?? 'unknown'} ${prev.unit}`,
        afterVal: '—',
      });
    }
  }
  return diffs;
}

export function pinPlanningProfileSnapshot(
  profile: PlanningProfileVersion
): PinnedPlanningSnapshot {
  const unresolvedWarnings: string[] = [];
  if (profile.status !== 'active') {
    unresolvedWarnings.push(
      `Profile "${profile.label}" (${profile.profileId} v${profile.version}) is in "${profile.status}" state — measurements are indicative assumptions only.`
    );
  }
  if (profile.rules.length === 0) {
    unresolvedWarnings.push(
      'No verified statutory rules are active in this profile; all regulatory limits remain unverified.'
    );
  }
  return {
    profileId: profile.profileId,
    version: profile.version,
    label: profile.label,
    countryCode: profile.countryCode,
    reviewState: profile.status,
    displayUnit: profile.displayUnit,
    pinnedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    resolvedRules: profile.rules.map((r) => ({ ...r })),
    unresolvedWarnings,
  };
}

export function reevaluatePinnedScenario(
  pinned: PinnedPlanningSnapshot,
  latestProfile: PlanningProfileVersion
): {
  profileChanged: boolean;
  versionDelta: string;
  ruleDiffs: Array<{ kind: 'added' | 'removed' | 'changed'; key: string; beforeVal: string; afterVal: string }>;
} {
  const fakeBefore: PlanningProfileVersion = {
    ...latestProfile,
    profileId: pinned.profileId,
    version: pinned.version,
    status: pinned.reviewState,
    displayUnit: pinned.displayUnit,
    rules: pinned.resolvedRules,
  };
  const ruleDiffs = diffPlanningProfiles(fakeBefore, latestProfile);
  return {
    profileChanged:
      pinned.profileId !== latestProfile.profileId ||
      pinned.version !== latestProfile.version ||
      ruleDiffs.length > 0,
    versionDelta: `${pinned.profileId} v${pinned.version} -> ${latestProfile.profileId} v${latestProfile.version}`,
    ruleDiffs,
  };
}

/**
 * Dry-run schema validation & idempotent JSON import for planning profiles.
 * Rejects executable code / formula strings and prevents duplicate profile creation.
 */
export function previewPlanningImport(
  store: PlanningSettingsStore,
  rawJson: string
): {
  valid: boolean;
  errors: string[];
  incomingProfile: PlanningProfileVersion | null;
  action: 'create' | 'update' | 'noop';
  diffs: Array<{ kind: 'added' | 'removed' | 'changed'; key: string; beforeVal: string; afterVal: string }>;
} {
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      valid: false,
      errors: [`Invalid JSON: ${err instanceof Error ? err.message : 'parse error'}`],
      incomingProfile: null,
      action: 'noop',
      diffs: [],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, errors: ['Expected JSON object.'], incomingProfile: null, action: 'noop', diffs: [] };
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.profileId !== 'string' || !obj.profileId.trim()) {
    errors.push('Missing required string "profileId".');
  }
  if (typeof obj.label !== 'string' || !obj.label.trim()) {
    errors.push('Missing required string "label".');
  }

  const allowedOperators = new Set<RuleComparator>(['>=', '<=', '>', '<', '==', 'between', 'in']);
  const rawRules = Array.isArray(obj.rules) ? obj.rules : [];
  const validatedRules: PlanningRule[] = [];
  for (let i = 0; i < rawRules.length; i++) {
    const r = rawRules[i] as Record<string, unknown>;
    if (typeof r.formula === 'string' || typeof r.eval === 'string' || typeof r.script === 'string') {
      errors.push(`Rule #${i + 1} rejected: executable formulas/scripts are prohibited in declarative planning imports.`);
      continue;
    }
    const op = String(r.operator ?? '>=');
    if (!allowedOperators.has(op as RuleComparator)) {
      errors.push(`Rule #${i + 1} has unsupported operator "${op}".`);
      continue;
    }
    validatedRules.push({
      id: String(r.id ?? `RULE-${i + 1}`),
      profileId: String(obj.profileId ?? 'IMPORTED'),
      scopeLevel: (r.scopeLevel as JurisdictionLevel) || 'country',
      jurisdictionId: String(r.jurisdictionId ?? 'scope-imported'),
      zoneCode: typeof r.zoneCode === 'string' ? r.zoneCode : null,
      overlayCode: typeof r.overlayCode === 'string' ? r.overlayCode : null,
      useCode: typeof r.useCode === 'string' ? r.useCode : typeof r.use === 'string' ? r.use : null,
      roadClassCode: typeof r.roadClassCode === 'string' ? r.roadClassCode : null,
      accessMode: typeof r.accessMode === 'string' ? (r.accessMode as AccessMode) : null,
      parameter: String(r.parameter ?? 'unknownParameter'),
      operator: op as RuleComparator,
      value: typeof r.value === 'number' || typeof r.value === 'string' ? r.value : null,
      rangeMax: typeof r.rangeMax === 'number' ? r.rangeMax : null,
      unit: (r.unit as CanonicalUnit) || 'm',
      outcome: (r.outcome as RuleOutcome) || 'unknown',
      severity: (r.severity as RuleSeverity) || 'assumption',
      authority: typeof r.authority === 'string' ? r.authority : null,
      instrumentTitle: typeof r.instrumentTitle === 'string' ? r.instrumentTitle : typeof r.source === 'string' ? r.source : null,
      clause: typeof r.clause === 'string' ? r.clause : null,
      page: typeof r.page === 'string' ? r.page : null,
      sourceUrl: typeof r.sourceUrl === 'string' ? r.sourceUrl : null,
      effectiveFrom: typeof r.effectiveFrom === 'string' ? r.effectiveFrom : null,
      effectiveTo: typeof r.effectiveTo === 'string' ? r.effectiveTo : null,
      version: Number(r.version ?? 1),
      // Never auto-activate imported rules without explicit review
      reviewState: 'draft',
      evidenceNote: typeof r.evidenceNote === 'string' ? r.evidenceNote : 'Imported as draft — review required.',
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors, incomingProfile: null, action: 'noop', diffs: [] };
  }

  const base = buildUgandaDraftProfile();
  const incomingProfile: PlanningProfileVersion = {
    ...base,
    profileId: String(obj.profileId).trim(),
    version: Math.max(1, Number(obj.version ?? 1)),
    label: String(obj.label).trim(),
    countryCode: typeof obj.countryCode === 'string' ? obj.countryCode : null,
    fixture: Boolean(obj.fixture),
    status: 'draft', // Imported profiles always enter as draft
    allowActivation: false,
    authority: typeof obj.authority === 'string' ? obj.authority : null,
    areaOfApplication: typeof obj.areaOfApplication === 'string' ? obj.areaOfApplication : null,
    effectiveFrom: typeof obj.effectiveFrom === 'string' ? obj.effectiveFrom : null,
    effectiveTo: typeof obj.effectiveTo === 'string' ? obj.effectiveTo : null,
    displayUnit: obj.displayUnit === 'ft' ? 'ft' : 'm',
    rules: validatedRules,
    updatedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    updatedBy: 'import',
  };

  const existing = store.profiles.find((p) => p.profileId === incomingProfile.profileId);
  if (!existing) {
    return { valid: true, errors: [], incomingProfile, action: 'create', diffs: [] };
  }
  const diffs = diffPlanningProfiles(existing, incomingProfile);
  return {
    valid: true,
    errors: [],
    incomingProfile,
    action: diffs.length === 0 ? 'noop' : 'update',
    diffs,
  };
}

export function applyPlanningImport(
  store: PlanningSettingsStore,
  rawJson: string,
  actor: string,
  role: string
): { store: PlanningSettingsStore; ok: boolean; action: 'create' | 'update' | 'noop'; errors: string[] } {
  const perm = canManagePlanningProfile(role, 'edit');
  if (!perm.allowed) {
    return { store, ok: false, action: 'noop', errors: [perm.reason] };
  }
  const preview = previewPlanningImport(store, rawJson);
  if (!preview.valid || !preview.incomingProfile) {
    return { store, ok: false, action: 'noop', errors: preview.errors };
  }
  if (preview.action === 'noop') {
    return { store, ok: true, action: 'noop', errors: [] };
  }

  const existingIdx = store.profiles.findIndex(
    (p) => p.profileId === preview.incomingProfile!.profileId
  );
  const nextProfiles = [...store.profiles];
  const nextHistory = [...store.revisionHistory];
  if (existingIdx >= 0) {
    nextHistory.unshift(store.profiles[existingIdx]);
    nextProfiles[existingIdx] = {
      ...preview.incomingProfile,
      version: Math.max(store.profiles[existingIdx].version + 1, preview.incomingProfile.version),
    };
  } else {
    nextProfiles.push(preview.incomingProfile);
  }

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  return {
    ok: true,
    action: preview.action,
    errors: [],
    store: {
      ...store,
      profiles: nextProfiles,
      revisionHistory: nextHistory.slice(0, 50),
      auditLog: [
        {
          id: `plaud-${Date.now().toString(36)}`,
          timestampUtc: now,
          actor,
          role,
          action: `profile.import_${preview.action}`,
          profileId: preview.incomingProfile.profileId,
          version: preview.incomingProfile.version,
          summary: `Imported profile ${preview.incomingProfile.profileId} (${preview.action}, ${preview.incomingProfile.rules.length} rules as draft).`,
        },
        ...store.auditLog,
      ].slice(0, 200),
    },
  };
}

/**
 * Additive versioned storage migration + safe rollback (P01).
 */
export function migratePlanningStore(raw: unknown): {
  store: PlanningSettingsStore;
  migrated: boolean;
  previousRaw: string | null;
} {
  if (!raw || typeof raw !== 'object') {
    return { store: createInitialPlanningSettingsStore(false), migrated: false, previousRaw: null };
  }
  const obj = raw as Partial<PlanningSettingsStore>;
  const prevRaw = JSON.stringify(raw);
  if (obj.schemaVersion === PLANNING_SCHEMA_VERSION && Array.isArray(obj.profiles) && obj.profiles.length > 0) {
    return { store: obj as PlanningSettingsStore, migrated: false, previousRaw: null };
  }
  const base = createInitialPlanningSettingsStore(false);
  const mergedProfiles = Array.isArray(obj.profiles) && obj.profiles.length > 0 ? obj.profiles : base.profiles;
  return {
    migrated: true,
    previousRaw: prevRaw,
    store: {
      ...base,
      ...obj,
      schemaVersion: PLANNING_SCHEMA_VERSION,
      profiles: mergedProfiles,
      previousSnapshotForRollback: prevRaw,
    },
  };
}

export function loadPlanningSettingsStore(): PlanningSettingsStore {
  if (typeof window === 'undefined') return createInitialPlanningSettingsStore(false);
  try {
    const raw = window.localStorage.getItem(PLANNING_STORE_KEY);
    if (!raw) return createInitialPlanningSettingsStore(false);
    const parsed = JSON.parse(raw);
    return migratePlanningStore(parsed).store;
  } catch {
    return createInitialPlanningSettingsStore(false);
  }
}

export function savePlanningSettingsStore(store: PlanningSettingsStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLANNING_STORE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota error
  }
}
