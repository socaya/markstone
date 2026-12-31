import type {
  ClientDirectoryRecord,
  LocalParcelRecord,
  ModuleRegistryItem,
  PermissionKey,
  SaasTierId,
  SurveyProjectRecord,
  SurveyRecord,
  WorkspaceExperience,
  WorkspaceRole,
} from '../types/parcel';
import { hasPermission, isModuleEntitled } from './platformStore';

// ============================================================================
// Legacy Route IDs (100% preserved for backwards compatibility — N12 / N13)
// ============================================================================
export type NavRoute =
  | 'dashboard'
  | 'plots'
  | 'field'
  | 'points'
  | 'cogo'
  | 'layers'
  | 'subdivision'
  | 'quality'
  | 'properties'
  | 'documents'
  | 'projects'
  | 'ops-jobs'
  | 'ops-invoicing'
  | 'gis-shapefiles'
  | 'gis-api'
  | 'gis-webhooks'
  | 'review'
  | 'team'
  | 'settings'
  | 'sync-audit'
  | 'ops-billing';

export type AppSurface = 'workspace' | 'developer' | 'client-portal' | 'platform-operator' | 'public';

export type DeveloperSection =
  | 'overview'
  | 'applications'
  | 'api-reference'
  | 'api-keys'
  | 'sandbox'
  | 'webhooks'
  | 'deliveries'
  | 'gis-packages'
  | 'usage';

export type PublicPageId =
  | 'home'
  | 'features'
  | 'solutions'
  | 'pricing'
  | 'mobile'
  | 'enterprise'
  | 'contact'
  | 'login'
  | 'signup'
  | 'privacy'
  | 'terms';

export const ALL_PUBLIC_PAGES: readonly PublicPageId[] = [
  'home',
  'features',
  'solutions',
  'pricing',
  'mobile',
  'enterprise',
  'contact',
  'login',
  'signup',
  'privacy',
  'terms',
] as const;

export const ALL_DEVELOPER_SECTIONS: readonly DeveloperSection[] = [
  'overview',
  'applications',
  'api-reference',
  'api-keys',
  'sandbox',
  'webhooks',
  'deliveries',
  'gis-packages',
  'usage',
] as const;

// ============================================================================
// Canonical Destinations & Record Tabs (MARKSTONE-AI-STUDIO-NAVIGATION-AND-WORKFLOWS)
// ============================================================================
export type CanonicalDestinationId =
  | 'dashboard'
  | 'map'
  | 'clients'
  | 'projects'
  | 'land'
  | 'surveys'
  | 'tools'
  | 'reports'
  | 'settings';

export type ClientDetailTab =
  | 'overview'
  | 'projects'
  | 'properties'
  | 'documents'
  | 'contacts'
  | 'financials'
  | 'communications'
  | 'activity'
  | 'portal';

export type ProjectDetailTab =
  | 'overview'
  | 'planning'
  | 'land'
  | 'surveys'
  | 'map'
  | 'documents'
  | 'deliverables'
  | 'financials'
  | 'settings';

export type SurveyDetailTab =
  | 'overview'
  | 'map'
  | 'capture'
  | 'points'
  | 'calculations'
  | 'design'
  | 'quality'
  | 'evidence'
  | 'review'
  | 'outputs'
  | 'history';

export type LandParcelTab =
  | 'overview'
  | 'map'
  | 'history'
  | 'boundaries'
  | 'documents'
  | 'linked';

export type SettingsSection =
  | 'general'
  | 'surveying-planning'
  | 'survey-defaults'
  | 'units-crs'
  | 'maps'
  | 'offline-sync'
  | 'security'
  | 'subscription'
  | 'team'
  | 'integrations'
  | 'developer'
  | 'audit';

export const CLIENT_PRIMARY_TABS: readonly ClientDetailTab[] = [
  'overview',
  'projects',
  'properties',
  'documents',
] as const;
export const CLIENT_OVERFLOW_TABS: readonly ClientDetailTab[] = [
  'contacts',
  'financials',
  'communications',
  'activity',
  'portal',
] as const;
export const ALL_CLIENT_TABS: readonly ClientDetailTab[] = [
  ...CLIENT_PRIMARY_TABS,
  ...CLIENT_OVERFLOW_TABS,
];

export const PROJECT_PRIMARY_TABS: readonly ProjectDetailTab[] = [
  'overview',
  'planning',
  'land',
  'surveys',
  'map',
] as const;
export const PROJECT_OVERFLOW_TABS: readonly ProjectDetailTab[] = [
  'documents',
  'deliverables',
  'financials',
  'settings',
] as const;
export const ALL_PROJECT_TABS: readonly ProjectDetailTab[] = [
  ...PROJECT_PRIMARY_TABS,
  ...PROJECT_OVERFLOW_TABS,
];

export const SURVEY_PRIMARY_TABS: readonly SurveyDetailTab[] = [
  'overview',
  'map',
  'capture',
  'points',
  'calculations',
] as const;
export const SURVEY_OVERFLOW_TABS: readonly SurveyDetailTab[] = [
  'design',
  'quality',
  'evidence',
  'review',
  'outputs',
  'history',
] as const;
export const ALL_SURVEY_TABS: readonly SurveyDetailTab[] = [
  ...SURVEY_PRIMARY_TABS,
  ...SURVEY_OVERFLOW_TABS,
];

export const ALL_LAND_PARCEL_TABS: readonly LandParcelTab[] = [
  'overview',
  'map',
  'history',
  'boundaries',
  'documents',
  'linked',
] as const;

export const ALL_SETTINGS_SECTIONS: readonly SettingsSection[] = [
  'general',
  'surveying-planning',
  'survey-defaults',
  'units-crs',
  'maps',
  'offline-sync',
  'security',
  'subscription',
  'team',
  'integrations',
  'developer',
  'audit',
] as const;

// ============================================================================
// Parsed Location (Supports Both Canonical V2 and Legacy Compatibility Inputs)
// ============================================================================
export interface CanonicalLocation {
  surface: AppSurface;
  workspaceId?: string;
  destination: CanonicalDestinationId;
  clientId?: string;
  projectId?: string;
  surveyId?: string;
  parcelId?: string;
  propertyId?: string;
  revisionId?: string;
  conflictingRevisionParams?: boolean;
  tab?: string;
  view?: string;
  tool?: string;
  action?: string;
  settingsSection?: SettingsSection;
  developerSection?: DeveloperSection;
  publicPage?: PublicPageId;
  // Compatibility fields
  legacyRoute?: NavRoute;
  isLegacyAlias?: boolean;
}

export interface ParsedNavigationLocation {
  surface: AppSurface;
  route: NavRoute;
  parcelId?: string;
  propertyId?: string;
  subTab?: string;
  workspaceId?: string;
  canonical?: CanonicalLocation;
}

export const ALL_NAV_ROUTES: readonly NavRoute[] = [
  'dashboard',
  'plots',
  'field',
  'points',
  'cogo',
  'layers',
  'subdivision',
  'quality',
  'properties',
  'documents',
  'projects',
  'ops-jobs',
  'ops-invoicing',
  'gis-shapefiles',
  'gis-api',
  'gis-webhooks',
  'review',
  'team',
  'settings',
  'sync-audit',
  'ops-billing',
] as const;

const VALID_ROUTE_SET = new Set<string>(ALL_NAV_ROUTES);

export interface RouteBreadcrumbMeta {
  section: string;
  sectionRoute: NavRoute;
  label: string;
  moduleKey: string;
}

export const ROUTE_BREADCRUMBS: Record<NavRoute, RouteBreadcrumbMeta> = {
  dashboard: {
    section: 'Overview',
    sectionRoute: 'dashboard',
    label: 'Dashboard',
    moduleKey: 'dashboard',
  },
  plots: {
    section: 'Map Explorer',
    sectionRoute: 'plots',
    label: 'Plots & Satellite GIS',
    moduleKey: 'plots-gis',
  },
  field: {
    section: 'Surveys',
    sectionRoute: 'plots',
    label: 'Field Capture & GNSS',
    moduleKey: 'field-capture',
  },
  points: {
    section: 'Survey Tools',
    sectionRoute: 'points',
    label: 'Points & Beacons',
    moduleKey: 'points-beacons',
  },
  cogo: {
    section: 'Survey Tools',
    sectionRoute: 'cogo',
    label: 'COGO & Geodesy Tools',
    moduleKey: 'cogo-tools',
  },
  layers: {
    section: 'Map Explorer',
    sectionRoute: 'layers',
    label: 'Map Layers & Offline',
    moduleKey: 'map-layers',
  },
  subdivision: {
    section: 'Surveys',
    sectionRoute: 'plots',
    label: 'Subdivision & Roads',
    moduleKey: 'subdivision-roads',
  },
  quality: {
    section: 'Surveys',
    sectionRoute: 'quality',
    label: 'Quality & Approvals',
    moduleKey: 'quality-approvals',
  },
  'sync-audit': {
    section: 'Settings',
    sectionRoute: 'sync-audit',
    label: 'Sync, Conflicts & Audit',
    moduleKey: 'sync-audit',
  },
  properties: {
    section: 'Land & Properties',
    sectionRoute: 'properties',
    label: 'Properties & Titles',
    moduleKey: 'properties-tenure',
  },
  documents: {
    section: 'Reports',
    sectionRoute: 'documents',
    label: 'Documents & Evidence',
    moduleKey: 'documents-vault',
  },
  projects: {
    section: 'Projects',
    sectionRoute: 'projects',
    label: 'Projects & Clients',
    moduleKey: 'projects-clients',
  },
  'ops-jobs': {
    section: 'Projects',
    sectionRoute: 'ops-jobs',
    label: 'Job Cards & Planning',
    moduleKey: 'job-cards',
  },
  'ops-invoicing': {
    section: 'Projects',
    sectionRoute: 'ops-jobs',
    label: 'Pricing, Quotes & Invoicing',
    moduleKey: 'pricing-invoicing',
  },
  'gis-shapefiles': {
    section: 'Reports',
    sectionRoute: 'gis-shapefiles',
    label: 'Shapefiles & CAD DXF',
    moduleKey: 'shapefile-studio',
  },
  'gis-api': {
    section: 'Settings',
    sectionRoute: 'gis-api',
    label: 'API Keys & Integrations',
    moduleKey: 'rest-api-webhooks',
  },
  'gis-webhooks': {
    section: 'Settings',
    sectionRoute: 'gis-api',
    label: 'Webhooks & Boundary Packages',
    moduleKey: 'rest-api-webhooks',
  },
  review: {
    section: 'Reports',
    sectionRoute: 'review',
    label: 'Reports & Print Plans',
    moduleKey: 'print-reports',
  },
  team: {
    section: 'Settings',
    sectionRoute: 'team',
    label: 'Team & Access',
    moduleKey: 'team-staff',
  },
  settings: {
    section: 'Settings',
    sectionRoute: 'settings',
    label: 'Workspace Settings',
    moduleKey: 'workspace-settings',
  },
  'ops-billing': {
    section: 'Settings',
    sectionRoute: 'ops-billing',
    label: 'Subscription & Billing',
    moduleKey: 'billing-settings',
  },
};

export const ROUTE_REQUIRED_PERMISSION: Partial<Record<NavRoute, PermissionKey>> = {
  'gis-api': 'api_keys.manage',
  'gis-webhooks': 'api_keys.manage',
  'ops-billing': 'billing.manage',
  'sync-audit': 'audit.read',
  team: 'team.manage',
  field: 'survey.edit',
  // Section 1G: Local subdivision planning is available to all user types; shared writes remain guarded at commit boundary.
  'ops-invoicing': 'financials.read',
};

export function checkRouteRoleAccess(
  role: WorkspaceRole,
  route: NavRoute
): { allowed: boolean; requiredPermission?: PermissionKey } {
  const req = ROUTE_REQUIRED_PERMISSION[route];
  if (!req) return { allowed: true };
  return {
    allowed: hasPermission(role, req),
    requiredPermission: req,
  };
}

// ============================================================================
// Unified Typed Navigation Registry (Single Source of Truth)
// ============================================================================
export interface NavDestinationDefinition {
  id: CanonicalDestinationId;
  surface: AppSurface;
  supportedExperiences: WorkspaceExperience[];
  personalOrder?: number;
  professionalOrder?: number;
  isFooter?: boolean;
  gapAfter?: boolean;
  gapBefore?: boolean;
  labels: Record<WorkspaceExperience, string>;
  iconKey:
    | 'dashboard'
    | 'map'
    | 'clients'
    | 'projects'
    | 'land'
    | 'surveys'
    | 'tools'
    | 'reports'
    | 'settings';
  moduleKeys: string[];
  /** Permissions required (any-of for access; empty = open to all workspace members except client_viewer) */
  anyPermissions?: PermissionKey[];
  /** Allow access when user has assigned surveys even without directory permission (e.g. fieldworker N07) */
  allowWhenAssigned?: boolean;
  searchAliases: string[];
  legacyRoutes: NavRoute[];
}

export const NAV_REGISTRY: readonly NavDestinationDefinition[] = [
  {
    id: 'dashboard',
    surface: 'workspace',
    supportedExperiences: ['personal', 'professional'],
    personalOrder: 1,
    professionalOrder: 1,
    labels: { personal: 'Dashboard', professional: 'Dashboard' },
    iconKey: 'dashboard',
    moduleKeys: ['dashboard'],
    searchAliases: ['home', 'overview', 'tasks', 'assignments', 'resume'],
    legacyRoutes: ['dashboard'],
  },
  {
    id: 'map',
    surface: 'workspace',
    supportedExperiences: ['personal', 'professional'],
    personalOrder: 2,
    professionalOrder: 2,
    gapAfter: true,
    labels: { personal: 'Map Explorer', professional: 'Map Explorer' },
    iconKey: 'map',
    moduleKeys: ['plots-gis'],
    searchAliases: [
      'plots',
      'satellite',
      'gis',
      'layers',
      'offline maps',
      'basemaps',
      'draw',
      'remote plotting',
      'measure',
      'import',
    ],
    legacyRoutes: ['plots', 'layers'],
  },
  {
    id: 'clients',
    surface: 'workspace',
    supportedExperiences: ['professional'],
    professionalOrder: 3,
    labels: { personal: 'Clients', professional: 'Clients' },
    iconKey: 'clients',
    moduleKeys: ['projects-clients'],
    anyPermissions: ['clients.read', 'projects.manage'],
    searchAliases: ['clients', 'customers', 'crm', 'portal access', 'contacts'],
    legacyRoutes: [],
  },
  {
    id: 'projects',
    surface: 'workspace',
    supportedExperiences: ['professional'],
    professionalOrder: 4,
    labels: { personal: 'Projects', professional: 'Projects' },
    iconKey: 'projects',
    moduleKeys: ['projects-clients', 'job-cards'],
    anyPermissions: ['projects.read', 'projects.manage'],
    allowWhenAssigned: true,
    searchAliases: [
      'projects',
      'engagements',
      'jobs',
      'job cards',
      'planning',
      'project planning',
      'my assignments',
      'review queue',
      'needs linking',
      'invoices',
      'financials',
      'deliverables',
    ],
    legacyRoutes: ['projects', 'ops-jobs', 'ops-invoicing'],
  },
  {
    id: 'land',
    surface: 'workspace',
    supportedExperiences: ['personal', 'professional'],
    personalOrder: 3,
    professionalOrder: 5,
    labels: { personal: 'My Land', professional: 'Land & Properties' },
    iconKey: 'land',
    moduleKeys: ['properties-tenure', 'plots-gis'],
    searchAliases: [
      'my land',
      'land',
      'properties',
      'parcels',
      'titles',
      'tenure',
      'boundaries',
      'ownership',
      'disputes',
      'plots',
    ],
    legacyRoutes: ['properties'],
  },
  {
    id: 'surveys',
    surface: 'workspace',
    supportedExperiences: ['personal', 'professional'],
    personalOrder: 4,
    // Not a top-level Professional sidebar item (surveys live inside Projects / Assignments),
    // but remains a canonical detail destination for both Personal & Professional!
    labels: { personal: 'My Surveys', professional: 'Surveys' },
    iconKey: 'surveys',
    moduleKeys: ['field-capture', 'plots-gis'],
    searchAliases: [
      'my surveys',
      'surveys',
      'capture',
      'gnss',
      'field capture',
      'subdivision',
      'design',
      'quality',
      'qa',
      'review',
    ],
    legacyRoutes: ['field', 'subdivision', 'quality'],
  },
  {
    id: 'tools',
    surface: 'workspace',
    supportedExperiences: ['personal', 'professional'],
    personalOrder: 5,
    professionalOrder: 6,
    gapBefore: true,
    labels: { personal: 'Survey Tools', professional: 'Survey Tools' },
    iconKey: 'tools',
    moduleKeys: ['cogo-tools', 'points-beacons'],
    searchAliases: [
      'survey tools',
      'cogo',
      'geodesy',
      'calculators',
      'beacons',
      'points',
      'benchmarks',
      'traverse',
      'crs',
      'utm',
      'arc 1960',
    ],
    legacyRoutes: ['cogo', 'points'],
  },
  {
    id: 'reports',
    surface: 'workspace',
    supportedExperiences: ['personal', 'professional'],
    personalOrder: 6,
    professionalOrder: 7,
    labels: { personal: 'Reports', professional: 'Reports' },
    iconKey: 'reports',
    moduleKeys: ['print-reports', 'documents-vault', 'shapefile-studio'],
    searchAliases: [
      'reports',
      'print',
      'print plans',
      'deed plans',
      'survey drawings',
      'exports',
      'shapefiles',
      'dxf',
      'cad',
      'documents',
      'document library',
      'deliverables',
    ],
    legacyRoutes: ['review', 'documents', 'gis-shapefiles'],
  },
  {
    id: 'settings',
    surface: 'workspace',
    supportedExperiences: ['personal', 'professional'],
    isFooter: true,
    labels: { personal: 'Settings', professional: 'Settings' },
    iconKey: 'settings',
    moduleKeys: ['workspace-settings'],
    searchAliases: [
      'settings',
      'preferences',
      'units',
      'crs',
      'offline',
      'sync',
      'sync queue',
      'conflicts',
      'security',
      'subscription',
      'billing',
      'plans',
      'subscription plans',
      'team',
      'staff',
      'api',
      'api keys',
      'webhooks',
      'developer',
      'audit',
    ],
    legacyRoutes: ['settings', 'team', 'ops-billing', 'gis-api', 'gis-webhooks', 'sync-audit'],
  },
] as const;

export interface SidebarItemView {
  id: CanonicalDestinationId;
  label: string;
  iconKey: NavDestinationDefinition['iconKey'];
  gapAfter?: boolean;
  gapBefore?: boolean;
  isFooter?: boolean;
}

export interface AccessContext {
  experience: WorkspaceExperience;
  role: WorkspaceRole;
  tier: SaasTierId;
  modules: ModuleRegistryItem[];
  hasAssignedSurveys?: boolean;
  hasDeveloperAccess?: boolean;
}

export function isAnyModuleAvailable(
  moduleKeys: string[],
  tier: SaasTierId,
  modules: ModuleRegistryItem[]
): boolean {
  if (moduleKeys.length === 0) return true;
  // At least one backing module must be enabled & entitled
  return moduleKeys.some((key) => {
    const mod = modules.find((m) => m.key === key);
    if (!mod) return true;
    return isModuleEntitled(mod, tier).entitled;
  });
}

export function canAccessDestination(
  destId: CanonicalDestinationId,
  ctx: AccessContext
): { allowed: boolean; reason?: string } {
  if (ctx.role === 'client_viewer') {
    return {
      allowed: false,
      reason: 'Client Viewer accounts use the Client Portal rather than the subscriber workspace.',
    };
  }
  const def = NAV_REGISTRY.find((d) => d.id === destId);
  if (!def) return { allowed: false, reason: 'Unknown navigation destination.' };

  if (!def.supportedExperiences.includes(ctx.experience)) {
    return {
      allowed: false,
      reason: `${def.labels.professional} is only available in Professional workspaces.`,
    };
  }

  // Personal workspace allows Survey Tools / Reports with its baseline personal tools even on personal tier
  const moduleCheckBypassedForPersonalBaseline =
    ctx.experience === 'personal' &&
    (destId === 'tools' || destId === 'reports' || destId === 'surveys' || destId === 'land');

  if (!moduleCheckBypassedForPersonalBaseline) {
    // Check explicit disable first (if all backing modules are explicitly disabled by operator)
    const matchingMods = def.moduleKeys
      .map((k) => ctx.modules.find((m) => m.key === k))
      .filter((m): m is ModuleRegistryItem => Boolean(m));
    if (matchingMods.length > 0 && matchingMods.every((m) => !m.enabled)) {
      return { allowed: false, reason: 'Module is disabled for this workspace.' };
    }
    if (!isAnyModuleAvailable(def.moduleKeys, ctx.tier, ctx.modules)) {
      return {
        allowed: false,
        reason: `This destination requires a higher workspace tier than ${ctx.tier}.`,
      };
    }
  } else {
    // Even in Personal mode, honor explicit operator module disable on ALL backing modules
    const matchingMods = def.moduleKeys
      .map((k) => ctx.modules.find((m) => m.key === k))
      .filter((m): m is ModuleRegistryItem => Boolean(m));
    if (matchingMods.length > 0 && matchingMods.every((m) => !m.enabled)) {
      return { allowed: false, reason: 'Module is disabled for this workspace.' };
    }
  }

  if (def.anyPermissions && def.anyPermissions.length > 0) {
    const hasPerm = def.anyPermissions.some((p) => hasPermission(ctx.role, p));
    if (!hasPerm) {
      if (def.allowWhenAssigned && ctx.hasAssignedSurveys) {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: `Your role (${ctx.role}) does not have permission to access ${def.labels[ctx.experience]}.`,
      };
    }
  }

  return { allowed: true };
}

export function canAccessSettingsSection(
  section: SettingsSection,
  ctx: AccessContext
): { allowed: boolean; reason?: string } {
  if (ctx.role === 'client_viewer') {
    return { allowed: false, reason: 'Not available to client viewers.' };
  }
  const modEnabled = (key: string) => {
    const m = ctx.modules.find((x) => x.key === key);
    return m ? isModuleEntitled(m, ctx.tier).entitled : true;
  };
  switch (section) {
    case 'team':
      if (ctx.experience !== 'professional') {
        return { allowed: false, reason: 'Team & Access applies to Professional workspaces.' };
      }
      if (!hasPermission(ctx.role, 'team.manage')) {
        return { allowed: false, reason: 'Requires team.manage permission.' };
      }
      if (!modEnabled('team-staff')) {
        return { allowed: false, reason: 'Team & Staff module is disabled or unentitled.' };
      }
      return { allowed: true };
    case 'developer':
    case 'integrations': {
      // Section 5: Developer access is independent of workspace kind, package, and operator privileges.
      const allowedByPerm =
        ctx.hasDeveloperAccess === true ||
        hasPermission(ctx.role, 'developer.read') ||
        hasPermission(ctx.role, 'api_keys.manage') ||
        hasPermission(ctx.role, 'developer.apps.manage');
      if (!allowedByPerm) {
        return { allowed: false, reason: 'Requires developer or API key management permission.' };
      }
      const restMod = ctx.modules.find((x) => x.key === 'rest-api-webhooks');
      if (restMod && !restMod.enabled) {
        return { allowed: false, reason: 'Developer API & Webhooks module is disabled.' };
      }
      return { allowed: true };
    }
    case 'subscription':
      if (ctx.experience === 'professional' && !hasPermission(ctx.role, 'billing.manage')) {
        return { allowed: false, reason: 'Requires billing.manage permission.' };
      }
      if (!modEnabled('billing-settings')) {
        return { allowed: false, reason: 'Subscription settings are disabled.' };
      }
      return { allowed: true };
    case 'audit':
      if (ctx.experience !== 'professional') {
        return { allowed: false, reason: 'Organisation audit log applies to Professional workspaces.' };
      }
      if (!hasPermission(ctx.role, 'audit.read')) {
        return { allowed: false, reason: 'Requires audit.read permission.' };
      }
      return { allowed: true };
    case 'offline-sync':
      // Every signed-in or offline user can inspect their OWN sync queue without audit.read (N18)!
      return { allowed: true };
    default:
      return { allowed: true };
  }
}

/**
 * Returns the exact ordered sidebar destinations for the active workspace experience & role.
 * Personal: 6 primary links + Settings footer.
 * Professional: 7 primary links + Settings footer (omitting inaccessible items — never padded).
 */
export function getSidebarDestinations(ctx: AccessContext): {
  primary: SidebarItemView[];
  footer: SidebarItemView[];
} {
  const primary: SidebarItemView[] = [];
  const footer: SidebarItemView[] = [];

  const defs = NAV_REGISTRY.filter((d) => {
    if (d.isFooter) return true;
    return ctx.experience === 'personal'
      ? typeof d.personalOrder === 'number'
      : typeof d.professionalOrder === 'number';
  }).sort((a, b) => {
    if (a.isFooter) return 1;
    if (b.isFooter) return -1;
    const ordA = ctx.experience === 'personal' ? (a.personalOrder ?? 99) : (a.professionalOrder ?? 99);
    const ordB = ctx.experience === 'personal' ? (b.personalOrder ?? 99) : (b.professionalOrder ?? 99);
    return ordA - ordB;
  });

  for (const def of defs) {
    const check = canAccessDestination(def.id, ctx);
    if (!check.allowed) continue;
    const view: SidebarItemView = {
      id: def.id,
      label: def.labels[ctx.experience],
      iconKey: def.iconKey,
      gapAfter: def.gapAfter,
      gapBefore: def.gapBefore,
      isFooter: def.isFooter,
    };
    if (def.isFooter) {
      footer.push(view);
    } else {
      primary.push(view);
    }
  }

  return { primary, footer };
}

/**
 * Active sidebar parent highlight (Section 7):
 * Keep Projects active on a Professional survey and My Surveys active on a Personal survey.
 */
export function getActiveSidebarDestination(
  loc: CanonicalLocation,
  experience: WorkspaceExperience
): CanonicalDestinationId {
  if (loc.destination === 'surveys' && experience === 'professional') {
    return 'projects';
  }
  return loc.destination;
}

// ============================================================================
// Legacy Route -> Canonical Location Translator (All 21 Legacy IDs — N12 / N13)
// ============================================================================
export function translateLegacyRouteToCanonical(params: {
  legacyRoute: NavRoute;
  workspaceId?: string;
  experience: WorkspaceExperience;
  parcelId?: string;
  propertyId?: string;
  surveyId?: string;
  revisionId?: string;
  subTab?: string;
}): CanonicalLocation {
  const {
    legacyRoute,
    workspaceId,
    experience,
    parcelId,
    propertyId,
    surveyId,
    revisionId,
    subTab,
  } = params;

  const base = {
    surface: 'workspace' as const,
    workspaceId,
    legacyRoute,
    isLegacyAlias: true,
  };

  switch (legacyRoute) {
    case 'dashboard':
      return { ...base, destination: 'dashboard' };
    case 'plots':
      return { ...base, destination: 'map', parcelId };
    case 'layers':
      return {
        ...base,
        destination: 'map',
        parcelId,
        tab: subTab === 'offline' ? 'offline' : 'layers',
      };
    case 'field':
      if (surveyId) {
        return { ...base, destination: 'surveys', surveyId, tab: 'capture', revisionId };
      }
      return { ...base, destination: 'surveys', action: 'capture', parcelId };
    case 'points':
      if (surveyId) {
        return { ...base, destination: 'surveys', surveyId, tab: 'points', revisionId };
      }
      return { ...base, destination: 'tools', tool: 'points', parcelId };
    case 'cogo':
      if (surveyId) {
        return { ...base, destination: 'surveys', surveyId, tab: 'calculations', revisionId };
      }
      return { ...base, destination: 'tools', tool: 'cogo', parcelId };
    case 'subdivision':
      if (surveyId) {
        return { ...base, destination: 'surveys', surveyId, tab: 'design', revisionId };
      }
      return { ...base, destination: 'surveys', action: 'design', parcelId };
    case 'quality':
      if (surveyId) {
        return { ...base, destination: 'surveys', surveyId, tab: 'review', revisionId };
      }
      return experience === 'professional'
        ? { ...base, destination: 'projects', view: 'review', parcelId }
        : { ...base, destination: 'surveys', view: 'quality', parcelId };
    case 'properties':
      return propertyId
        ? { ...base, destination: 'land', propertyId, view: 'properties' }
        : { ...base, destination: 'land', view: 'properties', parcelId };
    case 'documents':
      return { ...base, destination: 'reports', tab: 'documents', parcelId };
    case 'projects':
      if (experience === 'personal') {
        return { ...base, destination: 'surveys' };
      }
      if (subTab === 'clients') {
        return { ...base, destination: 'clients' };
      }
      if (subTab === 'shares') {
        return { ...base, destination: 'reports', tab: 'shares' };
      }
      return { ...base, destination: 'projects' };
    case 'ops-jobs':
      return experience === 'professional'
        ? { ...base, destination: 'projects', view: 'planning' }
        : { ...base, destination: 'surveys' };
    case 'ops-invoicing':
      return experience === 'professional'
        ? { ...base, destination: 'projects', view: 'financials' }
        : { ...base, destination: 'reports' };
    case 'ops-billing':
      return { ...base, destination: 'settings', settingsSection: 'subscription' };
    case 'gis-shapefiles':
      if (subTab === 'import') {
        return { ...base, destination: 'map', tab: 'import', parcelId };
      }
      return { ...base, destination: 'reports', tab: 'exports', parcelId };
    case 'gis-api':
      return { ...base, destination: 'settings', settingsSection: 'developer', tab: 'api' };
    case 'gis-webhooks':
      return { ...base, destination: 'settings', settingsSection: 'developer', tab: 'webhooks' };
    case 'review':
      // IMPORTANT (N13): legacy route `review` means Reports & Print Plans, NOT QA!
      if (surveyId) {
        return { ...base, destination: 'surveys', surveyId, tab: 'outputs', revisionId };
      }
      return { ...base, destination: 'reports', tab: 'print', parcelId, revisionId };
    case 'team':
      return { ...base, destination: 'settings', settingsSection: 'team' };
    case 'settings': {
      const validSec = ALL_SETTINGS_SECTIONS.includes(subTab as SettingsSection)
        ? (subTab as SettingsSection)
        : 'general';
      return { ...base, destination: 'settings', settingsSection: validSec };
    }
    case 'sync-audit':
      return {
        ...base,
        destination: 'settings',
        settingsSection: subTab === 'audit' ? 'audit' : 'offline-sync',
      };
    default:
      return { ...base, destination: 'dashboard' };
  }
}

// ============================================================================
// Canonical Hash Parser & Builder (Section 7)
// ============================================================================
function safeDecode(seg: string | undefined): string | undefined {
  if (!seg) return undefined;
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

function safeEncode(id: string): string {
  return encodeURIComponent(id);
}

const PUBLIC_PAGE_SET: ReadonlySet<string> = new Set(ALL_PUBLIC_PAGES);

export function resolvePublicPageId(segment?: string): PublicPageId {
  if (!segment) return 'home';
  const normalized = segment.toLowerCase();
  if (normalized === 'landing' || normalized === 'public' || normalized === 'index') return 'home';
  if (normalized === 'signin' || normalized === 'sign-in') return 'login';
  if (normalized === 'register' || normalized === 'trial' || normalized === 'start') return 'signup';
  if (normalized === 'platform') return 'features';
  if (normalized === 'security') return 'enterprise';
  if (PUBLIC_PAGE_SET.has(normalized)) return normalized as PublicPageId;
  return 'home';
}

export function parseBrowserLocation(
  pathname: string,
  rawHash: string,
  defaultWorkspaceId = 'ws-meridian',
  experience: WorkspaceExperience = 'professional'
): CanonicalLocation {
  const cleanedHash = rawHash.replace(/^#\/?/, '').trim();
  if (cleanedHash) {
    return parseCanonicalHash(rawHash, defaultWorkspaceId, experience);
  }
  const cleanPath = pathname.replace(/^\/+|\/+$/g, '').trim();
  if (!cleanPath) {
    return { surface: 'public', destination: 'dashboard', publicPage: 'home' };
  }
  const firstSeg = cleanPath.split('/')[0].toLowerCase();
  if (firstSeg === 'app' || firstSeg === 'workspace') {
    return { surface: 'workspace', workspaceId: defaultWorkspaceId, destination: 'dashboard' };
  }
  if (firstSeg === 'portal' || firstSeg === 'client-portal') {
    return { surface: 'client-portal', destination: 'dashboard' };
  }
  if (firstSeg === 'operator' || firstSeg === 'platform-operator') {
    return { surface: 'platform-operator', destination: 'dashboard' };
  }
  if (firstSeg === 'developer') {
    return {
      surface: 'developer',
      workspaceId: defaultWorkspaceId,
      destination: 'settings',
      developerSection: 'overview',
    };
  }
  if (firstSeg === 'public') {
    const sub = cleanPath.split('/')[1];
    return { surface: 'public', destination: 'dashboard', publicPage: resolvePublicPageId(sub) };
  }
  return {
    surface: 'public',
    destination: 'dashboard',
    publicPage: resolvePublicPageId(firstSeg),
  };
}

export function parseCanonicalHash(
  rawHash: string,
  defaultWorkspaceId = 'ws-meridian',
  experience: WorkspaceExperience = 'professional'
): CanonicalLocation {
  const cleaned = rawHash.replace(/^#\/?/, '').trim();
  if (!cleaned) {
    return { surface: 'public', destination: 'dashboard', publicPage: 'home' };
  }

  const [pathPart, queryPart] = cleaned.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart ?? '');
  const parcelId = params.get('parcel') || undefined;
  const propertyId = params.get('property') || undefined;
  const surveyIdParam = params.get('survey') || undefined;
  const projectIdParam = params.get('project') || undefined;
  const clientIdParam = params.get('client') || undefined;
  // R04: Support both ?revision= and ?rev= aliases; detect conflicting values explicitly!
  const revisionFullParam = params.get('revision') || undefined;
  const revisionShortParam = params.get('rev') || undefined;
  const conflictingRevisionParams = Boolean(
    revisionFullParam && revisionShortParam && revisionFullParam !== revisionShortParam
  );
  const revisionId = conflictingRevisionParams
    ? undefined
    : (revisionFullParam ?? revisionShortParam);
  const tab = params.get('tab') || undefined;
  const view = params.get('view') || undefined;
  const tool = params.get('tool') || undefined;
  const action = params.get('action') || undefined;

  // Separate application surfaces (N19 + Section 5 Developer Workspace)
  if (segments[0] === 'portal' || segments[0] === 'client-portal') {
    return { surface: 'client-portal', destination: 'dashboard', clientId: clientIdParam };
  }
  if (segments[0] === 'operator' || segments[0] === 'platform-operator') {
    return { surface: 'platform-operator', destination: 'dashboard' };
  }
  if (segments[0] === 'app') {
    return { surface: 'workspace', workspaceId: defaultWorkspaceId, destination: 'dashboard' };
  }
  if (
    segments[0] === 'public' ||
    segments[0] === 'landing' ||
    PUBLIC_PAGE_SET.has(segments[0]?.toLowerCase() ?? '') ||
    segments[0] === 'signin' ||
    segments[0] === 'security' ||
    segments[0] === 'platform'
  ) {
    const targetSeg = segments[0] === 'public' ? segments[1] : segments[0];
    return {
      surface: 'public',
      destination: 'dashboard',
      publicPage: resolvePublicPageId(targetSeg),
    };
  }
  if (segments[0] === 'developer') {
    const devSec =
      segments[1] && ALL_DEVELOPER_SECTIONS.includes(segments[1] as DeveloperSection)
        ? (segments[1] as DeveloperSection)
        : 'overview';
    return {
      surface: 'developer',
      workspaceId: params.get('ws') || defaultWorkspaceId,
      destination: 'settings',
      developerSection: devSec,
    };
  }

  // 1. Canonical V2 prefix: #/workspace/w/<workspaceId>/<destination>/... (and #/w/<workspaceId>/... alias)
  const isWorkspaceWPrefix = segments[0] === 'workspace' && segments[1] === 'w' && Boolean(segments[2]);
  const isShortWPrefix = segments[0] === 'w' && Boolean(segments[1]);
  if (isWorkspaceWPrefix || isShortWPrefix) {
    const offset = isWorkspaceWPrefix ? 2 : 1;
    const wsId = safeDecode(segments[offset]) ?? defaultWorkspaceId;
    const dest = segments[offset + 1] ?? 'dashboard';
    const seg4 = safeDecode(segments[offset + 2]);
    const seg5 = safeDecode(segments[offset + 3]);
    const seg6 = safeDecode(segments[offset + 4]);

    if (dest === 'developer') {
      const devSec =
        seg4 && ALL_DEVELOPER_SECTIONS.includes(seg4 as DeveloperSection)
          ? (seg4 as DeveloperSection)
          : 'overview';
      return {
        surface: 'developer',
        workspaceId: wsId,
        destination: 'settings',
        developerSection: devSec,
      };
    }

    switch (dest) {
      case 'dashboard':
        return { surface: 'workspace', workspaceId: wsId, destination: 'dashboard' };
      case 'map':
        return { surface: 'workspace', workspaceId: wsId, destination: 'map', parcelId, tab };
      case 'clients': {
        const validTab = seg5 && ALL_CLIENT_TABS.includes(seg5 as ClientDetailTab) ? seg5 : 'overview';
        return {
          surface: 'workspace',
          workspaceId: wsId,
          destination: 'clients',
          clientId: seg4,
          tab: seg4 ? validTab : undefined,
        };
      }
      case 'projects': {
        const validTab =
          seg5 && ALL_PROJECT_TABS.includes(seg5 as ProjectDetailTab) ? seg5 : 'overview';
        return {
          surface: 'workspace',
          workspaceId: wsId,
          destination: 'projects',
          projectId: seg4,
          // R03: Preserve clientId on new-project URL (?view=new&client=C1)
          clientId: !seg4 ? clientIdParam : undefined,
          tab: seg4 ? validTab : undefined,
          view,
        };
      }
      case 'surveys': {
        // R04: Support both /surveys/<id>/<tab>?rev=R1 and /surveys/<id>?tab=review&rev=R1
        const tabCandidate = seg5 ?? tab;
        const validTab =
          tabCandidate && ALL_SURVEY_TABS.includes(tabCandidate as SurveyDetailTab)
            ? tabCandidate
            : 'overview';
        return {
          surface: 'workspace',
          workspaceId: wsId,
          destination: 'surveys',
          surveyId: seg4,
          // R03: Preserve projectId and parcelId on new-survey URL (?view=new&project=P1&parcel=L1)
          projectId: !seg4 ? projectIdParam : undefined,
          tab: seg4 ? validTab : undefined,
          revisionId,
          conflictingRevisionParams: conflictingRevisionParams || undefined,
          parcelId,
          view,
          action,
        };
      }
      case 'land': {
        if (seg4 === 'parcels' && seg5) {
          const validTab =
            seg6 && ALL_LAND_PARCEL_TABS.includes(seg6 as LandParcelTab) ? seg6 : 'overview';
          return {
            surface: 'workspace',
            workspaceId: wsId,
            destination: 'land',
            parcelId: seg5,
            tab: validTab,
          };
        }
        if (seg4 === 'properties' && seg5) {
          return {
            surface: 'workspace',
            workspaceId: wsId,
            destination: 'land',
            propertyId: seg5,
            view: 'properties',
          };
        }
        return {
          surface: 'workspace',
          workspaceId: wsId,
          destination: 'land',
          parcelId,
          propertyId,
          view: view ?? 'parcels',
        };
      }
      case 'tools':
        return {
          surface: 'workspace',
          workspaceId: wsId,
          destination: 'tools',
          tab,
          tool: tool ?? 'cogo',
          surveyId: surveyIdParam,
          revisionId,
          conflictingRevisionParams: conflictingRevisionParams || undefined,
          parcelId,
        };
      case 'reports':
        return {
          surface: 'workspace',
          workspaceId: wsId,
          destination: 'reports',
          projectId: projectIdParam,
          clientId: clientIdParam,
          surveyId: surveyIdParam,
          parcelId,
          revisionId,
          conflictingRevisionParams: conflictingRevisionParams || undefined,
          tab: tab ?? 'outputs',
        };
      case 'settings': {
        const sec =
          seg4 && ALL_SETTINGS_SECTIONS.includes(seg4 as SettingsSection)
            ? (seg4 as SettingsSection)
            : 'general';
        return {
          surface: 'workspace',
          workspaceId: wsId,
          destination: 'settings',
          settingsSection: sec,
          tab,
        };
      }
      default:
        return { surface: 'workspace', workspaceId: wsId, destination: 'dashboard' };
    }
  }

  // 2. Legacy route compatibility (#/workspace/<legacyRoute> or short hash #/<legacyRoute>)
  const candidateRoute = segments[0] === 'workspace' ? segments[1] : segments[0];
  if (candidateRoute && VALID_ROUTE_SET.has(candidateRoute)) {
    return translateLegacyRouteToCanonical({
      legacyRoute: candidateRoute as NavRoute,
      workspaceId: defaultWorkspaceId,
      experience,
      parcelId,
      propertyId,
      surveyId: surveyIdParam,
      revisionId,
      subTab: tab,
    });
  }

  return { surface: 'workspace', workspaceId: defaultWorkspaceId, destination: 'dashboard' };
}

export function buildCanonicalHash(loc: CanonicalLocation, fallbackWorkspaceId = 'ws-meridian'): string {
  if (loc.surface === 'client-portal') return '#/portal';
  if (loc.surface === 'platform-operator') return '#/operator';
  if (loc.surface === 'public') {
    return loc.publicPage && loc.publicPage !== 'home' ? `#/public/${loc.publicPage}` : '#/public';
  }

  const wsId = safeEncode(loc.workspaceId || fallbackWorkspaceId);
  if (loc.surface === 'developer') {
    const devSec = loc.developerSection || 'overview';
    return `#/workspace/w/${wsId}/developer/${devSec}`;
  }

  const params = new URLSearchParams();
  let path = `#/workspace/w/${wsId}/${loc.destination}`;

  switch (loc.destination) {
    case 'map':
      if (loc.parcelId) params.set('parcel', loc.parcelId);
      if (loc.tab) params.set('tab', loc.tab);
      break;
    case 'clients':
      if (loc.clientId) {
        path = `#/workspace/w/${wsId}/clients/${safeEncode(loc.clientId)}/${loc.tab || 'overview'}`;
      }
      break;
    case 'projects':
      if (loc.projectId) {
        path = `#/workspace/w/${wsId}/projects/${safeEncode(loc.projectId)}/${loc.tab || 'overview'}`;
      } else {
        if (loc.view) params.set('view', loc.view);
        // R03: Preserve clientId on new-project URL
        if (loc.clientId) params.set('client', loc.clientId);
      }
      break;
    case 'surveys':
      if (loc.surveyId) {
        path = `#/workspace/w/${wsId}/surveys/${safeEncode(loc.surveyId)}/${loc.tab || 'overview'}`;
        if (loc.revisionId) params.set('revision', loc.revisionId);
      } else {
        if (loc.view) params.set('view', loc.view);
        if (loc.action) params.set('action', loc.action);
        // R03: Preserve projectId and parcelId on new-survey URL
        if (loc.projectId) params.set('project', loc.projectId);
        if (loc.parcelId) params.set('parcel', loc.parcelId);
      }
      break;
    case 'land':
      if (loc.parcelId) {
        path = `#/workspace/w/${wsId}/land/parcels/${safeEncode(loc.parcelId)}/${loc.tab || 'overview'}`;
      } else if (loc.propertyId) {
        path = `#/workspace/w/${wsId}/land/properties/${safeEncode(loc.propertyId)}`;
      } else if (loc.view && loc.view !== 'parcels') {
        params.set('view', loc.view);
      }
      break;
    case 'tools':
      if (loc.tab) params.set('tab', loc.tab);
      if (loc.tool) params.set('tool', loc.tool);
      if (loc.surveyId) params.set('survey', loc.surveyId);
      if (loc.revisionId) params.set('revision', loc.revisionId);
      if (loc.parcelId) params.set('parcel', loc.parcelId);
      break;
    case 'reports':
      if (loc.projectId) params.set('project', loc.projectId);
      if (loc.clientId) params.set('client', loc.clientId);
      if (loc.surveyId) params.set('survey', loc.surveyId);
      if (loc.parcelId) params.set('parcel', loc.parcelId);
      if (loc.revisionId) params.set('revision', loc.revisionId);
      if (loc.tab && loc.tab !== 'outputs') params.set('tab', loc.tab);
      break;
    case 'settings':
      path = `#/workspace/w/${wsId}/settings/${loc.settingsSection || 'general'}`;
      if (loc.tab) params.set('tab', loc.tab);
      break;
    default:
      break;
  }

  const qs = params.toString();
  return `${path}${qs ? `?${qs}` : ''}`;
}

// Legacy API preserved for backwards compatibility with existing tests & callers
export function parseNavigationHash(rawHash: string): ParsedNavigationLocation {
  const cleaned = rawHash.replace(/^#\/?/, '').trim();
  if (!cleaned) {
    return { surface: 'workspace', route: 'dashboard' };
  }

  const [pathPart, queryPart] = cleaned.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart ?? '');
  const parcelId = params.get('parcel') || undefined;
  const propertyId = params.get('property') || undefined;
  const subTab = params.get('tab') || undefined;

  if (segments[0] === 'portal' || segments[0] === 'client-portal') {
    return { surface: 'client-portal', route: 'dashboard' };
  }
  if (segments[0] === 'operator' || segments[0] === 'platform-operator') {
    return { surface: 'platform-operator', route: 'dashboard' };
  }
  if (segments[0] === 'public' || segments[0] === 'pricing' || segments[0] === 'landing') {
    return { surface: 'public', route: 'dashboard' };
  }

  // Handle canonical V2 hashes in legacy helper too
  if (segments[0] === 'workspace' && segments[1] === 'w' && segments[2]) {
    const canonical = parseCanonicalHash(rawHash, segments[2]);
    const mappedLegacy: NavRoute =
      canonical.destination === 'map'
        ? 'plots'
        : canonical.destination === 'land'
          ? 'properties'
          : canonical.destination === 'tools'
            ? 'cogo'
            : canonical.destination === 'reports'
              ? 'review'
              : canonical.destination === 'projects' || canonical.destination === 'clients'
                ? 'projects'
                : canonical.destination === 'settings'
                  ? 'settings'
                  : 'dashboard';
    return {
      surface: 'workspace',
      route: mappedLegacy,
      workspaceId: canonical.workspaceId,
      parcelId: canonical.parcelId,
      propertyId: canonical.propertyId,
      subTab: canonical.tab,
      canonical,
    };
  }

  const candidateRoute = segments[0] === 'workspace' ? segments[1] : segments[0];
  if (candidateRoute && VALID_ROUTE_SET.has(candidateRoute)) {
    return {
      surface: 'workspace',
      route: candidateRoute as NavRoute,
      parcelId,
      propertyId,
      subTab,
    };
  }

  return { surface: 'workspace', route: 'dashboard' };
}

export function buildNavigationHash(loc: ParsedNavigationLocation): string {
  if (loc.canonical) return buildCanonicalHash(loc.canonical, loc.workspaceId);
  if (loc.surface === 'client-portal') return '#/portal';
  if (loc.surface === 'platform-operator') return '#/operator';
  if (loc.surface === 'public') return '#/public';

  const params = new URLSearchParams();
  if (
    loc.parcelId &&
    (loc.route === 'plots' || loc.route === 'review' || loc.route === 'subdivision' || loc.route === 'cogo')
  ) {
    params.set('parcel', loc.parcelId);
  }
  if (loc.propertyId && loc.route === 'properties') {
    params.set('property', loc.propertyId);
  }
  if (loc.subTab) {
    params.set('tab', loc.subTab);
  }

  const qs = params.toString();
  return `#/workspace/${loc.route}${qs ? `?${qs}` : ''}`;
}

// ============================================================================
// Scoped Record Validation (No Silent First-Record / Latest-Revision Fallback — N15)
// ============================================================================
export interface ScopedResolutionResult {
  valid: boolean;
  errorTitle?: string;
  errorDetail?: string;
  safeReturn?: CanonicalLocation;
}

export function validateScopedLocation(params: {
  location: CanonicalLocation;
  activeWorkspaceId: string;
  experience: WorkspaceExperience;
  role: WorkspaceRole;
  clients: ClientDirectoryRecord[];
  projects: SurveyProjectRecord[];
  surveys: SurveyRecord[];
  parcels: LocalParcelRecord[];
  assignedSurveyIds?: Set<string>;
}): ScopedResolutionResult {
  const {
    location,
    activeWorkspaceId,
    experience,
    role,
    clients,
    projects,
    surveys,
    parcels,
    assignedSurveyIds,
  } = params;

  const fallbackDash: CanonicalLocation = {
    surface: 'workspace',
    workspaceId: activeWorkspaceId,
    destination: 'dashboard',
  };

  // Explicit cross-workspace check
  if (location.workspaceId && location.workspaceId !== activeWorkspaceId) {
    return {
      valid: false,
      errorTitle: 'Workspace unavailable',
      errorDetail: 'The requested link belongs to a different or unauthorised workspace.',
      safeReturn: fallbackDash,
    };
  }

  if (location.destination === 'clients' && location.clientId) {
    if (!hasPermission(role, 'clients.read') && !hasPermission(role, 'projects.manage')) {
      return {
        valid: false,
        errorTitle: 'Client record unavailable',
        errorDetail: 'You do not have permission to view client records in this workspace.',
        safeReturn: fallbackDash,
      };
    }
    const found = clients.find(
      (c) => c.id === location.clientId && c.workspaceId === activeWorkspaceId
    );
    if (!found) {
      return {
        valid: false,
        errorTitle: 'Client not found',
        errorDetail: 'The requested client record does not exist in the active workspace.',
        safeReturn: { surface: 'workspace', workspaceId: activeWorkspaceId, destination: 'clients' },
      };
    }
  }

  if (location.destination === 'projects' && location.projectId) {
    const found = projects.find(
      (p) => p.id === location.projectId && p.workspaceId === activeWorkspaceId
    );
    if (!found) {
      return {
        valid: false,
        errorTitle: 'Project unavailable',
        errorDetail: 'The requested project is missing or incompatible with the active workspace.',
        safeReturn: { surface: 'workspace', workspaceId: activeWorkspaceId, destination: 'projects' },
      };
    }
    // Fieldworker without projects.read can only open projects containing an assigned survey
    if (!hasPermission(role, 'projects.read') && !hasPermission(role, 'projects.manage')) {
      const hasAssignedInProject = surveys.some(
        (s) => s.projectId === found.id && assignedSurveyIds?.has(s.id)
      );
      if (!hasAssignedInProject) {
        return {
          valid: false,
          errorTitle: 'Project unavailable',
          errorDetail: 'You do not have access to this project.',
          safeReturn: fallbackDash,
        };
      }
    }
  }

  if (location.destination === 'surveys' && location.surveyId) {
    const found = surveys.find(
      (s) => s.id === location.surveyId && s.workspaceId === activeWorkspaceId
    );
    if (!found) {
      return {
        valid: false,
        errorTitle: 'Survey unavailable',
        errorDetail: 'The requested survey does not exist or is outside your active workspace.',
        safeReturn:
          experience === 'personal'
            ? { surface: 'workspace', workspaceId: activeWorkspaceId, destination: 'surveys' }
            : { surface: 'workspace', workspaceId: activeWorkspaceId, destination: 'projects' },
      };
    }
    // Strict fieldworker assignment scoping (N07 / N17)
    if (role === 'field_surveyor' && assignedSurveyIds && !assignedSurveyIds.has(found.id)) {
      return {
        valid: false,
        errorTitle: 'Survey unavailable',
        errorDetail: 'This survey is not assigned to your field account.',
        safeReturn: fallbackDash,
      };
    }
    // Strict revision check — NEVER fall back to latest revision when an explicit revision is missing (N15)!
    if (location.revisionId) {
      const revExists = found.revisions.some((r) => r.revisionId === location.revisionId);
      if (!revExists) {
        return {
          valid: false,
          errorTitle: 'Revision unavailable',
          errorDetail: `Revision "${location.revisionId}" was not found on this survey. Markstone does not silently substitute the latest revision.`,
          safeReturn: {
            surface: 'workspace',
            workspaceId: activeWorkspaceId,
            destination: 'surveys',
            surveyId: found.id,
            tab: 'history',
          },
        };
      }
    }
  }

  // R04: Reject conflicting rev & revision query params explicitly — never fall back silently!
  if (location.conflictingRevisionParams) {
    return {
      valid: false,
      errorTitle: 'Conflicting revision parameters',
      errorDetail:
        'The URL specifies two different revision identifiers (?rev= and ?revision=). Specify one exact revision identifier.',
      safeReturn: location.surveyId
        ? {
            surface: 'workspace',
            workspaceId: activeWorkspaceId,
            destination: 'surveys',
            surveyId: location.surveyId,
            tab: 'history',
          }
        : fallbackDash,
    };
  }

  // R04: Explicit parcelId on land, map, reports, or tools must resolve inside active workspace — never silently substitute parcel[0]!
  if (
    location.parcelId &&
    (location.destination === 'land' ||
      location.destination === 'map' ||
      location.destination === 'reports' ||
      location.destination === 'tools')
  ) {
    const found = parcels.find(
      (p) =>
        p.id === location.parcelId &&
        !p.deletedAtUtc &&
        (!p.workspaceId || p.workspaceId === activeWorkspaceId || p.origin === 'synthetic-fixture')
    );
    if (!found) {
      return {
        valid: false,
        errorTitle: 'Parcel unavailable',
        errorDetail: 'The requested land parcel is absent or belongs to another workspace.',
        safeReturn: { surface: 'workspace', workspaceId: activeWorkspaceId, destination: 'land' },
      };
    }
  }

  return { valid: true };
}

// ============================================================================
// Contextual Breadcrumbs (Section 7 — Only Permitted Ancestors Clickable)
// ============================================================================
export interface BreadcrumbSegment {
  label: string;
  location?: CanonicalLocation;
}

export function buildContextualBreadcrumbs(params: {
  location: CanonicalLocation;
  workspaceId: string;
  experience: WorkspaceExperience;
  role: WorkspaceRole;
  clients: ClientDirectoryRecord[];
  projects: SurveyProjectRecord[];
  surveys: SurveyRecord[];
  parcels: LocalParcelRecord[];
}): BreadcrumbSegment[] {
  const { location, workspaceId, experience, role, clients, projects, surveys, parcels } = params;
  const canSeeClients = hasPermission(role, 'clients.read') || hasPermission(role, 'projects.manage');
  const canSeeProjects = hasPermission(role, 'projects.read') || hasPermission(role, 'projects.manage');

  const crumbs: BreadcrumbSegment[] = [];

  if (location.destination === 'clients') {
    crumbs.push({
      label: 'Clients',
      location: { surface: 'workspace', workspaceId, destination: 'clients' },
    });
    if (location.clientId) {
      const cli = clients.find((c) => c.id === location.clientId);
      crumbs.push({
        label: cli?.name ?? 'Client',
        location: {
          surface: 'workspace',
          workspaceId,
          destination: 'clients',
          clientId: location.clientId,
          tab: 'overview',
        },
      });
      if (location.tab && location.tab !== 'overview') {
        crumbs.push({ label: titleCase(location.tab) });
      }
    }
    return crumbs;
  }

  if (location.destination === 'projects') {
    const proj = location.projectId ? projects.find((p) => p.id === location.projectId) : undefined;
    if (proj && canSeeClients) {
      const cli = clients.find((c) => c.id === proj.clientId);
      if (cli) {
        crumbs.push({
          label: 'Clients',
          location: { surface: 'workspace', workspaceId, destination: 'clients' },
        });
        crumbs.push({
          label: cli.name,
          location: {
            surface: 'workspace',
            workspaceId,
            destination: 'clients',
            clientId: cli.id,
            tab: 'projects',
          },
        });
      }
    } else {
      crumbs.push({
        label: 'Projects',
        location: canSeeProjects
          ? { surface: 'workspace', workspaceId, destination: 'projects' }
          : undefined,
      });
    }
    if (proj) {
      crumbs.push({
        label: proj.title,
        location: {
          surface: 'workspace',
          workspaceId,
          destination: 'projects',
          projectId: proj.id,
          tab: 'overview',
        },
      });
      if (location.tab && location.tab !== 'overview') {
        crumbs.push({ label: titleCase(location.tab) });
      }
    }
    return crumbs;
  }

  if (location.destination === 'surveys') {
    const survey = location.surveyId ? surveys.find((s) => s.id === location.surveyId) : undefined;
    if (experience === 'personal') {
      crumbs.push({
        label: 'My Surveys',
        location: { surface: 'workspace', workspaceId, destination: 'surveys' },
      });
    } else if (survey?.projectId) {
      const proj = projects.find((p) => p.id === survey.projectId);
      const cli = proj ? clients.find((c) => c.id === proj.clientId) : undefined;
      if (cli && canSeeClients) {
        crumbs.push({
          label: 'Clients',
          location: { surface: 'workspace', workspaceId, destination: 'clients' },
        });
        crumbs.push({
          label: cli.name,
          location: {
            surface: 'workspace',
            workspaceId,
            destination: 'clients',
            clientId: cli.id,
            tab: 'projects',
          },
        });
      } else {
        crumbs.push({
          label: 'Projects',
          location: canSeeProjects
            ? { surface: 'workspace', workspaceId, destination: 'projects' }
            : undefined,
        });
      }
      if (proj) {
        crumbs.push({
          label: proj.title,
          location: canSeeProjects
            ? {
                surface: 'workspace',
                workspaceId,
                destination: 'projects',
                projectId: proj.id,
                tab: 'surveys',
              }
            : undefined,
        });
      }
    } else {
      crumbs.push({
        label: 'Surveys',
        location: { surface: 'workspace', workspaceId, destination: 'surveys' },
      });
    }
    if (survey) {
      crumbs.push({
        label: survey.title,
        location: {
          surface: 'workspace',
          workspaceId,
          destination: 'surveys',
          surveyId: survey.id,
          tab: 'overview',
        },
      });
      if (location.tab && location.tab !== 'overview') {
        crumbs.push({ label: titleCase(location.tab) });
      }
    }
    return crumbs;
  }

  if (location.destination === 'land') {
    const landLabel = experience === 'personal' ? 'My Land' : 'Land & Properties';
    crumbs.push({
      label: landLabel,
      location: { surface: 'workspace', workspaceId, destination: 'land' },
    });
    if (location.parcelId) {
      const parcel = parcels.find((p) => p.id === location.parcelId);
      crumbs.push({
        label: parcel?.revision.alias ?? location.parcelId,
        location: {
          surface: 'workspace',
          workspaceId,
          destination: 'land',
          parcelId: location.parcelId,
          tab: 'overview',
        },
      });
      if (location.tab && location.tab !== 'overview') {
        crumbs.push({ label: titleCase(location.tab) });
      }
    }
    return crumbs;
  }

  const def = NAV_REGISTRY.find((d) => d.id === location.destination);
  crumbs.push({
    label: def?.labels[experience] ?? titleCase(location.destination),
    location: { surface: 'workspace', workspaceId, destination: location.destination },
  });
  if (location.destination === 'settings' && location.settingsSection) {
    crumbs.push({ label: titleCase(location.settingsSection.replace(/-/g, ' ')) });
  }
  return crumbs;
}

function titleCase(str: string): string {
  return str
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ============================================================================
// Reversible Navigation Rollback Flag (Section 8 / N20)
// ============================================================================
const NAV_V2_FLAG_KEY = 'markstone_nav_v2_enabled';
let navV2MemoryFallback = true;

export function isNavV2Enabled(): boolean {
  try {
    if (typeof localStorage === 'undefined') return navV2MemoryFallback;
    const val = localStorage.getItem(NAV_V2_FLAG_KEY);
    if (val === '0' || val === 'false') return false;
    if (val === '1' || val === 'true') return true;
    return navV2MemoryFallback;
  } catch {
    return navV2MemoryFallback;
  }
}

export function setNavV2Enabled(enabled: boolean): void {
  navV2MemoryFallback = enabled;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(NAV_V2_FLAG_KEY, enabled ? '1' : '0');
    }
  } catch {
    // ignore storage errors
  }
}
