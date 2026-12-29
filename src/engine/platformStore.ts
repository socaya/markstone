import type {
  AuditEventRecord,
  ClientDirectoryRecord,
  ModuleRegistryItem,
  PermissionKey,
  PropertyRecord,
  QualityReviewRecord,
  SaasTierId,
  ShareGrantRecord,
  SurveyProjectRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';

const PLATFORM_STORAGE_KEY = 'markstone_platform_state_v1';

export const TIER_RANK: Record<SaasTierId, number> = {
  personal: 0,
  professional: 1,
  business: 2,
  enterprise: 3,
};

export const ROLE_LABELS: Record<WorkspaceRole, { label: string; scope: string }> = {
  platform_superadmin: { label: 'Platform Operator', scope: 'Operator Console + All Workspaces' },
  org_owner: { label: 'Organisation Owner', scope: 'Full Workspace, Billing, API & Approvals' },
  licensed_surveyor: { label: 'Licensed Surveyor', scope: 'Capture, Subdivide, Approve & Share' },
  qa_reviewer: { label: 'QA Reviewer', scope: 'Inspect, QA Checks & Approve/Reject' },
  field_surveyor: { label: 'Field Surveyor', scope: 'Capture, Job Cards & Draft Boundaries' },
  client_viewer: { label: 'Client Viewer', scope: 'Explicitly Shared Revisions Only' },
};

/**
 * Deny-by-default RBAC matrix (Master Plan Section 4 & Section 16).
 * Every sensitive action checks hasPermission(role, permission).
 */
export const ROLE_PERMISSIONS: Record<WorkspaceRole, PermissionKey[]> = {
  platform_superadmin: [
    'workspace.manage',
    'platform.operate',
    'modules.configure',
    'survey.capture',
    'survey.edit',
    'survey.approve',
    'properties.manage',
    'projects.manage',
    'sharing.manage',
    'billing.manage',
    'api_keys.manage',
    'audit.read',
  ],
  org_owner: [
    'workspace.manage',
    'survey.capture',
    'survey.edit',
    'survey.approve',
    'properties.manage',
    'projects.manage',
    'sharing.manage',
    'billing.manage',
    'api_keys.manage',
    'audit.read',
  ],
  licensed_surveyor: [
    'survey.capture',
    'survey.edit',
    'survey.approve',
    'properties.manage',
    'projects.manage',
    'sharing.manage',
    'audit.read',
  ],
  qa_reviewer: [
    'survey.approve',
    'audit.read',
  ],
  field_surveyor: [
    'survey.capture',
    'survey.edit',
    'properties.manage',
  ],
  client_viewer: [],
};

export function hasPermission(role: WorkspaceRole, permission: PermissionKey): boolean {
  const allowed = ROLE_PERMISSIONS[role];
  if (!Array.isArray(allowed)) return false;
  return allowed.includes(permission);
}

export function isPlatformOperator(role: WorkspaceRole): boolean {
  return hasPermission(role, 'platform.operate');
}

export function isModuleEntitled(
  moduleItem: ModuleRegistryItem,
  workspaceTier: SaasTierId
): { entitled: boolean; reason?: string } {
  if (!moduleItem.enabled) {
    return { entitled: false, reason: 'Disabled in Platform Module Registry' };
  }
  if (TIER_RANK[workspaceTier] < TIER_RANK[moduleItem.minTier]) {
    return {
      entitled: false,
      reason: `Requires ${moduleItem.minTier} plan or higher`,
    };
  }
  return { entitled: true };
}

export function getActiveClientShares(
  grants: ShareGrantRecord[],
  clientId?: string
): ShareGrantRecord[] {
  return grants.filter(
    (g) => g.status === 'active' && (!clientId || g.clientId === clientId)
  );
}

export const INITIAL_WORKSPACES: WorkspaceTenant[] = [
  {
    id: 'ws-meridian',
    name: 'Meridian Geomatics & Survey Ltd',
    slug: 'meridian-geomatics',
    tier: 'business',
    country: 'Uganda',
    defaultUnit: 'ha',
    seatCount: 8,
    activeParcelsCount: 5,
    status: 'active',
  },
  {
    id: 'ws-kampala-estates',
    name: 'Kampala Peri-Urban Land Partners',
    slug: 'kampala-peri-urban',
    tier: 'professional',
    country: 'Uganda',
    defaultUnit: 'acres',
    seatCount: 3,
    activeParcelsCount: 4,
    status: 'active',
  },
  {
    id: 'ws-solo-field',
    name: 'Independent Field Practice (Local)',
    slug: 'independent-field',
    tier: 'personal',
    country: 'Uganda',
    defaultUnit: 'm2',
    seatCount: 1,
    activeParcelsCount: 2,
    status: 'active',
  },
];

export const INITIAL_MODULE_REGISTRY: ModuleRegistryItem[] = [
  {
    key: 'dashboard',
    name: 'Practice Dashboard',
    group: 'Overview',
    route: 'dashboard',
    version: '1.3.0',
    minTier: 'personal',
    enabled: true,
    dependencies: [],
    requiredPermissions: [],
    description: 'Executive KPIs, active job queue, and measured land register.',
  },
  {
    key: 'field-capture',
    name: 'Field Capture & GNSS',
    group: 'Surveying',
    route: 'field',
    version: '1.3.0',
    minTier: 'personal',
    enabled: true,
    dependencies: [],
    requiredPermissions: ['survey.capture'],
    description: 'Offline walk/pin/manual capture, GNSS gates, holes, and immutable observations.',
  },
  {
    key: 'subdivision-roads',
    name: 'Subdivision & Universal Roads',
    group: 'Surveying',
    route: 'subdivision',
    version: '1.3.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: ['survey.edit'],
    description: 'Automated spine + double-loaded feeder road planner guaranteeing 100% lot access.',
  },
  {
    key: 'quality-approvals',
    name: 'Quality & Approvals',
    group: 'Surveying',
    route: 'quality',
    version: '1.3.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: ['survey.approve'],
    description: 'Automated WGS84 checks, reviewer sign-off, and audited exception overrides.',
  },
  {
    key: 'plots-gis',
    name: 'Plots & Satellite GIS',
    group: 'Land & Maps',
    route: 'plots',
    version: '1.3.0',
    minTier: 'personal',
    enabled: true,
    dependencies: [],
    requiredPermissions: [],
    description: 'Google Satellite/Hybrid GIS overlay, offline vector CAD view, NMEA RTK decoder.',
  },
  {
    key: 'properties-tenure',
    name: 'Properties & Tenure',
    group: 'Land & Maps',
    route: 'properties',
    version: '1.3.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: ['properties.manage'],
    description: 'Multi-parcel property register with Uganda administrative & tenure fields.',
  },
  {
    key: 'shapefile-studio',
    name: 'ESRI Shapefile Studio',
    group: 'Land & Maps',
    route: 'gis-shapefiles',
    version: '1.3.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: [],
    description: 'Binary .shp/.shx/.dbf/.prj/.cpg creation, inspection, and import.',
  },
  {
    key: 'projects-clients',
    name: 'Projects & Clients',
    group: 'Operations',
    route: 'projects',
    version: '1.3.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['properties-tenure'],
    requiredPermissions: ['projects.manage'],
    description: 'Survey project delivery, client directory, and owner-controlled revision sharing.',
  },
  {
    key: 'job-cards',
    name: 'Job Cards & Planning',
    group: 'Operations',
    route: 'ops-jobs',
    version: '1.3.0',
    minTier: 'professional',
    enabled: true,
    dependencies: [],
    requiredPermissions: [],
    description: 'Field crew scheduling, equipment kit allocation, and job workflow tracking.',
  },
  {
    key: 'pricing-invoicing',
    name: 'Pricing & Invoicing',
    group: 'Operations',
    route: 'ops-invoicing',
    version: '1.3.0',
    minTier: 'professional',
    enabled: true,
    dependencies: ['job-cards'],
    requiredPermissions: [],
    description: 'Terrain-weighted survey quote builder and printable client invoices.',
  },
  {
    key: 'rest-api-webhooks',
    name: 'Markstone API & Webhooks',
    group: 'Administration',
    route: 'gis-api',
    version: '1.3.0',
    minTier: 'business',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: ['api_keys.manage'],
    description: 'MARKSTONE_API_KEY, scoped tokens, signed markstone-boundary-v1 payloads, HTTPS webhooks.',
  },
  {
    key: 'sync-audit',
    name: 'Sync, Conflicts & Audit',
    group: 'Administration',
    route: 'sync-audit',
    version: '1.3.0',
    minTier: 'professional',
    enabled: true,
    dependencies: [],
    requiredPermissions: ['audit.read'],
    description: 'Offline sync posture, explicit conflict policy, and append-only tenant audit log.',
  },
  {
    key: 'print-reports',
    name: 'Reports & Print Plans',
    group: 'Administration',
    route: 'review',
    version: '1.3.0',
    minTier: 'personal',
    enabled: true,
    dependencies: ['plots-gis'],
    requiredPermissions: [],
    description: 'A4/A3 vector survey plans, fixture verification suite, and SHA-256 local backups.',
  },
  {
    key: 'billing-settings',
    name: 'Billing & Plan Settings',
    group: 'Administration',
    route: 'ops-billing',
    version: '1.3.0',
    minTier: 'personal',
    enabled: true,
    dependencies: [],
    requiredPermissions: ['billing.manage'],
    description: 'Plan tier entitlements, usage quotas, and workspace preferences.',
  },
];

export const INITIAL_PROPERTIES: PropertyRecord[] = [
  {
    id: 'prop-wakiso-01',
    workspaceId: 'ws-meridian',
    title: 'Kyadondo Block 214 Estate (Synthetic)',
    tenureType: 'mailo',
    district: 'Wakiso',
    county: 'Kyadondo',
    subcounty: 'Kira Municipality',
    parish: 'Kira',
    village: 'Mulawa',
    blockNumber: 'Block 214',
    plotNumber: 'Plot 1184–1186',
    registryReference: 'FRV-SYN-2026-041 (Unverified Draft)',
    ownerClaimant: 'Kira Greenfields Development Ltd (Synthetic)',
    linkedParcelIds: ['01960000-0000-7000-8000-000000000001'],
    notes: 'Synthetic example linking measured estate parcel for subdivision and title preparation.',
    updatedAtUtc: '2026-05-12T08:30:00Z',
    titleInstrumentType: 'certificate_of_title',
    volumeNumber: 'Private Mailo Vol. 214',
    folioNumber: 'Folio 18',
    instrumentNumber: 'WAK-SYN-0049218',
    deedPlanReference: 'DP-WAK-214-1184',
    titleIssueDate: '2024-08-19',
    landUseZoning: 'residential',
    declaredAreaText: '1.23 ha (approx. 3.04 acres per draft title)',
    proprietorType: 'company',
    ownerIdOrRegNumber: 'REG-800200019482 (Synthetic)',
    ownerContactPhone: '+256 700 000 101',
    ownerContactEmail: 'legal@kira-greenfields.example',
    ownerPostalAddress: 'P.O. Box 71042, Kampala',
    coOwners: 'None — Sole Corporate Proprietor',
    acquisitionMethod: 'purchase_sale',
    acquisitionDate: '2024-06-14',
    sellerOrPreviousOwner: 'Estate of S. Mukasa (Synthetic)',
    purchasePriceAmount: 420000000,
    purchasePriceCurrency: 'UGX',
    salesAgreementReference: 'SPA-KLA-2024-0614',
    witnessOrAdvocateName: 'M/s Meridian Advocates & Conveyancers (Synthetic)',
    encumbranceStatus: 'easement_wayleave',
    encumbranceDetails: '6 m utility & access road reserve along northern frontage.',
    verificationStatus: 'documents_attached',
    lastRegistrySearchDate: '2026-04-28',
    documents: [
      {
        id: 'doc-syn-001',
        category: 'certificate_of_title',
        title: 'Duplicate Certificate of Title — Kyadondo Block 214 Plot 1184',
        referenceNumber: 'WAK-SYN-0049218',
        issuingAuthority: 'Wakiso Ministry Zonal Office (Synthetic)',
        issueDate: '2024-08-19',
        verificationStatus: 'verified_by_surveyor',
        notes: 'Scanned copy matched against Block 214 Folio 18 reference (synthetic fixture).',
        uploadedBy: 'D. Namukasa (Licensed Surveyor)',
        uploadedAtUtc: '2026-05-01T10:15:00Z',
      },
      {
        id: 'doc-syn-002',
        category: 'sales_agreement',
        title: 'Executed Land Sale & Purchase Agreement',
        referenceNumber: 'SPA-KLA-2024-0614',
        issuingAuthority: 'M/s Meridian Advocates & Conveyancers (Synthetic)',
        issueDate: '2024-06-14',
        verificationStatus: 'verified_by_surveyor',
        notes: 'Witnessed by LC1 Chairperson Mulawa Village and buyer/seller advocates.',
        uploadedBy: 'D. Namukasa (Licensed Surveyor)',
        uploadedAtUtc: '2026-05-01T10:20:00Z',
      },
      {
        id: 'doc-syn-003',
        category: 'land_registry_search',
        title: 'Official Land Registry Search Statement',
        referenceNumber: 'SRC-WAK-2026-1192',
        issuingAuthority: 'Office of Titles — Wakiso MZO (Synthetic)',
        issueDate: '2026-04-28',
        verificationStatus: 'registry_confirmed',
        notes: 'Confirmed proprietor entry and zero active caveats as of search date.',
        uploadedBy: 'D. Namukasa (Licensed Surveyor)',
        uploadedAtUtc: '2026-05-02T09:05:00Z',
      },
    ],
  },
  {
    id: 'prop-mukono-02',
    workspaceId: 'ws-meridian',
    title: 'Kyaggwe Twin Agricultural Holdings (Synthetic)',
    tenureType: 'freehold',
    district: 'Mukono',
    county: 'Kyaggwe',
    subcounty: 'Nama',
    parish: 'Mpoma',
    village: 'Katoogo',
    blockNumber: 'Block 92',
    plotNumber: 'Plot 405 & 406',
    registryReference: 'FHR-SYN-2026-109 (Unverified Draft)',
    ownerClaimant: 'Mpoma Agri-Cooperative (Synthetic)',
    linkedParcelIds: ['01960000-0000-7000-8000-000000000002'],
    notes: 'Two disjoint cultivated parcels linked under a single property holding.',
    updatedAtUtc: '2026-05-14T11:15:00Z',
    titleInstrumentType: 'freehold_title',
    volumeNumber: 'FRV 1094',
    folioNumber: 'Folio 07',
    instrumentNumber: 'MKN-SYN-0018842',
    deedPlanReference: 'DP-MKN-092-405',
    titleIssueDate: '2023-11-05',
    landUseZoning: 'agricultural',
    declaredAreaText: '1.90 ha combined across Plots 405 & 406',
    proprietorType: 'cooperative',
    ownerIdOrRegNumber: 'COOP-MKN-4410 (Synthetic)',
    ownerContactPhone: '+256 700 000 202',
    ownerContactEmail: 'lands@mpoma-coop.example',
    ownerPostalAddress: 'Nama Subcounty, Mukono',
    acquisitionMethod: 'purchase_sale',
    acquisitionDate: '2023-09-22',
    sellerOrPreviousOwner: 'Katoogo Growers Association (Synthetic)',
    purchasePriceAmount: 185000000,
    purchasePriceCurrency: 'UGX',
    salesAgreementReference: 'SPA-MKN-2023-0922',
    witnessOrAdvocateName: 'Mukono Land Conveyance Chambers (Synthetic)',
    encumbranceStatus: 'none_recorded',
    encumbranceDetails: 'No mortgages or caveats recorded.',
    verificationStatus: 'registry_search_pending',
    documents: [
      {
        id: 'doc-syn-004',
        category: 'sales_agreement',
        title: 'Cooperative Acquisition Sales Agreement & LC1 Endorsement',
        referenceNumber: 'SPA-MKN-2023-0922',
        issuingAuthority: 'LC1 Katoogo & Mukono Conveyancers (Synthetic)',
        issueDate: '2023-09-22',
        verificationStatus: 'uploaded_unverified',
        notes: 'Awaiting updated Mukono MZO search confirmation.',
        uploadedBy: 'J. Ochieng (Field Surveyor)',
        uploadedAtUtc: '2026-05-14T11:10:00Z',
      },
    ],
  },
];

export const INITIAL_CLIENTS: ClientDirectoryRecord[] = [
  {
    id: 'cli-kira',
    workspaceId: 'ws-meridian',
    name: 'Kira Greenfields Development Ltd (Synthetic)',
    contactEmail: 'surveys@kira-greenfields.example',
    phone: '+256 700 000 101',
    organisationType: 'developer',
    portalAccessEnabled: true,
    createdAtUtc: '2026-04-10T09:00:00Z',
  },
  {
    id: 'cli-mpoma',
    workspaceId: 'ws-meridian',
    name: 'Mpoma Agri-Cooperative (Synthetic)',
    contactEmail: 'lands@mpoma-coop.example',
    phone: '+256 700 000 202',
    organisationType: 'cooperative',
    portalAccessEnabled: true,
    createdAtUtc: '2026-04-22T14:20:00Z',
  },
];

export const INITIAL_PROJECTS: SurveyProjectRecord[] = [
  {
    id: 'proj-kira-subdiv',
    workspaceId: 'ws-meridian',
    code: 'PRJ-2026-014',
    title: 'Kyadondo Block 214 Road-Access Subdivision',
    clientId: 'cli-kira',
    propertyId: 'prop-wakiso-01',
    status: 'qa_review',
    leadSurveyor: 'D. Namukasa (Licensed Surveyor)',
    dueDate: '2026-06-15',
    budgetUsd: 2450,
    tasks: [
      { id: 't1', label: 'Perimeter RTK boundary traverse & corner markers', done: true },
      { id: 't2', label: 'Generate spine & feeder access road layout (zero landlocked lots)', done: true },
      { id: 't3', label: 'Automated WGS84 QA review & Licensed Surveyor approval', done: false },
      { id: 't4', label: 'Deliver signed markstone-boundary-v1 & ESRI Shapefile to client portal', done: false },
    ],
  },
  {
    id: 'proj-mpoma-audit',
    workspaceId: 'ws-meridian',
    code: 'PRJ-2026-019',
    title: 'Mpoma Twin-Field Boundary Verification',
    clientId: 'cli-mpoma',
    propertyId: 'prop-mukono-02',
    status: 'fieldwork',
    leadSurveyor: 'J. Ochieng (Field Surveyor)',
    dueDate: '2026-06-28',
    budgetUsd: 1180,
    tasks: [
      { id: 't5', label: 'Capture north & south parcels as multi-part geometry', done: true },
      { id: 't6', label: 'Verify exclusion rings and edge bearings', done: false },
    ],
  },
];

export const INITIAL_SHARE_GRANTS: ShareGrantRecord[] = [
  {
    id: 'shr-001',
    workspaceId: 'ws-meridian',
    clientId: 'cli-kira',
    clientName: 'Kira Greenfields Development Ltd (Synthetic)',
    parcelId: '01960000-0000-7000-8000-000000000001',
    revisionId: '01960000-0000-7000-8000-000000000101',
    parcelAlias: 'East Garden (Synthetic)',
    scope: 'view_and_download',
    status: 'active',
    grantedBy: 'D. Namukasa (Licensed Surveyor)',
    grantedAtUtc: '2026-05-14T15:00:00Z',
    expiresAtUtc: '2026-08-14T15:00:00Z',
  },
];

export const INITIAL_QUALITY_REVIEWS: QualityReviewRecord[] = [
  {
    id: 'qa-001',
    parcelId: '01960000-0000-7000-8000-000000000001',
    revisionId: '01960000-0000-7000-8000-000000000101',
    parcelAlias: 'East Garden (Synthetic)',
    status: 'approved',
    automatedChecksPassed: true,
    findings: ['RFC 7946 ring winding verified', 'Zero self-intersections', 'WGS84 geodesic metrics verified'],
    reviewerName: 'D. Namukasa (Licensed Surveyor)',
    reviewerRole: 'licensed_surveyor',
    reviewedAtUtc: '2026-05-14T14:40:00Z',
    notes: 'Approved for client portal sharing and ESRI Shapefile delivery.',
  },
];

export const INITIAL_AUDIT_EVENTS: AuditEventRecord[] = [
  {
    id: 'aud-seed-001',
    workspaceId: 'ws-meridian',
    actorName: 'D. Namukasa',
    actorRole: 'licensed_surveyor',
    action: 'survey.approve',
    targetType: 'parcel_revision',
    targetId: '01960000-0000-7000-8000-000000000101',
    summary: 'Approved revision for "East Garden (Synthetic)" after automated WGS84 QA checks passed.',
    timestampUtc: '2026-05-14T14:40:00Z',
  },
  {
    id: 'aud-seed-002',
    workspaceId: 'ws-meridian',
    actorName: 'D. Namukasa',
    actorRole: 'licensed_surveyor',
    action: 'share.grant',
    targetType: 'share_grant',
    targetId: 'shr-001',
    summary: 'Granted Client Portal access (view_and_download) for "East Garden (Synthetic)" to Kira Greenfields.',
    timestampUtc: '2026-05-14T15:00:00Z',
  },
];

export interface PlatformPersistedState {
  workspaces: WorkspaceTenant[];
  modules: ModuleRegistryItem[];
  properties: PropertyRecord[];
  clients: ClientDirectoryRecord[];
  projects: SurveyProjectRecord[];
  shareGrants: ShareGrantRecord[];
  qualityReviews: QualityReviewRecord[];
  auditEvents: AuditEventRecord[];
}

export function getDefaultPlatformState(): PlatformPersistedState {
  return {
    workspaces: INITIAL_WORKSPACES,
    modules: INITIAL_MODULE_REGISTRY,
    properties: INITIAL_PROPERTIES,
    clients: INITIAL_CLIENTS,
    projects: INITIAL_PROJECTS,
    shareGrants: INITIAL_SHARE_GRANTS,
    qualityReviews: INITIAL_QUALITY_REVIEWS,
    auditEvents: INITIAL_AUDIT_EVENTS,
  };
}

export function loadPlatformState(): PlatformPersistedState {
  const defaults = getDefaultPlatformState();
  try {
    const raw = window.localStorage.getItem(PLATFORM_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PlatformPersistedState>;
    return {
      workspaces: Array.isArray(parsed.workspaces) && parsed.workspaces.length > 0 ? parsed.workspaces : defaults.workspaces,
      modules: Array.isArray(parsed.modules) && parsed.modules.length > 0 ? parsed.modules : defaults.modules,
      properties: Array.isArray(parsed.properties) ? parsed.properties : defaults.properties,
      clients: Array.isArray(parsed.clients) ? parsed.clients : defaults.clients,
      projects: Array.isArray(parsed.projects) ? parsed.projects : defaults.projects,
      shareGrants: Array.isArray(parsed.shareGrants) ? parsed.shareGrants : defaults.shareGrants,
      qualityReviews: Array.isArray(parsed.qualityReviews) ? parsed.qualityReviews : defaults.qualityReviews,
      auditEvents: Array.isArray(parsed.auditEvents) ? parsed.auditEvents : defaults.auditEvents,
    };
  } catch {
    return defaults;
  }
}

export function savePlatformState(state: PlatformPersistedState): void {
  try {
    window.localStorage.setItem(PLATFORM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota exceptions cleanly
  }
}
