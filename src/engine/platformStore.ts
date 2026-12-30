import { SYNTHETIC_PARCELS } from '../data/fixtures';
import type {
  AuditEventRecord,
  ClientDirectoryRecord,
  DeliverableRecord,
  MapLayerRecord,
  ModuleRegistryItem,
  PermissionKey,
  PropertyRecord,
  QualityReviewRecord,
  SaasTierId,
  ShareGrantRecord,
  SurveyPointRecord,
  SurveyProjectRecord,
  SurveyRecord,
  SyncConflictRecord,
  SyncQueueItem,
  WorkspaceDocumentRecord,
  WorkspaceMemberRecord,
  WorkspaceRole,
  WorkspaceSettings,
  WorkspaceTenant,
} from '../types/parcel';

const PLATFORM_STORAGE_KEY = 'markstone_saas_platform_v2';

// Real IDs from SYNTHETIC_PARCELS so every seeded project, property, share grant, and QA review resolves cleanly
const P_ESTATE = SYNTHETIC_PARCELS[0]?.id ?? 'estate-456';
const P_ESTATE_REV = SYNTHETIC_PARCELS[0]?.revision.revisionId ?? 'rev-estate';
const P_EAST = SYNTHETIC_PARCELS[1]?.id ?? '10ac1111-2222-4333-8444-555555555550';
const P_EAST_REV = SYNTHETIC_PARCELS[1]?.revision.revisionId ?? '20ac1111-2222-4333-8444-555555555550';
const P_TWO = SYNTHETIC_PARCELS[2]?.id ?? 'two-fields';
const P_TWO_REV = SYNTHETIC_PARCELS[2]?.revision.revisionId ?? 'rev-two';
const P_V15 = SYNTHETIC_PARCELS[3]?.id ?? 'v15-benchmark';

export const TIER_ORDER: Record<SaasTierId, number> = {
  personal: 0,
  professional: 1,
  business: 2,
  enterprise: 3,
};

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  platform_superadmin: 'Platform Superadmin',
  org_owner: 'Organisation Owner',
  licensed_surveyor: 'Licensed Surveyor',
  qa_reviewer: 'QA Reviewer',
  field_surveyor: 'Field Surveyor',
  client_viewer: 'Client Viewer',
};

export const ROLE_PERMISSIONS: Record<WorkspaceRole, PermissionKey[]> = {
  platform_superadmin: [
    'workspace.manage',
    'team.manage',
    'platform.operate',
    'modules.configure',
    'survey.capture',
    'survey.edit',
    'survey.approve',
    'properties.manage',
    'projects.read',
    'projects.manage',
    'clients.read',
    'financials.read',
    'sharing.manage',
    'billing.manage',
    'api_keys.manage',
    'developer.read',
    'developer.apps.manage',
    'developer.sandbox.use',
    'webhooks.manage',
    'audit.read',
  ],
  org_owner: [
    'workspace.manage',
    'team.manage',
    'modules.configure',
    'survey.capture',
    'survey.edit',
    'survey.approve',
    'properties.manage',
    'projects.read',
    'projects.manage',
    'clients.read',
    'financials.read',
    'sharing.manage',
    'billing.manage',
    'api_keys.manage',
    'developer.read',
    'developer.apps.manage',
    'developer.sandbox.use',
    'webhooks.manage',
    'audit.read',
  ],
  licensed_surveyor: [
    'survey.capture',
    'survey.edit',
    'survey.approve',
    'properties.manage',
    'projects.read',
    'projects.manage',
    'clients.read',
    'financials.read',
    'sharing.manage',
    'audit.read',
  ],
  qa_reviewer: ['survey.approve', 'projects.read', 'properties.manage', 'audit.read'],
  field_surveyor: ['survey.capture', 'survey.edit', 'properties.manage'],
  client_viewer: [],
};

export function hasPermission(role: WorkspaceRole, permission: PermissionKey): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isTierEntitled(activeTier: SaasTierId, requiredTier: SaasTierId): boolean {
  return TIER_ORDER[activeTier] >= TIER_ORDER[requiredTier];
}

export function isPlatformOperator(role: WorkspaceRole): boolean {
  return role === 'platform_superadmin';
}

export function hasDeveloperWorkspaceAccess(
  role: WorkspaceRole,
  member?: WorkspaceMemberRecord | null
): boolean {
  if (role === 'client_viewer') return false;
  if (member && typeof member.developerAccess === 'boolean') {
    return member.developerAccess;
  }
  return (
    hasPermission(role, 'developer.read') ||
    hasPermission(role, 'api_keys.manage') ||
    hasPermission(role, 'developer.apps.manage')
  );
}

export function resolveActiveMember(params: {
  members: WorkspaceMemberRecord[];
  workspaceId: string;
  role: WorkspaceRole;
  activeMemberId?: string | null;
}): WorkspaceMemberRecord | null {
  const wsMembers = params.members.filter(
    (m) => m.workspaceId === params.workspaceId && m.status === 'active'
  );
  if (params.activeMemberId) {
    const exact = wsMembers.find(
      (m) =>
        m.id === params.activeMemberId &&
        (params.role === 'platform_superadmin' || m.role === params.role)
    );
    if (exact) return exact;
  }
  const byRole = wsMembers.find((m) => m.role === params.role);
  if (byRole) return byRole;
  if (params.role === 'platform_superadmin') {
    return wsMembers[0] ?? null;
  }
  return null;
}

export function isModuleEntitled(
  mod: ModuleRegistryItem,
  activeTier: SaasTierId
): { entitled: boolean; reason?: string } {
  if (!mod.enabled) {
    return { entitled: false, reason: 'Disabled by Platform Operator in the module registry' };
  }
  if (!isTierEntitled(activeTier, mod.minTier)) {
    return {
      entitled: false,
      reason: `Requires ${mod.minTier} tier or higher (current workspace is ${activeTier})`,
    };
  }
  return { entitled: true };
}

export function getActiveClientShares(
  grants: ShareGrantRecord[],
  clientId: string
): ShareGrantRecord[] {
  const nowIso = new Date().toISOString();
  return grants.filter(
    (g) => g.clientId === clientId && g.status === 'active' && (!g.expiresAtUtc || g.expiresAtUtc > nowIso)
  );
}

export type PlatformPersistedState = PlatformState;

export interface PlatformState {
  activeWorkspaceId: string;
  activeRole: WorkspaceRole;
  activeMemberId?: string | null;
  workspaces: WorkspaceTenant[];
  modules: ModuleRegistryItem[];
  members: WorkspaceMemberRecord[];
  surveyPoints: SurveyPointRecord[];
  mapLayers: MapLayerRecord[];
  workspaceDocuments: WorkspaceDocumentRecord[];
  properties: PropertyRecord[];
  projects: SurveyProjectRecord[];
  clients: ClientDirectoryRecord[];
  surveys: SurveyRecord[];
  deliverables: DeliverableRecord[];
  shareGrants: ShareGrantRecord[];
  qualityReviews: QualityReviewRecord[];
  auditEvents: AuditEventRecord[];
  syncConflicts: SyncConflictRecord[];
  syncQueue: SyncQueueItem[];
  lastCloudSyncUtc?: string | null;
}

export function defaultSettingsFor(
  name: string,
  license: string,
  address: string,
  currency: WorkspaceSettings['defaultCurrency'] = 'USD'
): WorkspaceSettings {
  return {
    organizationName: name,
    licenseNumber: license,
    sealText: `${name} · Registered Land Surveyors (${license})`,
    letterheadAddress: address,
    contactPhone: '+256 414 550 190',
    contactEmail: 'surveys@markstone.example',
    defaultAreaUnit: 'acres',
    defaultLengthUnit: 'm',
    defaultCurrency: currency,
    defaultTaxRatePct: 18,
    closureToleranceRatio: 5000,
    areaTolerancePct: 2.0,
    notifyQaPending: true,
    notifyShareExpiry: true,
    notifySyncConflicts: true,
  };
}

export const DEFAULT_WORKSPACES: WorkspaceTenant[] = [
  {
    id: 'ws-meridian',
    slug: 'meridian-geomatics-ug',
    name: 'Meridian Geomatics & Survey LLP',
    experience: 'professional',
    tier: 'business',
    country: 'Uganda',
    defaultUnit: 'acres',
    seatCount: 4,
    seatLimit: 12,
    activeParcelsCount: 4,
    status: 'active',
    settings: defaultSettingsFor(
      'Meridian Geomatics & Survey LLP',
      'SRB-UG-2024-0418',
      'Plot 14 Kololo Hill Drive, Kampala, Uganda',
      'USD'
    ),
  },
  {
    id: 'ws-personal',
    slug: 'personal-land-surveys',
    name: 'Personal Land & Surveys',
    experience: 'personal',
    tier: 'personal',
    country: 'Uganda',
    defaultUnit: 'acres',
    seatCount: 1,
    seatLimit: 1,
    activeParcelsCount: 2,
    status: 'active',
    settings: defaultSettingsFor(
      'Personal Land & Surveys',
      '',
      'Private Local Device Workspace',
      'USD'
    ),
  },
  {
    id: 'ws-kigezi',
    slug: 'kigezi-land-holdings',
    name: 'Kigezi Land Holdings Ltd',
    experience: 'professional',
    tier: 'professional',
    country: 'Uganda',
    defaultUnit: 'decimals',
    seatCount: 2,
    seatLimit: 5,
    activeParcelsCount: 2,
    status: 'active',
    settings: defaultSettingsFor(
      'Kigezi Land Holdings Ltd',
      'SRB-UG-2025-0712',
      'Plot 7 Kabale Main Road, Kabale, Uganda',
      'UGX'
    ),
  },
  {
    id: 'ws-nile',
    slug: 'nile-enterprise-cadastre',
    name: 'Nile Basin Infrastructure Cadastre',
    experience: 'professional',
    tier: 'enterprise',
    country: 'Uganda / Kenya',
    defaultUnit: 'ha',
    seatCount: 3,
    seatLimit: 50,
    activeParcelsCount: 2,
    status: 'active',
    settings: defaultSettingsFor(
      'Nile Basin Infrastructure Cadastre',
      'EAC-GEO-ENT-009',
      'Nile Towers Floor 6, Jinja Road, Kampala',
      'USD'
    ),
  },
];

export const DEFAULT_MODULE_REGISTRY: ModuleRegistryItem[] = [
  {
    key: 'dashboard',
    name: 'Practice Dashboard',
    group: 'Overview',
    route: 'dashboard',
    version: '2.0.0',
    minTier: 'personal',
    enabled: true,
    dependencies: [],
    requiredPermissions: [],
    description: 'Portfolio KPIs, interactive map preview, live operations summary, and sync status.',
  },
  {
    key: 'plots-gis',
    name: 'Plots & Satellite GIS',
    group: 'Land & Maps',
    route: 'plots',
    version: '2.0.0',
    minTier: 'personal',
    enabled: true,
    dependencies: [],
    requiredPermissions: [],
    description: 'WGS84 geodesic explorer, satellite overlay, overlap detection, and revision diffing.',
  },
  {
    key: 'field-capture',
    name: 'Field Capture & GNSS',
    group: 'Surveying',
    route: 'field',
    version: '2.0.0',
    minTier: 'personal',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: ['survey.capture'],
    description: 'Web Serial NMEA streaming, static GNSS averaging, walk tracking, and Bowditch traverse.',
  },
  {
    key: 'points-beacons',
    name: 'Points, Beacons & Benchmarks',
    group: 'Surveying',
    route: 'points',
    version: '2.0.0',
    minTier: 'personal',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: [],
    description: 'Geodetic control stations, concrete markstone/iron pin registry, photos, and stakeout.',
  },
  {
    key: 'cogo-tools',
    name: 'COGO & Geodesy Tools',
    group: 'Surveying',
    route: 'cogo',
    version: '2.0.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: [],
    description: 'Inverse/direct, intersections, 3-point resection, Arc 1960 ↔ UTM ↔ WGS84 batch CRS, and area split.',
  },
  {
    key: 'map-layers',
    name: 'Map Layers & Offline Packs',
    group: 'Land & Maps',
    route: 'layers',
    version: '2.0.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: [],
    description: 'Custom GeoJSON/WMS/XYZ overlays and IndexedDB offline tile pack manager.',
  },
  {
    key: 'subdivision-roads',
    name: 'Subdivision & Universal Roads',
    group: 'Surveying',
    route: 'subdivision',
    version: '2.0.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: ['survey.edit'],
    description: 'Automated lot layout, cul-de-sac/grid roads, setback envelopes, and parent property linkage.',
  },
  {
    key: 'properties-tenure',
    name: 'Properties & Titles',
    group: 'Land & Maps',
    route: 'properties',
    version: '2.0.0',
    minTier: 'personal',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: ['properties.manage'],
    description: 'Cadastral titles, proof of ownership, area discrepancy checks, and mutation timeline.',
  },
  {
    key: 'documents-vault',
    name: 'Documents & Evidence Library',
    group: 'Land & Maps',
    route: 'documents',
    version: '2.0.0',
    minTier: 'personal',
    enabled: true,
    dependencies: ['properties-tenure'],
    requiredPermissions: [],
    description: 'Workspace-wide IndexedDB document vault with in-app PDF/image preview and SHA-256 verification.',
  },
  {
    key: 'quality-approvals',
    name: 'Quality & Approvals',
    group: 'Surveying',
    route: 'quality',
    version: '2.0.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: ['survey.approve'],
    description: 'Configurable tolerances, visual QA inspection, signed QA certificates, and override log.',
  },
  {
    key: 'projects-clients',
    name: 'Projects, Clients & Sharing',
    group: 'Operations',
    route: 'projects',
    version: '2.0.0',
    minTier: 'business',
    enabled: true,
    dependencies: ['properties-tenure'],
    requiredPermissions: ['projects.manage'],
    description: 'Client directory, full project task CRUD, revision-pinned share grants, and billing rollups.',
  },
  {
    key: 'job-cards',
    name: 'Job Cards & Field Ops',
    group: 'Operations',
    route: 'ops-jobs',
    version: '2.0.0',
    minTier: 'business',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: [],
    description: 'Client-linked field job dispatch, equipment kits, and status workflow.',
  },
  {
    key: 'pricing-invoicing',
    name: 'Pricing, Quotes & Invoicing',
    group: 'Operations',
    route: 'ops-invoicing',
    version: '2.0.0',
    minTier: 'business',
    enabled: true,
    dependencies: ['job-cards'],
    requiredPermissions: [],
    description: 'Rate cards, itemized quotes, partial payment receipts, and printable HTML/PDF invoices.',
  },
  {
    key: 'shapefile-studio',
    name: 'ESRI Shapefile & CAD Studio',
    group: 'Land & Maps',
    route: 'gis-shapefiles',
    version: '2.0.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: [],
    description: 'Shapefile export/import with automatic .prj UTM & Arc 1960 reprojection + AutoCAD DXF export.',
  },
  {
    key: 'rest-api-webhooks',
    name: 'Markstone API & Webhooks',
    group: 'Administration',
    route: 'gis-api',
    version: '2.0.0',
    minTier: 'business',
    enabled: true,
    dependencies: ['shapefile-studio'],
    requiredPermissions: ['api_keys.manage'],
    description: 'Scope-enforced Bearer API keys, persistent webhook subscriptions, HMAC rotation, and deliveries.',
  },
  {
    key: 'print-reports',
    name: 'Reports & Print Plans',
    group: 'Land & Maps',
    route: 'review',
    version: '2.0.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: [],
    description: 'Calibrated scale deed plans, firm title blocks, and batch subdivision deed-plan booklets.',
  },
  {
    key: 'team-staff',
    name: 'Team & Staff Management',
    group: 'Administration',
    route: 'team',
    version: '2.0.0',
    minTier: 'business',
    enabled: true,
    dependencies: [],
    requiredPermissions: ['team.manage'],
    description: 'Invite staff, manage RBAC roles, surveyor licenses, and seat allocations.',
  },
  {
    key: 'workspace-settings',
    name: 'Workspace Settings',
    group: 'Administration',
    route: 'settings',
    version: '2.0.0',
    minTier: 'personal',
    enabled: true,
    dependencies: [],
    requiredPermissions: [],
    description: 'Firm profile, seal/letterhead defaults, QA tolerances, storage stats, and notifications.',
  },
  {
    key: 'sync-audit',
    name: 'Sync, Conflicts & Audit',
    group: 'Administration',
    route: 'sync-audit',
    version: '2.0.0',
    minTier: 'personal',
    enabled: true,
    dependencies: [],
    requiredPermissions: ['audit.read'],
    description: 'PostgreSQL push/pull sync, deterministic conflict diff & resolution, and unified audit ledger.',
  },
  {
    key: 'billing-settings',
    name: 'Billing & Plan Settings',
    group: 'Administration',
    route: 'ops-billing',
    version: '2.0.0',
    minTier: 'personal',
    enabled: true,
    dependencies: [],
    requiredPermissions: ['billing.manage'],
    description: 'Subscription tier entitlements, seat usage, and billing history.',
  },
];

export const DEFAULT_MEMBERS: WorkspaceMemberRecord[] = [
  {
    id: 'mem-mer-01',
    workspaceId: 'ws-meridian',
    email: 'e.kato@meridian-geomatics.example',
    fullName: 'Eng. E. Kato',
    role: 'org_owner',
    licenseNumber: 'SRB-UG-2024-0418',
    department: 'Principal Partner',
    status: 'active',
    developerAccess: true,
    invitedBy: 'System',
    createdAtUtc: '2026-01-10T08:00:00Z',
  },
  {
    id: 'mem-mer-02',
    workspaceId: 'ws-meridian',
    email: 'r.mukasa@meridian-geomatics.example',
    fullName: 'R. Mukasa',
    role: 'licensed_surveyor',
    licenseNumber: 'SRB-UG-2023-0291',
    department: 'Cadastral Surveys',
    status: 'active',
    developerAccess: false,
    invitedBy: 'Eng. E. Kato',
    createdAtUtc: '2026-02-04T09:15:00Z',
  },
  {
    id: 'mem-mer-03',
    workspaceId: 'ws-meridian',
    email: 's.namazzi@meridian-geomatics.example',
    fullName: 'S. Namazzi',
    role: 'qa_reviewer',
    licenseNumber: 'SRB-UG-2022-0174',
    department: 'Geodetic QA & GIS',
    status: 'active',
    developerAccess: false,
    invitedBy: 'Eng. E. Kato',
    createdAtUtc: '2026-03-12T11:30:00Z',
  },
  {
    id: 'mem-mer-04',
    workspaceId: 'ws-meridian',
    email: 'd.okello@meridian-geomatics.example',
    fullName: 'D. Okello',
    role: 'field_surveyor',
    licenseNumber: 'TECH-UG-0988',
    department: 'RTK Field Party A',
    status: 'active',
    developerAccess: false,
    invitedBy: 'Eng. E. Kato',
    createdAtUtc: '2026-05-01T07:45:00Z',
  },
  {
    id: 'mem-per-01',
    workspaceId: 'ws-personal',
    email: 'owner@personal-land.example',
    fullName: 'Personal Owner',
    role: 'org_owner',
    licenseNumber: '',
    department: 'Personal',
    status: 'active',
    developerAccess: true,
    invitedBy: 'System',
    createdAtUtc: '2026-05-15T08:00:00Z',
  },
  {
    id: 'mem-kig-01',
    workspaceId: 'ws-kigezi',
    email: 'm.turyahikayo@kigezi-land.example',
    fullName: 'M. Turyahikayo',
    role: 'org_owner',
    licenseNumber: 'SRB-UG-2025-0712',
    department: 'Land Holdings Lead',
    status: 'active',
    invitedBy: 'System',
    createdAtUtc: '2026-04-02T09:00:00Z',
  },
  {
    id: 'mem-kig-02',
    workspaceId: 'ws-kigezi',
    email: 'a.niwagaba@kigezi-land.example',
    fullName: 'A. Niwagaba',
    role: 'field_surveyor',
    licenseNumber: 'TECH-UG-1102',
    department: 'Highland Field Crew',
    status: 'active',
    invitedBy: 'M. Turyahikayo',
    createdAtUtc: '2026-06-14T10:00:00Z',
  },
  {
    id: 'mem-nile-01',
    workspaceId: 'ws-nile',
    email: 'j.ochieng@nile-cadastre.example',
    fullName: 'Dr. J. Ochieng',
    role: 'org_owner',
    licenseNumber: 'EAC-GEO-ENT-009',
    department: 'Corridor Cadastre Director',
    status: 'active',
    invitedBy: 'System',
    createdAtUtc: '2026-01-20T08:30:00Z',
  },
];

export const DEFAULT_SURVEY_POINTS: SurveyPointRecord[] = [
  {
    id: 'pt-pm-kmp-01',
    workspaceId: 'ws-meridian',
    parcelId: '',
    sharedReference: true,
    isOfficialPrimary: true,
    controlOrder: 'primary_order_1',
    authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
    datum: 'Arc1960_UTM36N',
    code: 'PM-KMP-01',
    name: 'Ntinda–Kololo Primary Markstone (Trig Pillar)',
    pointType: 'primary_markstone',
    monumentType: 'brass_plaque',
    lon: 32.58348,
    lat: 0.34692,
    elevationM: 1218.42,
    accuracyM: 0.008,
    status: 'verified',
    notes: 'Order-1 Primary Markstone reference station (Arc 1960 UTM 36N) used to tie Kampala Block A / Block B cadastral surveys.',
    observedAtUtc: '2026-11-18T08:30:00Z',
  },
  {
    id: 'pt-pm-wks-04',
    workspaceId: 'ws-meridian',
    parcelId: '',
    sharedReference: true,
    isOfficialPrimary: true,
    controlOrder: 'secondary_order_2',
    authority: 'Wakiso District Staff Surveyor — Synthetic Ref',
    datum: 'Arc1960_UTM36N',
    code: 'PM-WKS-04',
    name: 'Kira–Gayaza Secondary Primary Markstone',
    pointType: 'primary_markstone',
    monumentType: 'concrete_markstone',
    lon: 32.57985,
    lat: 0.34815,
    elevationM: 1204.75,
    accuracyM: 0.014,
    status: 'verified',
    notes: 'Official secondary primary reference pillar for Kyadondo cadastral ties and traverse checks.',
    observedAtUtc: '2026-11-22T09:15:00Z',
  },
  {
    id: 'pt-bcn-01',
    workspaceId: 'ws-meridian',
    parcelId: P_ESTATE,
    controlOrder: 'plot_corner',
    code: 'MK-EST-C1',
    name: 'Ntinda Ridge SW Corner Markstone',
    pointType: 'boundary_beacon',
    monumentType: 'concrete_markstone',
    lon: 32.5812,
    lat: 0.3452,
    elevationM: 1196.15,
    accuracyM: 0.025,
    status: 'verified',
    notes: 'Standard 150×150 mm concrete markstone flush with grade, engraved MK-01.',
    observedAtUtc: '2026-12-10T10:20:00Z',
  },
  {
    id: 'pt-bcn-02',
    workspaceId: 'ws-meridian',
    parcelId: P_EAST,
    controlOrder: 'plot_corner',
    code: 'MK-EG-C1',
    name: 'East Garden SW Corner Pin',
    pointType: 'boundary_beacon',
    monumentType: 'iron_pin',
    lon: 32.5836,
    lat: 0.3452,
    elevationM: 1189.8,
    accuracyM: 0.018,
    status: 'staked',
    notes: '16 mm capped rebar set at Block B-South corner 1 along the arterial reserve.',
    observedAtUtc: '2026-12-15T14:00:00Z',
  },
  {
    id: 'pt-kig-01',
    workspaceId: 'ws-kigezi',
    parcelId: '',
    sharedReference: true,
    isOfficialPrimary: true,
    controlOrder: 'primary_order_1',
    authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
    datum: 'Arc1960_UTM36S',
    code: 'PM-KBL-01',
    name: 'Kabale Makanga Primary Trig Markstone',
    pointType: 'primary_markstone',
    monumentType: 'concrete_markstone',
    lon: 29.9894,
    lat: -1.2485,
    elevationM: 1864.5,
    accuracyM: 0.012,
    status: 'verified',
    notes: 'Order-1 Arc 1960 UTM 36S Primary Markstone serving Kigezi District Land Board Freehold & CCO surveys.',
    observedAtUtc: '2026-12-01T09:00:00Z',
  },
];

export const DEFAULT_MAP_LAYERS: MapLayerRecord[] = [
  {
    id: 'lyr-mer-cadastral',
    workspaceId: 'ws-meridian',
    name: 'Kampala Corridor Road Reserve Overlay',
    layerType: 'geojson',
    sourceUrl: '',
    geojson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: '24m Arterial Reserve', corridor: 'Ntinda Sector' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [32.58348, 0.34385],
              [32.58348, 0.34705],
            ],
          },
        },
        {
          type: 'Feature',
          properties: { name: '24m Collector Road', corridor: 'Ntinda South' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [32.58105, 0.34509],
              [32.58475, 0.34509],
            ],
          },
        },
      ],
    },
    visible: true,
    opacity: 0.85,
    color: '#a15810',
    offlineCachedTiles: 0,
    createdAtUtc: '2026-12-12T08:00:00Z',
  },
  {
    id: 'lyr-mer-offline-pack',
    workspaceId: 'ws-meridian',
    name: 'Wakiso Field Area Offline Tile Pack (Z14–Z17)',
    layerType: 'offline_pack',
    sourceUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    geojson: null,
    visible: true,
    opacity: 1,
    color: '#1b7242',
    offlineCachedTiles: 168,
    bounds: { minLon: 32.56, maxLon: 32.61, minLat: 0.29, maxLat: 0.34 },
    minZoom: 14,
    maxZoom: 17,
    createdAtUtc: '2026-12-20T09:00:00Z',
  },
  {
    id: 'lyr-kig-contours',
    workspaceId: 'ws-kigezi',
    name: 'Kabale Valley Reference Grid',
    layerType: 'control_grid',
    sourceUrl: '',
    geojson: null,
    visible: true,
    opacity: 0.7,
    color: '#2451a6',
    offlineCachedTiles: 64,
    bounds: { minLon: 29.97, maxLon: 30.01, minLat: -1.26, maxLat: -1.23 },
    minZoom: 14,
    maxZoom: 16,
    createdAtUtc: '2026-12-18T11:00:00Z',
  },
];

export const DEFAULT_PROPERTIES: PropertyRecord[] = [
  {
    id: 'prop-wakiso-01',
    workspaceId: 'ws-meridian',
    title: 'Wakiso North Residential Estate (Block 118)',
    tenureType: 'mailo',
    district: 'Wakiso',
    county: 'Kyadondo',
    subcounty: 'Nangabo',
    parish: 'Kasangati',
    village: 'Kiteezi South',
    blockNumber: '118',
    plotNumber: '442',
    registryReference: 'KYD-118-442-SYN',
    ownerClaimant: 'Kampala Ridge Developers Ltd (Synthetic)',
    linkedParcelIds: [P_ESTATE, P_V15],
    notes: 'Synthetic property dossier linking parent estate and benchmark subdivision survey.',
    updatedAtUtc: '2026-12-29T09:10:00Z',
    titleInstrumentType: 'certificate_of_title',
    volumeNumber: 'MRV 1482',
    folioNumber: 'Folio 19',
    instrumentNumber: 'KLA-2024-089142',
    deedPlanReference: 'DP-WKS-118-442A',
    titleIssueDate: '2024-05-14',
    landUseZoning: 'residential',
    declaredAreaText: '11.27 Acres (4.56 ha)',
    proprietorType: 'company',
    ownerIdOrRegNumber: 'URSB-800200049120',
    ownerContactPhone: '+256 700 000 101',
    ownerContactEmail: 'estates@kampalaridge.example',
    ownerPostalAddress: 'P.O. Box 14210, Kampala, Uganda',
    acquisitionMethod: 'purchase_sale',
    acquisitionDate: '2024-03-22',
    sellerOrPreviousOwner: 'Estate of S. Mukasa (Synthetic Vendor)',
    purchasePriceAmount: 485000,
    purchasePriceCurrency: 'USD',
    salesAgreementReference: 'SPA-2024-0322-KR',
    witnessOrAdvocateName: 'M/s Equatorial Land Advocates',
    encumbranceStatus: 'none_recorded',
    encumbranceDetails: 'Ministry Zonal Office search clear of caveats, mortgages, or court orders.',
    verificationStatus: 'registry_search_verified',
    lastRegistrySearchDate: '2026-12-18',
    documents: [
      {
        id: 'doc-wak-01',
        category: 'certificate_of_title',
        title: 'Duplicate Certificate of Title — Private Mailo',
        referenceNumber: 'MRV 1482 / Folio 19',
        issuingAuthority: 'Wakiso Ministry Zonal Office (MLHUD)',
        issueDate: '2024-05-14',
        verificationStatus: 'registry_confirmed',
        notes: 'Verified against official white page at Wakiso MZO.',
        uploadedBy: 'Eng. E. Kato',
        uploadedAtUtc: '2026-12-18T11:20:00Z',
      },
      {
        id: 'doc-wak-02',
        category: 'sales_agreement',
        title: 'Executed Land Sale & Purchase Agreement',
        referenceNumber: 'SPA-2024-0322-KR',
        issuingAuthority: 'M/s Equatorial Land Advocates',
        issueDate: '2024-03-22',
        verificationStatus: 'verified_by_surveyor',
        notes: 'Signed by vendor, purchaser, LC1 chairperson, and attesting advocate.',
        uploadedBy: 'Eng. E. Kato',
        uploadedAtUtc: '2026-12-18T11:25:00Z',
      },
      {
        id: 'doc-wak-03',
        category: 'land_registry_search',
        title: 'Wakiso MZO Official Title Search Report',
        referenceNumber: 'SRC-WKS-2026-8841',
        issuingAuthority: 'Wakiso Ministry Zonal Office (MLHUD)',
        issueDate: '2026-12-18',
        verificationStatus: 'registry_confirmed',
        notes: 'Search confirms clean proprietorship with no caveats or mortgages.',
        uploadedBy: 'Eng. E. Kato',
        uploadedAtUtc: '2026-12-18T11:40:00Z',
      },
    ],
    mutationHistory: [
      {
        id: 'mut-wak-01',
        date: '2024-03-22',
        eventType: 'sale_transfer',
        instrumentNumber: 'KLA-2024-089142',
        fromParty: 'Estate of S. Mukasa',
        toParty: 'Kampala Ridge Developers Ltd',
        notes: 'Full freehold/mailo transfer registered after stamp duty clearance.',
      },
      {
        id: 'mut-wak-02',
        date: '2026-12-18',
        eventType: 'boundary_re_survey',
        instrumentNumber: 'DP-WKS-118-442A',
        fromParty: 'Meridian Geomatics LLP',
        toParty: 'Wakiso MZO',
        notes: 'RTK boundary opening & area reconciliation ahead of subdivision.',
      },
    ],
  },
  {
    id: 'prop-mukono-02',
    workspaceId: 'ws-meridian',
    title: 'East Garden Agricultural Plot (Freehold)',
    tenureType: 'freehold',
    district: 'Mukono',
    county: 'Mukono',
    subcounty: 'Goma',
    parish: 'Seeta',
    village: 'Nantabulirirwa',
    blockNumber: '74',
    plotNumber: '19',
    registryReference: 'MKN-74-19-SYN',
    ownerClaimant: 'Equatorial Growers Cooperative (Synthetic)',
    linkedParcelIds: [P_EAST, P_TWO],
    notes: 'Freehold agricultural parcel verified against WGS84 benchmark fixture.',
    updatedAtUtc: '2026-12-28T16:40:00Z',
    titleInstrumentType: 'freehold_title',
    volumeNumber: 'FRV 609',
    folioNumber: 'Folio 8',
    instrumentNumber: 'MKN-2021-014511',
    deedPlanReference: 'DP-MKN-74-19',
    titleIssueDate: '2021-11-03',
    landUseZoning: 'agricultural',
    declaredAreaText: '1.23 ha',
    proprietorType: 'cooperative',
    ownerIdOrRegNumber: 'COOP-UG-11842',
    ownerContactPhone: '+256 700 000 202',
    ownerContactEmail: 'land@equatorialgrowers.example',
    acquisitionMethod: 'purchase_sale',
    acquisitionDate: '2021-08-19',
    sellerOrPreviousOwner: 'Seeta Agricultural Trust',
    purchasePriceAmount: 190000,
    purchasePriceCurrency: 'USD',
    salesAgreementReference: 'SPA-2021-0819-EG',
    encumbranceStatus: 'easement_wayleave',
    encumbranceDetails: '6 m utility access wayleave along northern boundary.',
    verificationStatus: 'documents_attached',
    lastRegistrySearchDate: '2026-11-30',
    documents: [
      {
        id: 'doc-mkn-01',
        category: 'certificate_of_title',
        title: 'Freehold Certificate of Title — FRV 609 Folio 8',
        referenceNumber: 'FRV 609 / Folio 8',
        issuingAuthority: 'Mukono Ministry Zonal Office',
        issueDate: '2021-11-03',
        verificationStatus: 'verified_by_surveyor',
        notes: 'Certified true copy on file.',
        uploadedBy: 'R. Mukasa',
        uploadedAtUtc: '2026-12-10T09:05:00Z',
      },
      {
        id: 'doc-mkn-02',
        category: 'sales_agreement',
        title: 'Mukono Freehold Sale & Purchase Agreement',
        referenceNumber: 'SPA-2021-0819-EG',
        issuingAuthority: 'Seeta Land Advocates',
        issueDate: '2021-08-19',
        verificationStatus: 'verified_by_surveyor',
        notes: 'Executed agricultural cooperative acquisition agreement.',
        uploadedBy: 'R. Mukasa',
        uploadedAtUtc: '2026-12-10T09:12:00Z',
      },
    ],
    mutationHistory: [
      {
        id: 'mut-mkn-01',
        date: '2021-11-03',
        eventType: 'initial_registration',
        instrumentNumber: 'MKN-2021-014511',
        fromParty: 'Seeta Agricultural Trust',
        toParty: 'Equatorial Growers Cooperative',
        notes: 'Freehold grant converted and registered at Mukono MZO.',
      },
    ],
  },
  {
    id: 'prop-kigezi-01',
    workspaceId: 'ws-kigezi',
    title: 'Kabale Terraced Farm Block 12',
    tenureType: 'customary',
    district: 'Kabale',
    county: 'Ndorwa',
    subcounty: 'Kitumba',
    parish: 'Mwendo',
    village: 'Kacuro',
    blockNumber: '12',
    plotNumber: '88',
    registryReference: 'KBL-CCO-12-88',
    ownerClaimant: 'Kigezi Highland Farmers Association',
    linkedParcelIds: [P_V15],
    notes: 'Customary Certificate of Ownership verification survey.',
    updatedAtUtc: '2026-12-22T12:00:00Z',
    titleInstrumentType: 'customary_cco',
    volumeNumber: 'CCO 214',
    folioNumber: 'Folio 12',
    instrumentNumber: 'KBL-2025-003910',
    salesAgreementReference: 'SPA-2025-0412-KG',
    landUseZoning: 'agricultural',
    declaredAreaText: '0.37 ha',
    proprietorType: 'cooperative',
    encumbranceStatus: 'none_recorded',
    verificationStatus: 'documents_attached',
    documents: [
      {
        id: 'doc-kig-01',
        category: 'sales_agreement',
        title: 'Customary Land Purchase & LC1 Endorsement Agreement',
        referenceNumber: 'SPA-2025-0412-KG',
        issuingAuthority: 'Kitumba Subcounty Land Committee',
        issueDate: '2025-04-12',
        verificationStatus: 'verified_by_surveyor',
        notes: 'Witnessed by adjacent landowners and Area Land Committee.',
        uploadedBy: 'M. Turyahikayo',
        uploadedAtUtc: '2026-12-22T12:05:00Z',
      },
    ],
    mutationHistory: [],
  },
  {
    id: 'prop-nile-01',
    workspaceId: 'ws-nile',
    title: 'Jinja Industrial Corridor Wayleave Parcel A',
    tenureType: 'leasehold',
    district: 'Jinja',
    county: 'Butembe',
    subcounty: 'Bugembe',
    parish: 'Wanyange',
    village: 'Wanyange Hill',
    blockNumber: '40',
    plotNumber: '105',
    registryReference: 'JNJ-LRV-40-105',
    ownerClaimant: 'Nile Basin Infrastructure Authority',
    linkedParcelIds: [P_ESTATE],
    notes: '49-year statutory infrastructure leasehold corridor.',
    updatedAtUtc: '2026-12-24T10:15:00Z',
    titleInstrumentType: 'leasehold_title',
    volumeNumber: 'LRV 3890',
    folioNumber: 'Folio 4',
    instrumentNumber: 'JNJ-2024-061180',
    salesAgreementReference: 'LSA-2024-0630-NB',
    leaseTermYears: 49,
    leaseExpiryDate: '2073-06-30',
    landUseZoning: 'industrial',
    declaredAreaText: '4.56 ha',
    proprietorType: 'government',
    encumbranceStatus: 'none_recorded',
    verificationStatus: 'survey_reconciled',
    documents: [
      {
        id: 'doc-nile-01',
        category: 'sales_agreement',
        title: 'Statutory Corridor Lease & Compensation Agreement',
        referenceNumber: 'LSA-2024-0630-NB',
        issuingAuthority: 'Uganda Land Commission',
        issueDate: '2024-06-30',
        verificationStatus: 'registry_confirmed',
        notes: '49-year corridor lease instrument and acquisition settlement.',
        uploadedBy: 'Dr. J. Ochieng',
        uploadedAtUtc: '2026-12-24T10:20:00Z',
      },
    ],
    mutationHistory: [],
  },
];

export const DEFAULT_CLIENTS: ClientDirectoryRecord[] = [
  {
    id: 'cli-kampala-ridge',
    workspaceId: 'ws-meridian',
    name: 'Kampala Ridge Developers Ltd',
    contactEmail: 'estates@kampalaridge.example',
    phone: '+256 700 000 101',
    organisationType: 'developer',
    portalAccessEnabled: true,
    createdAtUtc: '2026-11-12T08:00:00Z',
  },
  {
    id: 'cli-equatorial-coop',
    workspaceId: 'ws-meridian',
    name: 'Equatorial Growers Cooperative',
    contactEmail: 'land@equatorialgrowers.example',
    phone: '+256 700 000 202',
    organisationType: 'cooperative',
    portalAccessEnabled: true,
    createdAtUtc: '2026-12-01T10:30:00Z',
  },
  {
    id: 'cli-kira',
    workspaceId: 'ws-meridian',
    name: 'Kira Estates Development Group',
    contactEmail: 'surveys@kiraestates.example',
    phone: '+256 700 000 255',
    organisationType: 'developer',
    portalAccessEnabled: true,
    createdAtUtc: '2026-12-03T09:15:00Z',
  },
  {
    id: 'cli-kigezi-assoc',
    workspaceId: 'ws-kigezi',
    name: 'Kigezi Highland Farmers Association',
    contactEmail: 'records@kigezifarmers.example',
    phone: '+256 700 000 303',
    organisationType: 'cooperative',
    portalAccessEnabled: true,
    createdAtUtc: '2026-12-05T11:00:00Z',
  },
  {
    id: 'cli-nile-authority',
    workspaceId: 'ws-nile',
    name: 'Nile Corridor Transport Unit',
    contactEmail: 'gis@nilecorridor.example',
    phone: '+256 700 000 404',
    organisationType: 'institution',
    portalAccessEnabled: true,
    createdAtUtc: '2026-11-28T07:45:00Z',
  },
];

export const DEFAULT_PROJECTS: SurveyProjectRecord[] = [
  {
    id: 'proj-wakiso-subdiv',
    workspaceId: 'ws-meridian',
    code: 'MS-PRJ-2026-014',
    title: 'Wakiso 4.56 ha Estate Boundary & Universal Road Subdivision',
    clientId: 'cli-kampala-ridge',
    propertyId: 'prop-wakiso-01',
    status: 'qa_review',
    leadSurveyor: 'Eng. E. Kato',
    dueDate: '2027-01-15',
    budgetUsd: 4200,
    tasks: [
      { id: 't1', label: 'Collect static RTK corners & Bowditch check', done: true },
      { id: 't2', label: 'Generate 9 m spine + 6 m feeder access road layout', done: true },
      { id: 't3', label: 'Licensed Surveyor QA sign-off & ESRI Shapefile handoff', done: false },
    ],
  },
  {
    id: 'proj-mukono-opening',
    workspaceId: 'ws-meridian',
    code: 'MS-PRJ-2026-019',
    title: 'East Garden Freehold Opening & Markstone Verification',
    clientId: 'cli-equatorial-coop',
    propertyId: 'prop-mukono-02',
    status: 'fieldwork',
    leadSurveyor: 'R. Mukasa',
    dueDate: '2027-01-24',
    budgetUsd: 1650,
    tasks: [
      { id: 't1', label: 'Verify existing corner beacons against FRV 609 deed plan', done: true },
      { id: 't2', label: 'Publish client portal package & deed-plan booklet', done: false },
    ],
  },
  {
    id: 'proj-kigezi-cco',
    workspaceId: 'ws-kigezi',
    code: 'KG-PRJ-2026-004',
    title: 'Kabale Block 12 Customary Certificate Boundary Capture',
    clientId: 'cli-kigezi-assoc',
    propertyId: 'prop-kigezi-01',
    status: 'fieldwork',
    leadSurveyor: 'M. Turyahikayo',
    dueDate: '2027-02-05',
    budgetUsd: 980,
    tasks: [
      { id: 't1', label: 'Walk boundary perimeter with neighbours & LC1', done: true },
      { id: 't2', label: 'Generate customary parcel print sheet', done: false },
    ],
  },
  {
    id: 'proj-nile-corridor',
    workspaceId: 'ws-nile',
    code: 'NB-PRJ-2026-088',
    title: 'Jinja Industrial Wayleave CAD & Shapefile Cadastre',
    clientId: 'cli-nile-authority',
    propertyId: 'prop-nile-01',
    status: 'delivered',
    leadSurveyor: 'Dr. J. Ochieng',
    dueDate: '2026-12-30',
    budgetUsd: 8900,
    tasks: [
      { id: 't1', label: 'Publish UTM 36N DXF & ESRI Shapefile corridor pack', done: true },
    ],
  },
];

export const DEFAULT_SHARE_GRANTS: ShareGrantRecord[] = [
  {
    id: 'grant-01',
    workspaceId: 'ws-meridian',
    clientId: 'cli-kampala-ridge',
    clientName: 'Kampala Ridge Developers Ltd',
    parcelId: P_ESTATE,
    revisionId: P_ESTATE_REV,
    parcelAlias: SYNTHETIC_PARCELS[0]?.revision.alias ?? 'Large Estate',
    scope: 'view_and_download',
    status: 'active',
    grantedBy: 'Eng. E. Kato',
    grantedAtUtc: '2026-12-28T11:00:00Z',
    expiresAtUtc: '2027-03-31T23:59:59Z',
    clientComments: [
      {
        id: 'cmt-01',
        authorName: 'Kampala Ridge Estates Team',
        message: 'Confirmed road reserve access width looks aligned with district planning brief.',
        decision: 'comment',
        createdAtUtc: '2026-12-28T15:20:00Z',
      },
    ],
  },
  {
    id: 'grant-02',
    workspaceId: 'ws-meridian',
    clientId: 'cli-equatorial-coop',
    clientName: 'Equatorial Growers Cooperative',
    parcelId: P_EAST,
    revisionId: P_EAST_REV,
    parcelAlias: SYNTHETIC_PARCELS[1]?.revision.alias ?? 'East Garden',
    scope: 'view_only',
    status: 'active',
    grantedBy: 'R. Mukasa',
    grantedAtUtc: '2026-12-27T14:15:00Z',
    expiresAtUtc: '2027-02-28T23:59:59Z',
    clientComments: [],
  },
  {
    id: 'grant-03',
    workspaceId: 'ws-meridian',
    clientId: 'cli-kira',
    clientName: 'Kira Estates Development Group',
    parcelId: P_TWO,
    revisionId: P_TWO_REV,
    parcelAlias: SYNTHETIC_PARCELS[2]?.revision.alias ?? 'Two Fields',
    scope: 'view_and_download',
    status: 'active',
    grantedBy: 'Eng. E. Kato',
    grantedAtUtc: '2026-12-29T08:00:00Z',
    expiresAtUtc: '2027-06-30T23:59:59Z',
    clientComments: [],
  },
];

export const DEFAULT_QUALITY_REVIEWS: QualityReviewRecord[] = [
  {
    id: 'qa-01',
    workspaceId: 'ws-meridian',
    parcelId: P_ESTATE,
    revisionId: P_ESTATE_REV,
    parcelAlias: SYNTHETIC_PARCELS[0]?.revision.alias ?? 'Large Estate',
    status: 'approved',
    automatedChecksPassed: true,
    findings: [
      'WGS84 ellipsoidal closure verified (0.00 m misclosure)',
      'Zero self-intersections or duplicate consecutive vertices',
      'Metrics match independent Karney/GeographicLib calculation within 0.01%',
    ],
    reviewerName: 'S. Namazzi',
    reviewerRole: 'qa_reviewer',
    reviewedAtUtc: '2026-12-28T14:22:00Z',
    notes: 'Approved for subdivision design and client portal publication.',
  },
  {
    id: 'qa-02',
    workspaceId: 'ws-meridian',
    parcelId: P_TWO,
    revisionId: P_TWO_REV,
    parcelAlias: SYNTHETIC_PARCELS[2]?.revision.alias ?? 'Two Fields',
    status: 'approved',
    automatedChecksPassed: true,
    findings: [
      'MultiPolygon disjoint exterior rings verified (2 parts, 1 interior exclusion hole)',
      'Net area equals gross minus excluded area within tolerance',
    ],
    reviewerName: 'Eng. E. Kato',
    reviewerRole: 'licensed_surveyor',
    reviewedAtUtc: '2026-12-26T16:10:00Z',
    notes: 'Exclusion hole winding verified clockwise.',
  },
];

export const DEFAULT_WORKSPACE_DOCUMENTS: WorkspaceDocumentRecord[] = [
  {
    id: 'wdoc-01',
    workspaceId: 'ws-meridian',
    entityType: 'project',
    entityId: 'proj-wakiso-subdiv',
    entityLabel: 'MS-PRJ-2026-014 · Wakiso Subdivision',
    category: 'deed_plan',
    title: 'District Physical Planning Road Reserve Brief',
    referenceNumber: 'WKS-PP-2026-312',
    issuingAuthority: 'Wakiso District Physical Planning Committee',
    issueDate: '2026-11-28',
    verificationStatus: 'verified_by_surveyor',
    notes: 'Confirms minimum 9 m spine and 6 m feeder road reserve widths.',
    uploadedBy: 'Eng. E. Kato',
    uploadedAtUtc: '2026-12-02T09:30:00Z',
  },
  {
    id: 'wdoc-02',
    workspaceId: 'ws-meridian',
    entityType: 'workspace',
    entityId: 'ws-meridian',
    entityLabel: 'Meridian Geomatics LLP',
    category: 'identity_registration',
    title: 'Annual Practising Certificate — Surveyors Registration Board',
    referenceNumber: 'SRB-UG-2026-0418',
    issuingAuthority: 'Surveyors Registration Board of Uganda',
    issueDate: '2026-01-15',
    expiryDate: '2026-12-31',
    verificationStatus: 'registry_confirmed',
    notes: 'Valid for statutory cadastral deed plan endorsements.',
    uploadedBy: 'Eng. E. Kato',
    uploadedAtUtc: '2026-01-20T08:00:00Z',
  },
];

export const DEFAULT_AUDIT_EVENTS: AuditEventRecord[] = [
  {
    id: 'aud-01',
    workspaceId: 'ws-meridian',
    actorName: 'Eng. E. Kato',
    actorRole: 'org_owner',
    action: 'share.grant.created',
    targetType: 'parcel',
    targetId: P_ESTATE,
    summary: 'Granted Kampala Ridge Developers Ltd view & download access to Large Estate',
    timestampUtc: '2026-12-28T11:00:00Z',
  },
  {
    id: 'aud-02',
    workspaceId: 'ws-meridian',
    actorName: 'S. Namazzi',
    actorRole: 'qa_reviewer',
    action: 'quality.revision.approved',
    targetType: 'parcel_revision',
    targetId: P_ESTATE_REV,
    summary: 'Approved WGS84 boundary revision after automated ellipsoidal & topology checks',
    timestampUtc: '2026-12-28T14:22:00Z',
  },
  {
    id: 'aud-03',
    workspaceId: 'ws-kigezi',
    actorName: 'M. Turyahikayo',
    actorRole: 'org_owner',
    action: 'property.created',
    targetType: 'property',
    targetId: 'prop-kigezi-01',
    summary: 'Registered Kabale Terraced Farm Block 12 customary parcel dossier',
    timestampUtc: '2026-12-22T12:00:00Z',
  },
];

export const DEFAULT_SURVEYS: SurveyRecord[] = [
  {
    id: 'surv-wakiso-01',
    workspaceId: 'ws-meridian',
    experience: 'professional',
    projectId: 'proj-wakiso-subdiv',
    clientId: 'cli-kampala-ridge',
    parcelId: P_ESTATE,
    parcelRevisionId: P_ESTATE_REV,
    title: 'Wakiso Block 118 Boundary & Subdivision Survey',
    type: 'subdivision',
    status: 'approved',
    assigneeMemberId: 'mem-mer-04',
    assignmentId: 'asg-wakiso-01',
    assigneeName: 'D. Okello',
    assigneeEmail: 'd.okello@meridian-geomatics.example',
    crs: 'EPSG:4326 / UTM 36N',
    method: 'external',
    currentRevisionId: 'surv-wakiso-01-r1',
    revisions: [
      {
        revisionId: 'surv-wakiso-01-r1',
        versionNumber: 1,
        parentRevisionId: null,
        frozen: true,
        status: 'approved',
        savedAtUtc: '2026-12-28T11:30:00Z',
        authorName: 'D. Okello',
        parcelId: P_ESTATE,
        parcelRevisionId: P_ESTATE_REV,
        geometry: SYNTHETIC_PARCELS[0]?.revision.geometry ?? null,
        metrics: SYNTHETIC_PARCELS[0]?.revision.metrics ?? null,
        methods: ['external', 'gps'],
        observationPointIds: ['pt-bm-01', 'pt-bcn-01'],
        notes: 'RTK fixed perimeter observation reconciled against BM-KMP-01.',
        submittedAtUtc: '2026-12-28T12:00:00Z',
        reviewDecision: {
          status: 'approved',
          reviewerName: 'S. Namazzi',
          reviewerRole: 'qa_reviewer',
          reason: 'Ellipsoidal closure and markstone observations verified within 1:5000 tolerance.',
          decidedAtUtc: '2026-12-28T14:22:00Z',
        },
      },
    ],
    syncState: 'synced',
    notes: 'Approved boundary baseline for Block 118 subdivision design.',
    createdAtUtc: '2026-12-20T08:00:00Z',
    updatedAtUtc: '2026-12-28T14:22:00Z',
  },
  {
    id: 'surv-east-01',
    workspaceId: 'ws-meridian',
    experience: 'professional',
    projectId: 'proj-mukono-opening',
    clientId: 'cli-equatorial-coop',
    parcelId: P_EAST,
    parcelRevisionId: P_EAST_REV,
    title: 'East Garden Boundary Opening (Field Party A)',
    type: 'boundary',
    status: 'in_progress',
    assigneeMemberId: 'mem-mer-04',
    assignmentId: 'asg-east-01',
    assigneeName: 'D. Okello',
    assigneeEmail: 'd.okello@meridian-geomatics.example',
    crs: 'EPSG:4326 / UTM 36N',
    method: 'gps',
    currentRevisionId: 'surv-east-01-r1',
    revisions: [
      {
        revisionId: 'surv-east-01-r1',
        versionNumber: 1,
        parentRevisionId: null,
        frozen: false,
        status: 'in_progress',
        savedAtUtc: '2026-12-29T09:15:00Z',
        authorName: 'D. Okello',
        parcelId: P_EAST,
        parcelRevisionId: P_EAST_REV,
        geometry: SYNTHETIC_PARCELS[1]?.revision.geometry ?? null,
        metrics: SYNTHETIC_PARCELS[1]?.revision.metrics ?? null,
        methods: ['gps'],
        observationPointIds: ['pt-bcn-02'],
        notes: 'Corner re-establishment active along Seeta collector reserve.',
        submittedAtUtc: null,
        reviewDecision: null,
      },
    ],
    syncState: 'pending',
    notes: 'Assigned field survey for Equatorial Growers Cooperative.',
    createdAtUtc: '2026-12-27T07:30:00Z',
    updatedAtUtc: '2026-12-29T09:15:00Z',
  },
  {
    id: 'surv-east-02',
    workspaceId: 'ws-meridian',
    experience: 'professional',
    projectId: 'proj-wakiso-subdiv',
    clientId: 'cli-kampala-ridge',
    parcelId: P_EAST,
    parcelRevisionId: P_EAST_REV,
    title: 'East Garden Independent Check Traverse',
    type: 'traverse',
    status: 'submitted',
    assigneeMemberId: 'mem-mer-02',
    assignmentId: 'asg-east-02',
    assigneeName: 'R. Mukasa',
    assigneeEmail: 'r.mukasa@meridian-geomatics.example',
    crs: 'EPSG:4326 / UTM 36N',
    method: 'traverse',
    currentRevisionId: 'surv-east-02-r1',
    revisions: [
      {
        revisionId: 'surv-east-02-r1',
        versionNumber: 1,
        parentRevisionId: null,
        frozen: true,
        status: 'submitted',
        savedAtUtc: '2026-12-29T13:10:00Z',
        authorName: 'R. Mukasa',
        parcelId: P_EAST,
        parcelRevisionId: P_EAST_REV,
        geometry: SYNTHETIC_PARCELS[1]?.revision.geometry ?? null,
        metrics: SYNTHETIC_PARCELS[1]?.revision.metrics ?? null,
        methods: ['traverse'],
        observationPointIds: [],
        notes: 'Independent check traverse submitted for QA review.',
        submittedAtUtc: '2026-12-29T13:10:00Z',
        reviewDecision: null,
      },
    ],
    syncState: 'synced',
    notes: 'Separate engagement on shared land parcel — isolated from Cooperative project.',
    createdAtUtc: '2026-12-28T10:00:00Z',
    updatedAtUtc: '2026-12-29T13:10:00Z',
  },
  {
    id: 'surv-personal-01',
    workspaceId: 'ws-personal',
    experience: 'personal',
    projectId: null,
    clientId: null,
    parcelId: P_EAST,
    parcelRevisionId: P_EAST_REV,
    title: 'East Garden Weekend Area Check',
    type: 'area_measurement',
    status: 'draft',
    assigneeName: 'Personal Owner',
    crs: 'EPSG:4326',
    method: 'walk',
    currentRevisionId: 'surv-personal-01-r1',
    revisions: [
      {
        revisionId: 'surv-personal-01-r1',
        versionNumber: 1,
        parentRevisionId: null,
        frozen: false,
        status: 'draft',
        savedAtUtc: '2026-12-29T10:00:00Z',
        authorName: 'Personal Owner',
        parcelId: P_EAST,
        parcelRevisionId: P_EAST_REV,
        geometry: SYNTHETIC_PARCELS[1]?.revision.geometry ?? null,
        metrics: SYNTHETIC_PARCELS[1]?.revision.metrics ?? null,
        methods: ['walk'],
        observationPointIds: [],
        notes: 'Private perimeter walk saved locally on device.',
        submittedAtUtc: null,
        reviewDecision: null,
      },
    ],
    syncState: 'local',
    notes: 'Private local measurement without client or project.',
    createdAtUtc: '2026-12-29T09:45:00Z',
    updatedAtUtc: '2026-12-29T10:00:00Z',
  },
];

export const DEFAULT_DELIVERABLES: DeliverableRecord[] = [
  {
    id: 'deliv-wakiso-dp-01',
    workspaceId: 'ws-meridian',
    surveyId: 'surv-wakiso-01',
    surveyRevisionId: 'surv-wakiso-01-r1',
    projectId: 'proj-wakiso-subdiv',
    clientId: 'cli-kampala-ridge',
    parcelId: P_ESTATE,
    title: 'Wakiso Block 118 Approved Deed Plan (R1)',
    format: 'deed_plan_pdf',
    fileVersion: 1,
    status: 'shared',
    watermarked: false,
    generatedBy: 'Eng. E. Kato',
    generatedAtUtc: '2026-12-28T14:40:00Z',
  },
  {
    id: 'deliv-personal-01',
    workspaceId: 'ws-personal',
    surveyId: 'surv-personal-01',
    surveyRevisionId: 'surv-personal-01-r1',
    projectId: null,
    clientId: null,
    parcelId: P_EAST,
    title: 'East Garden Private Measurement Summary (Draft)',
    format: 'coordinate_schedule_csv',
    fileVersion: 1,
    status: 'draft',
    watermarked: true,
    generatedBy: 'Personal Owner',
    generatedAtUtc: '2026-12-29T10:05:00Z',
  },
];

export const DEFAULT_SYNC_QUEUE: SyncQueueItem[] = [
  {
    id: 'syncq-east-01',
    idempotencyKey: 'survey:surv-east-01:surv-east-01-r1',
    workspaceId: 'ws-meridian',
    entityType: 'survey',
    entityId: 'surv-east-01',
    label: 'East Garden Boundary Opening (R1 local capture)',
    ownerRole: 'field_surveyor',
    ownerName: 'D. Okello',
    status: 'pending',
    attempts: 1,
    lastError: null,
    updatedAtUtc: '2026-12-29T09:15:00Z',
  },
];

export function createDefaultPlatformState(): PlatformState {
  return {
    activeWorkspaceId: 'ws-meridian',
    activeRole: 'org_owner',
    workspaces: DEFAULT_WORKSPACES,
    modules: DEFAULT_MODULE_REGISTRY,
    members: DEFAULT_MEMBERS,
    surveyPoints: DEFAULT_SURVEY_POINTS,
    mapLayers: DEFAULT_MAP_LAYERS,
    workspaceDocuments: DEFAULT_WORKSPACE_DOCUMENTS,
    properties: DEFAULT_PROPERTIES,
    projects: DEFAULT_PROJECTS.map((p) => {
      const prop = DEFAULT_PROPERTIES.find((pr) => pr.id === p.propertyId);
      return {
        ...p,
        linkedParcelIds: prop ? [...prop.linkedParcelIds] : [],
      };
    }),
    clients: DEFAULT_CLIENTS,
    surveys: DEFAULT_SURVEYS,
    deliverables: DEFAULT_DELIVERABLES,
    shareGrants: DEFAULT_SHARE_GRANTS.map((g) =>
      g.id === 'grant-01'
        ? {
            ...g,
            surveyId: 'surv-wakiso-01',
            deliverableId: 'deliv-wakiso-dp-01',
            projectId: 'proj-wakiso-subdiv',
          }
        : g
    ),
    qualityReviews: DEFAULT_QUALITY_REVIEWS,
    auditEvents: DEFAULT_AUDIT_EVENTS,
    syncConflicts: [],
    syncQueue: DEFAULT_SYNC_QUEUE,
    lastCloudSyncUtc: null,
  };
}

export function loadPlatformState(): PlatformState {
  const defaults = createDefaultPlatformState();
  try {
    const raw = localStorage.getItem(PLATFORM_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PlatformState>;
    const existingModules = Array.isArray(parsed.modules) ? parsed.modules : [];
    const mergedModules = DEFAULT_MODULE_REGISTRY.map((def) => {
      const saved = existingModules.find((m) => m.key === def.key);
      return saved ? { ...def, enabled: saved.enabled } : def;
    });
    const rawWorkspaces =
      Array.isArray(parsed.workspaces) && parsed.workspaces.length > 0
        ? parsed.workspaces
        : defaults.workspaces;
    const hasPersonal = rawWorkspaces.some(
      (w) => w.experience === 'personal' || w.id === 'ws-personal'
    );
    const mergedWorkspaces = (
      hasPersonal
        ? rawWorkspaces
        : [...rawWorkspaces, DEFAULT_WORKSPACES.find((w) => w.id === 'ws-personal')!]
    ).map((w) => ({
      ...w,
      experience: w.experience ?? (w.tier === 'personal' ? 'personal' : 'professional'),
      seatLimit:
        w.seatLimit ??
        (w.tier === 'enterprise'
          ? 50
          : w.tier === 'business'
            ? 12
            : w.tier === 'professional'
              ? 5
              : 1),
      settings: w.settings ?? defaultSettingsFor(w.name, 'SRB-PENDING', w.country),
    }));

    return {
      activeWorkspaceId: parsed.activeWorkspaceId ?? defaults.activeWorkspaceId,
      activeRole: parsed.activeRole ?? defaults.activeRole,
      workspaces: mergedWorkspaces,
      modules: mergedModules,
      members:
        Array.isArray(parsed.members) && parsed.members.length > 0
          ? parsed.members
          : defaults.members,
      surveyPoints:
        Array.isArray(parsed.surveyPoints) && parsed.surveyPoints.length > 0
          ? parsed.surveyPoints
          : defaults.surveyPoints,
      mapLayers:
        Array.isArray(parsed.mapLayers) && parsed.mapLayers.length > 0
          ? parsed.mapLayers
          : defaults.mapLayers,
      workspaceDocuments:
        Array.isArray(parsed.workspaceDocuments) && parsed.workspaceDocuments.length > 0
          ? parsed.workspaceDocuments
          : defaults.workspaceDocuments,
      properties:
        Array.isArray(parsed.properties) && parsed.properties.length > 0
          ? parsed.properties
          : defaults.properties,
      projects:
        Array.isArray(parsed.projects) && parsed.projects.length > 0
          ? parsed.projects
          : defaults.projects,
      clients:
        Array.isArray(parsed.clients) && parsed.clients.length > 0
          ? parsed.clients
          : defaults.clients,
      surveys:
        Array.isArray(parsed.surveys) && parsed.surveys.length > 0
          ? parsed.surveys
          : defaults.surveys,
      deliverables:
        Array.isArray(parsed.deliverables) && parsed.deliverables.length > 0
          ? parsed.deliverables
          : defaults.deliverables,
      shareGrants: Array.isArray(parsed.shareGrants)
        ? parsed.shareGrants
        : defaults.shareGrants,
      qualityReviews: Array.isArray(parsed.qualityReviews)
        ? parsed.qualityReviews
        : defaults.qualityReviews,
      auditEvents:
        Array.isArray(parsed.auditEvents) && parsed.auditEvents.length > 0
          ? parsed.auditEvents
          : defaults.auditEvents,
      syncConflicts: Array.isArray(parsed.syncConflicts) ? parsed.syncConflicts : [],
      syncQueue: Array.isArray(parsed.syncQueue) ? parsed.syncQueue : defaults.syncQueue,
      lastCloudSyncUtc: parsed.lastCloudSyncUtc ?? null,
    };
  } catch {
    return defaults;
  }
}

export function savePlatformState(state: PlatformState): void {
  try {
    localStorage.setItem(PLATFORM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully (heavy binaries live in IndexedDB)
  }
}

export function appendAuditEvent(
  state: PlatformState,
  event: Omit<AuditEventRecord, 'id' | 'timestampUtc' | 'workspaceId'>
): PlatformState {
  const nextEvent: AuditEventRecord = {
    ...event,
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    workspaceId: state.activeWorkspaceId,
    timestampUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
  return {
    ...state,
    auditEvents: [nextEvent, ...state.auditEvents].slice(0, 200),
  };
}

export const INITIAL_MODULE_REGISTRY = DEFAULT_MODULE_REGISTRY;
export const INITIAL_SHARE_GRANTS = DEFAULT_SHARE_GRANTS;
export const INITIAL_PROPERTIES = DEFAULT_PROPERTIES;

