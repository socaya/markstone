import { SYNTHETIC_PARCELS } from '../data/fixtures';
import type {
  InvoiceLineItem,
  InvoicePaymentRecord,
  PricingRateCard,
  SubscriptionPlanId,
  SubscriptionState,
  SurveyInvoice,
  SurveyJobCard,
  SurveyServiceType,
} from '../types/parcel';

const JOBS_KEY = 'markstone_saas_jobs_v2';
const RATES_KEY = 'markstone_saas_rates_v2';
const INVOICES_KEY = 'markstone_saas_invoices_v2';
const SUBSCRIPTION_KEY = 'markstone_saas_subscription_v2';

const P_ESTATE = SYNTHETIC_PARCELS[0]?.id ?? 'estate-456';
const P_EAST = SYNTHETIC_PARCELS[1]?.id ?? '10ac1111-2222-4333-8444-555555555550';
const P_V15 = SYNTHETIC_PARCELS[3]?.id ?? 'v15-benchmark';

export const SUBSCRIPTION_PLANS: Record<
  SubscriptionPlanId,
  {
    id: SubscriptionPlanId;
    name: string;
    tagline: string;
    monthlyUsd: number;
    annualUsd: number;
    seatLimit: number;
    parcelLimitLabel: string;
    apiQuotaLabel: string;
    highlights: string[];
  }
> = {
  solo: {
    id: 'solo',
    name: 'Solo Surveyor',
    tagline: 'Independent land surveyors and small plot boundary capture',
    monthlyUsd: 29,
    annualUsd: 24,
    seatLimit: 1,
    parcelLimitLabel: 'Up to 150 parcels',
    apiQuotaLabel: '1,000 API calls / mo',
    highlights: [
      'WGS84 geodesic plot & traverse calculator',
      'Satellite GIS overlay & KML/GeoJSON exports',
      'PDF/Print survey sheets & fencing estimator',
      'Offline-first local capture + PostgreSQL sync',
    ],
  },
  practice: {
    id: 'practice',
    name: 'Survey Practice',
    tagline: 'Active geomatics firms handling subdivisions, clients & CAD handoff',
    monthlyUsd: 99,
    annualUsd: 79,
    seatLimit: 12,
    parcelLimitLabel: 'Unlimited parcels & estates',
    apiQuotaLabel: '25,000 API calls / mo',
    highlights: [
      'Universal road-access subdivision planner',
      'ESRI Shapefile + AutoCAD DXF + Arc 1960 CRS',
      'Job cards, client-linked invoicing & partial receipts',
      'Signed Boundary Package REST API + persistent webhooks',
    ],
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise Geomatics & Estate API',
    tagline: 'Multi-team cadastral agencies, developers & infrastructure operators',
    monthlyUsd: 299,
    annualUsd: 249,
    seatLimit: 50,
    parcelLimitLabel: 'Unlimited multi-workspace estates',
    apiQuotaLabel: '250,000 API calls / mo',
    highlights: [
      'Dedicated PostgreSQL multi-tenant isolation & audit SLA',
      'Scoped Bearer API tokens & HMAC secret rotation',
      'Batch subdivision deed-plan booklets & custom seals',
      'Client portal sign-off & operator console controls',
    ],
  },
};

export const DEFAULT_RATE_CARD: PricingRateCard = {
  currency: 'USD',
  mobilizationBase: 250,
  plotBoundaryPerAcre: 180,
  largeLandPerHectare: 380,
  subdivisionPerLot: 85,
  roadNetworkDesignFee: 450,
  shapefileBoundaryPack: 175,
  taxRatePct: 18,
};

export const DEFAULT_JOBS: SurveyJobCard[] = [
  {
    id: 'job-001',
    workspaceId: 'ws-meridian',
    jobCode: 'MS-2026-104',
    title: 'Kampala North 4.56 ha Estate Subdivision & Road Reserve',
    clientId: 'cli-kampala-ridge',
    projectId: 'proj-wakiso-subdiv',
    clientName: 'Kampala Ridge Developers Ltd',
    clientContact: 'estates@kampalaridge.example',
    serviceType: 'subdivision-beaconing',
    parcelId: P_ESTATE,
    parcelAlias: SYNTHETIC_PARCELS[0]?.revision.alias ?? 'Large Estate',
    location: 'Wakiso / Kampala Metro Corridor (UTM 36N)',
    estimatedAreaM2: 45600,
    targetLotCount: 64,
    surveyorLead: 'Eng. E. Kato',
    equipmentKit: 'RTK Dual-Freq GNSS',
    scheduledDate: '2026-12-28',
    dueDate: '2027-01-05',
    status: 'in-progress',
    priority: 'priority',
    checklist: [
      { id: 'c1', label: 'Verify perimeter monuments via static RTK window', done: true },
      { id: 'c2', label: 'Design universal 9 m spine + 6 m feeder road layout', done: true },
      { id: 'c3', label: 'Export ESRI Shapefile & AutoCAD DXF for district review', done: false },
      { id: 'c4', label: 'Publish signed boundary package to client portal', done: false },
    ],
    notes: 'Requires 100% road frontage audit and zero landlocked lots.',
    createdAt: '2026-12-20T09:00:00Z',
  },
  {
    id: 'job-002',
    workspaceId: 'ws-meridian',
    jobCode: 'MS-2026-105',
    title: 'East Garden Plot Boundary Verification & Fencing Schedule',
    clientId: 'cli-equatorial-coop',
    projectId: 'proj-mukono-opening',
    clientName: 'Equatorial Growers Cooperative',
    clientContact: 'land@equatorialgrowers.example',
    serviceType: 'plot-boundary',
    parcelId: P_EAST,
    parcelAlias: SYNTHETIC_PARCELS[1]?.revision.alias ?? 'East Garden',
    location: 'Mukono / Seeta (UTM 36N)',
    estimatedAreaM2: 12308,
    targetLotCount: 1,
    surveyorLead: 'R. Mukasa',
    equipmentKit: 'Total Station + GNSS',
    scheduledDate: '2026-12-29',
    dueDate: '2027-01-03',
    status: 'qa-review',
    priority: 'standard',
    checklist: [
      { id: 'c1', label: 'Record 4 corner control beacons', done: true },
      { id: 'c2', label: 'Run Bowditch traverse closure verification', done: true },
      { id: 'c3', label: 'Issue signed deed plan sheet & invoice', done: false },
    ],
    notes: 'Client needs exact post counts for perimeter chain-link fencing.',
    createdAt: '2026-12-22T11:30:00Z',
  },
  {
    id: 'job-003',
    workspaceId: 'ws-kigezi',
    jobCode: 'KG-2026-011',
    title: 'Kabale Block 12 Customary Boundary Capture',
    clientId: 'cli-kigezi-assoc',
    projectId: 'proj-kigezi-cco',
    clientName: 'Kigezi Highland Farmers Association',
    clientContact: 'records@kigezifarmers.example',
    serviceType: 'plot-boundary',
    parcelId: P_V15,
    parcelAlias: SYNTHETIC_PARCELS[3]?.revision.alias ?? 'V15 Benchmark',
    location: 'Kabale District (UTM 36S)',
    estimatedAreaM2: 3716,
    targetLotCount: 1,
    surveyorLead: 'M. Turyahikayo',
    equipmentKit: 'Handheld GNSS + Tape',
    scheduledDate: '2026-12-27',
    dueDate: '2027-01-10',
    status: 'assigned',
    priority: 'standard',
    checklist: [
      { id: 'c1', label: 'Neighbour boundary walk & concrete markstone placement', done: true },
      { id: 'c2', label: 'Upload LC1 endorsement scan', done: false },
    ],
    notes: 'Customary CCO parcel capture.',
    createdAt: '2026-12-21T08:00:00Z',
  },
  {
    id: 'job-004',
    workspaceId: 'ws-nile',
    jobCode: 'NB-2026-042',
    title: 'Jinja Industrial Corridor GIS & CAD Handoff',
    clientId: 'cli-nile-authority',
    projectId: 'proj-nile-corridor',
    clientName: 'Nile Corridor Transport Unit',
    clientContact: 'gis@nilecorridor.example',
    serviceType: 'gis-cad-handoff',
    parcelId: P_ESTATE,
    parcelAlias: SYNTHETIC_PARCELS[0]?.revision.alias ?? 'Large Estate',
    location: 'Jinja Industrial Corridor (UTM 36N)',
    estimatedAreaM2: 45600,
    targetLotCount: 1,
    surveyorLead: 'Dr. J. Ochieng',
    equipmentKit: 'UAV Photogrammetry + GCP',
    scheduledDate: '2026-12-15',
    dueDate: '2026-12-30',
    status: 'completed',
    priority: 'urgent',
    checklist: [
      { id: 'c1', label: 'Generate Arc 1960 & WGS84 coordinate schedule', done: true },
      { id: 'c2', label: 'Deliver Shapefile ZIP & DXF drawing', done: true },
    ],
    notes: 'Completed ahead of infrastructure bid deadline.',
    createdAt: '2026-12-12T07:00:00Z',
  },
];

export const DEFAULT_INVOICES: SurveyInvoice[] = [
  {
    id: 'inv-001',
    workspaceId: 'ws-meridian',
    invoiceNumber: 'INV-2026-0041',
    jobId: 'job-001',
    jobCode: 'MS-2026-104',
    clientId: 'cli-kampala-ridge',
    clientName: 'Kampala Ridge Developers Ltd',
    clientEmail: 'estates@kampalaridge.example',
    currency: 'USD',
    issuedDate: '2026-12-26',
    dueDate: '2027-01-09',
    status: 'issued',
    items: [
      {
        id: 'li-1',
        description: 'Survey Crew Mobilization & RTK Control Setup',
        quantity: 1,
        unit: 'lump sum',
        unitPrice: 180,
        total: 180,
      },
      {
        id: 'li-2',
        description: 'Large Estate Boundary Survey (4.56 ha)',
        quantity: 4.56,
        unit: 'ha',
        unitPrice: 220,
        total: 1003.2,
      },
      {
        id: 'li-3',
        description: 'Residential Lot Subdivision & Beaconing (64 lots)',
        quantity: 64,
        unit: 'lots',
        unitPrice: 45,
        total: 2880,
      },
      {
        id: 'li-4',
        description: 'Universal Spine & Feeder Access Road Reserve Engineering',
        quantity: 1,
        unit: 'network',
        unitPrice: 320,
        total: 320,
      },
      {
        id: 'li-5',
        description: 'ESRI Shapefile + DXF + Signed Boundary API Deliverable Pack',
        quantity: 1,
        unit: 'pack',
        unitPrice: 125,
        total: 125,
      },
    ],
    payments: [
      {
        id: 'pay-001',
        date: '2026-12-27',
        amount: 2000,
        method: 'bank_transfer',
        reference: 'EFT-KRD-88412',
        notes: 'Mobilization & fieldwork 40% deposit received.',
      },
    ],
    subtotal: 4508.2,
    taxRatePct: 18,
    taxAmount: 811.48,
    grandTotal: 5319.68,
    amountPaid: 2000,
    paidAt: null,
    notes: 'Payment via EFT or mobile money. Balance due prior to final Shapefile release.',
  },
  {
    id: 'inv-002',
    workspaceId: 'ws-meridian',
    invoiceNumber: 'INV-2026-0042',
    jobId: 'job-002',
    jobCode: 'MS-2026-105',
    clientId: 'cli-equatorial-coop',
    clientName: 'Equatorial Growers Cooperative',
    clientEmail: 'land@equatorialgrowers.example',
    currency: 'USD',
    issuedDate: '2026-12-28',
    dueDate: '2027-01-11',
    status: 'paid',
    items: [
      {
        id: 'li-1',
        description: 'Survey Crew Mobilization & Control Setup',
        quantity: 1,
        unit: 'lump sum',
        unitPrice: 180,
        total: 180,
      },
      {
        id: 'li-2',
        description: 'Plot Boundary Survey & Deed Plan (3.04 acres)',
        quantity: 3.04,
        unit: 'acres',
        unitPrice: 140,
        total: 425.6,
      },
    ],
    payments: [
      {
        id: 'pay-002',
        date: '2026-12-29',
        amount: 714.61,
        method: 'mobile_money',
        reference: 'MM-EQG-90211',
        notes: 'Paid in full.',
      },
    ],
    subtotal: 605.6,
    taxRatePct: 18,
    taxAmount: 109.01,
    grandTotal: 714.61,
    amountPaid: 714.61,
    paidAt: '2026-12-29T08:15:00Z',
    notes: 'Settled in full. Deed plan released.',
  },
  {
    id: 'inv-003',
    workspaceId: 'ws-nile',
    invoiceNumber: 'INV-NB-2026-009',
    jobId: 'job-004',
    jobCode: 'NB-2026-042',
    clientId: 'cli-nile-authority',
    clientName: 'Nile Corridor Transport Unit',
    clientEmail: 'gis@nilecorridor.example',
    currency: 'USD',
    issuedDate: '2026-12-20',
    dueDate: '2027-01-05',
    status: 'paid',
    items: [
      {
        id: 'li-n1',
        description: 'Corridor UAV/RTK Survey & DXF/Shapefile Package',
        quantity: 1,
        unit: 'package',
        unitPrice: 7500,
        total: 7500,
      },
    ],
    payments: [
      {
        id: 'pay-003',
        date: '2026-12-24',
        amount: 8850,
        method: 'bank_transfer',
        reference: 'GOV-NILE-2026-77',
        notes: 'Treasury settlement complete.',
      },
    ],
    subtotal: 7500,
    taxRatePct: 18,
    taxAmount: 1350,
    grandTotal: 8850,
    amountPaid: 8850,
    paidAt: '2026-12-24T12:00:00Z',
    notes: 'Government tender deliverable complete.',
  },
];

export const DEFAULT_SUBSCRIPTION: SubscriptionState = {
  planId: 'practice',
  billingCycle: 'monthly',
  organizationName: 'Meridian Geomatics & Survey LLP',
  billingEmail: 'billing@meridian-geomatics.example',
  seatsUsed: 4,
  apiCallsThisMonth: 1842,
  shapefileExportsThisMonth: 37,
  nextRenewalDate: '2027-01-29',
  status: 'active',
  paymentMethodSummary: 'Visa Corporate •••• 4242',
  billingHistory: [
    {
      id: 'bh-1',
      date: '2026-12-29',
      description: 'Survey Practice Plan — Monthly Subscription (up to 12 seats)',
      amountUsd: 99,
      status: 'paid',
    },
    {
      id: 'bh-2',
      date: '2026-11-29',
      description: 'Survey Practice Plan — Monthly Subscription (up to 12 seats)',
      amountUsd: 99,
      status: 'paid',
    },
  ],
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function loadJobs(workspaceId?: string): SurveyJobCard[] {
  const all = safeRead<SurveyJobCard[]>(JOBS_KEY, DEFAULT_JOBS).map((j) => ({
    ...j,
    workspaceId: j.workspaceId ?? 'ws-meridian',
  }));
  return workspaceId ? all.filter((j) => j.workspaceId === workspaceId) : all;
}

export function saveJobs(jobs: SurveyJobCard[], workspaceId?: string): void {
  if (!workspaceId) {
    safeWrite(JOBS_KEY, jobs);
    return;
  }
  const existing = loadJobs();
  const others = existing.filter((j) => j.workspaceId !== workspaceId);
  const scoped = jobs.map((j) => ({ ...j, workspaceId }));
  safeWrite(JOBS_KEY, [...scoped, ...others]);
}

export function loadRateCard(workspaceId?: string): PricingRateCard {
  const key = workspaceId ? `${RATES_KEY}_${workspaceId}` : RATES_KEY;
  return safeRead<PricingRateCard>(key, DEFAULT_RATE_CARD);
}

export function saveRateCard(rates: PricingRateCard, workspaceId?: string): void {
  const key = workspaceId ? `${RATES_KEY}_${workspaceId}` : RATES_KEY;
  safeWrite(key, rates);
}

export function loadInvoices(workspaceId?: string): SurveyInvoice[] {
  const all = safeRead<SurveyInvoice[]>(INVOICES_KEY, DEFAULT_INVOICES).map((inv) => ({
    ...inv,
    workspaceId: inv.workspaceId ?? 'ws-meridian',
    payments: Array.isArray(inv.payments) ? inv.payments : [],
    amountPaid:
      typeof inv.amountPaid === 'number'
        ? inv.amountPaid
        : inv.status === 'paid'
          ? inv.grandTotal
          : 0,
  }));
  return workspaceId ? all.filter((i) => i.workspaceId === workspaceId) : all;
}

export function saveInvoices(invoices: SurveyInvoice[], workspaceId?: string): void {
  if (!workspaceId) {
    safeWrite(INVOICES_KEY, invoices);
    return;
  }
  const existing = loadInvoices();
  const others = existing.filter((i) => i.workspaceId !== workspaceId);
  const scoped = invoices.map((i) => ({ ...i, workspaceId }));
  safeWrite(INVOICES_KEY, [...scoped, ...others]);
}

export function loadSubscription(workspaceId?: string): SubscriptionState {
  const key = workspaceId ? `${SUBSCRIPTION_KEY}_${workspaceId}` : SUBSCRIPTION_KEY;
  return safeRead<SubscriptionState>(key, DEFAULT_SUBSCRIPTION);
}

export function saveSubscription(sub: SubscriptionState, workspaceId?: string): void {
  const key = workspaceId ? `${SUBSCRIPTION_KEY}_${workspaceId}` : SUBSCRIPTION_KEY;
  safeWrite(key, sub);
}

export function buildSurveyQuoteItems(params: {
  serviceType: SurveyServiceType;
  areaM2: number;
  lotCount: number;
  includeRoadNetwork: boolean;
  includeShapefileApiPack: boolean;
  rates: PricingRateCard;
}): { items: InvoiceLineItem[]; subtotal: number; taxAmount: number; grandTotal: number } {
  const { serviceType, areaM2, lotCount, includeRoadNetwork, includeShapefileApiPack, rates } =
    params;
  const items: InvoiceLineItem[] = [];

  items.push({
    id: `li-mob-${Date.now()}`,
    description: 'Survey Crew Mobilization, Control Check & Equipment Setup',
    quantity: 1,
    unit: 'lump sum',
    unitPrice: rates.mobilizationBase,
    total: Number(rates.mobilizationBase.toFixed(2)),
  });

  const acres = Math.max(0.1, areaM2 / 4046.8564224);
  const hectares = Math.max(0.05, areaM2 / 10000);

  if (serviceType === 'large-land-survey' || hectares >= 1.5) {
    const qty = Number(hectares.toFixed(2));
    items.push({
      id: `li-ha-${Date.now()}`,
      description: `Large Land Geodesic Boundary Survey (${qty} ha)`,
      quantity: qty,
      unit: 'ha',
      unitPrice: rates.largeLandPerHectare,
      total: Number((qty * rates.largeLandPerHectare).toFixed(2)),
    });
  } else {
    const qty = Number(acres.toFixed(2));
    items.push({
      id: `li-ac-${Date.now()}`,
      description: `Plot Boundary Survey & Deed Plan (${qty} acres)`,
      quantity: qty,
      unit: 'acres',
      unitPrice: rates.plotBoundaryPerAcre,
      total: Number((qty * rates.plotBoundaryPerAcre).toFixed(2)),
    });
  }

  if (serviceType === 'subdivision-beaconing' && lotCount > 1) {
    items.push({
      id: `li-lots-${Date.now()}`,
      description: `Parcel Subdivision Layout & Corner Beaconing (${lotCount} lots)`,
      quantity: lotCount,
      unit: 'lots',
      unitPrice: rates.subdivisionPerLot,
      total: Number((lotCount * rates.subdivisionPerLot).toFixed(2)),
    });
  }

  if (includeRoadNetwork) {
    items.push({
      id: `li-road-${Date.now()}`,
      description: 'Universal Spine & Feeder Access Road Reserve Engineering',
      quantity: 1,
      unit: 'network',
      unitPrice: rates.roadNetworkDesignFee,
      total: Number(rates.roadNetworkDesignFee.toFixed(2)),
    });
  }

  if (includeShapefileApiPack || serviceType === 'gis-cad-handoff') {
    items.push({
      id: `li-shp-${Date.now()}`,
      description: 'ESRI Shapefile + AutoCAD DXF + Signed Boundary Package Handoff',
      quantity: 1,
      unit: 'pack',
      unitPrice: rates.shapefileBoundaryPack,
      total: Number(rates.shapefileBoundaryPack.toFixed(2)),
    });
  }

  const subtotal = Number(items.reduce((sum, i) => sum + i.total, 0).toFixed(2));
  const taxAmount = Number(((subtotal * rates.taxRatePct) / 100).toFixed(2));
  const grandTotal = Number((subtotal + taxAmount).toFixed(2));
  return { items, subtotal, taxAmount, grandTotal };
}

export function applyInvoicePayment(
  invoice: SurveyInvoice,
  payment: Omit<InvoicePaymentRecord, 'id'>
): SurveyInvoice {
  const newPayment: InvoicePaymentRecord = {
    ...payment,
    id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
  };
  const nextPayments = [...(invoice.payments ?? []), newPayment];
  const amountPaid = Number(
    nextPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0).toFixed(2)
  );
  const fullyPaid = amountPaid >= invoice.grandTotal - 0.01;
  return {
    ...invoice,
    payments: nextPayments,
    amountPaid,
    status: fullyPaid ? 'paid' : invoice.status === 'draft' ? 'issued' : invoice.status,
    paidAt: fullyPaid ? new Date().toISOString() : invoice.paidAt,
  };
}

// Backward-compatible aliases
export const PLAN_CATALOG = Object.values(SUBSCRIPTION_PLANS);
export const loadSaasJobs = loadJobs;
export const saveSaasJobs = saveJobs;
export const loadSaasInvoices = loadInvoices;
export const saveSaasInvoices = saveInvoices;

export function calculateSurveyQuote(params: {
  serviceType: SurveyServiceType;
  areaM2: number;
  lotCount: number;
  includeRoadDesign?: boolean;
  includeRoadNetwork?: boolean;
  includeShapefilePack?: boolean;
  includeShapefileApiPack?: boolean;
  rates: PricingRateCard;
}) {
  return buildSurveyQuoteItems({
    serviceType: params.serviceType,
    areaM2: params.areaM2,
    lotCount: params.lotCount,
    includeRoadNetwork: Boolean(params.includeRoadNetwork ?? params.includeRoadDesign),
    includeShapefileApiPack: Boolean(params.includeShapefileApiPack ?? params.includeShapefilePack),
    rates: params.rates,
  });
}


