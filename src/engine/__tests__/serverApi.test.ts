import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMarkstoneApp, validateWebhookUrl } from '../../../server';
import { SYNTHETIC_PARCELS } from '../../data/fixtures';

describe('Markstone REST API, Scope Enforcement, Webhooks & DXF Server Routes', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;
  let sessionToken = '';

  beforeAll(async () => {
    const app = await createMarkstoneApp({ attachFrontend: false });
    await new Promise<void>((resolve) => {
      const server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        closeServer = () =>
          new Promise<void>((done) => {
            server.close(() => done());
          });
        resolve();
      });
    });

    const boot = await fetch(`${baseUrl}/api/v1/session/bootstrap`);
    const bootJson = (await boot.json()) as { sessionToken: string };
    sessionToken = bootJson.sessionToken;
  });

  afterAll(async () => {
    if (closeServer) await closeServer();
  });

  it('serves /api/v1/health without auth and returns engine status', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { status: string; measurementEngine: string };
    expect(data.status).toBe('ok');
    expect(data.measurementEngine).toBe('wgs84-geodesic-v1');
  });

  it('rejects unauthenticated requests and enforces token scopes on protected routes', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/parcels`);
    expect(unauth.status).toBe(401);

    // Create a read-only scoped token (parcels:read only — no audit:read or webhooks:dispatch)
    const tokRes = await fetch(`${baseUrl}/api/v1/integrations/tokens`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        'Content-Type': 'application/json',
        'X-Workspace-Id': 'ws-meridian',
      },
      body: JSON.stringify({ name: 'Read-Only GIS Key', scopes: ['parcels:read'] }),
    });
    expect(tokRes.status).toBe(201);
    const tokData = (await tokRes.json()) as { token: string };
    expect(tokData.token).toBeTruthy();

    // Allowed route with parcels:read
    const okParcels = await fetch(`${baseUrl}/api/v1/parcels`, {
      headers: { Authorization: `Bearer ${tokData.token}` },
    });
    expect(okParcels.status).toBe(200);

    // Denied route lacking audit:read scope -> 403
    const deniedAudit = await fetch(`${baseUrl}/api/v1/audit`, {
      headers: { Authorization: `Bearer ${tokData.token}` },
    });
    expect(deniedAudit.status).toBe(403);
  });

  it('blocks SSRF webhook targets (loopback, metadata, private RFC1918)', () => {
    expect(validateWebhookUrl('http://127.0.0.1:8080/hook').ok).toBe(false);
    expect(validateWebhookUrl('http://169.254.169.254/latest/meta-data').ok).toBe(false);
    expect(validateWebhookUrl('http://localhost/admin').ok).toBe(false);
    expect(validateWebhookUrl('http://10.0.0.5/internal').ok).toBe(false);
    expect(validateWebhookUrl('https://gis.example.com/webhooks/markstone').ok).toBe(true);
  });

  it('supports webhook subscription CRUD, HMAC secret rotation, deliveries, audit, and DXF download', async () => {
    const authHeaders = {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      'X-Workspace-Id': 'ws-meridian',
    };

    // Create subscription
    const createSub = await fetch(`${baseUrl}/api/v1/webhooks/subscriptions`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        url: 'https://cadastre.example.org/markstone-hook',
        events: ['parcel.published', 'boundary.package.exported'],
      }),
    });
    expect(createSub.status).toBe(201);
    const created = (await createSub.json()) as {
      subscription: { id: string; secretPreview: string };
      signingSecret: string;
    };
    expect(created.signingSecret.startsWith('whsec_')).toBe(true);

    // Rotate HMAC secret
    const rot = await fetch(
      `${baseUrl}/api/v1/webhooks/subscriptions/${created.subscription.id}/rotate`,
      { method: 'POST', headers: authHeaders }
    );
    expect(rot.status).toBe(200);
    const rotJson = (await rot.json()) as { signingSecret: string };
    expect(rotJson.signingSecret).not.toBe(created.signingSecret);

    // Deliveries returns both deliveries and events arrays
    const delivRes = await fetch(`${baseUrl}/api/v1/webhooks/deliveries`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    expect(delivRes.status).toBe(200);
    const delivJson = (await delivRes.json()) as { deliveries: unknown[]; events: unknown[] };
    expect(Array.isArray(delivJson.deliveries)).toBe(true);
    expect(Array.isArray(delivJson.events)).toBe(true);

    // Audit returns normalized timestampUtc & summary
    const auditRes = await fetch(`${baseUrl}/api/v1/audit?workspaceId=ws-meridian`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    expect(auditRes.status).toBe(200);
    const auditJson = (await auditRes.json()) as {
      events: Array<{ timestampUtc: string; summary: string }>;
    };
    expect(auditJson.events.length).toBeGreaterThan(0);
    expect(auditJson.events[0].timestampUtc).toBeTruthy();
    expect(auditJson.events[0].summary).toBeTruthy();

    // AutoCAD DXF export for synthetic fixture parcel
    const parcelId = SYNTHETIC_PARCELS[0].id;
    const dxfRes = await fetch(`${baseUrl}/api/v1/parcels/${parcelId}/dxf`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    expect(dxfRes.status).toBe(200);
    const dxfText = await dxfRes.text();
    expect(dxfText).toContain('PARCEL_BOUNDARY');
    expect(dxfText).toContain('EOF');
  });

  it('enforces professional projectId requirement and strict explicit revision lookup on /api/v1/surveys', async () => {
    const proHeaders = {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      'X-Workspace-Id': 'ws-meridian',
    };
    const personalHeaders = {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': 'application/json',
      'X-Workspace-Id': 'ws-personal',
    };

    // Professional survey without projectId -> 422 PROJECT_REQUIRED (N06 / N08)
    const rejectPro = await fetch(`${baseUrl}/api/v1/surveys`, {
      method: 'POST',
      headers: proHeaders,
      body: JSON.stringify({ title: 'Orphan Pro Survey', surveyType: 'boundary' }),
    });
    expect(rejectPro.status).toBe(422);

    // Personal survey without projectId -> 201 created cleanly (N02)
    const okPersonal = await fetch(`${baseUrl}/api/v1/surveys`, {
      method: 'POST',
      headers: personalHeaders,
      body: JSON.stringify({
        id: 'surv-api-personal-test',
        title: 'Personal Field Check',
        surveyType: 'boundary',
      }),
    });
    expect(okPersonal.status).toBe(201);
    const createdPersonal = (await okPersonal.json()) as {
      survey: { id: string; currentRevisionId: string };
    };
    expect(createdPersonal.survey.id).toBe('surv-api-personal-test');

    // Explicit valid revision succeeds
    const okRev = await fetch(
      `${baseUrl}/api/v1/surveys/surv-api-personal-test?revision=${encodeURIComponent(
        createdPersonal.survey.currentRevisionId
      )}`,
      { headers: personalHeaders }
    );
    expect(okRev.status).toBe(200);

    // Explicit nonexistent revision returns 404 (zero silent fallback to latest - N15)
    const missingRev = await fetch(
      `${baseUrl}/api/v1/surveys/surv-api-personal-test?revision=rev-missing-404`,
      { headers: personalHeaders }
    );
    expect(missingRev.status).toBe(404);

    // Cross-workspace lookup returns 404 (N16)
    const crossWs = await fetch(`${baseUrl}/api/v1/surveys/surv-api-personal-test`, {
      headers: proHeaders,
    });
    expect(crossWs.status).toBe(404);
  });
});

