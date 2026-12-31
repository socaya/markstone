import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createMarkstoneApp } from '../../../server.ts';
import {
  ALL_PUBLIC_PAGES,
  buildCanonicalHash,
  parseBrowserLocation,
  parseCanonicalHash,
  resolvePublicPageId,
} from '../navigationRouter';

describe('Multi-Page SaaS Public Routing', () => {
  it('defaults root path / and empty hash to public SaaS home page', () => {
    const loc = parseBrowserLocation('/', '');
    expect(loc.surface).toBe('public');
    expect(loc.publicPage).toBe('home');

    const emptyHash = parseCanonicalHash('');
    expect(emptyHash.surface).toBe('public');
    expect(emptyHash.publicPage).toBe('home');
  });

  it('parses all clean public SaaS paths and aliases accurately', () => {
    for (const page of ALL_PUBLIC_PAGES) {
      const loc = parseBrowserLocation(`/${page}`, '');
      expect(loc.surface).toBe('public');
      expect(loc.publicPage).toBe(page);
    }
    expect(resolvePublicPageId('signin')).toBe('login');
    expect(resolvePublicPageId('sign-in')).toBe('login');
    expect(resolvePublicPageId('register')).toBe('signup');
    expect(resolvePublicPageId('platform')).toBe('features');
    expect(resolvePublicPageId('security')).toBe('enterprise');
    expect(resolvePublicPageId('unknown-path')).toBe('home');
  });

  it('routes /app, /portal, /developer, /operator and canonical workspace hashes properly', () => {
    expect(parseBrowserLocation('/app', '').surface).toBe('workspace');
    expect(parseBrowserLocation('/portal', '').surface).toBe('client-portal');
    expect(parseBrowserLocation('/developer', '').surface).toBe('developer');
    expect(parseBrowserLocation('/operator', '').surface).toBe('platform-operator');

    const mapLoc = parseBrowserLocation('/pricing', '#/workspace/w/ws-meridian/map?parcel=p-1');
    expect(mapLoc.surface).toBe('workspace');
    expect(mapLoc.workspaceId).toBe('ws-meridian');
    expect(mapLoc.destination).toBe('map');
    expect(mapLoc.parcelId).toBe('p-1');
  });

  it('round-trips public page canonical hashes', () => {
    expect(buildCanonicalHash({ surface: 'public', destination: 'dashboard', publicPage: 'home' })).toBe('#/public');
    expect(buildCanonicalHash({ surface: 'public', destination: 'dashboard', publicPage: 'pricing' })).toBe('#/public/pricing');
    const parsed = parseCanonicalHash('#/public/enterprise');
    expect(parsed.surface).toBe('public');
    expect(parsed.publicPage).toBe('enterprise');
  });
});

describe('SaaS Server Hardening, /api/health & Public Inquiries API', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = await createMarkstoneApp({ attachFrontend: false });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('exposes /api/health with JSON status and hardened security headers without x-powered-by', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('markstone-api');
  });

  it('validates and accepts POST /api/v1/public/inquiries and protects GET behind audit:read', async () => {
    const badRes = await fetch(`${baseUrl}/api/v1/public/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'not-an-email', message: 'short' }),
    });
    expect(badRes.status).toBe(400);

    const okRes = await fetch(`${baseUrl}/api/v1/public/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Grace Nabirye',
        email: 'grace@kampala-geomatics.example',
        organisation: 'Kampala Geomatics Ltd',
        topic: 'enterprise',
        message: 'We need multi-seat GNSS field capture and Arc 1960 UTM exports for 12 surveyors.',
      }),
    });
    expect(okRes.status).toBe(201);
    const created = (await okRes.json()) as { ok: boolean; referenceId: string; submittedAt: string };
    expect(created.ok).toBe(true);
    expect(created.referenceId).toMatch(/^INQ-[A-F0-9]{8}$/);

    const unauthList = await fetch(`${baseUrl}/api/v1/public/inquiries`);
    expect(unauthList.status).toBe(401);

    const boot = (await (await fetch(`${baseUrl}/api/v1/session/bootstrap`)).json()) as {
      sessionToken: string;
    };
    const authList = await fetch(`${baseUrl}/api/v1/public/inquiries`, {
      headers: { Authorization: `Bearer ${boot.sessionToken}` },
    });
    expect(authList.status).toBe(200);
    const listed = (await authList.json()) as { count: number; inquiries: Array<{ referenceId: string }> };
    expect(listed.count).toBeGreaterThanOrEqual(1);
    expect(listed.inquiries.some((i) => i.referenceId === created.referenceId)).toBe(true);
  });

  it('syncs Platform Admin package edits via PUT /api/v1/operator/packages/:code directly to GET /api/v1/catalogue', async () => {
    const boot = (await (await fetch(`${baseUrl}/api/v1/session/bootstrap`)).json()) as {
      sessionToken: string;
    };

    const unauthPut = await fetch(`${baseUrl}/api/v1/operator/packages/practice`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unauthorized Change' }),
    });
    expect(unauthPut.status).toBe(401);

    const invalidPut = await fetch(`${baseUrl}/api/v1/operator/packages/practice`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${boot.sessionToken}`,
      },
      body: JSON.stringify({ seatLimit: 0 }),
    });
    expect(invalidPut.status).toBe(422);

    const okPut = await fetch(`${baseUrl}/api/v1/operator/packages/practice`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${boot.sessionToken}`,
      },
      body: JSON.stringify({
        name: 'Survey Practice Pro',
        seatLimit: 18,
        parcelLimitLabel: 'Unlimited parcels & regional estates',
        featured: true,
      }),
    });
    expect(okPut.status).toBe(200);

    const catRes = await fetch(`${baseUrl}/api/v1/catalogue`);
    expect(catRes.status).toBe(200);
    const catalogue = (await catRes.json()) as {
      packages: Array<{
        code: string;
        name: string;
        seatLimit: number;
        parcelLimitLabel: string;
        featured?: boolean;
      }>;
    };
    const updated = catalogue.packages.find((p) => p.code === 'practice');
    expect(updated).toBeDefined();
    expect(updated?.name).toBe('Survey Practice Pro');
    expect(updated?.seatLimit).toBe(18);
    expect(updated?.parcelLimitLabel).toBe('Unlimited parcels & regional estates');
    expect(updated?.featured).toBe(true);
  });
});
