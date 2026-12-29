import { M2_PER_ACRE, M2_PER_HECTARE } from './surveyEngine';
import type {
  InvoiceLineItem,
  PricingRateCard,
  SubscriptionPlanId,
  SubscriptionState,
  SurveyInvoice,
  SurveyJobCard,
  SurveyServiceType,
} from '../types/parcel';

export const SAAS_JOBS_KEY = 'markstone_saas_jobs_v1';
export const SAAS_RATES_KEY = 'markstone_saas_rates_v1';
export const SAAS_INVOICES_KEY = 'markstone_saas_invoices_v1';
export const SAAS_SUB_KEY = 'markstone_saas_subscription_v1';

export interface PlanDefinition {
  id: SubscriptionPlanId;
  name: string;
  audience: string;
  monthlyUsd: number;
  annualUsd: number; // per month billed annually
  limits: {
    activeParcels: string;
    largeLandMaxHa: string;
    teamSeats: number;
    subdivisionPlanner: string;
    shapefileExportsPerMo: string;
    vitalArchitectApiCalls: string;
    satelliteGisRtk: string;
  };
}

export const PLAN_CATALOG: PlanDefinition[] = [
  {
    id: 'solo',
    name: 'Solo Surveyor',
    audience: 'For independent licensed surveyors',
    monthlyUsd: 39,
    annualUsd: 31,
    limits: {
      activeParcels: 'Up to 100 plots',
      largeLandMaxHa: 'Up to 25 ha / survey',
      teamSeats: 1,
      subdivisionPlanner: 'Perimeter & Auto Access Roads',
      shapefileExportsPerMo: '25 exports / mo',
      vitalArchitectApiCalls: '500 calls / mo',
      satelliteGisRtk: 'Satellite + NMEA-0183 GNSS',
    },
  },
  {
    id: 'practice',
    name: 'Practice Pro',
    audience: 'For surveying firms & estate developers',
    monthlyUsd: 119,
    annualUsd: 95,
    limits: {
      activeParcels: 'Unlimited plots',
      largeLandMaxHa: 'Up to 500 ha / survey',
      teamSeats: 8,
      subdivisionPlanner: 'Full Road Network + Batch Export',
      shapefileExportsPerMo: '500 exports / mo',
      vitalArchitectApiCalls: '10,000 calls / mo',
      satelliteGisRtk: 'Satellite + RTK NMEA + Setbacks',
    },
  },
  {
    id: 'enterprise',
    name: 'Enterprise Estates & API',
    audience: 'For regional agencies & VitalArchitect partners',
    monthlyUsd: 299,
    annualUsd: 239,
    limits: {
      activeParcels: 'Unlimited plots & archives',
      largeLandMaxHa: 'Unlimited hectares',
      teamSeats: 30,
      subdivisionPlanner: 'Multi-Estate Road Network + API',
      shapefileExportsPerMo: 'Unlimited Shapefile & GIS API',
      vitalArchitectApiCalls: '250,000 calls / mo + Webhooks',
      satelliteGisRtk: 'Dedicated RTK + VitalArchitect Sync',
    },
  },
];

export const DEFAULT_RATE_CARD: PricingRateCard = {
  currency: 'USD',
  mobilizationBase: 280,
  plotBoundaryPerAcre: 145,
  largeLandPerHectare: 220,
  subdivisionPerLot: 85,
  roadNetworkDesignFee: 420,
  shapefileVitalArchitectPack: 160,
  taxRatePct: 18,
};

export const INITIAL_JOBS: SurveyJobCard[] = [
  {
    id: 'job-001',
    jobCode: 'MS-2026-0104',
    title: 'Ntinda Ridge 4.56 ha Estate Subdivision & Road Layout',
    clientName: 'Kampala Ridge Estates Ltd',
    clientContact: 'projects@kampalaridge.example',
    serviceType: 'subdivision-beaconing',
    parcelId: '30ac1111-2222-4333-8444-555555555577',
    parcelAlias: 'Ntinda Ridge Estate (4.56 ha)',
    location: 'Kampala Metro Corridor (UTM 36N)',
    estimatedAreaM2: 45600,
    targetLotCount: 64,
    surveyorLead: 'R. K. Mukasa, Reg. Surveyor',
    equipmentKit: 'RTK Dual-Freq GNSS',
    scheduledDate: '2026-12-30',
    dueDate: '2027-01-08',
    status: 'in-progress',
    priority: 'priority',
    checklist: [
      { id: 'c1', label: 'Control beacon verification (UTM 36N)', done: true },
      { id: 'c2', label: 'Perimeter RTK boundary occupation', done: true },
      { id: 'c3', label: 'Universal access road network & frontage audit', done: false },
      { id: 'c4', label: 'Export Shapefile (.zip) & sync VitalArchitect', done: false },
    ],
    notes: 'Ensure 9 m main spine collector and 6 m internal feeder lanes serve 100% of subdivided plots.',
    createdAt: '2026-12-27T08:00:00Z',
  },
  {
    id: 'job-002',
    jobCode: 'MS-2026-0105',
    title: 'East Garden Plot Boundary Verification & VitalArchitect Sync',
    clientName: 'Studio Habitat Architects',
    clientContact: 'cad@studiohabitat.example',
    serviceType: 'vitalarchitect-handoff',
    parcelId: '11111111-2222-4333-8444-555555555555',
    parcelAlias: 'East Garden',
    location: 'Equatorial Synthetic Datum (UTM 36N)',
    estimatedAreaM2: 12309.07,
    targetLotCount: 1,
    surveyorLead: 'A. N. Ssempijja',
    equipmentKit: 'Total Station + GNSS',
    scheduledDate: '2026-12-31',
    dueDate: '2027-01-03',
    status: 'qa-review',
    priority: 'standard',
    checklist: [
      { id: 'c1', label: 'Verify 4 corner coordinates & interior angles', done: true },
      { id: 'c2', label: 'Compute 3 m architectural setback envelope', done: true },
      { id: 'c3', label: 'Push signed site package to VitalArchitect API', done: false },
    ],
    notes: 'Architect team requires local metric ENU coordinates and WGS84 GeoJSON via API.',
    createdAt: '2026-12-28T11:20:00Z',
  },
  {
    id: 'job-003',
    jobCode: 'MS-2026-0106',
    title: 'Two Fields Multi-Part Farm Survey & Wetland Exclusion',
    clientName: 'Greenbelt Agro Holdings',
    clientContact: 'ops@greenbeltagro.example',
    serviceType: 'large-land-survey',
    parcelId: '66666666-7777-4888-8999-000000000000',
    parcelAlias: 'Two Fields',
    location: 'Equatorial Synthetic Datum (UTM 36N)',
    estimatedAreaM2: 21540.88,
    targetLotCount: 2,
    surveyorLead: 'D. Ochieng',
    equipmentKit: 'RTK Dual-Freq GNSS',
    scheduledDate: '2027-01-04',
    dueDate: '2027-01-12',
    status: 'planned',
    priority: 'standard',
    checklist: [
      { id: 'c1', label: 'Capture Part 1 & Part 2 disjoint exteriors', done: false },
      { id: 'c2', label: 'Survey central exclusion hole (clockwise)', done: false },
      { id: 'c3', label: 'Deliver Shapefile & signed print certificate', done: false },
    ],
    notes: 'Client needs net arable area excluding the internal reserve hole.',
    createdAt: '2026-12-29T07:45:00Z',
  },
];

export const INITIAL_INVOICES: SurveyInvoice[] = [
  {
    id: 'inv-001',
    invoiceNumber: 'INV-2026-1042',
    jobId: 'job-001',
    jobCode: 'MS-2026-0104',
    clientName: 'Kampala Ridge Estates Ltd',
    clientEmail: 'accounts@kampalaridge.example',
    currency: 'USD',
    issuedDate: '2026-12-28',
    dueDate: '2027-01-11',
    status: 'issued',
    items: [
      {
        id: 'li-1',
        description: 'Field Crew Mobilization & RTK Base Setup',
        quantity: 1,
        unit: 'job',
        unitPrice: 280,
        total: 280,
      },
      {
        id: 'li-2',
        description: 'Large Land Perimeter Survey (4.56 ha)',
        quantity: 4.56,
        unit: 'ha',
        unitPrice: 220,
        total: 1003.2,
      },
      {
        id: 'li-3',
        description: 'Universal Road-Access Subdivision & Frontage Audit',
        quantity: 1,
        unit: 'network',
        unitPrice: 420,
        total: 420,
      },
      {
        id: 'li-4',
        description: 'Subdivision Lot Demarcation & Schedule',
        quantity: 20,
        unit: 'lots',
        unitPrice: 85,
        total: 1700,
      },
      {
        id: 'li-5',
        description: 'ESRI Shapefile (.zip) & VitalArchitect API Handoff Pack',
        quantity: 1,
        unit: 'pack',
        unitPrice: 160,
        total: 160,
      },
    ],
    subtotal: 3563.2,
    taxRatePct: 18,
    taxAmount: 641.38,
    grandTotal: 4204.58,
    paidAt: null,
    notes: 'Indicative engineering & survey fee schedule. Payment via bank transfer or mobile money.',
  },
  {
    id: 'inv-002',
    invoiceNumber: 'INV-2026-1039',
    jobId: 'job-002',
    jobCode: 'MS-2026-0105',
    clientName: 'Studio Habitat Architects',
    clientEmail: 'finance@studiohabitat.example',
    currency: 'USD',
    issuedDate: '2026-12-20',
    dueDate: '2027-01-03',
    status: 'paid',
    items: [
      {
        id: 'li-1',
        description: 'Field Mobilization & Boundary Check',
        quantity: 1,
        unit: 'job',
        unitPrice: 280,
        total: 280,
      },
      {
        id: 'li-2',
        description: 'Plot Boundary Survey (3.04 acres)',
        quantity: 3.04,
        unit: 'acres',
        unitPrice: 145,
        total: 440.8,
      },
      {
        id: 'li-3',
        description: 'VitalArchitect Architectural Site Package & Shapefile',
        quantity: 1,
        unit: 'pack',
        unitPrice: 160,
        total: 160,
      },
    ],
    subtotal: 880.8,
    taxRatePct: 18,
    taxAmount: 158.54,
    grandTotal: 1039.34,
    paidAt: '2026-12-23T14:10:00Z',
    notes: 'Settled in full.',
  },
];

export const INITIAL_SUBSCRIPTION: SubscriptionState = {
  planId: 'practice',
  billingCycle: 'monthly',
  organizationName: 'Markstone Geomatics Studio',
  billingEmail: 'billing@markstone-studio.example',
  seatsUsed: 4,
  apiCallsThisMonth: 1420,
  shapefileExportsThisMonth: 38,
  nextRenewalDate: '2027-01-29',
  status: 'active',
  paymentMethodSummary: 'Corporate Visa ending in 4242',
  billingHistory: [
    {
      id: 'bh-1',
      date: '2026-12-29',
      description: 'Practice Pro — Monthly Subscription (8 seats)',
      amountUsd: 119,
      status: 'paid',
    },
    {
      id: 'bh-2',
      date: '2026-11-29',
      description: 'Practice Pro — Monthly Subscription (8 seats)',
      amountUsd: 119,
      status: 'paid',
    },
    {
      id: 'bh-3',
      date: '2027-01-29',
      description: 'Practice Pro — Scheduled Renewal',
      amountUsd: 119,
      status: 'upcoming',
    },
  ],
};

export function calculateSurveyQuote(params: {
  serviceType: SurveyServiceType;
  areaM2: number;
  lotCount: number;
  includeRoadDesign: boolean;
  includeShapefileVitalPack: boolean;
  rates: PricingRateCard;
}): {
  items: InvoiceLineItem[];
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
} {
  const { rates, serviceType, areaM2, lotCount, includeRoadDesign, includeShapefileVitalPack } =
    params;
  const items: InvoiceLineItem[] = [
    {
      id: 'q-mob',
      description: 'Field Crew Mobilization & Datum Control Setup',
      quantity: 1,
      unit: 'job',
      unitPrice: rates.mobilizationBase,
      total: Number(rates.mobilizationBase.toFixed(2)),
    },
  ];

  const acres = Math.max(0.1, areaM2 / M2_PER_ACRE);
  const hectares = Math.max(0.1, areaM2 / M2_PER_HECTARE);

  if (serviceType === 'large-land-survey' || serviceType === 'topographic-gis') {
    const qty = Number(hectares.toFixed(2));
    items.push({
      id: 'q-ha',
      description:
        serviceType === 'large-land-survey'
          ? 'Large Land Geodesic Perimeter Survey'
          : 'Topographic & Satellite GIS Feature Survey',
      quantity: qty,
      unit: 'ha',
      unitPrice: rates.largeLandPerHectare,
      total: Number((qty * rates.largeLandPerHectare).toFixed(2)),
    });
  } else {
    const qty = Number(acres.toFixed(2));
    items.push({
      id: 'q-ac',
      description: 'Plot Boundary Survey & Corner Register',
      quantity: qty,
      unit: 'acres',
      unitPrice: rates.plotBoundaryPerAcre,
      total: Number((qty * rates.plotBoundaryPerAcre).toFixed(2)),
    });
  }

  if (serviceType === 'subdivision-beaconing' && lotCount > 0) {
    items.push({
      id: 'q-lots',
      description: 'Subdivision Lot Allocation & Corner Beaconing',
      quantity: lotCount,
      unit: 'lots',
      unitPrice: rates.subdivisionPerLot,
      total: Number((lotCount * rates.subdivisionPerLot).toFixed(2)),
    });
  }

  if (includeRoadDesign || serviceType === 'subdivision-beaconing') {
    items.push({
      id: 'q-road',
      description: 'Universal Access Road Network & Frontage Audit',
      quantity: 1,
      unit: 'design',
      unitPrice: rates.roadNetworkDesignFee,
      total: Number(rates.roadNetworkDesignFee.toFixed(2)),
    });
  }

  if (includeShapefileVitalPack || serviceType === 'vitalarchitect-handoff') {
    items.push({
      id: 'q-pack',
      description: 'ESRI Shapefile (.zip) & VitalArchitect API Boundary Package',
      quantity: 1,
      unit: 'pack',
      unitPrice: rates.shapefileVitalArchitectPack,
      total: Number(rates.shapefileVitalArchitectPack.toFixed(2)),
    });
  }

  const subtotal = Number(items.reduce((sum, i) => sum + i.total, 0).toFixed(2));
  const taxAmount = Number(((subtotal * rates.taxRatePct) / 100).toFixed(2));
  const grandTotal = Number((subtotal + taxAmount).toFixed(2));

  return { items, subtotal, taxAmount, grandTotal };
}

export function loadSaasJobs(): SurveyJobCard[] {
  try {
    const raw = localStorage.getItem(SAAS_JOBS_KEY);
    if (!raw) return INITIAL_JOBS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_JOBS;
  } catch {
    return INITIAL_JOBS;
  }
}

export function saveSaasJobs(jobs: SurveyJobCard[]): void {
  try {
    localStorage.setItem(SAAS_JOBS_KEY, JSON.stringify(jobs));
  } catch {
    // Ignore quota errors on secondary cache
  }
}

export function loadRateCard(): PricingRateCard {
  try {
    const raw = localStorage.getItem(SAAS_RATES_KEY);
    if (!raw) return DEFAULT_RATE_CARD;
    return { ...DEFAULT_RATE_CARD, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_RATE_CARD;
  }
}

export function saveRateCard(rates: PricingRateCard): void {
  try {
    localStorage.setItem(SAAS_RATES_KEY, JSON.stringify(rates));
  } catch {
    // Ignore
  }
}

export function loadSaasInvoices(): SurveyInvoice[] {
  try {
    const raw = localStorage.getItem(SAAS_INVOICES_KEY);
    if (!raw) return INITIAL_INVOICES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_INVOICES;
  } catch {
    return INITIAL_INVOICES;
  }
}

export function saveSaasInvoices(invoices: SurveyInvoice[]): void {
  try {
    localStorage.setItem(SAAS_INVOICES_KEY, JSON.stringify(invoices));
  } catch {
    // Ignore
  }
}

export function loadSubscription(): SubscriptionState {
  try {
    const raw = localStorage.getItem(SAAS_SUB_KEY);
    if (!raw) return INITIAL_SUBSCRIPTION;
    return { ...INITIAL_SUBSCRIPTION, ...JSON.parse(raw) };
  } catch {
    return INITIAL_SUBSCRIPTION;
  }
}

export function saveSubscription(sub: SubscriptionState): void {
  try {
    localStorage.setItem(SAAS_SUB_KEY, JSON.stringify(sub));
  } catch {
    // Ignore
  }
}
