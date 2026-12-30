import type { PermissionKey, WorkspaceRole } from '../types/parcel';
import { hasPermission } from './platformStore';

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

export type AppSurface = 'workspace' | 'client-portal' | 'platform-operator' | 'public';

export interface ParsedNavigationLocation {
  surface: AppSurface;
  route: NavRoute;
  parcelId?: string;
  propertyId?: string;
  subTab?: string;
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
    label: 'Practice Dashboard',
    moduleKey: 'dashboard',
  },
  plots: {
    section: 'Surveying & GIS',
    sectionRoute: 'plots',
    label: 'Plots & Satellite GIS',
    moduleKey: 'plots-gis',
  },
  field: {
    section: 'Surveying & GIS',
    sectionRoute: 'plots',
    label: 'Field Capture & GNSS',
    moduleKey: 'field-capture',
  },
  points: {
    section: 'Surveying & GIS',
    sectionRoute: 'points',
    label: 'Points & Beacons',
    moduleKey: 'points-beacons',
  },
  cogo: {
    section: 'Surveying & GIS',
    sectionRoute: 'cogo',
    label: 'COGO & Geodesy Tools',
    moduleKey: 'cogo-tools',
  },
  layers: {
    section: 'Surveying & GIS',
    sectionRoute: 'layers',
    label: 'Map Layers & Offline',
    moduleKey: 'map-layers',
  },
  subdivision: {
    section: 'Surveying & GIS',
    sectionRoute: 'plots',
    label: 'Subdivision & Roads',
    moduleKey: 'subdivision-roads',
  },
  quality: {
    section: 'Surveying & GIS',
    sectionRoute: 'quality',
    label: 'Quality & Approvals',
    moduleKey: 'quality-approvals',
  },
  'sync-audit': {
    section: 'Administration',
    sectionRoute: 'sync-audit',
    label: 'Sync, Conflicts & Audit',
    moduleKey: 'sync-audit',
  },
  properties: {
    section: 'Land & Practice',
    sectionRoute: 'properties',
    label: 'Properties & Titles',
    moduleKey: 'properties-tenure',
  },
  documents: {
    section: 'Land & Practice',
    sectionRoute: 'documents',
    label: 'Documents & Evidence',
    moduleKey: 'documents-vault',
  },
  projects: {
    section: 'Land & Practice',
    sectionRoute: 'projects',
    label: 'Projects, Clients & Sharing',
    moduleKey: 'projects-clients',
  },
  'ops-jobs': {
    section: 'Land & Practice',
    sectionRoute: 'ops-jobs',
    label: 'Job Cards & Field Ops',
    moduleKey: 'job-cards',
  },
  'ops-invoicing': {
    section: 'Land & Practice',
    sectionRoute: 'ops-jobs',
    label: 'Pricing, Quotes & Invoicing',
    moduleKey: 'pricing-invoicing',
  },
  'gis-shapefiles': {
    section: 'Integrations & Output',
    sectionRoute: 'gis-shapefiles',
    label: 'Shapefiles & CAD DXF',
    moduleKey: 'shapefile-studio',
  },
  'gis-api': {
    section: 'Integrations & Output',
    sectionRoute: 'gis-api',
    label: 'Markstone API & Keys',
    moduleKey: 'rest-api-webhooks',
  },
  'gis-webhooks': {
    section: 'Integrations & Output',
    sectionRoute: 'gis-api',
    label: 'Boundary Packages & Webhooks',
    moduleKey: 'rest-api-webhooks',
  },
  review: {
    section: 'Integrations & Output',
    sectionRoute: 'review',
    label: 'Reports & Print Plans',
    moduleKey: 'print-reports',
  },
  team: {
    section: 'Administration',
    sectionRoute: 'team',
    label: 'Team & Staff',
    moduleKey: 'team-staff',
  },
  settings: {
    section: 'Administration',
    sectionRoute: 'settings',
    label: 'Workspace Settings',
    moduleKey: 'workspace-settings',
  },
  'ops-billing': {
    section: 'Administration',
    sectionRoute: 'ops-billing',
    label: 'Billing & Plan Settings',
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
  subdivision: 'survey.edit',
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
