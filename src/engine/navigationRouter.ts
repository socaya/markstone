import type { PermissionKey, WorkspaceRole } from '../types/parcel';
import { hasPermission } from './platformStore';

export type NavRoute =
  | 'dashboard'
  | 'field'
  | 'subdivision'
  | 'quality'
  | 'plots'
  | 'properties'
  | 'gis-shapefiles'
  | 'projects'
  | 'ops-jobs'
  | 'ops-invoicing'
  | 'gis-api'
  | 'gis-webhooks'
  | 'sync-audit'
  | 'review'
  | 'ops-billing';

export type AppSurface = 'workspace' | 'client-portal' | 'platform-operator';

export interface ParsedNavigationLocation {
  surface: AppSurface;
  route: NavRoute;
  parcelId?: string;
  propertyId?: string;
}

export const ALL_NAV_ROUTES: readonly NavRoute[] = [
  'dashboard',
  'field',
  'subdivision',
  'quality',
  'plots',
  'properties',
  'gis-shapefiles',
  'projects',
  'ops-jobs',
  'ops-invoicing',
  'gis-api',
  'gis-webhooks',
  'sync-audit',
  'review',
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
  subdivision: {
    section: 'Surveying & GIS',
    sectionRoute: 'plots',
    label: 'Subdivision & Universal Roads',
    moduleKey: 'subdivision-roads',
  },
  quality: {
    section: 'Surveying & GIS',
    sectionRoute: 'quality',
    label: 'Quality & Approvals',
    moduleKey: 'quality-approvals',
  },
  'sync-audit': {
    section: 'Surveying & GIS',
    sectionRoute: 'quality',
    label: 'Sync, Conflicts & Audit',
    moduleKey: 'sync-audit',
  },
  properties: {
    section: 'Land & Practice',
    sectionRoute: 'properties',
    label: 'Properties & Titles',
    moduleKey: 'properties-tenure',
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
    label: 'Job Cards & Survey Planning',
    moduleKey: 'job-cards',
  },
  'ops-invoicing': {
    section: 'Land & Practice',
    sectionRoute: 'ops-jobs',
    label: 'Pricing, Quotes & Invoicing',
    moduleKey: 'pricing-invoicing',
  },
  'ops-billing': {
    section: 'Land & Practice',
    sectionRoute: 'ops-jobs',
    label: 'Billing & Plan Settings',
    moduleKey: 'billing-settings',
  },
  'gis-shapefiles': {
    section: 'Integrations & Output',
    sectionRoute: 'gis-shapefiles',
    label: 'ESRI Shapefile Studio',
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
};

/**
 * Optional role-based permission requirements for workspace routes.
 * Routes not listed here are viewable by all authenticated subscriber roles.
 */
export const ROUTE_REQUIRED_PERMISSION: Partial<Record<NavRoute, PermissionKey>> = {
  'gis-api': 'api_keys.manage',
  'gis-webhooks': 'api_keys.manage',
  'ops-billing': 'billing.manage',
  'sync-audit': 'audit.read',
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

/**
 * Parses hash locations such as:
 * - #/workspace/plots?parcel=0196...
 * - #/workspace/properties?property=prop-wakiso-01
 * - #/portal
 * - #/operator
 */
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

  if (segments[0] === 'portal' || segments[0] === 'client-portal') {
    return { surface: 'client-portal', route: 'dashboard' };
  }
  if (segments[0] === 'operator' || segments[0] === 'platform-operator') {
    return { surface: 'platform-operator', route: 'dashboard' };
  }

  // Support both #/workspace/<route> and legacy #<route>
  const candidateRoute = segments[0] === 'workspace' ? segments[1] : segments[0];
  if (candidateRoute && VALID_ROUTE_SET.has(candidateRoute)) {
    return {
      surface: 'workspace',
      route: candidateRoute as NavRoute,
      parcelId,
      propertyId,
    };
  }

  return { surface: 'workspace', route: 'dashboard' };
}

export function buildNavigationHash(loc: ParsedNavigationLocation): string {
  if (loc.surface === 'client-portal') {
    return '#/portal';
  }
  if (loc.surface === 'platform-operator') {
    return '#/operator';
  }

  const params = new URLSearchParams();
  if (loc.parcelId && (loc.route === 'plots' || loc.route === 'review' || loc.route === 'subdivision')) {
    params.set('parcel', loc.parcelId);
  }
  if (loc.propertyId && loc.route === 'properties') {
    params.set('property', loc.propertyId);
  }

  const qs = params.toString();
  return `#/workspace/${loc.route}${qs ? `?${qs}` : ''}`;
}
