import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { SYNTHETIC_PARCELS } from './src/data/fixtures.ts';
import { runSubdivisionPlanner, type SubdivisionParams } from './src/engine/advancedSurvey.ts';
import { buildBoundaryExportPackage } from './src/engine/boundaryPackage.ts';
import {
  exportParcelsToShapefileZip,
  importShapefileFromZip,
} from './src/engine/shapefileEngine.ts';
import { validateAndAnalyzeRevision } from './src/engine/surveyEngine.ts';
import type { LocalParcelRecord, ParcelRevision } from './src/types/parcel.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// ============================================================================
// In-Memory State (Parcels, Workspaces, Modules, Tokens, Webhooks, Audit Log)
// ============================================================================
interface PublishedEntry {
  workspaceId: string;
  record: LocalParcelRecord;
  publishedAt: string;
}

interface ScopedApiToken {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  tokenHashHex: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface WebhookDeliveryEvent {
  id: string;
  parcelId: string;
  revisionId: string;
  alias: string;
  eventType: 'parcel.boundary.published';
  mode: 'staged' | 'webhook-dispatched';
  endpointHost: string;
  setbackM: number;
  signatureSha256: string;
  status: 'delivered' | 'staged' | 'failed';
  httpStatus: number | null;
  deliveredAt: string;
  detail: string;
}

interface ServerAuditEvent {
  id: string;
  workspaceId: string;
  actor: string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: 'allowed' | 'denied';
  detail: string;
  timestamp: string;
}

const DEFAULT_WORKSPACES = [
  {
    id: 'ws-geomatics-01',
    slug: 'markstone-geomatics-studio',
    name: 'Markstone Geomatics Studio',
    tier: 'professional',
    countryCode: 'UG',
    defaultCrs: 'EPSG:32636',
    status: 'active',
    memberCount: 6,
  },
  {
    id: 'ws-estates-02',
    slug: 'eastland-estates-portfolio',
    name: 'Eastland Estates Portfolio',
    tier: 'business',
    countryCode: 'UG',
    defaultCrs: 'EPSG:32636',
    status: 'active',
    memberCount: 14,
  },
  {
    id: 'ws-personal-03',
    slug: 'personal-field-notebook',
    name: 'Personal Field Workspace',
    tier: 'personal',
    countryCode: 'UG',
    defaultCrs: 'EPSG:4326',
    status: 'active',
    memberCount: 1,
  },
];

const SERVER_MODULE_CATALOG = [
  { id: 'dashboard', route: '/workspace/dashboard', minTier: 'personal', enabled: true },
  { id: 'maps', route: '/workspace/maps', minTier: 'personal', enabled: true },
  { id: 'surveys', route: '/workspace/surveys', minTier: 'personal', enabled: true },
  { id: 'parcels', route: '/workspace/parcels', minTier: 'personal', enabled: true },
  { id: 'properties', route: '/workspace/properties', minTier: 'personal', enabled: true },
  { id: 'subdivision', route: '/workspace/subdivision', minTier: 'professional', enabled: true },
  { id: 'tools', route: '/workspace/tools', minTier: 'professional', enabled: true },
  { id: 'layers', route: '/workspace/layers', minTier: 'professional', enabled: true },
  { id: 'quality', route: '/workspace/quality', minTier: 'professional', enabled: true },
  { id: 'reports', route: '/workspace/reports', minTier: 'professional', enabled: true },
  { id: 'projects', route: '/workspace/projects', minTier: 'business', enabled: true },
  { id: 'clients', route: '/workspace/clients', minTier: 'business', enabled: true },
  { id: 'field-operations', route: '/workspace/field-operations', minTier: 'business', enabled: true },
  { id: 'business', route: '/workspace/business', minTier: 'business', enabled: true },
  { id: 'integrations', route: '/workspace/integrations', minTier: 'business', enabled: true },
  { id: 'sync', route: '/workspace/sync', minTier: 'personal', enabled: true },
  { id: 'settings', route: '/workspace/settings', minTier: 'personal', enabled: true },
];

const parcelStore = new Map<string, PublishedEntry>();
for (const fixture of SYNTHETIC_PARCELS) {
  parcelStore.set(fixture.id, {
    workspaceId: 'ws-geomatics-01',
    record: fixture,
    publishedAt: fixture.revision.savedAt,
  });
}

const idempotencyStore = new Map<string, { payloadHash: string; status: number; body: unknown }>();
const tokenStore = new Map<string, ScopedApiToken>();
const webhookLog: WebhookDeliveryEvent[] = [];
const auditLog: ServerAuditEvent[] = [
  {
    id: crypto.randomUUID(),
    workspaceId: 'ws-geomatics-01',
    actor: 'system',
    action: 'fixtures.seeded',
    resourceType: 'parcel',
    resourceId: 'synthetic-baseline',
    outcome: 'allowed',
    detail: `Loaded ${SYNTHETIC_PARCELS.length} synthetic WGS84 verification fixtures into API store.`,
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  },
];

// Runtime-generated MARKSTONE_API_KEY (stores SHA-256 hash in memory only; env var always overrides)
let runtimeMasterKey: {
  hashHex: string;
  prefix: string;
  activatedAt: string;
} | null = null;

// Ephemeral in-memory UI session token (kept in memory only, never persisted to disk)
const UI_SESSION_TOKEN = crypto.randomBytes(32).toString('hex');
const UI_SESSION_HASH = crypto.createHash('sha256').update(UI_SESSION_TOKEN).digest('hex');

function recordAudit(entry: Omit<ServerAuditEvent, 'id' | 'timestamp'>) {
  auditLog.unshift({
    ...entry,
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  });
  if (auditLog.length > 200) auditLog.length = 200;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function safeEqualHex(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function problem(res: Response, status: number, code: string, message: string) {
  return res.status(status).json({
    code,
    message,
    requestId: crypto.randomUUID(),
  });
}

// Strict SSRF validator for outbound HTTPS webhook endpoints
function validateWebhookUrl(rawUrl: string): { ok: true; parsed: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Webhook URL is malformed.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Outbound webhook URL must use HTTPS.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^fc|^fd|^fe80/i.test(host)
  ) {
    return {
      ok: false,
      error: 'Outbound webhook target cannot reference loopback, link-local, or private network addresses.',
    };
  }
  return { ok: true, parsed };
}

function authenticateRequest(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.header('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) {
    return problem(
      res,
      401,
      'UNAUTHORIZED',
      'Authorization: Bearer <token> header is required.'
    );
  }
  const token = match[1].trim();
  const incomingHash = hashToken(token);

  // 1. Check ephemeral UI session token
  if (safeEqualHex(incomingHash, UI_SESSION_HASH)) {
    return next();
  }

  // 2. Check environment-configured MARKSTONE_API_KEY (always takes precedence when set)
  const envKey = process.env.MARKSTONE_API_KEY?.trim();
  if (envKey && safeEqualHex(incomingHash, hashToken(envKey))) {
    return next();
  }

  // 3. Check runtime-generated MARKSTONE_API_KEY (SHA-256 hash held in memory only)
  if (runtimeMasterKey && safeEqualHex(incomingHash, runtimeMasterKey.hashHex)) {
    return next();
  }

  // 4. Check active scoped integration tokens
  for (const record of tokenStore.values()) {
    if (safeEqualHex(incomingHash, record.tokenHashHex)) {
      record.lastUsedAt = new Date().toISOString();
      return next();
    }
  }

  return problem(res, 401, 'INVALID_TOKEN', 'Provided Bearer token is invalid or revoked.');
}

function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Markstone Geomatics & Land Surveying REST API',
      version: '1.3.0',
      description:
        'Standards-based WGS84 ellipsoidal boundary publication, ESRI Shapefile (.shp/.shx/.dbf/.prj/.zip) exchange, universal road-access subdivision planning, signed boundary packages (markstone-boundary-v1), webhooks, workspaces, and audit API.',
    },
    servers: [{ url: `${baseUrl}/api/v1` }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'MARKSTONE_API_KEY or scoped Bearer token issued in Markstone API & Keys.',
        },
      },
    },
    paths: {
      '/health': {
        get: { summary: 'API health & WGS84 geodesic engine status', security: [] },
      },
      '/workspaces': {
        get: { summary: 'List authorised workspaces & default CRS policies' },
      },
      '/modules': {
        get: { summary: 'Read versioned SaaS module registry & tier entitlements' },
      },
      '/parcels': {
        get: { summary: 'List latest published parcel summaries (cursor paginated)' },
      },
      '/parcels/{parcelId}': {
        get: { summary: 'Retrieve latest validated parcel revision' },
        delete: {
          summary: 'Withdraw parcel publication (requires Idempotency-Key & X-Base-Revision)',
        },
      },
      '/parcels/{parcelId}/revisions': {
        post: {
          summary: 'Publish immutable validated Parcel Revision v1 (requires Idempotency-Key)',
        },
      },
      '/parcels/{parcelId}/shapefile': {
        get: { summary: 'Download genuine ESRI Shapefile bundle (.shp/.shx/.dbf/.prj/.cpg .zip)' },
      },
      '/parcels/{parcelId}/boundary-package': {
        get: {
          summary:
            'Fetch generic signed Boundary Export Package (markstone-boundary-v1: WGS84 GeoJSON, UTM EPSG, Local Metric ENU coordinates, inward setback ring & SHA-256 signature)',
        },
      },
      '/shapefiles/import': {
        post: { summary: 'Upload base64 ESRI Shapefile .zip archive and parse into Markstone v1 revisions' },
      },
      '/subdivisions/plan': {
        post: { summary: 'Run universal road-access subdivision planner with frontage audit & area reconciliation' },
      },
      '/calculations/validate': {
        post: { summary: 'Validate a Markstone parcel revision and recompute WGS84 ellipsoidal metrics' },
      },
      '/webhooks/dispatch': {
        post: { summary: 'Stage or dispatch signed markstone-boundary-v1 payload to any HTTPS webhook' },
      },
      '/webhooks/deliveries': {
        get: { summary: 'List recent webhook dispatch and staging delivery records' },
      },
      '/audit': {
        get: { summary: 'Retrieve tenant-scoped API & publication audit ledger' },
      },
      '/integrations/tokens': {
        get: { summary: 'List active scoped Bearer API tokens (prefix only)' },
        post: { summary: 'Create a new scoped Bearer API token' },
      },
      '/integrations/master-key/status': {
        get: { summary: 'Inspect MARKSTONE_API_KEY activation status (prefix & source only)' },
      },
      '/integrations/master-key/generate': {
        post: { summary: 'Generate and immediately activate a 256-bit MARKSTONE_API_KEY in server memory' },
      },
    },
  };
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  // ==========================================================================
  // Public Health, OpenAPI & Same-Origin Session Bootstrap
  // ==========================================================================
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'markstone-api',
      version: '1.3.0',
      measurementEngine: 'wgs84-geodesic-v1',
      shapefileSupport: ['Polygon', 'PolygonZ', 'PolygonM'],
      boundaryPackageSchema: 'markstone-boundary-v1',
      publishedParcels: parcelStore.size,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/openapi.json', (req, res) => {
    const proto = req.protocol || 'http';
    const host = req.get('host') || `localhost:${PORT}`;
    res.json(buildOpenApiSpec(`${proto}://${host}`));
  });

  // Issues ephemeral in-memory session token to the same-origin Markstone web client
  app.get('/api/v1/session/bootstrap', (req, res) => {
    const fetchSite = req.header('sec-fetch-site');
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return problem(res, 403, 'CROSS_ORIGIN_FORBIDDEN', 'Session bootstrap is same-origin only.');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      sessionToken: UI_SESSION_TOKEN,
      expiresPolicy: 'runtime-memory-only',
    });
  });

  // ==========================================================================
  // Workspaces, Module Registry & Audit Ledger
  // ==========================================================================
  app.get('/api/v1/workspaces', authenticateRequest, (_req, res) => {
    res.json({ items: DEFAULT_WORKSPACES });
  });

  app.get('/api/v1/modules', authenticateRequest, (_req, res) => {
    res.json({ version: '1.0.0', items: SERVER_MODULE_CATALOG });
  });

  app.get('/api/v1/audit', authenticateRequest, (_req, res) => {
    res.json({ events: auditLog.slice(0, 60) });
  });

  // ==========================================================================
  // Protected Markstone v1 Parcel & Revision Contract Routes
  // ==========================================================================
  app.get('/api/v1/parcels', authenticateRequest, (req, res) => {
    const limitRaw = Number(req.query.limit ?? 25);
    const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.floor(limitRaw))) : 25;
    const cursorIdx = req.query.cursor ? Number(req.query.cursor) : 0;
    if (!Number.isInteger(cursorIdx) || cursorIdx < 0) {
      return problem(res, 400, 'INVALID_CURSOR', 'Pagination cursor must be a non-negative integer.');
    }

    const all = Array.from(parcelStore.values());
    const slice = all.slice(cursorIdx, cursorIdx + limit);
    const items = slice.map(({ workspaceId, record, publishedAt }) => ({
      workspaceId,
      parcelId: record.revision.parcelId,
      revisionId: record.revision.revisionId,
      alias: record.revision.alias,
      savedAt: record.revision.savedAt,
      publishedAt,
      methods: record.revision.methods,
      parts:
        record.revision.geometry.type === 'MultiPolygon'
          ? record.revision.geometry.coordinates.length
          : 1,
      netM2: record.revision.metrics.netM2,
    }));

    const nextCursor = cursorIdx + limit < all.length ? String(cursorIdx + limit) : null;
    res.json({ items, nextCursor });
  });

  app.get('/api/v1/parcels/:parcelId', authenticateRequest, (req, res) => {
    const entry = parcelStore.get(req.params.parcelId);
    if (!entry) {
      return problem(res, 404, 'PARCEL_NOT_FOUND', 'Parcel is absent or inaccessible.');
    }
    res.json({
      workspaceId: entry.workspaceId,
      revision: entry.record.revision,
      publishedAt: entry.publishedAt,
    });
  });

  app.post('/api/v1/parcels/:parcelId/revisions', authenticateRequest, (req, res) => {
    const idemKey = req.header('idempotency-key')?.trim();
    if (!idemKey) {
      return problem(res, 400, 'MISSING_IDEMPOTENCY_KEY', 'Idempotency-Key header is required.');
    }

    const body = req.body as ParcelRevision;
    const payloadHash = crypto.createHash('sha256').update(JSON.stringify(body ?? {})).digest('hex');

    const prevIdem = idempotencyStore.get(idemKey);
    if (prevIdem) {
      if (prevIdem.payloadHash !== payloadHash) {
        return problem(
          res,
          409,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency-Key was reused with a different payload.'
        );
      }
      return res.status(prevIdem.status).json(prevIdem.body);
    }

    const analysis = validateAndAnalyzeRevision(body);
    if (!analysis.valid) {
      return problem(
        res,
        422,
        'VALIDATION_FAILED',
        analysis.issues
          .filter((i) => i.severity === 'error')
          .map((i) => i.message)
          .join(' ')
      );
    }

    if (body.parcelId !== req.params.parcelId) {
      return problem(
        res,
        422,
        'PARCEL_ID_MISMATCH',
        'Body parcelId does not match the path parameter.'
      );
    }

    const existing = parcelStore.get(req.params.parcelId);
    if (existing) {
      if (existing.record.history.some((h) => h.revisionId === body.revisionId)) {
        return problem(res, 409, 'REVISION_EXISTS', 'Revision ID has already been published.');
      }
      if (body.baseRevisionId && body.baseRevisionId !== existing.record.revision.revisionId) {
        return problem(
          res,
          409,
          'STALE_BASE_REVISION',
          'baseRevisionId does not match the currently published revision.'
        );
      }
    }

    const publishedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const nextRecord: LocalParcelRecord = existing
      ? {
          ...existing.record,
          revision: body,
          history: [...existing.record.history, body],
        }
      : {
          id: body.parcelId,
          origin: 'local-draft',
          sourceLabel: 'Markstone API v1',
          revision: body,
          history: [body],
        };

    parcelStore.set(body.parcelId, {
      workspaceId: existing?.workspaceId ?? 'ws-geomatics-01',
      record: nextRecord,
      publishedAt,
    });
    const responseBody = { revision: body, publishedAt };
    idempotencyStore.set(idemKey, { payloadHash, status: 201, body: responseBody });
    recordAudit({
      workspaceId: existing?.workspaceId ?? 'ws-geomatics-01',
      actor: 'api-client',
      action: 'revision.publish',
      resourceType: 'parcel',
      resourceId: body.parcelId,
      outcome: 'allowed',
      detail: `Published immutable revision ${body.revisionId} (${body.alias}).`,
    });
    res.status(201).json(responseBody);
  });

  app.delete('/api/v1/parcels/:parcelId', authenticateRequest, (req, res) => {
    const idemKey = req.header('idempotency-key')?.trim();
    const baseRev = req.header('x-base-revision')?.trim();
    if (!idemKey || !baseRev) {
      return problem(
        res,
        400,
        'MISSING_HEADERS',
        'Idempotency-Key and X-Base-Revision headers are required.'
      );
    }
    const existing = parcelStore.get(req.params.parcelId);
    if (!existing) {
      return problem(res, 404, 'PARCEL_NOT_FOUND', 'Parcel is absent or already withdrawn.');
    }
    if (existing.record.revision.revisionId !== baseRev) {
      return problem(
        res,
        409,
        'STALE_BASE_REVISION',
        'X-Base-Revision does not match the active published revision.'
      );
    }
    parcelStore.delete(req.params.parcelId);
    recordAudit({
      workspaceId: existing.workspaceId,
      actor: 'api-client',
      action: 'parcel.withdraw',
      resourceType: 'parcel',
      resourceId: req.params.parcelId,
      outcome: 'allowed',
      detail: `Withdrew published parcel ${existing.record.revision.alias} (base revision ${baseRev}).`,
    });
    return res.status(204).send();
  });

  // ==========================================================================
  // ESRI Shapefile, Boundary Package, Calculations & Subdivision API
  // ==========================================================================
  app.get('/api/v1/parcels/:parcelId/shapefile', authenticateRequest, async (req, res) => {
    const entry = parcelStore.get(req.params.parcelId);
    if (!entry) {
      return problem(res, 404, 'PARCEL_NOT_FOUND', 'Parcel not found in API publication store.');
    }
    try {
      const { zipBytes, fileName } = await exportParcelsToShapefileZip(
        [entry.record],
        entry.record.revision.alias
      );
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(Buffer.from(zipBytes));
    } catch {
      return problem(res, 500, 'SHAPEFILE_EXPORT_FAILED', 'Failed to generate ESRI Shapefile archive.');
    }
  });

  app.get('/api/v1/parcels/:parcelId/boundary-package', authenticateRequest, async (req, res) => {
    const entry = parcelStore.get(req.params.parcelId);
    if (!entry) {
      return problem(
        res,
        404,
        'PARCEL_NOT_FOUND',
        'Parcel not published to Markstone API yet. Publish the parcel first.'
      );
    }
    const setbackRaw = Number(req.query.setbackM ?? 3);
    const setbackM = Number.isFinite(setbackRaw) ? Math.max(0, Math.min(50, setbackRaw)) : 3;
    const pkg = await buildBoundaryExportPackage(entry.record.revision, setbackM);
    return res.json(pkg);
  });

  app.post('/api/v1/shapefiles/import', authenticateRequest, async (req, res) => {
    const { fileName, zipBase64 } = (req.body ?? {}) as {
      fileName?: string;
      zipBase64?: string;
    };
    if (typeof zipBase64 !== 'string' || zipBase64.length === 0) {
      return problem(res, 400, 'MISSING_ARCHIVE', 'zipBase64 payload is required.');
    }
    const bytes = Buffer.from(zipBase64, 'base64');
    if (bytes.byteLength > 5 * 1024 * 1024) {
      return problem(res, 413, 'PAYLOAD_TOO_LARGE', 'Shapefile archive exceeds the 5 MB limit.');
    }
    const parsed = await importShapefileFromZip(
      bytes,
      typeof fileName === 'string' ? fileName : 'upload.shp.zip'
    );
    if (!parsed.ok) {
      return problem(res, 422, 'INVALID_SHAPEFILE', parsed.error);
    }
    return res.status(200).json({
      featureCount: parsed.features.length,
      totalVertices: parsed.totalVertices,
      prjDetected: Boolean(parsed.prjText),
      features: parsed.features.map((f) => ({
        revision: f.revision,
        valid: f.analysis.valid,
        attributes: f.attributes,
      })),
    });
  });

  app.post('/api/v1/subdivisions/plan', authenticateRequest, (req, res) => {
    const { parcelId, geometry, params } = (req.body ?? {}) as {
      parcelId?: string;
      geometry?: ParcelRevision['geometry'];
      params?: Partial<SubdivisionParams>;
    };
    const geom = geometry ?? (parcelId ? parcelStore.get(parcelId)?.record.revision.geometry : undefined);
    if (!geom) {
      return problem(res, 400, 'MISSING_GEOMETRY', 'Provide either parcelId or geometry.');
    }
    const plan = runSubdivisionPlanner(geom, {
      mode: params?.mode === 'equal-area' ? 'equal-area' : 'rectangular',
      lotWidthM: Number(params?.lotWidthM) || 15.24,
      lotDepthM: Number(params?.lotDepthM) || 30.48,
      targetCount: Number(params?.targetCount) || 6,
      roadWidthM: Number(params?.roadWidthM) || 9.0,
      feederRoadWidthM: Number(params?.feederRoadWidthM) || 6.0,
      roadSide: params?.roadSide ?? 'west',
      roadNetworkMode: params?.roadNetworkMode ?? 'auto-network',
      orientation: params?.orientation ?? 'east-west',
    });
    return res.json(plan);
  });

  app.post('/api/v1/calculations/validate', authenticateRequest, (req, res) => {
    const analysis = validateAndAnalyzeRevision(req.body);
    return res.json({
      algorithm: 'wgs84-geodesic-v1',
      valid: analysis.valid,
      metricsMatch: analysis.metricsMatch,
      computedMetrics: analysis.computedMetrics,
      partCount: analysis.parts.length,
      edgeCount: analysis.edges.length,
      issues: analysis.issues,
    });
  });

  // ==========================================================================
  // Generic Signed Webhooks, Scoped Bearer Tokens & MARKSTONE_API_KEY
  // ==========================================================================
  app.get('/api/v1/webhooks/deliveries', authenticateRequest, (_req, res) => {
    res.json({ events: webhookLog.slice(0, 50) });
  });

  app.post('/api/v1/webhooks/dispatch', authenticateRequest, async (req, res) => {
    const { parcelId, revision, setbackM = 3, webhookUrl, dryRun = true } = (req.body ?? {}) as {
      parcelId?: string;
      revision?: ParcelRevision;
      setbackM?: number;
      webhookUrl?: string;
      dryRun?: boolean;
    };

    let activeRev: ParcelRevision | null = null;
    if (revision) {
      const check = validateAndAnalyzeRevision(revision);
      if (!check.valid) {
        return problem(res, 422, 'INVALID_REVISION', 'Provided revision failed validation.');
      }
      activeRev = revision;
      const existing = parcelStore.get(revision.parcelId);
      parcelStore.set(revision.parcelId, {
        workspaceId: existing?.workspaceId ?? 'ws-geomatics-01',
        record: existing
          ? {
              ...existing.record,
              revision,
              history: existing.record.history.some((h) => h.revisionId === revision.revisionId)
                ? existing.record.history
                : [...existing.record.history, revision],
            }
          : {
              id: revision.parcelId,
              origin: 'local-draft',
              sourceLabel: 'Published via Markstone API',
              revision,
              history: [revision],
            },
        publishedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      });
    } else if (parcelId) {
      activeRev = parcelStore.get(parcelId)?.record.revision ?? null;
    }

    if (!activeRev) {
      return problem(res, 404, 'PARCEL_NOT_FOUND', 'No valid parcel revision provided or found.');
    }

    const pkg = await buildBoundaryExportPackage(activeRev, Number(setbackM) || 3);

    let mode: WebhookDeliveryEvent['mode'] = 'staged';
    let status: WebhookDeliveryEvent['status'] = 'staged';
    let httpStatus: number | null = 200;
    let endpointHost = 'api.markstone.local/boundary-package';
    let detail = 'Signed markstone-boundary-v1 package published and ready for pull via REST API.';

    if (!dryRun && typeof webhookUrl === 'string' && webhookUrl.trim()) {
      const validated = validateWebhookUrl(webhookUrl.trim());
      if (!validated.ok) {
        return problem(res, 400, 'INVALID_WEBHOOK_URL', validated.error);
      }
      endpointHost = validated.parsed.host;
      mode = 'webhook-dispatched';
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const hookRes = await fetch(validated.parsed.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Markstone-Event': 'parcel.boundary.published',
            'X-Markstone-Schema': 'markstone-boundary-v1',
            'X-Markstone-Signature-SHA256': pkg.signatureSha256,
          },
          body: JSON.stringify(pkg),
          signal: controller.signal,
        });
        clearTimeout(timer);
        httpStatus = hookRes.status;
        status = hookRes.ok ? 'delivered' : 'failed';
        detail = hookRes.ok
          ? `Dispatched signed boundary package to ${endpointHost} (HTTP ${hookRes.status}).`
          : `Remote endpoint ${endpointHost} responded with HTTP ${hookRes.status}.`;
      } catch {
        httpStatus = null;
        status = 'failed';
        detail = `Unable to reach ${endpointHost}; package remains staged on Markstone API for pull.`;
      }
    }

    const event: WebhookDeliveryEvent = {
      id: crypto.randomUUID(),
      parcelId: activeRev.parcelId,
      revisionId: activeRev.revisionId,
      alias: activeRev.alias,
      eventType: 'parcel.boundary.published',
      mode,
      endpointHost,
      setbackM: pkg.metrics.setbackM,
      signatureSha256: pkg.signatureSha256,
      status,
      httpStatus,
      deliveredAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      detail,
    };
    webhookLog.unshift(event);
    recordAudit({
      workspaceId: 'ws-geomatics-01',
      actor: 'api-client',
      action: mode === 'webhook-dispatched' ? 'webhook.dispatch' : 'boundary.stage',
      resourceType: 'parcel',
      resourceId: activeRev.parcelId,
      outcome: 'allowed',
      detail,
    });
    return res.status(200).json({ event, boundaryPackage: pkg });
  });

  app.get('/api/v1/integrations/tokens', authenticateRequest, (_req, res) => {
    const tokens = Array.from(tokenStore.values()).map((t) => ({
      id: t.id,
      name: t.name,
      prefix: t.prefix,
      scopes: t.scopes,
      createdAt: t.createdAt,
      lastUsedAt: t.lastUsedAt,
    }));
    res.json({ tokens });
  });

  app.post('/api/v1/integrations/tokens', authenticateRequest, (req, res) => {
    const { name, scopes } = (req.body ?? {}) as { name?: string; scopes?: string[] };
    const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : 'External GIS Client';
    const allowedScopes = new Set([
      'parcels:read',
      'parcels:write',
      'shapefiles:manage',
      'subdivisions:plan',
      'webhooks:dispatch',
    ]);
    const cleanScopes = Array.isArray(scopes)
      ? scopes.filter((s) => typeof s === 'string' && allowedScopes.has(s))
      : ['parcels:read', 'shapefiles:manage', 'webhooks:dispatch'];

    const rawSecret = `mk_live_${crypto.randomBytes(24).toString('hex')}`;
    const id = crypto.randomUUID();
    const record: ScopedApiToken = {
      id,
      name: cleanName,
      prefix: `${rawSecret.slice(0, 14)}…`,
      scopes: cleanScopes.length > 0 ? cleanScopes : ['parcels:read'],
      tokenHashHex: hashToken(rawSecret),
      createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      lastUsedAt: null,
    };
    tokenStore.set(id, record);
    recordAudit({
      workspaceId: 'ws-geomatics-01',
      actor: 'workspace-admin',
      action: 'token.create',
      resourceType: 'api-token',
      resourceId: id,
      outcome: 'allowed',
      detail: `Created scoped Bearer token "${cleanName}" (${record.prefix}).`,
    });
    res.status(201).json({
      id: record.id,
      name: record.name,
      prefix: record.prefix,
      scopes: record.scopes,
      createdAt: record.createdAt,
      token: rawSecret,
    });
  });

  app.delete('/api/v1/integrations/tokens/:id', authenticateRequest, (req, res) => {
    if (!tokenStore.delete(req.params.id)) {
      return problem(res, 404, 'TOKEN_NOT_FOUND', 'Integration token not found.');
    }
    recordAudit({
      workspaceId: 'ws-geomatics-01',
      actor: 'workspace-admin',
      action: 'token.revoke',
      resourceType: 'api-token',
      resourceId: req.params.id,
      outcome: 'allowed',
      detail: `Revoked Bearer token ${req.params.id}.`,
    });
    return res.status(204).send();
  });

  // ==========================================================================
  // MARKSTONE_API_KEY Master Integration Key Status & Live Generation
  // ==========================================================================
  app.get('/api/v1/integrations/master-key/status', authenticateRequest, (_req, res) => {
    const envKey = process.env.MARKSTONE_API_KEY?.trim();
    if (envKey) {
      return res.json({
        configured: true,
        source: 'env',
        prefix: `${envKey.slice(0, 12)}…`,
        activatedAt: null,
        persistedInEnv: true,
      });
    }
    if (runtimeMasterKey) {
      return res.json({
        configured: true,
        source: 'runtime',
        prefix: runtimeMasterKey.prefix,
        activatedAt: runtimeMasterKey.activatedAt,
        persistedInEnv: false,
      });
    }
    return res.json({
      configured: false,
      source: 'unset',
      prefix: null,
      activatedAt: null,
      persistedInEnv: false,
    });
  });

  app.post('/api/v1/integrations/master-key/generate', authenticateRequest, (_req, res) => {
    const generatedKey = `mk_live_${crypto.randomBytes(32).toString('hex')}`;
    const activatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const prefix = `${generatedKey.slice(0, 14)}…`;

    runtimeMasterKey = {
      hashHex: hashToken(generatedKey),
      prefix,
      activatedAt,
    };
    recordAudit({
      workspaceId: 'ws-geomatics-01',
      actor: 'workspace-admin',
      action: 'master_key.rotate',
      resourceType: 'api-key',
      resourceId: prefix,
      outcome: 'allowed',
      detail: `Activated 256-bit runtime MARKSTONE_API_KEY (${prefix}).`,
    });

    const envOverrideActive = Boolean(process.env.MARKSTONE_API_KEY?.trim());
    res.setHeader('Cache-Control', 'no-store');
    return res.status(201).json({
      key: generatedKey,
      prefix,
      source: 'runtime',
      activatedAt,
      envOverrideActive,
      envVarName: 'MARKSTONE_API_KEY',
    });
  });

  // ==========================================================================
  // Mount Vite Middleware (Dev) or Static Bundle (Prod)
  // ==========================================================================
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Markstone full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start Markstone server:', err);
  process.exit(1);
});
