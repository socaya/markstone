import type { SaasTierId, WorkspaceExperience } from '../types/parcel';

export type SupportedCurrency = 'USD' | 'UGX' | 'KES' | 'EUR';
export type PriceVersionStatus = 'draft' | 'approved' | 'scheduled' | 'active' | 'retired';
export type TaxDisplayMode = 'exclusive' | 'inclusive';

export const CURRENCY_META: Record<
  SupportedCurrency,
  { code: SupportedCurrency; symbol: string; minorUnitExponent: number; label: string }
> = {
  USD: { code: 'USD', symbol: '$', minorUnitExponent: 2, label: 'US Dollar (USD)' },
  UGX: { code: 'UGX', symbol: 'UGX ', minorUnitExponent: 0, label: 'Ugandan Shilling (UGX)' },
  KES: { code: 'KES', symbol: 'KES ', minorUnitExponent: 2, label: 'Kenyan Shilling (KES)' },
  EUR: { code: 'EUR', symbol: '€', minorUnitExponent: 2, label: 'Euro (EUR)' },
};

export interface CommercialPackageDefinition {
  code: 'personal' | 'solo' | 'practice' | 'enterprise';
  name: string;
  workspaceExperience: WorkspaceExperience;
  tier: SaasTierId;
  audienceLabel?: string;
  tagline: string;
  seatLimit: number;
  parcelLimitLabel: string;
  apiMonthlyQuota: number;
  apiQuotaLabel: string;
  entitledModules: string[];
  highlights: string[];
  featured?: boolean;
  active: boolean;
  updatedAtUtc?: string;
}

export interface PlanLaunchSelection {
  packageCode: CommercialPackageDefinition['code'];
  workspaceExperience: WorkspaceExperience;
  billingCycle: 'monthly' | 'annual';
  currency: SupportedCurrency;
  workspaceName?: string;
}

export interface PriceVersionRecord {
  id: string;
  packageCode: CommercialPackageDefinition['code'];
  versionNumber: number;
  currency: SupportedCurrency;
  minorUnitExponent: number;
  /** Exact integer minor units for 1 month (e.g. $10.00 => 1000 in USD, UGX 35000 => 35000 in UGX) */
  monthlyMinorUnits: number;
  /** Exact integer minor units for 1 FULL YEAR (e.g. $96.00/yr => 9600 — NEVER multiplied by 12 again!) */
  annualTotalMinorUnits: number;
  status: PriceVersionStatus;
  effectiveFromUtc: string;
  effectiveToUtc: string | null;
  taxDisplayMode: TaxDisplayMode;
  approvedBy: string | null;
  approvedAtUtc: string | null;
  notes: string;
  createdAtUtc: string;
}

export interface ComputedPriceSummary {
  currency: SupportedCurrency;
  minorUnitExponent: number;
  monthlyMinorUnits: number;
  annualTotalMinorUnits: number;
  annualMonthlyEquivalentMinorUnits: number;
  annualSavingsMinorUnits: number;
  annualDiscountPct: number;
  monthlyFormatted: string;
  annualTotalFormatted: string;
  annualMonthlyEquivalentFormatted: string;
  annualSavingsFormatted: string;
}

export interface AddonDefinition {
  code: string;
  name: string;
  currency: SupportedCurrency;
  monthlyMinorUnits: number;
  unitLabel: string;
  active: boolean;
}

export interface DiscountPromoRecord {
  code: string;
  label: string;
  percentOff: number;
  appliesTo: 'monthly' | 'annual' | 'both';
  active: boolean;
  expiresAtUtc: string;
}

export interface SubscriberEntitlementSnapshot {
  workspaceId: string;
  packageCode: CommercialPackageDefinition['code'];
  priceVersionId: string;
  billingCycle: 'monthly' | 'annual';
  currency: SupportedCurrency;
  lockedAmountMinorUnits: number;
  status: 'trialing' | 'active' | 'past_due' | 'grace' | 'cancelled';
  trialEndsAtUtc: string | null;
  currentPeriodEndUtc: string;
  grandfathered: boolean;
  lastEventId: string | null;
}

export interface BillingWebhookEventInput {
  eventId: string;
  workspaceId: string;
  provider: 'sandbox';
  eventType:
    | 'subscription.created'
    | 'subscription.renewed'
    | 'subscription.payment_failed'
    | 'subscription.cancelled'
    | 'subscription.plan_changed';
  packageCode?: CommercialPackageDefinition['code'];
  priceVersionId?: string;
  billingCycle?: 'monthly' | 'annual';
  occurredAtUtc?: string;
}

const STORAGE_KEY_PACKAGES = 'markstone_authoritative_packages_v1';
const STORAGE_KEY_PRICES = 'markstone_authoritative_price_versions_v1';
const STORAGE_KEY_EVENTS = 'markstone_sandbox_billing_events_v1';
export const COMMERCIAL_CATALOGUE_EVENT = 'markstone:commercial-catalogue-updated';

function emitCommercialCatalogueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COMMERCIAL_CATALOGUE_EVENT));
  }
}

/**
 * Single Authoritative Commercial Catalogue (resolves the USD 0/49/149/399 vs 29/99/299 drift).
 * Public website, Checkout, Workspace Billing, Operator Console, and Invoice Preview all read from here.
 */
export const AUTHORITATIVE_PACKAGES: readonly CommercialPackageDefinition[] = [
  {
    code: 'personal',
    name: 'Personal',
    workspaceExperience: 'personal',
    tier: 'personal',
    audienceLabel: 'For landowners & individual field mappers',
    tagline: 'Private offline-first land mapping, measurements, and local parcel archive',
    seatLimit: 1,
    parcelLimitLabel: 'Unlimited local parcels',
    apiMonthlyQuota: 0,
    apiQuotaLabel: 'Local device & optional sync',
    entitledModules: ['dashboard', 'plots-gis', 'field-capture', 'points-beacons', 'properties-tenure', 'documents-vault', 'workspace-settings'],
    highlights: [
      'Private local land capture without mandatory login, clients, or projects',
      'WGS84 geodesic area, perimeter, bearings, and satellite remote plotting',
      'Offline-first storage with independent local survey drafts & exports',
      'Personal deed summary printouts & GeoJSON / CSV exports',
    ],
    featured: false,
    active: true,
  },
  {
    code: 'solo',
    name: 'Solo Surveyor',
    workspaceExperience: 'professional',
    tier: 'professional',
    audienceLabel: 'For independent licensed surveyors',
    tagline: 'Independent licensed surveyors delivering client projects, COGO & CAD plans',
    seatLimit: 3,
    parcelLimitLabel: 'Up to 250 active parcels',
    apiMonthlyQuota: 2500,
    apiQuotaLabel: '2,500 API calls / mo',
    entitledModules: [
      'dashboard',
      'plots-gis',
      'field-capture',
      'points-beacons',
      'cogo-tools',
      'map-layers',
      'subdivision-roads',
      'properties-tenure',
      'documents-vault',
      'quality-approvals',
      'shapefile-studio',
      'print-reports',
      'workspace-settings',
      'sync-audit',
      'billing-settings',
    ],
    highlights: [
      'COGO geodesy suite, Bowditch traverse & Arc 1960 ↔ UTM ↔ WGS84 transforms',
      'ESRI Shapefile (.zip), AutoCAD DXF & printable deed plan sheets',
      'Independent project surveys, QA approvals & revision history',
      'Cloud PostgreSQL sync with conflict resolution',
    ],
    featured: false,
    active: true,
  },
  {
    code: 'practice',
    name: 'Survey Practice',
    workspaceExperience: 'professional',
    tier: 'business',
    audienceLabel: 'For multi-crew surveying & planning firms',
    tagline: 'Multi-team surveying firms managing clients, projects, QA reviews & deliverables',
    seatLimit: 12,
    parcelLimitLabel: 'Unlimited parcels & projects',
    apiMonthlyQuota: 25000,
    apiQuotaLabel: '25,000 API calls / mo',
    entitledModules: [
      'dashboard',
      'plots-gis',
      'field-capture',
      'points-beacons',
      'cogo-tools',
      'map-layers',
      'subdivision-roads',
      'properties-tenure',
      'documents-vault',
      'quality-approvals',
      'projects-clients',
      'job-cards',
      'pricing-invoicing',
      'shapefile-studio',
      'rest-api-webhooks',
      'print-reports',
      'team-staff',
      'workspace-settings',
      'sync-audit',
      'billing-settings',
    ],
    highlights: [
      'Full Client → Project → Survey → QA Review → Client Portal delivery',
      'Role-based fieldworker assignment, team licensing & client invoicing',
      'Universal road-access subdivision planner & batch deed-plan booklets',
      'Scoped Developer API keys, signed boundary packages & HMAC webhooks',
    ],
    featured: true,
    active: true,
  },
  {
    code: 'enterprise',
    name: 'Enterprise Geomatics',
    workspaceExperience: 'professional',
    tier: 'enterprise',
    audienceLabel: 'For cadastral agencies & large developers',
    tagline: 'Cadastral agencies, developers & infrastructure operators at regional scale',
    seatLimit: 50,
    parcelLimitLabel: 'Unlimited multi-workspace estates',
    apiMonthlyQuota: 250000,
    apiQuotaLabel: '250,000 API calls / mo',
    entitledModules: [
      'dashboard',
      'plots-gis',
      'field-capture',
      'points-beacons',
      'cogo-tools',
      'map-layers',
      'subdivision-roads',
      'properties-tenure',
      'documents-vault',
      'quality-approvals',
      'projects-clients',
      'job-cards',
      'pricing-invoicing',
      'shapefile-studio',
      'rest-api-webhooks',
      'print-reports',
      'team-staff',
      'workspace-settings',
      'sync-audit',
      'billing-settings',
    ],
    highlights: [
      'Dedicated multi-workspace isolation, audit ledger & custom seal templates',
      'High-volume Boundary Package REST API, sandbox & webhook delivery retries',
      'Versioned commercial terms & multi-currency invoicing support',
      'Priority onboarding & operator governance controls',
    ],
    featured: false,
    active: true,
  },
] as const;

export const DEFAULT_PRICE_VERSIONS: PriceVersionRecord[] = [
  // USD authoritative v1 active prices (annualTotalMinorUnits is exact annual total — never x12 again)
  {
    id: 'pv-personal-usd-v1',
    packageCode: 'personal',
    versionNumber: 1,
    currency: 'USD',
    minorUnitExponent: 2,
    monthlyMinorUnits: 0,
    annualTotalMinorUnits: 0,
    status: 'active',
    effectiveFromUtc: '2026-01-01T00:00:00Z',
    effectiveToUtc: null,
    taxDisplayMode: 'exclusive',
    approvedBy: 'Platform Operator',
    approvedAtUtc: '2026-01-01T00:00:00Z',
    notes: 'Free local-first Personal tier.',
    createdAtUtc: '2026-01-01T00:00:00Z',
  },
  {
    id: 'pv-solo-usd-v1',
    packageCode: 'solo',
    versionNumber: 1,
    currency: 'USD',
    minorUnitExponent: 2,
    monthlyMinorUnits: 2900, // $29.00/mo
    annualTotalMinorUnits: 28800, // $288.00/yr ($24.00/mo equiv, saves $60/yr)
    status: 'active',
    effectiveFromUtc: '2026-01-01T00:00:00Z',
    effectiveToUtc: null,
    taxDisplayMode: 'exclusive',
    approvedBy: 'Platform Operator',
    approvedAtUtc: '2026-01-01T00:00:00Z',
    notes: 'Authoritative Solo Surveyor v1 USD tariff.',
    createdAtUtc: '2026-01-01T00:00:00Z',
  },
  {
    id: 'pv-practice-usd-v1',
    packageCode: 'practice',
    versionNumber: 1,
    currency: 'USD',
    minorUnitExponent: 2,
    monthlyMinorUnits: 9900, // $99.00/mo
    annualTotalMinorUnits: 94800, // $948.00/yr ($79.00/mo equiv, saves $240/yr)
    status: 'active',
    effectiveFromUtc: '2026-01-01T00:00:00Z',
    effectiveToUtc: null,
    taxDisplayMode: 'exclusive',
    approvedBy: 'Platform Operator',
    approvedAtUtc: '2026-01-01T00:00:00Z',
    notes: 'Authoritative Survey Practice v1 USD tariff.',
    createdAtUtc: '2026-01-01T00:00:00Z',
  },
  {
    id: 'pv-enterprise-usd-v1',
    packageCode: 'enterprise',
    versionNumber: 1,
    currency: 'USD',
    minorUnitExponent: 2,
    monthlyMinorUnits: 29900, // $299.00/mo
    annualTotalMinorUnits: 298800, // $2,988.00/yr ($249.00/mo equiv, saves $600/yr)
    status: 'active',
    effectiveFromUtc: '2026-01-01T00:00:00Z',
    effectiveToUtc: null,
    taxDisplayMode: 'exclusive',
    approvedBy: 'Platform Operator',
    approvedAtUtc: '2026-01-01T00:00:00Z',
    notes: 'Authoritative Enterprise Geomatics v1 USD tariff.',
    createdAtUtc: '2026-01-01T00:00:00Z',
  },
  // UGX zero-decimal currency tariffs (exponent = 0)
  {
    id: 'pv-solo-ugx-v1',
    packageCode: 'solo',
    versionNumber: 1,
    currency: 'UGX',
    minorUnitExponent: 0,
    monthlyMinorUnits: 105000,
    annualTotalMinorUnits: 1044000, // UGX 87,000/mo equiv
    status: 'active',
    effectiveFromUtc: '2026-01-01T00:00:00Z',
    effectiveToUtc: null,
    taxDisplayMode: 'exclusive',
    approvedBy: 'Platform Operator',
    approvedAtUtc: '2026-01-01T00:00:00Z',
    notes: 'Authoritative Solo Surveyor v1 UGX tariff (0 decimals).',
    createdAtUtc: '2026-01-01T00:00:00Z',
  },
  {
    id: 'pv-practice-ugx-v1',
    packageCode: 'practice',
    versionNumber: 1,
    currency: 'UGX',
    minorUnitExponent: 0,
    monthlyMinorUnits: 360000,
    annualTotalMinorUnits: 3456000, // UGX 288,000/mo equiv
    status: 'active',
    effectiveFromUtc: '2026-01-01T00:00:00Z',
    effectiveToUtc: null,
    taxDisplayMode: 'exclusive',
    approvedBy: 'Platform Operator',
    approvedAtUtc: '2026-01-01T00:00:00Z',
    notes: 'Authoritative Survey Practice v1 UGX tariff (0 decimals).',
    createdAtUtc: '2026-01-01T00:00:00Z',
  },
];

export const DEFAULT_ADDONS: AddonDefinition[] = [
  {
    code: 'addon-extra-seat',
    name: 'Additional Licensed Surveyor Seat',
    currency: 'USD',
    monthlyMinorUnits: 1500,
    unitLabel: 'seat / month',
    active: true,
  },
  {
    code: 'addon-api-burst-100k',
    name: 'API Quota Pack (+100,000 calls/mo)',
    currency: 'USD',
    monthlyMinorUnits: 4500,
    unitLabel: 'pack / month',
    active: true,
  },
];

export const DEFAULT_PROMOS: DiscountPromoRecord[] = [
  {
    code: 'SANDBOX20',
    label: '20% Sandbox Launch Trial',
    percentOff: 20,
    appliesTo: 'both',
    active: true,
    expiresAtUtc: '2027-12-31T23:59:59Z',
  },
];

export function formatMinorUnits(minorUnits: number, currency: SupportedCurrency): string {
  const meta = CURRENCY_META[currency];
  const divisor = Math.pow(10, meta.minorUnitExponent);
  const major = minorUnits / divisor;
  if (meta.minorUnitExponent === 0) {
    return `${meta.symbol}${Math.round(major).toLocaleString('en-US')}`;
  }
  const hasFraction = minorUnits % divisor !== 0;
  return `${meta.symbol}${major.toLocaleString('en-US', {
    minimumFractionDigits: hasFraction ? meta.minorUnitExponent : 0,
    maximumFractionDigits: meta.minorUnitExponent,
  })}`;
}

export function computePriceSummary(version: PriceVersionRecord): ComputedPriceSummary {
  const monthly = version.monthlyMinorUnits;
  const annualTotal = version.annualTotalMinorUnits;
  const annualMonthlyEquiv = Math.round(annualTotal / 12);
  const baselineAnnual = monthly * 12;
  const annualSavings = Math.max(0, baselineAnnual - annualTotal);
  const annualDiscountPct =
    baselineAnnual > 0 ? Math.round((annualSavings / baselineAnnual) * 100) : 0;

  return {
    currency: version.currency,
    minorUnitExponent: version.minorUnitExponent,
    monthlyMinorUnits: monthly,
    annualTotalMinorUnits: annualTotal,
    annualMonthlyEquivalentMinorUnits: annualMonthlyEquiv,
    annualSavingsMinorUnits: annualSavings,
    annualDiscountPct,
    monthlyFormatted: formatMinorUnits(monthly, version.currency),
    annualTotalFormatted: formatMinorUnits(annualTotal, version.currency),
    annualMonthlyEquivalentFormatted: formatMinorUnits(annualMonthlyEquiv, version.currency),
    annualSavingsFormatted: formatMinorUnits(annualSavings, version.currency),
  };
}

export function getActivePriceVersion(
  versions: PriceVersionRecord[],
  packageCode: CommercialPackageDefinition['code'],
  currency: SupportedCurrency = 'USD',
  asOfUtc = new Date().toISOString()
): PriceVersionRecord | null {
  const matching = versions.filter(
    (v) =>
      v.packageCode === packageCode &&
      v.currency === currency &&
      (v.status === 'active' || (v.status === 'scheduled' && v.effectiveFromUtc <= asOfUtc)) &&
      (!v.effectiveToUtc || v.effectiveToUtc > asOfUtc)
  );
  if (matching.length === 0) return null;
  return matching.sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null;
}

function windowsOverlap(
  aStart: string,
  aEnd: string | null,
  bStart: string,
  bEnd: string | null
): boolean {
  const aMax = aEnd ?? '9999-12-31T23:59:59Z';
  const bMax = bEnd ?? '9999-12-31T23:59:59Z';
  return aStart < bMax && bStart < aMax;
}

export function validatePriceVersionDraft(
  candidate: {
    packageCode: CommercialPackageDefinition['code'];
    currency: SupportedCurrency;
    monthlyMinorUnits: number;
    annualTotalMinorUnits: number;
    effectiveFromUtc: string;
    effectiveToUtc?: string | null;
    status: PriceVersionStatus;
  },
  existingVersions: PriceVersionRecord[],
  ignoreVersionId?: string
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!Number.isInteger(candidate.monthlyMinorUnits) || candidate.monthlyMinorUnits < 0) {
    errors.push('Monthly price must be a non-negative integer in currency minor units.');
  }
  if (!Number.isInteger(candidate.annualTotalMinorUnits) || candidate.annualTotalMinorUnits < 0) {
    errors.push('Annual total price must be a non-negative integer in currency minor units.');
  }
  if (
    candidate.monthlyMinorUnits > 0 &&
    candidate.annualTotalMinorUnits > candidate.monthlyMinorUnits * 12
  ) {
    errors.push('Annual total cannot exceed 12× the monthly rate.');
  }
  if (!candidate.effectiveFromUtc || Number.isNaN(Date.parse(candidate.effectiveFromUtc))) {
    errors.push('Effective start timestamp must be a valid ISO-8601 date.');
  }
  if (
    candidate.effectiveToUtc &&
    (Number.isNaN(Date.parse(candidate.effectiveToUtc)) ||
      candidate.effectiveToUtc <= candidate.effectiveFromUtc)
  ) {
    errors.push('Effective end timestamp must be after the effective start timestamp.');
  }

  // Enforce non-overlapping active/scheduled windows for same package + currency
  if (candidate.status === 'active' || candidate.status === 'scheduled') {
    const conflicts = existingVersions.filter(
      (v) =>
        v.id !== ignoreVersionId &&
        v.packageCode === candidate.packageCode &&
        v.currency === candidate.currency &&
        (v.status === 'active' || v.status === 'scheduled') &&
        windowsOverlap(
          candidate.effectiveFromUtc,
          candidate.effectiveToUtc ?? null,
          v.effectiveFromUtc,
          v.effectiveToUtc
        )
    );
    if (conflicts.length > 0) {
      errors.push(
        `Effective window overlaps with existing ${conflicts[0].status} version v${conflicts[0].versionNumber} (${conflicts[0].id}). Retire or adjust window first.`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

const ALLOWED_PRICE_TRANSITIONS: Record<PriceVersionStatus, PriceVersionStatus[]> = {
  draft: ['approved', 'retired'],
  approved: ['scheduled', 'active', 'retired'],
  scheduled: ['active', 'retired'],
  active: ['retired'],
  retired: [],
};

export function transitionPriceVersion(params: {
  versions: PriceVersionRecord[];
  versionId: string;
  nextStatus: PriceVersionStatus;
  actorName: string;
}): { ok: true; versions: PriceVersionRecord[]; updated: PriceVersionRecord } | { ok: false; error: string } {
  const target = params.versions.find((v) => v.id === params.versionId);
  if (!target) return { ok: false, error: 'Price version not found.' };
  const allowed = ALLOWED_PRICE_TRANSITIONS[target.status] ?? [];
  if (!allowed.includes(params.nextStatus)) {
    return {
      ok: false,
      error: `Invalid lifecycle transition from "${target.status}" to "${params.nextStatus}". Active/retired prices cannot be mutated directly; create a new version instead.`,
    };
  }

  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  // When activating a version, automatically close out any previous active version of same (package, currency)
  const working =
    params.nextStatus === 'active'
      ? params.versions.map((v) =>
          v.id !== target.id &&
          v.packageCode === target.packageCode &&
          v.currency === target.currency &&
          v.status === 'active'
            ? { ...v, status: 'retired' as const, effectiveToUtc: nowIso }
            : v
        )
      : params.versions;

  const check = validatePriceVersionDraft(
    {
      ...target,
      status: params.nextStatus,
    },
    working,
    target.id
  );
  if (!check.valid) {
    return { ok: false, error: check.errors.join(' ') };
  }

  const updated: PriceVersionRecord = {
    ...target,
    status: params.nextStatus,
    approvedBy:
      params.nextStatus === 'approved' || params.nextStatus === 'active'
        ? target.approvedBy || params.actorName
        : target.approvedBy,
    approvedAtUtc:
      params.nextStatus === 'approved' || params.nextStatus === 'active'
        ? target.approvedAtUtc || nowIso
        : target.approvedAtUtc,
    effectiveToUtc: params.nextStatus === 'retired' ? (target.effectiveToUtc ?? nowIso) : target.effectiveToUtc,
  };

  return {
    ok: true,
    updated,
    versions: working.map((v) => (v.id === target.id ? updated : v)),
  };
}

export function createDraftPriceVersion(params: {
  versions: PriceVersionRecord[];
  packageCode: CommercialPackageDefinition['code'];
  currency: SupportedCurrency;
  monthlyMinorUnits: number;
  annualTotalMinorUnits: number;
  effectiveFromUtc: string;
  effectiveToUtc?: string | null;
  taxDisplayMode?: TaxDisplayMode;
  notes?: string;
}): { ok: true; version: PriceVersionRecord; versions: PriceVersionRecord[] } | { ok: false; error: string } {
  const meta = CURRENCY_META[params.currency];
  const check = validatePriceVersionDraft(
    {
      packageCode: params.packageCode,
      currency: params.currency,
      monthlyMinorUnits: params.monthlyMinorUnits,
      annualTotalMinorUnits: params.annualTotalMinorUnits,
      effectiveFromUtc: params.effectiveFromUtc,
      effectiveToUtc: params.effectiveToUtc ?? null,
      status: 'draft',
    },
    params.versions
  );
  if (!check.valid) {
    return { ok: false, error: check.errors.join(' ') };
  }
  const sameSeries = params.versions.filter(
    (v) => v.packageCode === params.packageCode && v.currency === params.currency
  );
  const nextVersionNum = Math.max(0, ...sameSeries.map((v) => v.versionNumber)) + 1;
  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const created: PriceVersionRecord = {
    id: `pv-${params.packageCode}-${params.currency.toLowerCase()}-v${nextVersionNum}-${Date.now().toString(36)}`,
    packageCode: params.packageCode,
    versionNumber: nextVersionNum,
    currency: params.currency,
    minorUnitExponent: meta.minorUnitExponent,
    monthlyMinorUnits: params.monthlyMinorUnits,
    annualTotalMinorUnits: params.annualTotalMinorUnits,
    status: 'draft',
    effectiveFromUtc: params.effectiveFromUtc,
    effectiveToUtc: params.effectiveToUtc ?? null,
    taxDisplayMode: params.taxDisplayMode ?? 'exclusive',
    approvedBy: null,
    approvedAtUtc: null,
    notes: params.notes ?? '',
    createdAtUtc: nowIso,
  };
  return {
    ok: true,
    version: created,
    versions: [created, ...params.versions],
  };
}

export function loadAuthoritativePackages(): CommercialPackageDefinition[] {
  const defaults = AUTHORITATIVE_PACKAGES.map((p) => ({
    ...p,
    entitledModules: [...p.entitledModules],
    highlights: [...p.highlights],
  }));
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(STORAGE_KEY_PACKAGES);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as CommercialPackageDefinition[];
    if (!Array.isArray(parsed) || parsed.length === 0) return defaults;
    const byCode = new Map(parsed.map((p) => [p.code, p]));
    return defaults.map((def) => {
      const override = byCode.get(def.code);
      if (!override) return def;
      return {
        ...def,
        ...override,
        code: def.code,
        tier: def.tier,
        workspaceExperience: def.workspaceExperience,
        entitledModules: Array.isArray(override.entitledModules)
          ? override.entitledModules
          : def.entitledModules,
        highlights: Array.isArray(override.highlights) && override.highlights.length > 0
          ? override.highlights
          : def.highlights,
      };
    });
  } catch {
    return defaults;
  }
}

export function saveAuthoritativePackages(packages: CommercialPackageDefinition[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_PACKAGES, JSON.stringify(packages));
    }
  } catch {
    // ignore storage quota errors
  }
  emitCommercialCatalogueChanged();
}

export function updateCommercialPackage(
  packages: CommercialPackageDefinition[],
  code: CommercialPackageDefinition['code'],
  patch: Partial<
    Pick<
      CommercialPackageDefinition,
      | 'name'
      | 'audienceLabel'
      | 'tagline'
      | 'seatLimit'
      | 'parcelLimitLabel'
      | 'apiMonthlyQuota'
      | 'apiQuotaLabel'
      | 'highlights'
      | 'entitledModules'
      | 'featured'
      | 'active'
    >
  >
): { ok: true; updated: CommercialPackageDefinition; packages: CommercialPackageDefinition[] } | { ok: false; error: string } {
  const existing = packages.find((p) => p.code === code);
  if (!existing) return { ok: false, error: `Package "${code}" not found.` };
  const nextName = (patch.name ?? existing.name).trim();
  if (nextName.length < 2) {
    return { ok: false, error: 'Package name must be at least 2 characters.' };
  }
  const nextSeatLimit = Number(patch.seatLimit ?? existing.seatLimit);
  if (!Number.isInteger(nextSeatLimit) || nextSeatLimit < 1 || nextSeatLimit > 10000) {
    return { ok: false, error: 'Seat limit must be an integer between 1 and 10,000.' };
  }
  const nextQuota = Number(patch.apiMonthlyQuota ?? existing.apiMonthlyQuota);
  if (!Number.isInteger(nextQuota) || nextQuota < 0) {
    return { ok: false, error: 'API monthly quota must be a non-negative integer.' };
  }
  const nextHighlights = (patch.highlights ?? existing.highlights)
    .map((h) => h.trim())
    .filter(Boolean);
  if (nextHighlights.length === 0) {
    return { ok: false, error: 'At least one package capability highlight is required.' };
  }
  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const updated: CommercialPackageDefinition = {
    ...existing,
    ...patch,
    name: nextName,
    audienceLabel: (patch.audienceLabel ?? existing.audienceLabel ?? '').trim(),
    tagline: (patch.tagline ?? existing.tagline).trim(),
    seatLimit: nextSeatLimit,
    parcelLimitLabel: (patch.parcelLimitLabel ?? existing.parcelLimitLabel).trim() || existing.parcelLimitLabel,
    apiMonthlyQuota: nextQuota,
    apiQuotaLabel:
      (patch.apiQuotaLabel ?? existing.apiQuotaLabel).trim() ||
      (nextQuota === 0 ? 'Local device & optional sync' : `${nextQuota.toLocaleString()} API calls / mo`),
    highlights: nextHighlights,
    entitledModules: patch.entitledModules ?? existing.entitledModules,
    featured: patch.featured ?? existing.featured ?? false,
    active: patch.active ?? existing.active,
    updatedAtUtc: nowIso,
  };
  const nextList = packages.map((p) => {
    if (p.code === code) return updated;
    if (updated.featured && p.featured) return { ...p, featured: false };
    return p;
  });
  return { ok: true, updated, packages: nextList };
}

export function subscribeCommercialCatalogue(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY_PACKAGES || e.key === STORAGE_KEY_PRICES) {
      listener();
    }
  };
  window.addEventListener(COMMERCIAL_CATALOGUE_EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(COMMERCIAL_CATALOGUE_EVENT, listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function loadAuthoritativePriceVersions(): PriceVersionRecord[] {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_PRICE_VERSIONS;
    const raw = localStorage.getItem(STORAGE_KEY_PRICES);
    if (!raw) return DEFAULT_PRICE_VERSIONS;
    const parsed = JSON.parse(raw) as PriceVersionRecord[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_PRICE_VERSIONS;
  } catch {
    return DEFAULT_PRICE_VERSIONS;
  }
}

export function saveAuthoritativePriceVersions(versions: PriceVersionRecord[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_PRICES, JSON.stringify(versions));
    }
  } catch {
    // ignore storage quota errors
  }
  emitCommercialCatalogueChanged();
}

/**
 * Idempotent sandbox subscription billing event processor (Section 6).
 * Duplicate provider eventIds are rejected cleanly without mutating subscription state twice.
 */
export function processSandboxBillingEvent(params: {
  event: BillingWebhookEventInput;
  processedEventIds: Set<string>;
  current: SubscriberEntitlementSnapshot;
  priceVersions: PriceVersionRecord[];
}): {
  duplicate: boolean;
  next: SubscriberEntitlementSnapshot;
  summary: string;
} {
  if (params.processedEventIds.has(params.event.eventId)) {
    return {
      duplicate: true,
      next: params.current,
      summary: `Duplicate billing event ${params.event.eventId} ignored idempotently.`,
    };
  }
  params.processedEventIds.add(params.event.eventId);
  const ev = params.event;
  const next: SubscriberEntitlementSnapshot = {
    ...params.current,
    lastEventId: ev.eventId,
  };

  switch (ev.eventType) {
    case 'subscription.created':
    case 'subscription.renewed':
      next.status = 'active';
      next.currentPeriodEndUtc = new Date(
        Date.now() + (next.billingCycle === 'annual' ? 365 : 30) * 86400_000
      )
        .toISOString()
        .slice(0, 10);
      return {
        duplicate: false,
        next,
        summary: `Applied ${ev.eventType}; subscription active through ${next.currentPeriodEndUtc}.`,
      };
    case 'subscription.payment_failed':
      next.status = 'past_due';
      return {
        duplicate: false,
        next,
        summary: `Applied ${ev.eventType}; workspace moved to past_due grace state.`,
      };
    case 'subscription.cancelled':
      next.status = 'cancelled';
      return {
        duplicate: false,
        next,
        summary: `Applied ${ev.eventType}; subscription marked cancelled at period end.`,
      };
    case 'subscription.plan_changed': {
      const targetPkg = ev.packageCode ?? next.packageCode;
      const targetCycle = ev.billingCycle ?? next.billingCycle;
      const pv =
        (ev.priceVersionId
          ? params.priceVersions.find((v) => v.id === ev.priceVersionId)
          : getActivePriceVersion(params.priceVersions, targetPkg, next.currency)) ?? null;
      next.packageCode = targetPkg;
      next.billingCycle = targetCycle;
      if (pv) {
        next.priceVersionId = pv.id;
        next.lockedAmountMinorUnits =
          targetCycle === 'annual' ? pv.annualTotalMinorUnits : pv.monthlyMinorUnits;
        next.grandfathered = false;
      }
      next.status = 'active';
      return {
        duplicate: false,
        next,
        summary: `Changed plan to ${targetPkg} (${targetCycle}) on price version ${next.priceVersionId}.`,
      };
    }
    default:
      return { duplicate: false, next, summary: `Recorded billing event ${ev.eventId}.` };
  }
}

export function loadProcessedBillingEventIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EVENTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProcessedBillingEventIds(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_EVENTS, JSON.stringify(ids.slice(-200)));
  } catch {
    // ignore
  }
}
