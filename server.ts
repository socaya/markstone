import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { SYNTHETIC_PARCELS } from './src/data/fixtures.ts';
import { runSubdivisionPlanner, type SubdivisionParams } from './src/engine/advancedSurvey.ts';
import { buildBoundaryExportPackage } from './src/engine/boundaryPackage.ts';
import { exportParcelsToDxf } from './src/engine/geodesyTools.ts';
import {
  exportParcelsToShapefileZip,
  importShapefileFromZip,
} from './src/engine/shapefileEngine.ts';
import { validateAndAnalyzeRevision } from './src/engine/surveyEngine.ts';
import { isPostgresConfigured } from './src/db/index.ts';
import {
  appendAuditLogDb,
  deleteWebhookSubscriptionDb,
  ensureWorkspaceExists,
  findApiTokenByHashDb,
  listApiTokensDb,
  listAuditLogsDb,
  listSurveysDb,
  listWebhookDeliveriesDb,
  listWebhookSubscriptionsDb,
  listWorkspacesDb,
  loadWorkspaceBundleDb,
  revokeApiTokenDb,
  saveApiTokenDb,
  saveWebhookDeliveryDb,
  syncWorkspaceToDb,
  upsertParcelDb,
  upsertSurveyDb,
  upsertUserAccount,
  upsertWebhookSubscriptionDb,
  type WorkspaceSyncPushPayload,
} from './src/db/repository.ts';
import {
  optionalFirebaseAuth,
  requireFirebaseAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import type { LocalParcelRecord, ParcelRevision } from './src/types/parcel.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// ============================================================================
// Unified Workspace Defaults & Scoped Auth Types
// ============================================================================
interface PublishedEntry {
  workspaceId: string;
  record: LocalParcelRecord;
  publishedAt: string;
}

interface ScopedApiToken {
  id: string;
  workspaceId: string;
  name: string;
  prefix: string;
  scopes: string[];
  tokenHashHex: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface WebhookSubscription {
  id: string;
  workspaceId: string;
  url: string;
  events: string[];
  secretRawHash: string;
  secretPreview: string;
  active: boolean;
  createdAt: string;
  lastTriggeredAt: string | null;
}

interface WebhookDeliveryEvent {
  id: string;
  workspaceId: string;
  subscriptionId: string;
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
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  target: string;
  outcome: 'allowed' | 'denied';
  detail: string;
  summary: string;
  timestamp: string;
  timestampUtc: string;
}

interface AuthedApiRequest extends AuthRequest {
  authScopes?: Set<string>;
  authActor?: string;
  authWorkspaceId?: string;
}

const ALL_API_SCOPES = [
  'parcels:read',
  'parcels:write',
  'shapefiles:manage',
  'subdivisions:plan',
  'webhooks:dispatch',
  'tokens:manage',
  'audit:read',
  'workspace:sync',
] as const;

const DEFAULT_WORKSPACES = [
  {
    id: 'ws-meridian',
    slug: 'meridian-geomatics-ug',
    name: 'Meridian Geomatics & Survey LLP',
    experience: 'professional',
    tier: 'business',
    countryCode: 'UG',
    defaultCrs: 'EPSG:32636',
    status: 'active',
    memberCount: 6,
  },
  {
    id: 'ws-personal',
    slug: 'personal-land-surveys',
    name: 'Personal Land & Surveys',
    experience: 'personal',
    tier: 'personal',
    countryCode: 'UG',
    defaultCrs: 'EPSG:4326',
    status: 'active',
    memberCount: 1,
  },
  {
    id: 'ws-kigezi',
    slug: 'kigezi-land-holdings',
    name: 'Kigezi Land Holdings Ltd',
    experience: 'professional',
    tier: 'professional',
    countryCode: 'UG',
    defaultCrs: 'EPSG:32636',
    status: 'active',
    memberCount: 3,
  },
  {
    id: 'ws-nile',
    slug: 'nile-enterprise-cadastre',
    name: 'Nile Basin Infrastructure Cadastre',
    experience: 'professional',
    tier: 'enterprise',
    countryCode: 'UG',
    defaultCrs: 'EPSG:32636',
    status: 'active',
    memberCount: 18,
  },
];

const SERVER_MODULE_CATALOG = [
  { id: 'dashboard', route: '/workspace/dashboard', minTier: 'personal', enabled: true },
  { id: 'plots-gis', route: '/workspace/plots', minTier: 'personal', enabled: true },
  { id: 'field-capture', route: '/workspace/field', minTier: 'personal', enabled: true },
  { id: 'points-beacons', route: '/workspace/points', minTier: 'personal', enabled: true },
  { id: 'cogo-tools', route: '/workspace/cogo', minTier: 'professional', enabled: true },
  { id: 'map-layers', route: '/workspace/layers', minTier: 'professional', enabled: true },
  { id: 'subdivision-roads', route: '/workspace/subdivision', minTier: 'professional', enabled: true },
  { id: 'properties-tenure', route: '/workspace/properties', minTier: 'personal', enabled: true },
  { id: 'documents-vault', route: '/workspace/documents', minTier: 'personal', enabled: true },
  { id: 'quality-approvals', route: '/workspace/quality', minTier: 'professional', enabled: true },
  { id: 'print-reports', route: '/workspace/review', minTier: 'professional', enabled: true },
  { id: 'projects-clients', route: '/workspace/projects', minTier: 'business', enabled: true },
  { id: 'job-cards', route: '/workspace/ops-jobs', minTier: 'business', enabled: true },
  { id: 'pricing-invoicing', route: '/workspace/ops-invoicing', minTier: 'business', enabled: true },
  { id: 'shapefile-studio', route: '/workspace/gis-shapefiles', minTier: 'professional', enabled: true },
  { id: 'rest-api-webhooks', route: '/workspace/gis-api', minTier: 'business', enabled: true },
  { id: 'team-staff', route: '/workspace/team', minTier: 'business', enabled: true },
  { id: 'workspace-settings', route: '/workspace/settings', minTier: 'personal', enabled: true },
  { id: 'sync-audit', route: '/workspace/sync-audit', minTier: 'personal', enabled: true },
];

export function hashToken(raw: string): string {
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
export function validateWebhookUrl(
  rawUrl: string
): { ok: true; parsed: URL } | { ok: false; error: string } {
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
    host === '[::1]' ||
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
      error:
        'Outbound webhook target cannot reference loopback, link-local, or private network addresses.',
    };
  }
  return { ok: true, parsed };
}

function resolveWorkspaceId(req: Request, fallback = 'ws-meridian'): string {
  const headerWs = req.header('x-workspace-id')?.trim();
  const queryWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : '';
  const candidate = headerWs || queryWs || fallback;
  return /^[a-z0-9_-]{2,64}$/i.test(candidate) ? candidate : fallback;
}

function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Markstone Geomatics & Land Surveying REST API',
      version: '2.0.0',
      description:
        'PostgreSQL-backed WGS84 ellipsoidal boundary publication, ESRI Shapefile (.shp/.shx/.dbf/.prj/.zip) & AutoCAD DXF exchange, universal road-access subdivision planning, signed boundary packages (markstone-boundary-v1), persistent webhooks, workspace sync, and audit API.',
    },
    servers: [{ url: `${baseUrl}/api/v1` }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description:
            'Firebase ID Token, MARKSTONE_API_KEY, or scoped Bearer API token with route-level scope checks.',
        },
      },
    },
    paths: {
      '/health': { get: { summary: 'API & PostgreSQL readiness status', security: [] } },
      '/auth/me': { get: { summary: 'Verify Firebase ID token & upsert user in PostgreSQL' } },
      '/workspaces': { get: { summary: 'List workspaces' } },
      '/workspaces/{workspaceId}/sync': {
        get: { summary: 'Pull persisted multi-tenant workspace bundle from PostgreSQL' },
        post: { summary: 'Push workspace snapshot with deterministic revision conflict detection' },
      },
      '/modules': { get: { summary: 'Read versioned SaaS module registry & tier entitlements' } },
      '/parcels': { get: { summary: 'List workspace-scoped published parcel summaries' } },
      '/parcels/{parcelId}': {
        get: { summary: 'Retrieve latest validated parcel revision' },
        delete: { summary: 'Withdraw parcel publication (requires Idempotency-Key & X-Base-Revision)' },
      },
      '/parcels/{parcelId}/revisions': {
        post: { summary: 'Publish immutable validated Parcel Revision v1' },
      },
      '/parcels/{parcelId}/shapefile': {
        get: { summary: 'Download ESRI Shapefile bundle (.shp/.shx/.dbf/.prj/.cpg .zip)' },
      },
      '/parcels/{parcelId}/dxf': {
        get: { summary: 'Download AutoCAD R12/2000 UTM projected DXF drawing' },
      },
      '/parcels/{parcelId}/boundary-package': {
        get: { summary: 'Fetch signed markstone-boundary-v1 JSON package' },
      },
      '/shapefiles/import': {
        post: { summary: 'Import ESRI Shapefile .zip with automatic .prj UTM/Arc1960 reprojection' },
      },
      '/subdivisions/plan': { post: { summary: 'Run universal road-access subdivision planner' } },
      '/calculations/validate': { post: { summary: 'Validate revision & recompute WGS84 metrics' } },
      '/webhooks/subscriptions': {
        get: { summary: 'List persistent webhook subscriptions' },
        post: { summary: 'Create webhook subscription with HMAC secret' },
      },
      '/webhooks/dispatch': { post: { summary: 'Stage or dispatch signed boundary package webhook' } },
      '/webhooks/deliveries': { get: { summary: 'List webhook deliveries (returns deliveries & events)' } },
      '/audit': { get: { summary: 'Retrieve workspace-scoped normalized audit ledger' } },
      '/integrations/tokens': {
        get: { summary: 'List scoped Bearer API tokens (prefix only)' },
        post: { summary: 'Create scoped Bearer API token' },
      },
    },
  };
}

export async function createMarkstoneApp(options: { attachFrontend?: boolean } = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  // In-memory operational cache (always backed by PostgreSQL when SQL_* env vars are active)
  const parcelStore = new Map<string, PublishedEntry>();
  for (const fixture of SYNTHETIC_PARCELS) {
    parcelStore.set(fixture.id, {
      workspaceId: 'ws-meridian',
      record: { ...fixture, workspaceId: 'ws-meridian' },
      publishedAt: fixture.revision.savedAt,
    });
  }

  const idempotencyStore = new Map<string, { payloadHash: string; status: number; body: unknown }>();
  const tokenStore = new Map<string, ScopedApiToken>();
  const webhookSubs = new Map<string, WebhookSubscription>();
  const webhookLog: WebhookDeliveryEvent[] = [];
  const auditLog: ServerAuditEvent[] = [
    {
      id: crypto.randomUUID(),
      workspaceId: 'ws-meridian',
      actor: 'system',
      actorRole: 'platform_superadmin',
      action: 'fixtures.seeded',
      resourceType: 'parcel',
      resourceId: 'synthetic-baseline',
      target: 'parcel:synthetic-baseline',
      outcome: 'allowed',
      detail: `Loaded ${SYNTHETIC_PARCELS.length} synthetic WGS84 verification fixtures into workspace ws-meridian.`,
      summary: `Loaded ${SYNTHETIC_PARCELS.length} synthetic WGS84 verification fixtures into workspace ws-meridian.`,
      timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      timestampUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    },
  ];

  let runtimeMasterKey: { hashHex: string; prefix: string; activatedAt: string } | null = null;
  const UI_SESSION_TOKEN = crypto.randomBytes(32).toString('hex');
  const UI_SESSION_HASH = hashToken(UI_SESSION_TOKEN);

  function recordAudit(entry: {
    workspaceId: string;
    actor: string;
    actorRole?: string;
    action: string;
    resourceType: string;
    resourceId: string;
    outcome: 'allowed' | 'denied';
    detail: string;
  }) {
    const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const full: ServerAuditEvent = {
      id: crypto.randomUUID(),
      workspaceId: entry.workspaceId,
      actor: entry.actor,
      actorRole: entry.actorRole ?? 'licensed_surveyor',
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      target: `${entry.resourceType}:${entry.resourceId}`,
      outcome: entry.outcome,
      detail: entry.detail,
      summary: entry.detail,
      timestamp: ts,
      timestampUtc: ts,
    };
    auditLog.unshift(full);
    if (auditLog.length > 250) auditLog.length = 250;

    if (isPostgresConfigured()) {
      void appendAuditLogDb({
        id: full.id,
        workspaceId: full.workspaceId,
        actorName: full.actor,
        actorRole: full.actorRole,
        action: full.action,
        resourceType: full.resourceType,
        resourceId: full.resourceId,
        summary: full.summary,
        timestamp: full.timestampUtc,
      });
    }
  }

  // Unified Authentication + Scope Enforcement Middleware
  const requireScope =
    (requiredScope?: (typeof ALL_API_SCOPES)[number]) =>
    async (req: AuthedApiRequest, res: Response, next: NextFunction) => {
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
      const workspaceId = resolveWorkspaceId(req);

      // 1. Ephemeral same-origin UI session token (full UI scopes)
      if (safeEqualHex(incomingHash, UI_SESSION_HASH)) {
        req.authScopes = new Set(ALL_API_SCOPES);
        req.authActor = req.user?.email ?? 'workspace-session';
        req.authWorkspaceId = workspaceId;
        return next();
      }

      // 2. Environment-configured MARKSTONE_API_KEY
      const envKey = process.env.MARKSTONE_API_KEY?.trim();
      if (envKey && safeEqualHex(incomingHash, hashToken(envKey))) {
        req.authScopes = new Set(ALL_API_SCOPES);
        req.authActor = 'master-api-key';
        req.authWorkspaceId = workspaceId;
        return next();
      }

      // 3. Runtime-generated master key
      if (runtimeMasterKey && safeEqualHex(incomingHash, runtimeMasterKey.hashHex)) {
        req.authScopes = new Set(ALL_API_SCOPES);
        req.authActor = 'runtime-master-key';
        req.authWorkspaceId = workspaceId;
        return next();
      }

      // 4. Scoped API tokens (in-memory or PostgreSQL) — STRICT SCOPE CHECK
      let matchedToken: { name: string; scopes: string[]; workspaceId: string } | null = null;
      for (const record of tokenStore.values()) {
        if (safeEqualHex(incomingHash, record.tokenHashHex)) {
          record.lastUsedAt = new Date().toISOString();
          matchedToken = {
            name: record.name,
            scopes: record.scopes,
            workspaceId: record.workspaceId,
          };
          break;
        }
      }

      if (!matchedToken && isPostgresConfigured()) {
        try {
          const dbTok = await findApiTokenByHashDb(incomingHash);
          if (dbTok && !dbTok.revokedAt) {
            matchedToken = {
              name: dbTok.label,
              scopes: Array.isArray(dbTok.scopesJson) ? (dbTok.scopesJson as string[]) : [],
              workspaceId: dbTok.workspaceId,
            };
          }
        } catch {
          // Fall through to invalid token
        }
      }

      if (matchedToken) {
        const scopes = new Set(matchedToken.scopes);
        if (requiredScope && !scopes.has(requiredScope)) {
          recordAudit({
            workspaceId: matchedToken.workspaceId,
            actor: `token:${matchedToken.name}`,
            action: 'auth.scope_denied',
            resourceType: 'route',
            resourceId: req.path,
            outcome: 'denied',
            detail: `Token "${matchedToken.name}" lacks required scope "${requiredScope}".`,
          });
          return problem(
            res,
            403,
            'INSUFFICIENT_SCOPE',
            `Token is missing required scope "${requiredScope}".`
          );
        }
        req.authScopes = scopes;
        req.authActor = `token:${matchedToken.name}`;
        req.authWorkspaceId = matchedToken.workspaceId;
        return next();
      }

      // 5. Verified Firebase ID token (populated via optionalFirebaseAuth)
      if (req.user) {
        req.authScopes = new Set(ALL_API_SCOPES);
        req.authActor = req.user.email ?? req.user.uid;
        req.authWorkspaceId = workspaceId;
        return next();
      }

      return problem(res, 401, 'INVALID_TOKEN', 'Provided Bearer token is invalid or revoked.');
    };

  // Run optional Firebase JWT parser on /api/v1 before scoped checks
  app.use('/api/v1', optionalFirebaseAuth);

  // ==========================================================================
  // Health, OpenAPI & Session Bootstrap
  // ==========================================================================
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'markstone-api',
      version: '2.0.0',
      measurementEngine: 'wgs84-geodesic-v1',
      storageBackend: isPostgresConfigured() ? 'postgresql-cloudsql' : 'in-memory',
      shapefileSupport: ['Polygon', 'PolygonZ', 'PolygonM'],
      cadSupport: ['AutoCAD DXF R12/2000 (UTM)'],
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

  app.get('/api/v1/session/bootstrap', (req, res) => {
    const fetchSite = req.header('sec-fetch-site');
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return problem(res, 403, 'CROSS_ORIGIN_FORBIDDEN', 'Session bootstrap is same-origin only.');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      sessionToken: UI_SESSION_TOKEN,
      expiresPolicy: 'runtime-memory-only',
      postgresEnabled: isPostgresConfigured(),
    });
  });

  // ==========================================================================
  // Firebase Authenticated Account & PostgreSQL Cloud Sync Routes
  // ==========================================================================
  app.get('/api/v1/auth/me', requireFirebaseAuth, async (req: AuthRequest, res) => {
    try {
      const u = req.user!;
      const dbUser = await upsertUserAccount({
        uid: u.uid,
        email: u.email ?? '',
        displayName: typeof u.name === 'string' ? u.name : '',
        photoUrl: typeof u.picture === 'string' ? u.picture : '',
      });
      return res.json({
        uid: u.uid,
        email: u.email ?? '',
        displayName: typeof u.name === 'string' ? u.name : (u.email ?? 'Surveyor'),
        photoUrl: typeof u.picture === 'string' ? u.picture : '',
        platformRole: dbUser?.platformRole ?? 'licensed_surveyor',
        persistedInPostgres: Boolean(dbUser),
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Account sync failed.';
      return problem(res, 500, 'AUTH_SYNC_FAILED', message);
    }
  });

  const paramStr = (val: string | string[] | undefined): string =>
    Array.isArray(val) ? (val[0] ?? '') : (val ?? '');

  app.get(
    '/api/v1/workspaces/:workspaceId/sync',
    requireScope('workspace:sync'),
    async (req: AuthedApiRequest, res) => {
      const workspaceId = paramStr(req.params.workspaceId);
      if (!isPostgresConfigured()) {
        return res.json({
          persisted: false,
          workspaceId,
          bundle: null,
          message: 'PostgreSQL is not attached in this runtime; using offline local store.',
        });
      }
      try {
        const bundle = await loadWorkspaceBundleDb(workspaceId);
        return res.json({
          persisted: true,
          workspaceId,
          syncedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
          bundle,
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to load workspace bundle.';
        return problem(res, 500, 'SYNC_PULL_FAILED', message);
      }
    }
  );

  app.post(
    '/api/v1/workspaces/:workspaceId/sync',
    requireScope('workspace:sync'),
    async (req: AuthedApiRequest, res) => {
      const workspaceId = paramStr(req.params.workspaceId);
      const body = (req.body ?? {}) as WorkspaceSyncPushPayload;
      if (!body.workspace || body.workspace.id !== workspaceId) {
        return problem(
          res,
          400,
          'WORKSPACE_MISMATCH',
          'Payload workspace.id must match the target workspaceId route.'
        );
      }
      try {
        const actorUid = req.user?.uid ?? 'local-session';
        const actorEmail = req.user?.email ?? req.authActor ?? 'workspace-session';
        const result = await syncWorkspaceToDb(body, actorUid, actorEmail);
        recordAudit({
          workspaceId,
          actor: actorEmail,
          action: 'workspace.sync_push',
          resourceType: 'workspace',
          resourceId: workspaceId,
          outcome: 'allowed',
          detail: `Synced workspace snapshot to PostgreSQL (${result.conflicts.length} conflict(s)).`,
        });
        return res.json({
          ...result,
          syncedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to sync workspace.';
        return problem(res, 500, 'SYNC_PUSH_FAILED', message);
      }
    }
  );

  // ==========================================================================
  // Workspaces, Module Registry & Normalized Audit Ledger
  // ==========================================================================
  app.get('/api/v1/workspaces', requireScope('parcels:read'), async (_req, res) => {
    try {
      if (isPostgresConfigured()) {
        const rows = await listWorkspacesDb();
        if (rows.length > 0) {
          return res.json({ items: rows });
        }
      }
      return res.json({ items: DEFAULT_WORKSPACES });
    } catch {
      return res.json({ items: DEFAULT_WORKSPACES });
    }
  });

  app.get('/api/v1/modules', requireScope('parcels:read'), (_req, res) => {
    res.json({ version: '2.0.0', items: SERVER_MODULE_CATALOG });
  });

  app.get('/api/v1/audit', requireScope('audit:read'), async (req: AuthedApiRequest, res) => {
    const wsFilter =
      typeof req.query.workspaceId === 'string' && req.query.workspaceId.trim()
        ? req.query.workspaceId.trim()
        : undefined;
    try {
      let merged: ServerAuditEvent[] = auditLog.filter(
        (e) => !wsFilter || e.workspaceId === wsFilter
      );
      if (isPostgresConfigured()) {
        const dbRows = await listAuditLogsDb(wsFilter, 80);
        const existingIds = new Set(merged.map((m) => m.id));
        for (const r of dbRows) {
          if (!existingIds.has(r.id)) {
            merged.push({
              id: r.id,
              workspaceId: r.workspaceId,
              actor: r.actorName,
              actorRole: r.actorRole,
              action: r.action,
              resourceType: r.resourceType,
              resourceId: r.resourceId,
              target: `${r.resourceType}:${r.resourceId}`,
              outcome: 'allowed',
              detail: r.summary,
              summary: r.summary,
              timestamp: r.timestamp,
              timestampUtc: r.timestamp,
            });
          }
        }
      }
      merged = merged
        .sort((a, b) => (b.timestampUtc || '').localeCompare(a.timestampUtc || ''))
        .slice(0, 80);
      res.json({ events: merged });
    } catch {
      res.json({ events: auditLog.slice(0, 60) });
    }
  });

  // ==========================================================================
  // Workspace-Scoped Surveys API (Personal & Professional, Strict Revision Guard)
  // ==========================================================================
  const surveyStore = new Map<
    string,
    {
      id: string;
      workspaceId: string;
      experience: string;
      projectId: string | null;
      clientId: string | null;
      parcelId: string | null;
      title: string;
      type: string;
      status: string;
      assigneeName: string;
      currentRevisionId: string;
      revisions: Array<{ revisionId: string; [key: string]: unknown }>;
      updatedAt: string;
    }
  >();

  app.get('/api/v1/surveys', requireScope('parcels:read'), async (req: AuthedApiRequest, res) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const localItems = Array.from(surveyStore.values()).filter((s) => s.workspaceId === wsId);
    if (isPostgresConfigured()) {
      try {
        const dbRows = await listSurveysDb(wsId);
        const seen = new Set(localItems.map((s) => s.id));
        for (const r of dbRows) {
          if (!seen.has(r.id)) {
            localItems.push({
              id: r.id,
              workspaceId: r.workspaceId,
              experience: r.experience,
              projectId: r.projectId,
              clientId: r.clientId,
              parcelId: r.parcelId,
              title: r.title,
              type: r.type,
              status: r.status,
              assigneeName: r.assigneeName,
              currentRevisionId: r.currentRevisionId,
              revisions: Array.isArray(r.revisionsJson)
                ? (r.revisionsJson as Array<{ revisionId: string }>)
                : [],
              updatedAt: r.updatedAt,
            });
          }
        }
      } catch {
        // Fallback to in-memory cache
      }
    }
    return res.json({ workspaceId: wsId, items: localItems });
  });

  app.get(
    '/api/v1/surveys/:surveyId',
    requireScope('parcels:read'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const surveyId = paramStr(req.params.surveyId);
      const requestedRevision =
        typeof req.query.revision === 'string' && req.query.revision.trim()
          ? req.query.revision.trim()
          : undefined;

      const found = surveyStore.get(surveyId);
      if (!found || found.workspaceId !== wsId) {
        return problem(
          res,
          404,
          'SURVEY_NOT_FOUND',
          'Survey is unavailable or outside the active workspace.'
        );
      }
      if (
        requestedRevision &&
        !found.revisions.some((r) => r.revisionId === requestedRevision)
      ) {
        // Strict N15 rule: never silently fall back to latest revision!
        return problem(
          res,
          404,
          'REVISION_NOT_FOUND',
          `Revision "${requestedRevision}" does not exist on this survey.`
        );
      }
      return res.json({ survey: found, selectedRevisionId: requestedRevision ?? found.currentRevisionId });
    }
  );

  app.post('/api/v1/surveys', requireScope('parcels:write'), async (req: AuthedApiRequest, res) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const body = (req.body ?? {}) as {
      id?: string;
      experience?: string;
      projectId?: string | null;
      clientId?: string | null;
      parcelId?: string | null;
      title?: string;
      type?: string;
      status?: string;
      assigneeName?: string;
      currentRevisionId?: string;
      revisions?: Array<{ revisionId: string; [key: string]: unknown }>;
    };
    const knownWs = DEFAULT_WORKSPACES.find((w) => w.id === wsId);
    const exp =
      body.experience === 'personal' || body.experience === 'professional'
        ? body.experience
        : knownWs?.experience === 'personal'
          ? 'personal'
          : 'professional';
    if (exp === 'professional' && !body.projectId) {
      return problem(
        res,
        422,
        'PROJECT_REQUIRED',
        'Professional surveys require a validated projectId before saving.'
      );
    }
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : `surv-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const currentRevisionId = body.currentRevisionId || `${id}-r1`;
    const revisions =
      Array.isArray(body.revisions) && body.revisions.length > 0
        ? body.revisions
        : [{ revisionId: currentRevisionId, versionNumber: 1, frozen: false, status: 'draft' }];

    const saved = {
      id,
      workspaceId: wsId,
      experience: exp,
      projectId: exp === 'personal' ? null : (body.projectId ?? null),
      clientId: exp === 'personal' ? null : (body.clientId ?? null),
      parcelId: body.parcelId ?? null,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Untitled Survey',
      type: typeof body.type === 'string' ? body.type : 'boundary',
      status: typeof body.status === 'string' ? body.status : 'draft',
      assigneeName: typeof body.assigneeName === 'string' ? body.assigneeName : (req.authActor ?? 'Surveyor'),
      currentRevisionId,
      revisions,
      updatedAt: now,
    };
    surveyStore.set(id, saved);

    if (isPostgresConfigured()) {
      try {
        await ensureWorkspaceExists({ id: wsId, slug: wsId, name: wsId, experience: exp });
        await upsertSurveyDb({
          ...saved,
          crs: 'EPSG:4326',
          method: 'gps',
          revisionsJson: saved.revisions,
          syncState: 'synced',
          createdAt: now,
        });
      } catch (err) {
        console.error('Non-fatal PG error saving survey:', err);
      }
    }

    recordAudit({
      workspaceId: wsId,
      actor: req.authActor ?? 'workspace-session',
      action: 'survey.saved',
      resourceType: 'survey',
      resourceId: id,
      outcome: 'allowed',
      detail: `Saved ${exp} survey "${saved.title}" (${currentRevisionId}).`,
    });
    return res.status(201).json({ survey: saved });
  });

  // ==========================================================================
  // Protected Markstone v1 Parcel & Revision Contract Routes
  // ==========================================================================
  app.get('/api/v1/parcels', requireScope('parcels:read'), (req: AuthedApiRequest, res) => {
    const wsFilter =
      typeof req.query.workspaceId === 'string' && req.query.workspaceId.trim()
        ? req.query.workspaceId.trim()
        : undefined;
    const limitRaw = Number(req.query.limit ?? 25);
    const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.floor(limitRaw))) : 25;
    const cursorIdx = req.query.cursor ? Number(req.query.cursor) : 0;
    if (!Number.isInteger(cursorIdx) || cursorIdx < 0) {
      return problem(res, 400, 'INVALID_CURSOR', 'Pagination cursor must be a non-negative integer.');
    }

    const all = Array.from(parcelStore.values()).filter(
      (entry) => !wsFilter || entry.workspaceId === wsFilter
    );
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

  app.get('/api/v1/parcels/:parcelId', requireScope('parcels:read'), (req, res) => {
    const parcelId = paramStr(req.params.parcelId);
    const entry = parcelStore.get(parcelId);
    if (!entry) {
      return problem(res, 404, 'PARCEL_NOT_FOUND', 'Parcel is absent or inaccessible.');
    }
    res.json({
      workspaceId: entry.workspaceId,
      revision: entry.record.revision,
      publishedAt: entry.publishedAt,
    });
  });

  app.post(
    '/api/v1/parcels/:parcelId/revisions',
    requireScope('parcels:write'),
    async (req: AuthedApiRequest, res) => {
      const idemKey = req.header('idempotency-key')?.trim();
      if (!idemKey) {
        return problem(res, 400, 'MISSING_IDEMPOTENCY_KEY', 'Idempotency-Key header is required.');
      }

      const body = req.body as ParcelRevision;
      const payloadHash = crypto
        .createHash('sha256')
        .update(JSON.stringify(body ?? {}))
        .digest('hex');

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

      const parcelId = paramStr(req.params.parcelId);
      if (body.parcelId !== parcelId) {
        return problem(
          res,
          422,
          'PARCEL_ID_MISMATCH',
          'Body parcelId does not match the path parameter.'
        );
      }

      const workspaceId = req.authWorkspaceId ?? 'ws-meridian';
      const existing = parcelStore.get(parcelId);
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
            workspaceId: existing.workspaceId,
            revision: body,
            history: [...existing.record.history, body],
          }
        : {
            id: body.parcelId,
            workspaceId,
            origin: 'local-draft',
            sourceLabel: 'Markstone API v1',
            revision: body,
            history: [body],
          };

      parcelStore.set(body.parcelId, {
        workspaceId: existing?.workspaceId ?? workspaceId,
        record: nextRecord,
        publishedAt,
      });

      if (isPostgresConfigured()) {
        try {
          await ensureWorkspaceExists({
            id: existing?.workspaceId ?? workspaceId,
            slug: existing?.workspaceId ?? workspaceId,
            name: existing?.workspaceId ?? workspaceId,
          });
          await upsertParcelDb({
            id: body.parcelId,
            workspaceId: existing?.workspaceId ?? workspaceId,
            origin: nextRecord.origin,
            sourceLabel: nextRecord.sourceLabel,
            alias: body.alias,
            currentRevisionId: body.revisionId,
            revisionJson: body,
            historyJson: nextRecord.history,
            metadataJson: nextRecord.metadata ?? {},
            updatedBy: req.authActor ?? 'api-client',
          });
        } catch (err) {
          console.error('Non-fatal PG mirror error on revision publish:', err);
        }
      }

      const responseBody = { revision: body, publishedAt };
      idempotencyStore.set(idemKey, { payloadHash, status: 201, body: responseBody });
      recordAudit({
        workspaceId: existing?.workspaceId ?? workspaceId,
        actor: req.authActor ?? 'api-client',
        action: 'revision.publish',
        resourceType: 'parcel',
        resourceId: body.parcelId,
        outcome: 'allowed',
        detail: `Published immutable revision ${body.revisionId} (${body.alias}).`,
      });
      res.status(201).json(responseBody);
    }
  );

  app.delete('/api/v1/parcels/:parcelId', requireScope('parcels:write'), (req: AuthedApiRequest, res) => {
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
    const parcelId = paramStr(req.params.parcelId);
    const existing = parcelStore.get(parcelId);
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
    parcelStore.delete(parcelId);
    recordAudit({
      workspaceId: existing.workspaceId,
      actor: req.authActor ?? 'api-client',
      action: 'parcel.withdraw',
      resourceType: 'parcel',
      resourceId: parcelId,
      outcome: 'allowed',
      detail: `Withdrew published parcel ${existing.record.revision.alias} (base revision ${baseRev}).`,
    });
    return res.status(204).send();
  });

  // ==========================================================================
  // ESRI Shapefile, AutoCAD DXF, Boundary Package, Calculations & Subdivision
  // ==========================================================================
  app.get('/api/v1/parcels/:parcelId/shapefile', requireScope('shapefiles:manage'), async (req, res) => {
    const entry = parcelStore.get(paramStr(req.params.parcelId));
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

  app.get('/api/v1/parcels/:parcelId/dxf', requireScope('parcels:read'), (req, res) => {
    const entry = parcelStore.get(paramStr(req.params.parcelId));
    if (!entry) {
      return problem(res, 404, 'PARCEL_NOT_FOUND', 'Parcel not found in API publication store.');
    }
    const { dxfText, fileName } = exportParcelsToDxf([entry.record]);
    res.setHeader('Content-Type', 'application/dxf; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(dxfText);
  });

  app.get(
    '/api/v1/parcels/:parcelId/boundary-package',
    requireScope('parcels:read'),
    async (req, res) => {
      const entry = parcelStore.get(paramStr(req.params.parcelId));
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
    }
  );

  app.post('/api/v1/shapefiles/import', requireScope('shapefiles:manage'), async (req, res) => {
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
      detectedCrsLabel: parsed.detectedCrsLabel,
      features: parsed.features.map((f) => ({
        revision: f.revision,
        valid: f.analysis.valid,
        attributes: f.attributes,
      })),
    });
  });

  app.post('/api/v1/subdivisions/plan', requireScope('subdivisions:plan'), (req, res) => {
    const { parcelId, geometry, params } = (req.body ?? {}) as {
      parcelId?: string;
      geometry?: ParcelRevision['geometry'];
      params?: Partial<SubdivisionParams>;
    };
    const geom =
      geometry ?? (parcelId ? parcelStore.get(parcelId)?.record.revision.geometry : undefined);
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

  app.post('/api/v1/calculations/validate', requireScope('parcels:read'), (req, res) => {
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
  // Persistent Webhook Subscriptions, Deliveries & HMAC Secret Rotation
  // ==========================================================================
  app.get(
    '/api/v1/webhooks/subscriptions',
    requireScope('webhooks:dispatch'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const localList = Array.from(webhookSubs.values())
        .filter((s) => s.workspaceId === wsId)
        .map((s) => ({
          id: s.id,
          workspaceId: s.workspaceId,
          url: s.url,
          events: s.events,
          secretPreview: s.secretPreview,
          active: s.active,
          createdAt: s.createdAt,
          lastTriggeredAt: s.lastTriggeredAt,
        }));

      if (isPostgresConfigured()) {
        try {
          const rows = await listWebhookSubscriptionsDb(wsId);
          const seen = new Set(localList.map((x) => x.id));
          for (const r of rows) {
            if (!seen.has(r.id)) {
              localList.push({
                id: r.id,
                workspaceId: r.workspaceId,
                url: r.url,
                events: Array.isArray(r.eventsJson) ? (r.eventsJson as string[]) : [],
                secretPreview: r.secretPreview,
                active: r.active,
                createdAt: r.createdAt,
                lastTriggeredAt: r.lastTriggeredAt,
              });
            }
          }
        } catch {
          // Return in-memory list
        }
      }
      return res.json({ subscriptions: localList });
    }
  );

  app.post(
    '/api/v1/webhooks/subscriptions',
    requireScope('webhooks:dispatch'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const { url, events } = (req.body ?? {}) as { url?: string; events?: string[] };
      if (typeof url !== 'string' || !url.trim()) {
        return problem(res, 400, 'MISSING_URL', 'HTTPS webhook URL is required.');
      }
      const validated = validateWebhookUrl(url.trim());
      if (!validated.ok) {
        return problem(res, 400, 'INVALID_WEBHOOK_URL', validated.error);
      }

      const rawSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const cleanEvents =
        Array.isArray(events) && events.length > 0
          ? events.filter((e) => typeof e === 'string').slice(0, 8)
          : ['parcel.boundary.published', 'qa.revision.approved'];

      const sub: WebhookSubscription = {
        id,
        workspaceId: wsId,
        url: validated.parsed.toString(),
        events: cleanEvents,
        secretRawHash: hashToken(rawSecret),
        secretPreview: `${rawSecret.slice(0, 12)}…`,
        active: true,
        createdAt,
        lastTriggeredAt: null,
      };
      webhookSubs.set(id, sub);

      if (isPostgresConfigured()) {
        try {
          await ensureWorkspaceExists({ id: wsId, slug: wsId, name: wsId });
          await upsertWebhookSubscriptionDb({
            id: sub.id,
            workspaceId: wsId,
            url: sub.url,
            eventsJson: sub.events,
            secretHash: sub.secretRawHash,
            secretPreview: sub.secretPreview,
            active: sub.active,
            createdAt: sub.createdAt,
          });
        } catch (err) {
          console.error('Non-fatal PG save error on webhook subscription:', err);
        }
      }

      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'workspace-admin',
        action: 'webhook.subscription_create',
        resourceType: 'webhook',
        resourceId: id,
        outcome: 'allowed',
        detail: `Registered HTTPS webhook subscription for ${validated.parsed.host}.`,
      });

      return res.status(201).json({
        subscription: {
          id: sub.id,
          workspaceId: sub.workspaceId,
          url: sub.url,
          events: sub.events,
          secretPreview: sub.secretPreview,
          active: sub.active,
          createdAt: sub.createdAt,
          lastTriggeredAt: sub.lastTriggeredAt,
        },
        signingSecret: rawSecret,
      });
    }
  );

  app.post(
    '/api/v1/webhooks/subscriptions/:id/rotate',
    requireScope('webhooks:dispatch'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const subId = paramStr(req.params.id);
      const existing = webhookSubs.get(subId);
      if (!existing || existing.workspaceId !== wsId) {
        return problem(res, 404, 'SUBSCRIPTION_NOT_FOUND', 'Webhook subscription not found.');
      }
      const nextSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
      existing.secretRawHash = hashToken(nextSecret);
      existing.secretPreview = `${nextSecret.slice(0, 12)}…`;

      if (isPostgresConfigured()) {
        await upsertWebhookSubscriptionDb({
          id: existing.id,
          workspaceId: wsId,
          url: existing.url,
          eventsJson: existing.events,
          secretHash: existing.secretRawHash,
          secretPreview: existing.secretPreview,
          active: existing.active,
          createdAt: existing.createdAt,
        }).catch(() => null);
      }
      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'workspace-admin',
        action: 'webhook.secret_rotate',
        resourceType: 'webhook',
        resourceId: existing.id,
        outcome: 'allowed',
        detail: `Rotated HMAC signing secret for webhook ${existing.url}.`,
      });
      return res.json({
        id: existing.id,
        secretPreview: existing.secretPreview,
        signingSecret: nextSecret,
      });
    }
  );

  app.delete(
    '/api/v1/webhooks/subscriptions/:id',
    requireScope('webhooks:dispatch'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const subId = paramStr(req.params.id);
      const existedLocal = webhookSubs.delete(subId);
      const existedDb = isPostgresConfigured()
        ? await deleteWebhookSubscriptionDb(wsId, subId).catch(() => false)
        : false;
      if (!existedLocal && !existedDb) {
        return problem(res, 404, 'SUBSCRIPTION_NOT_FOUND', 'Webhook subscription not found.');
      }
      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'workspace-admin',
        action: 'webhook.subscription_delete',
        resourceType: 'webhook',
        resourceId: subId,
        outcome: 'allowed',
        detail: `Deleted webhook subscription ${subId}.`,
      });
      return res.status(204).send();
    }
  );

  app.get(
    '/api/v1/webhooks/deliveries',
    requireScope('webhooks:dispatch'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      let list = webhookLog.filter((w) => w.workspaceId === wsId);
      if (isPostgresConfigured()) {
        try {
          const rows = await listWebhookDeliveriesDb(wsId, 50);
          const seen = new Set(list.map((x) => x.id));
          for (const r of rows) {
            if (!seen.has(r.id)) {
              list.push({
                id: r.id,
                workspaceId: r.workspaceId,
                subscriptionId: r.subscriptionId,
                parcelId: String((r.payloadJson as Record<string, unknown>)?.parcelId ?? ''),
                revisionId: String((r.payloadJson as Record<string, unknown>)?.revisionId ?? ''),
                alias: String((r.payloadJson as Record<string, unknown>)?.alias ?? r.event),
                eventType: 'parcel.boundary.published',
                mode: r.status === 'staged' ? 'staged' : 'webhook-dispatched',
                endpointHost: r.targetUrl,
                setbackM: 3,
                signatureSha256: r.signature,
                status:
                  r.status === 'delivered' || r.status === 'failed' ? r.status : 'staged',
                httpStatus: r.httpStatus,
                deliveredAt: r.timestamp,
                detail: `${r.event} → ${r.targetUrl} (${r.status})`,
              });
            }
          }
        } catch {
          // Use in-memory list
        }
      }
      const sliced = list.slice(0, 50);
      // Return BOTH `deliveries` and `events` so every client/integration hydrates cleanly
      res.json({ deliveries: sliced, events: sliced });
    }
  );

  app.post(
    '/api/v1/webhooks/dispatch',
    requireScope('webhooks:dispatch'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const { parcelId, revision, setbackM = 3, webhookUrl, dryRun = true, subscriptionId = '' } =
        (req.body ?? {}) as {
          parcelId?: string;
          revision?: ParcelRevision;
          setbackM?: number;
          webhookUrl?: string;
          dryRun?: boolean;
          subscriptionId?: string;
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
          workspaceId: existing?.workspaceId ?? wsId,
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
                workspaceId: wsId,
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
      let detail =
        'Signed markstone-boundary-v1 package published and ready for pull via REST API.';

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
        workspaceId: wsId,
        subscriptionId,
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
      if (webhookLog.length > 100) webhookLog.length = 100;

      if (isPostgresConfigured()) {
        await ensureWorkspaceExists({ id: wsId, slug: wsId, name: wsId }).catch(() => null);
        await saveWebhookDeliveryDb({
          id: event.id,
          workspaceId: wsId,
          subscriptionId,
          event: event.eventType,
          targetUrl: endpointHost,
          status,
          httpStatus,
          signature: pkg.signatureSha256,
          attempts: 1,
          payloadJson: {
            parcelId: activeRev.parcelId,
            revisionId: activeRev.revisionId,
            alias: activeRev.alias,
          },
          timestamp: event.deliveredAt,
        }).catch(() => null);
      }

      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'api-client',
        action: mode === 'webhook-dispatched' ? 'webhook.dispatch' : 'boundary.stage',
        resourceType: 'parcel',
        resourceId: activeRev.parcelId,
        outcome: 'allowed',
        detail,
      });
      return res.status(200).json({ event, boundaryPackage: pkg });
    }
  );

  // ==========================================================================
  // Scoped Bearer API Tokens & Master Key
  // ==========================================================================
  app.get(
    '/api/v1/integrations/tokens',
    requireScope('tokens:manage'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const tokens = Array.from(tokenStore.values())
        .filter((t) => t.workspaceId === wsId)
        .map((t) => ({
          id: t.id,
          name: t.name,
          prefix: t.prefix,
          scopes: t.scopes,
          createdAt: t.createdAt,
          lastUsedAt: t.lastUsedAt,
        }));

      if (isPostgresConfigured()) {
        try {
          const rows = await listApiTokensDb(wsId);
          const seen = new Set(tokens.map((x) => x.id));
          for (const r of rows) {
            if (!r.revokedAt && !seen.has(r.id)) {
              tokens.push({
                id: r.id,
                name: r.label,
                prefix: r.prefix,
                scopes: Array.isArray(r.scopesJson) ? (r.scopesJson as string[]) : [],
                createdAt: r.createdAt,
                lastUsedAt: r.lastUsedAt,
              });
            }
          }
        } catch {
          // Use in-memory tokens
        }
      }
      res.json({ tokens });
    }
  );

  app.post(
    '/api/v1/integrations/tokens',
    requireScope('tokens:manage'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const { name, scopes } = (req.body ?? {}) as { name?: string; scopes?: string[] };
      const cleanName =
        typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : 'External GIS Client';
      const allowedScopes = new Set<string>(ALL_API_SCOPES);
      const cleanScopes = Array.isArray(scopes)
        ? scopes.filter((s) => typeof s === 'string' && allowedScopes.has(s))
        : ['parcels:read', 'shapefiles:manage', 'webhooks:dispatch'];

      const rawSecret = `mk_live_${crypto.randomBytes(24).toString('hex')}`;
      const id = crypto.randomUUID();
      const record: ScopedApiToken = {
        id,
        workspaceId: wsId,
        name: cleanName,
        prefix: `${rawSecret.slice(0, 14)}…`,
        scopes: cleanScopes.length > 0 ? cleanScopes : ['parcels:read'],
        tokenHashHex: hashToken(rawSecret),
        createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        lastUsedAt: null,
      };
      tokenStore.set(id, record);

      if (isPostgresConfigured()) {
        await ensureWorkspaceExists({ id: wsId, slug: wsId, name: wsId }).catch(() => null);
        await saveApiTokenDb({
          id: record.id,
          workspaceId: wsId,
          label: record.name,
          prefix: record.prefix,
          tokenHash: record.tokenHashHex,
          scopesJson: record.scopes,
          createdBy: req.authActor ?? 'workspace-admin',
          createdAt: record.createdAt,
        }).catch(() => null);
      }

      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'workspace-admin',
        action: 'token.create',
        resourceType: 'api-token',
        resourceId: id,
        outcome: 'allowed',
        detail: `Created scoped Bearer token "${cleanName}" (${record.prefix}) with scopes [${record.scopes.join(', ')}].`,
      });
      res.status(201).json({
        id: record.id,
        name: record.name,
        prefix: record.prefix,
        scopes: record.scopes,
        createdAt: record.createdAt,
        token: rawSecret,
      });
    }
  );

  app.delete(
    '/api/v1/integrations/tokens/:id',
    requireScope('tokens:manage'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const tokenId = paramStr(req.params.id);
      const deletedLocal = tokenStore.delete(tokenId);
      const deletedDb = isPostgresConfigured()
        ? Boolean(await revokeApiTokenDb(wsId, tokenId).catch(() => null))
        : false;
      if (!deletedLocal && !deletedDb) {
        return problem(res, 404, 'TOKEN_NOT_FOUND', 'Integration token not found.');
      }
      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'workspace-admin',
        action: 'token.revoke',
        resourceType: 'api-token',
        resourceId: tokenId,
        outcome: 'allowed',
        detail: `Revoked Bearer token ${tokenId}.`,
      });
      return res.status(204).send();
    }
  );

  app.get('/api/v1/integrations/master-key/status', requireScope('tokens:manage'), (_req, res) => {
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

  app.post(
    '/api/v1/integrations/master-key/generate',
    requireScope('tokens:manage'),
    (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const generatedKey = `mk_live_${crypto.randomBytes(32).toString('hex')}`;
      const activatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const prefix = `${generatedKey.slice(0, 14)}…`;

      runtimeMasterKey = {
        hashHex: hashToken(generatedKey),
        prefix,
        activatedAt,
      };
      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'workspace-admin',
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
    }
  );

  // Mount Vite Middleware (Dev) or Static Bundle (Prod) unless disabled for tests
  if (options.attachFrontend !== false) {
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
  }

  return app;
}

if (!process.env.VITEST) {
  createMarkstoneApp({ attachFrontend: true })
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Markstone full-stack server running on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start Markstone server:', err);
      process.exit(1);
    });
}
