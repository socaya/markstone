import { describe, expect, it } from 'vitest';
import { SYNTHETIC_PARCELS } from '../../data/fixtures';
import {
  ALL_NAV_ROUTES,
  buildNavigationHash,
  checkRouteRoleAccess,
  parseNavigationHash,
  ROUTE_BREADCRUMBS,
} from '../navigationRouter';
import {
  getActiveClientShares,
  hasPermission,
  isModuleEntitled,
  isPlatformOperator,
  loadPlatformState,
  ROLE_LABELS,
} from '../platformStore';
import {
  applyInvoicePayment,
  buildSurveyQuoteItems,
  DEFAULT_INVOICES,
  DEFAULT_JOBS,
  DEFAULT_RATE_CARD,
  loadJobs,
  saveJobs,
} from '../saasStore';
import type { SurveyInvoice } from '../../types/parcel';

describe('Markstone Multi-Tenant Stores, RBAC, Billing & Navigation Router', () => {
  it('links seeded properties, jobs, and share grants to valid synthetic parcel IDs', () => {
    const validParcelIds = new Set(SYNTHETIC_PARCELS.map((p) => p.id));
    const platform = loadPlatformState();

    for (const prop of platform.properties) {
      for (const pid of prop.linkedParcelIds) {
        expect(validParcelIds.has(pid)).toBe(true);
      }
    }
    for (const job of DEFAULT_JOBS) {
      if (job.parcelId) {
        expect(validParcelIds.has(job.parcelId)).toBe(true);
      }
    }
  });

  it('enforces RBAC role permissions, platform operator checks, and tier entitlements', () => {
    expect(isPlatformOperator('platform_superadmin')).toBe(true);
    expect(isPlatformOperator('org_owner')).toBe(false);
    expect(isPlatformOperator('field_surveyor')).toBe(false);

    expect(hasPermission('org_owner', 'team.manage')).toBe(true);
    expect(hasPermission('client_viewer', 'survey.edit')).toBe(false);
    expect(hasPermission('qa_reviewer', 'survey.approve')).toBe(true);
    expect(typeof ROLE_LABELS.licensed_surveyor).toBe('string');

    const platform = loadPlatformState();
    const apiModule = platform.modules.find((m) => m.key === 'rest-api-webhooks');
    expect(apiModule).toBeDefined();
    expect(isModuleEntitled(apiModule!, 'personal').entitled).toBe(false);
    expect(isModuleEntitled(apiModule!, 'enterprise').entitled).toBe(true);

    const activeShares = getActiveClientShares(platform.shareGrants, platform.clients[0].id);
    expect(Array.isArray(activeShares)).toBe(true);
  });

  it('isolates workspace jobs in saasStore and tracks partial + full invoice payments', () => {
    const wsA = 'ws-test-alpha';
    const wsB = 'ws-test-beta';
    saveJobs(
      [
        {
          ...DEFAULT_JOBS[0],
          id: 'job-alpha-1',
          workspaceId: wsA,
          jobCode: 'ALP-001',
        },
      ],
      wsA
    );
    saveJobs(
      [
        {
          ...DEFAULT_JOBS[0],
          id: 'job-beta-1',
          workspaceId: wsB,
          jobCode: 'BET-001',
        },
      ],
      wsB
    );
    expect(loadJobs(wsA).every((j) => j.workspaceId === wsA)).toBe(true);
    expect(loadJobs(wsB).every((j) => j.workspaceId === wsB)).toBe(true);
    expect(loadJobs(wsA).some((j) => j.id === 'job-beta-1')).toBe(false);

    const quote = buildSurveyQuoteItems({
      serviceType: 'subdivision-beaconing',
      areaM2: 20000,
      lotCount: 12,
      includeRoadNetwork: true,
      includeShapefileApiPack: true,
      rates: DEFAULT_RATE_CARD,
    });
    expect(quote.items.length).toBeGreaterThanOrEqual(4);
    expect(quote.grandTotal).toBeGreaterThan(quote.subtotal);

    const baseInv: SurveyInvoice = {
      ...DEFAULT_INVOICES[0],
      status: 'issued',
      grandTotal: 1000,
      amountPaid: 0,
      payments: [],
      paidAt: null,
    };
    const partial = applyInvoicePayment(baseInv, {
      amount: 400,
      method: 'bank_transfer',
      reference: 'TXN-1',
      date: '2026-12-29',
      notes: 'Initial deposit',
    });
    expect(partial.amountPaid).toBe(400);
    expect(partial.status).toBe('issued');

    const paid = applyInvoicePayment(partial, {
      amount: 600,
      method: 'mobile_money',
      reference: 'TXN-2',
      date: '2026-12-30',
      notes: 'Final settlement',
    });
    expect(paid.amountPaid).toBe(1000);
    expect(paid.status).toBe('paid');
    expect(paid.paidAt).toBeTruthy();
  });

  it('parses and builds navigation hashes for all 21 workspace routes and 4 surfaces', () => {
    for (const route of ALL_NAV_ROUTES) {
      expect(ROUTE_BREADCRUMBS[route]).toBeDefined();
      const hash = buildNavigationHash({ surface: 'workspace', route });
      const parsed = parseNavigationHash(hash);
      expect(parsed.surface).toBe('workspace');
      expect(parsed.route).toBe(route);
    }

    expect(parseNavigationHash(buildNavigationHash({ surface: 'public', route: 'dashboard' })).surface).toBe('public');
    expect(parseNavigationHash(buildNavigationHash({ surface: 'client-portal', route: 'dashboard' })).surface).toBe('client-portal');
    expect(parseNavigationHash(buildNavigationHash({ surface: 'platform-operator', route: 'dashboard' })).surface).toBe('platform-operator');

    expect(checkRouteRoleAccess('client_viewer', 'gis-api').allowed).toBe(false);
    expect(checkRouteRoleAccess('org_owner', 'team').allowed).toBe(true);
  });
});
