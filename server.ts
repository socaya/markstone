import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { SYNTHETIC_PARCELS } from './src/data/fixtures.ts';
import {
  exportRevisionToGeoJson,
  exportRevisionToKml,
  runSubdivisionPlanner,
  type SubdivisionParams,
} from './src/engine/advancedSurvey.ts';
import { buildBoundaryExportPackage } from './src/engine/boundaryPackage.ts';
import { exportParcelsToDxf } from './src/engine/geodesyTools.ts';
import {
  exportParcelsToShapefileZip,
  importShapefileFromZip,
} from './src/engine/shapefileEngine.ts';
import {
  assertVertexLocksPreserved,
  extractPersistedVertexMeta,
  type PersistedVertexLockMeta,
} from './src/engine/boundaryEditor.ts';
import {
  normalizeGeometryToParts,
  validateAndAnalyzeRevision,
} from './src/engine/surveyEngine.ts';
import { isPostgresConfigured } from './src/db/index.ts';
import {
  appendAuditLogDb,
  deleteDeveloperAppDb,
  deleteWebhookSubscriptionDb,
  ensureWorkspaceExists,
  findApiTokenByHashDb,
  getClientByIdDb,
  getDeliverableArtifactDb,
  getEvidenceBlobDb,
  getProjectByIdDb,
  getSurveyByIdDb,
  getWorkspaceByIdDb,
  listApiTokensDb,
  listAuditLogsDb,
  listDeveloperAppsDb,
  listPriceVersionsDb,
  listSurveysDb,
  listWebhookDeliveriesDb,
  listWebhookSubscriptionsDb,
  listWorkspacesDb,
  loadWorkspaceBundleDb,
  recordSubscriptionEventIdempotentDb,
  revokeApiTokenDb,
  saveApiTokenDb,
  saveDeliverableArtifactDb,
  saveEvidenceBlobDb,
  saveWebhookDeliveryDb,
  syncWorkspaceToDb,
  upsertDeliverableDb,
  upsertDeveloperAppDb,
  upsertParcelDb,
  upsertPriceVersionDb,
  upsertSurveyDb,
  upsertUserAccount,
  upsertWebhookSubscriptionDb,
  type WorkspaceSyncPushPayload,
} from './src/db/repository.ts';
import {
  AUTHORITATIVE_PACKAGES,
  DEFAULT_PRICE_VERSIONS,
  createDraftPriceVersion,
  transitionPriceVersion,
  updateCommercialPackage,
  type CommercialPackageDefinition,
  type PriceVersionRecord,
  type PriceVersionStatus,
} from './src/engine/commercialCatalogue.ts';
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
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(express.json({ limit: '12mb' }));

  interface PublicInquiryRecord {
    referenceId: string;
    name: string;
    email: string;
    organisation?: string;
    topic: string;
    message: string;
    submittedAt: string;
  }
  const publicInquiries: PublicInquiryRecord[] = [];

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

  // Run optional Firebase JWT parser on /api/v1 and /api/v2 before scoped checks
  app.use('/api/v1', optionalFirebaseAuth);
  app.use('/api/v2', optionalFirebaseAuth);

  // ==========================================================================
  // Health, OpenAPI, Public Inquiries & Session Bootstrap
  // ==========================================================================
  const healthHandler = (_req: Request, res: Response) => {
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
  };
  app.get('/api/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  app.get('/ready', async (_req, res) => {
    const started = Date.now();
    if (!isPostgresConfigured()) {
      return res.json({ ready: true, backend: 'in-memory', elapsedMs: 0 });
    }
    try {
      const { createPool } = await import('./src/db/index.ts');
      const pool = createPool();
      await Promise.race([
        pool.query('SELECT 1'),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('db probe timeout')), 2000),
        ),
      ]);
      res.json({ ready: true, backend: 'postgres', elapsedMs: Date.now() - started });
    } catch (err) {
      res.status(503).json({
        ready: false,
        backend: 'postgres',
        error: err instanceof Error ? err.message : 'unknown',
        elapsedMs: Date.now() - started,
      });
    }
  });

  const ALLOWED_INQUIRY_TOPICS = new Set([
    'demo',
    'enterprise',
    'pricing',
    'mobile',
    'api',
    'support',
    'partnership',
  ]);

  app.post('/api/v1/public/inquiries', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const organisation =
      typeof body.organisation === 'string' && body.organisation.trim()
        ? body.organisation.trim().slice(0, 160)
        : undefined;
    const rawTopic = typeof body.topic === 'string' ? body.topic.trim().toLowerCase() : 'demo';
    const topic = ALLOWED_INQUIRY_TOPICS.has(rawTopic) ? rawTopic : 'demo';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (name.length < 2 || name.length > 120) {
      return res.status(400).json({
        error: 'Name must be between 2 and 120 characters.',
        code: 'INVALID_NAME',
      });
    }
    if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: 'Please provide a valid email address.',
        code: 'INVALID_EMAIL',
      });
    }
    if (message.length < 10 || message.length > 2000) {
      return res.status(400).json({
        error: 'Message must be between 10 and 2000 characters.',
        code: 'INVALID_MESSAGE',
      });
    }

    const referenceId = `INQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const submittedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const record: PublicInquiryRecord = {
      referenceId,
      name,
      email,
      organisation,
      topic,
      message,
      submittedAt,
    };
    publicInquiries.unshift(record);
    if (publicInquiries.length > 200) publicInquiries.length = 200;

    recordAudit({
      workspaceId: 'ws-meridian',
      actor: email,
      actorRole: 'public_visitor',
      action: 'public.inquiry.submitted',
      resourceType: 'inquiry',
      resourceId: referenceId,
      outcome: 'allowed',
      detail: `Public SaaS ${topic} inquiry received from ${name}${organisation ? ` (${organisation})` : ''}.`,
    });

    return res.status(201).json({
      ok: true,
      referenceId,
      submittedAt,
      topic,
    });
  });

  app.get('/api/v1/public/inquiries', requireScope('audit:read'), (_req, res) => {
    res.json({
      count: publicInquiries.length,
      inquiries: publicInquiries,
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
  // Workspace-Scoped Surveys API (R05 Durable Persistence & R06 Validation)
  // ==========================================================================
  interface StoredSurveyRecord {
    id: string;
    workspaceId: string;
    experience: 'personal' | 'professional';
    projectId: string | null;
    clientId: string | null;
    parcelId: string | null;
    parcelRevisionId?: string | null;
    title: string;
    type: string;
    status: string;
    assigneeMemberId: string | null;
    assignmentId: string | null;
    assigneeName: string;
    assigneeEmail: string;
    crs: string;
    method: string;
    currentRevisionId: string;
    revisions: Array<{
      revisionId: string;
      versionNumber?: number;
      frozen?: boolean;
      status?: string;
      [key: string]: unknown;
    }>;
    notes: string;
    updatedAt: string;
  }

  const ALLOWED_SURVEY_METHODS = new Set([
    'gps',
    'external',
    'map',
    'manual',
    'traverse',
    'walk',
    'import',
  ]);
  const ALLOWED_SURVEY_STATUSES = new Set([
    'draft',
    'in_progress',
    'submitted',
    'in_review',
    'changes_requested',
    'approved',
    'archived',
  ]);
  const ALLOWED_SURVEY_TYPES = new Set([
    'boundary',
    'subdivision',
    'topographic',
    'beacon_relocation',
    're_survey',
    'personal_mapping',
  ]);

  const surveyStore = new Map<string, StoredSurveyRecord>();

  function mapDbRowToStoredSurvey(r: {
    id: string;
    workspaceId: string;
    experience: string;
    projectId: string | null;
    clientId: string | null;
    parcelId: string | null;
    parcelRevisionId?: string | null;
    title: string;
    type: string;
    status: string;
    assigneeMemberId?: string | null;
    assignmentId?: string | null;
    assigneeName: string;
    assigneeEmail?: string | null;
    crs: string;
    method: string;
    currentRevisionId: string;
    revisionsJson: unknown;
    notes?: string | null;
    updatedAt: string;
  }): StoredSurveyRecord {
    return {
      id: r.id,
      workspaceId: r.workspaceId,
      experience: r.experience === 'personal' ? 'personal' : 'professional',
      projectId: r.projectId ?? null,
      clientId: r.clientId ?? null,
      parcelId: r.parcelId ?? null,
      parcelRevisionId: r.parcelRevisionId ?? null,
      title: r.title,
      type: r.type,
      status: r.status,
      assigneeMemberId: r.assigneeMemberId ?? null,
      assignmentId: r.assignmentId ?? null,
      assigneeName: r.assigneeName,
      assigneeEmail: r.assigneeEmail ?? '',
      crs: r.crs || 'EPSG:4326',
      method: r.method || 'gps',
      currentRevisionId: r.currentRevisionId,
      revisions: Array.isArray(r.revisionsJson)
        ? (r.revisionsJson as StoredSurveyRecord['revisions'])
        : [],
      notes: r.notes ?? '',
      updatedAt: r.updatedAt,
    };
  }

  async function resolveAuthoritativeWorkspaceExperience(
    wsId: string
  ): Promise<'personal' | 'professional'> {
    if (isPostgresConfigured()) {
      const dbWs = await getWorkspaceByIdDb(wsId).catch(() => null);
      if (dbWs) {
        return dbWs.experience === 'personal' ? 'personal' : 'professional';
      }
    }
    const known = DEFAULT_WORKSPACES.find((w) => w.id === wsId);
    if (known) {
      return known.experience === 'personal' ? 'personal' : 'professional';
    }
    return wsId === 'ws-personal' ? 'personal' : 'professional';
  }

  async function findSurveyScoped(
    wsId: string,
    surveyId: string
  ): Promise<StoredSurveyRecord | null> {
    if (isPostgresConfigured()) {
      const dbRow = await getSurveyByIdDb(wsId, surveyId);
      if (dbRow) return mapDbRowToStoredSurvey(dbRow);
      const cached = surveyStore.get(surveyId);
      if (cached && cached.workspaceId === wsId) return cached;
      return null;
    }
    const cached = surveyStore.get(surveyId);
    return cached && cached.workspaceId === wsId ? cached : null;
  }

  app.get('/api/v1/surveys', requireScope('parcels:read'), async (req: AuthedApiRequest, res) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    if (isPostgresConfigured()) {
      try {
        const dbRows = await listSurveysDb(wsId);
        const mapped = dbRows.map(mapDbRowToStoredSurvey);
        return res.json({ workspaceId: wsId, items: mapped, storageBackend: 'postgresql' });
      } catch (err) {
        console.error('PostgreSQL error listing surveys:', err);
        return problem(
          res,
          503,
          'SURVEY_READ_FAILED',
          'Unable to query surveys from PostgreSQL storage.'
        );
      }
    }
    const localItems = Array.from(surveyStore.values()).filter((s) => s.workspaceId === wsId);
    return res.json({ workspaceId: wsId, items: localItems, storageBackend: 'in-memory' });
  });

  app.get(
    '/api/v1/surveys/:surveyId',
    requireScope('parcels:read'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const surveyId = paramStr(req.params.surveyId);
      const revShort =
        typeof req.query.rev === 'string' && req.query.rev.trim()
          ? req.query.rev.trim()
          : undefined;
      const revLong =
        typeof req.query.revision === 'string' && req.query.revision.trim()
          ? req.query.revision.trim()
          : undefined;

      // R04: Reject conflicting ?rev= and ?revision= parameters explicitly
      if (revShort && revLong && revShort !== revLong) {
        return problem(
          res,
          400,
          'CONFLICTING_REVISION_PARAMS',
          `Conflicting revision parameters: rev="${revShort}" and revision="${revLong}".`
        );
      }
      const requestedRevision = revLong ?? revShort;

      let found: StoredSurveyRecord | null = null;
      try {
        found = await findSurveyScoped(wsId, surveyId);
      } catch (err) {
        console.error('PostgreSQL error reading survey:', err);
        return problem(
          res,
          503,
          'SURVEY_READ_FAILED',
          'Unable to read survey from PostgreSQL storage.'
        );
      }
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
        // Strict N15 / R04 rule: never silently fall back to latest revision!
        return problem(
          res,
          404,
          'REVISION_NOT_FOUND',
          `Revision "${requestedRevision}" does not exist on this survey.`
        );
      }
      return res.json({
        survey: found,
        selectedRevisionId: requestedRevision ?? found.currentRevisionId,
      });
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
      parcelRevisionId?: string | null;
      title?: string;
      type?: string;
      status?: string;
      assigneeMemberId?: string | null;
      assignmentId?: string | null;
      assigneeName?: string;
      assigneeEmail?: string;
      crs?: string;
      method?: string;
      notes?: string;
      currentRevisionId?: string;
      revisions?: Array<{
        revisionId: string;
        versionNumber?: number;
        frozen?: boolean;
        status?: string;
        [key: string]: unknown;
      }>;
    };

    // R06: Resolve authoritative workspace experience server-side (never trust client spoofing)
    const authoritativeExp = await resolveAuthoritativeWorkspaceExperience(wsId);
    if (
      body.experience &&
      body.experience !== authoritativeExp &&
      (body.experience === 'personal' || body.experience === 'professional')
    ) {
      return problem(
        res,
        422,
        'WORKSPACE_EXPERIENCE_MISMATCH',
        `Workspace "${wsId}" is "${authoritativeExp}" and cannot accept "${body.experience}" survey payloads.`
      );
    }

    // R06: Validate method, status, type, and CRS
    const method = typeof body.method === 'string' && body.method.trim() ? body.method.trim() : 'gps';
    if (!ALLOWED_SURVEY_METHODS.has(method)) {
      return problem(
        res,
        422,
        'INVALID_SURVEY_METHOD',
        `Unsupported survey capture method "${method}".`
      );
    }
    const status = typeof body.status === 'string' && body.status.trim() ? body.status.trim() : 'draft';
    if (!ALLOWED_SURVEY_STATUSES.has(status)) {
      return problem(
        res,
        422,
        'INVALID_SURVEY_STATUS',
        `Unsupported survey status "${status}".`
      );
    }
    const surveyType =
      typeof body.type === 'string' && body.type.trim() ? body.type.trim() : 'boundary';
    if (!ALLOWED_SURVEY_TYPES.has(surveyType)) {
      return problem(
        res,
        422,
        'INVALID_SURVEY_TYPE',
        `Unsupported survey type "${surveyType}".`
      );
    }
    const crs =
      typeof body.crs === 'string' && /^EPSG:\d{4,6}$/i.test(body.crs.trim())
        ? body.crs.trim().toUpperCase()
        : body.crs
          ? ''
          : 'EPSG:4326';
    if (!crs) {
      return problem(
        res,
        422,
        'INVALID_CRS',
        'CRS must be a valid EPSG code (for example EPSG:4326 or EPSG:32636).'
      );
    }

    // R06: Professional surveys MUST reference a validated active, non-archived project
    let validatedClientId: string | null = null;
    if (authoritativeExp === 'professional') {
      const pid = typeof body.projectId === 'string' ? body.projectId.trim() : '';
      if (!pid) {
        return problem(
          res,
          422,
          'PROJECT_REQUIRED',
          'Professional surveys require a validated active projectId before saving.'
        );
      }
      if (isPostgresConfigured()) {
        const dbProj = await getProjectByIdDb(wsId, pid).catch(() => null);
        if (dbProj) {
          if (dbProj.archivedAt) {
            return problem(
              res,
              422,
              'PROJECT_ARCHIVED',
              `Project "${pid}" is archived and cannot accept new surveys.`
            );
          }
          if (body.clientId && dbProj.clientId && body.clientId !== dbProj.clientId) {
            return problem(
              res,
              422,
              'CLIENT_PROJECT_MISMATCH',
              'Provided clientId does not match the project commissioning client.'
            );
          }
          validatedClientId = dbProj.clientId || null;
          if (validatedClientId) {
            const dbClient = await getClientByIdDb(wsId, validatedClientId).catch(() => null);
            if (!dbClient && body.clientId) {
              validatedClientId = body.clientId;
            }
          }
        } else {
          // Reject unknown projects when project rows already exist for this workspace in PG
          const bundle = await loadWorkspaceBundleDb(wsId).catch(() => null);
          if (bundle && bundle.projects.length > 0) {
            return problem(
              res,
              422,
              'PROJECT_NOT_FOUND',
              `Project "${pid}" does not exist in workspace "${wsId}".`
            );
          }
          validatedClientId = body.clientId ?? null;
        }
      } else {
        validatedClientId = body.clientId ?? null;
      }
    }

    const id =
      typeof body.id === 'string' && body.id.trim()
        ? body.id.trim()
        : `surv-${crypto.randomUUID().slice(0, 8)}`;

    // R06: Frozen revision immutability check against existing record
    const existing = await findSurveyScoped(wsId, id).catch(() => null);
    if (existing) {
      const incomingRevs = Array.isArray(body.revisions) ? body.revisions : [];
      for (const prevRev of existing.revisions) {
        if (!prevRev.frozen) continue;
        const matchRev = incomingRevs.find((r) => r.revisionId === prevRev.revisionId);
        if (!matchRev) {
          return problem(
            res,
            409,
            'FROZEN_REVISION_IMMUTABLE',
            `Frozen revision "${prevRev.revisionId}" cannot be deleted or replaced.`
          );
        }
        if (matchRev.frozen === false || (prevRev.status && matchRev.status && matchRev.status !== prevRev.status)) {
          return problem(
            res,
            409,
            'FROZEN_REVISION_IMMUTABLE',
            `Frozen revision "${prevRev.revisionId}" cannot be modified; create a new revision instead.`
          );
        }
      }
    }

    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const currentRevisionId = body.currentRevisionId || `${id}-r1`;
    const revisions =
      Array.isArray(body.revisions) && body.revisions.length > 0
        ? body.revisions
        : [{ revisionId: currentRevisionId, versionNumber: 1, frozen: false, status }];

    const saved: StoredSurveyRecord = {
      id,
      workspaceId: wsId,
      experience: authoritativeExp,
      projectId: authoritativeExp === 'personal' ? null : (body.projectId ?? null),
      clientId: authoritativeExp === 'personal' ? null : validatedClientId,
      parcelId: body.parcelId ?? null,
      parcelRevisionId: body.parcelRevisionId ?? null,
      title:
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim()
          : 'Untitled Survey',
      type: surveyType,
      status,
      assigneeMemberId:
        typeof body.assigneeMemberId === 'string' && body.assigneeMemberId.trim()
          ? body.assigneeMemberId.trim()
          : null,
      assignmentId:
        typeof body.assignmentId === 'string' && body.assignmentId.trim()
          ? body.assignmentId.trim()
          : null,
      assigneeName:
        typeof body.assigneeName === 'string' && body.assigneeName.trim()
          ? body.assigneeName.trim()
          : (req.authActor ?? 'Surveyor'),
      assigneeEmail: typeof body.assigneeEmail === 'string' ? body.assigneeEmail.trim() : '',
      crs,
      method,
      currentRevisionId,
      revisions,
      notes: typeof body.notes === 'string' ? body.notes : '',
      updatedAt: now,
    };

    // R05: When PostgreSQL is configured, persist durably BEFORE returning 201 or mutating cache
    if (isPostgresConfigured()) {
      try {
        await ensureWorkspaceExists({
          id: wsId,
          slug: wsId,
          name: DEFAULT_WORKSPACES.find((w) => w.id === wsId)?.name ?? wsId,
          experience: authoritativeExp,
        });
        await upsertSurveyDb({
          id: saved.id,
          workspaceId: saved.workspaceId,
          experience: saved.experience,
          projectId: saved.projectId,
          clientId: saved.clientId,
          parcelId: saved.parcelId,
          parcelRevisionId: saved.parcelRevisionId,
          title: saved.title,
          type: saved.type,
          status: saved.status,
          assigneeMemberId: saved.assigneeMemberId,
          assignmentId: saved.assignmentId,
          assigneeName: saved.assigneeName,
          assigneeEmail: saved.assigneeEmail,
          crs: saved.crs,
          method: saved.method,
          currentRevisionId: saved.currentRevisionId,
          revisionsJson: saved.revisions,
          syncState: 'synced',
          notes: saved.notes,
          createdAt: existing ? existing.updatedAt : now,
          updatedAt: now,
        });
      } catch (err) {
        console.error('Durable PostgreSQL persistence error saving survey:', err);
        return problem(
          res,
          503,
          'SURVEY_PERSISTENCE_FAILED',
          'Survey could not be durably persisted to PostgreSQL; retry when storage is reachable.'
        );
      }
    }

    surveyStore.set(id, saved);

    recordAudit({
      workspaceId: wsId,
      actor: req.authActor ?? 'workspace-session',
      action: 'survey.saved',
      resourceType: 'survey',
      resourceId: id,
      outcome: 'allowed',
      detail: `Saved ${authoritativeExp} survey "${saved.title}" (${currentRevisionId}, ${saved.method}, ${saved.crs}).`,
    });
    return res.status(201).json({
      survey: saved,
      persistedInPostgres: isPostgresConfigured(),
    });
  });

  // ==========================================================================
  // R09 Real Field Evidence Attachment Storage (Validated Bytes + SHA-256)
  // ==========================================================================
  interface StoredEvidenceBlob {
    id: string;
    workspaceId: string;
    documentId: string;
    surveyId: string | null;
    surveyRevisionId: string | null;
    fileName: string;
    mimeType: string;
    byteLength: number;
    sha256: string;
    contentBase64: string;
    uploadedBy: string;
    uploadedAt: string;
  }
  const evidenceBlobStore = new Map<string, StoredEvidenceBlob>();
  const ALLOWED_EVIDENCE_MIMES = new Set([
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'text/plain',
    'text/csv',
    'application/json',
    'application/geo+json',
  ]);
  const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

  const handleUploadEvidence = async (req: AuthedApiRequest, res: Response) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const body = (req.body ?? {}) as {
      id?: string;
      documentId?: string;
      surveyId?: string | null;
      surveyRevisionId?: string | null;
      fileName?: string;
      mimeType?: string;
      contentBase64?: string;
      sha256?: string;
    };
    const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 180) : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const contentBase64 = typeof body.contentBase64 === 'string' ? body.contentBase64.trim() : '';

    if (!fileName || !contentBase64) {
      return problem(res, 400, 'INVALID_EVIDENCE', 'fileName and contentBase64 are required.');
    }
    if (!ALLOWED_EVIDENCE_MIMES.has(mimeType)) {
      return problem(
        res,
        422,
        'UNSUPPORTED_MIME_TYPE',
        `MIME type "${mimeType}" is not allowed for field evidence attachments.`
      );
    }
    const rawBuf = Buffer.from(contentBase64, 'base64');
    if (rawBuf.byteLength === 0 || rawBuf.byteLength > MAX_EVIDENCE_BYTES) {
      return problem(
        res,
        413,
        'INVALID_FILE_SIZE',
        `Evidence file must be between 1 byte and ${MAX_EVIDENCE_BYTES} bytes.`
      );
    }
    const computedSha = crypto.createHash('sha256').update(rawBuf).digest('hex');
    if (body.sha256 && body.sha256.trim().toLowerCase() !== computedSha) {
      return problem(
        res,
        422,
        'CHECKSUM_MISMATCH',
        'Provided SHA-256 checksum does not match uploaded file bytes.'
      );
    }

    const blobId =
      typeof body.id === 'string' && body.id.trim()
        ? body.id.trim()
        : `evblob-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const record: StoredEvidenceBlob = {
      id: blobId,
      workspaceId: wsId,
      documentId: body.documentId?.trim() || `doc-${blobId}`,
      surveyId: body.surveyId ?? null,
      surveyRevisionId: body.surveyRevisionId ?? null,
      fileName: fileName.replace(/[^a-zA-Z0-9._ -]/g, '_'),
      mimeType,
      byteLength: rawBuf.byteLength,
      sha256: computedSha,
      contentBase64: rawBuf.toString('base64'),
      uploadedBy: req.authActor ?? 'workspace-session',
      uploadedAt: now,
    };

    if (isPostgresConfigured()) {
      try {
        await ensureWorkspaceExists({ id: wsId, slug: wsId, name: wsId });
        await saveEvidenceBlobDb(record);
      } catch (err) {
        console.error('PostgreSQL error saving evidence blob:', err);
        return problem(
          res,
          503,
          'EVIDENCE_PERSISTENCE_FAILED',
          'Evidence attachment could not be persisted to PostgreSQL.'
        );
      }
    }
    evidenceBlobStore.set(blobId, record);
    recordAudit({
      workspaceId: wsId,
      actor: record.uploadedBy,
      action: 'evidence.upload',
      resourceType: 'evidence',
      resourceId: blobId,
      outcome: 'allowed',
      detail: `Stored field evidence "${record.fileName}" (${record.byteLength} bytes, SHA-256 ${computedSha.slice(0, 12)}).`,
    });
    return res.status(201).json({
      blobId: record.id,
      documentId: record.documentId,
      fileName: record.fileName,
      mimeType: record.mimeType,
      byteLength: record.byteLength,
      sha256: record.sha256,
      uploadedAt: record.uploadedAt,
      downloadUrl: `/api/v1/evidence/${encodeURIComponent(record.id)}`,
    });
  };

  const handleDownloadEvidence = async (req: AuthedApiRequest, res: Response) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const blobId = paramStr(req.params.blobId);
    let found: StoredEvidenceBlob | null = evidenceBlobStore.get(blobId) ?? null;
    if (found && found.workspaceId !== wsId) found = null;
    if (!found && isPostgresConfigured()) {
      const dbRow = await getEvidenceBlobDb(wsId, blobId).catch(() => null);
      if (dbRow) found = dbRow;
    }
    if (!found) {
      return problem(res, 404, 'EVIDENCE_NOT_FOUND', 'Evidence file is unavailable in this workspace.');
    }
    const bytes = Buffer.from(found.contentBase64, 'base64');
    res.setHeader('Content-Type', found.mimeType);
    res.setHeader('Content-Length', String(bytes.byteLength));
    res.setHeader('X-Content-SHA256', found.sha256);
    res.setHeader('Content-Disposition', `attachment; filename="${found.fileName}"`);
    return res.send(bytes);
  };

  app.post('/api/v1/evidence', requireScope('parcels:write'), handleUploadEvidence);
  app.get('/api/v1/evidence/:blobId', requireScope('parcels:read'), handleDownloadEvidence);

  // ==========================================================================
  // R10 Real Downloadable Deliverable Artifact Storage & Download
  // ==========================================================================
  interface StoredDeliverableArtifact {
    deliverableId: string;
    workspaceId: string;
    surveyId: string;
    surveyRevisionId: string;
    projectId: string | null;
    clientId: string | null;
    parcelId: string | null;
    title: string;
    format: string;
    fileVersion: number;
    status: string;
    watermarked: boolean;
    fileName: string;
    mimeType: string;
    byteLength: number;
    sha256: string;
    generatorVersion: string;
    contentBase64: string;
    generatedBy: string;
    createdAt: string;
  }
  const deliverableArtifactStore = new Map<string, StoredDeliverableArtifact>();

  app.post('/api/v1/deliverables', requireScope('parcels:write'), async (req: AuthedApiRequest, res) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const body = (req.body ?? {}) as Partial<StoredDeliverableArtifact>;
    if (!body.deliverableId || !body.surveyId || !body.surveyRevisionId || !body.contentBase64 || !body.fileName) {
      return problem(
        res,
        400,
        'INVALID_DELIVERABLE',
        'deliverableId, surveyId, surveyRevisionId, fileName, and contentBase64 are required.'
      );
    }
    const rawBuf = Buffer.from(body.contentBase64, 'base64');
    if (rawBuf.byteLength === 0 || rawBuf.byteLength > 10 * 1024 * 1024) {
      return problem(res, 413, 'INVALID_DELIVERABLE_SIZE', 'Deliverable artifact size must be 1 B to 10 MB.');
    }
    const sha256 = crypto.createHash('sha256').update(rawBuf).digest('hex');
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const artifact: StoredDeliverableArtifact = {
      deliverableId: body.deliverableId,
      workspaceId: wsId,
      surveyId: body.surveyId,
      surveyRevisionId: body.surveyRevisionId,
      projectId: body.projectId ?? null,
      clientId: body.clientId ?? null,
      parcelId: body.parcelId ?? null,
      title: body.title || body.fileName,
      format: body.format || 'geojson',
      fileVersion: Number(body.fileVersion) || 1,
      status: body.status || 'generated',
      watermarked: Boolean(body.watermarked),
      fileName: body.fileName.replace(/[^a-zA-Z0-9._ -]/g, '_'),
      mimeType: body.mimeType || 'application/octet-stream',
      byteLength: rawBuf.byteLength,
      sha256,
      generatorVersion: body.generatorVersion || 'markstone-deliverables-v2.0',
      contentBase64: rawBuf.toString('base64'),
      generatedBy: req.authActor ?? 'workspace-session',
      createdAt: now,
    };

    if (isPostgresConfigured()) {
      try {
        await ensureWorkspaceExists({ id: wsId, slug: wsId, name: wsId });
        await upsertDeliverableDb({
          id: artifact.deliverableId,
          workspaceId: wsId,
          surveyId: artifact.surveyId,
          surveyRevisionId: artifact.surveyRevisionId,
          projectId: artifact.projectId,
          clientId: artifact.clientId,
          parcelId: artifact.parcelId,
          title: artifact.title,
          format: artifact.format,
          fileVersion: artifact.fileVersion,
          status: artifact.status,
          watermarked: artifact.watermarked,
          generatedBy: artifact.generatedBy,
          generatedAt: now,
          checksumSha256: sha256,
          byteLength: artifact.byteLength,
          generatorVersion: artifact.generatorVersion,
          blobRef: `/api/v1/deliverables/${encodeURIComponent(artifact.deliverableId)}/download`,
          fileName: artifact.fileName,
          mimeType: artifact.mimeType,
        });
        await saveDeliverableArtifactDb({
          deliverableId: artifact.deliverableId,
          workspaceId: wsId,
          fileName: artifact.fileName,
          mimeType: artifact.mimeType,
          byteLength: artifact.byteLength,
          sha256,
          contentBase64: artifact.contentBase64,
          createdAt: now,
        });
      } catch (err) {
        console.error('PostgreSQL error saving deliverable artifact:', err);
        return problem(
          res,
          503,
          'DELIVERABLE_PERSISTENCE_FAILED',
          'Deliverable artifact could not be persisted to PostgreSQL.'
        );
      }
    }
    deliverableArtifactStore.set(artifact.deliverableId, artifact);
    recordAudit({
      workspaceId: wsId,
      actor: artifact.generatedBy,
      action: 'deliverable.generated',
      resourceType: 'deliverable',
      resourceId: artifact.deliverableId,
      outcome: 'allowed',
      detail: `Generated downloadable ${artifact.format} artifact "${artifact.fileName}" (${artifact.byteLength} bytes, watermarked=${artifact.watermarked}).`,
    });
    return res.status(201).json({
      deliverableId: artifact.deliverableId,
      fileName: artifact.fileName,
      mimeType: artifact.mimeType,
      byteLength: artifact.byteLength,
      sha256: artifact.sha256,
      watermarked: artifact.watermarked,
      downloadUrl: `/api/v1/deliverables/${encodeURIComponent(artifact.deliverableId)}/download`,
    });
  });

  app.get(
    '/api/v1/deliverables/:deliverableId/download',
    requireScope('parcels:read'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const deliverableId = paramStr(req.params.deliverableId);
      let found = deliverableArtifactStore.get(deliverableId) ?? null;
      if (found && found.workspaceId !== wsId) found = null;
      if (!found && isPostgresConfigured()) {
        const dbRow = await getDeliverableArtifactDb(wsId, deliverableId).catch(() => null);
        if (dbRow) {
          found = {
            deliverableId: dbRow.deliverableId,
            workspaceId: dbRow.workspaceId,
            surveyId: '',
            surveyRevisionId: '',
            projectId: null,
            clientId: null,
            parcelId: null,
            title: dbRow.fileName,
            format: 'artifact',
            fileVersion: 1,
            status: 'generated',
            watermarked: false,
            fileName: dbRow.fileName,
            mimeType: dbRow.mimeType,
            byteLength: dbRow.byteLength,
            sha256: dbRow.sha256,
            generatorVersion: 'markstone-deliverables-v2.0',
            contentBase64: dbRow.contentBase64,
            generatedBy: 'system',
            createdAt: dbRow.createdAt,
          };
        }
      }
      if (!found) {
        return problem(
          res,
          404,
          'DELIVERABLE_ARTIFACT_NOT_FOUND',
          'Deliverable file artifact is unavailable for download.'
        );
      }
      const bytes = Buffer.from(found.contentBase64, 'base64');
      res.setHeader('Content-Type', found.mimeType);
      res.setHeader('Content-Length', String(bytes.byteLength));
      res.setHeader('X-Content-SHA256', found.sha256);
      res.setHeader('Content-Disposition', `attachment; filename="${found.fileName}"`);
      return res.send(bytes);
    }
  );

  // ==========================================================================
  // Section 5: Developer Workspace Applications & Usage Quotas
  // ==========================================================================
  interface StoredDeveloperApp {
    id: string;
    workspaceId: string;
    name: string;
    description: string;
    environment: 'sandbox' | 'production';
    scopes: string[];
    status: 'active' | 'disabled';
    createdBy: string;
    createdAt: string;
    updatedAt: string;
  }
  const developerAppStore = new Map<string, StoredDeveloperApp>([
    [
      'app-qgis-bridge',
      {
        id: 'app-qgis-bridge',
        workspaceId: 'ws-meridian',
        name: 'QGIS Cadastre Sync Connector',
        description: 'Automated boundary package and shapefile synchronization client.',
        environment: 'sandbox',
        scopes: ['parcels:read', 'shapefiles:manage', 'webhooks:dispatch'],
        status: 'active',
        createdBy: 'Grace Nambi',
        createdAt: '2026-12-01T08:00:00Z',
        updatedAt: '2026-12-20T09:30:00Z',
      },
    ],
  ]);

  app.get('/api/v1/developer/apps', requireScope('parcels:read'), async (req: AuthedApiRequest, res) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const items = Array.from(developerAppStore.values()).filter((a) => a.workspaceId === wsId);
    if (isPostgresConfigured()) {
      try {
        const dbRows = await listDeveloperAppsDb(wsId);
        const seen = new Set(items.map((x) => x.id));
        for (const r of dbRows) {
          if (!seen.has(r.id)) {
            items.push({
              id: r.id,
              workspaceId: r.workspaceId,
              name: r.name,
              description: r.description,
              environment: r.environment === 'production' ? 'production' : 'sandbox',
              scopes: Array.isArray(r.scopesJson) ? (r.scopesJson as string[]) : [],
              status: r.status === 'disabled' ? 'disabled' : 'active',
              createdBy: r.createdBy,
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
            });
          }
        }
      } catch {
        // Return in-memory list
      }
    }
    return res.json({ workspaceId: wsId, apps: items });
  });

  app.post('/api/v1/developer/apps', requireScope('tokens:manage'), async (req: AuthedApiRequest, res) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const body = (req.body ?? {}) as {
      name?: string;
      description?: string;
      environment?: string;
      scopes?: string[];
    };
    const cleanName = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!cleanName) {
      return problem(res, 400, 'MISSING_APP_NAME', 'Developer application name is required.');
    }
    const allowedScopes = new Set<string>(ALL_API_SCOPES);
    const scopes = Array.isArray(body.scopes)
      ? body.scopes.filter((s) => typeof s === 'string' && allowedScopes.has(s))
      : ['parcels:read'];
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const appRec: StoredDeveloperApp = {
      id: `app-${crypto.randomUUID().slice(0, 8)}`,
      workspaceId: wsId,
      name: cleanName,
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '',
      environment: body.environment === 'production' ? 'production' : 'sandbox',
      scopes: scopes.length > 0 ? scopes : ['parcels:read'],
      status: 'active',
      createdBy: req.authActor ?? 'workspace-developer',
      createdAt: now,
      updatedAt: now,
    };
    developerAppStore.set(appRec.id, appRec);
    if (isPostgresConfigured()) {
      await ensureWorkspaceExists({ id: wsId, slug: wsId, name: wsId }).catch(() => null);
      await upsertDeveloperAppDb({
        id: appRec.id,
        workspaceId: wsId,
        name: appRec.name,
        description: appRec.description,
        environment: appRec.environment,
        scopesJson: appRec.scopes,
        status: appRec.status,
        createdBy: appRec.createdBy,
        createdAt: appRec.createdAt,
        updatedAt: appRec.updatedAt,
      }).catch(() => null);
    }
    recordAudit({
      workspaceId: wsId,
      actor: appRec.createdBy,
      action: 'developer.app_create',
      resourceType: 'developer_app',
      resourceId: appRec.id,
      outcome: 'allowed',
      detail: `Created ${appRec.environment} developer application "${appRec.name}".`,
    });
    return res.status(201).json({ app: appRec });
  });

  app.delete(
    '/api/v1/developer/apps/:appId',
    requireScope('tokens:manage'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const appId = paramStr(req.params.appId);
      const removedLocal = developerAppStore.delete(appId);
      const removedDb = isPostgresConfigured()
        ? await deleteDeveloperAppDb(wsId, appId).catch(() => false)
        : false;
      if (!removedLocal && !removedDb) {
        return problem(res, 404, 'APP_NOT_FOUND', 'Developer application not found.');
      }
      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'workspace-developer',
        action: 'developer.app_delete',
        resourceType: 'developer_app',
        resourceId: appId,
        outcome: 'allowed',
        detail: `Deleted developer application ${appId}.`,
      });
      return res.status(204).send();
    }
  );

  app.get('/api/v1/developer/usage', requireScope('parcels:read'), (req: AuthedApiRequest, res) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const appsCount = Array.from(developerAppStore.values()).filter((a) => a.workspaceId === wsId).length;
    const tokensCount = Array.from(tokenStore.values()).filter((t) => t.workspaceId === wsId).length;
    const subsCount = Array.from(webhookSubs.values()).filter((s) => s.workspaceId === wsId).length;
    const deliveries = webhookLog.filter((w) => w.workspaceId === wsId);
    const failedDeliveries = deliveries.filter((d) => d.status === 'failed').length;
    const wsAuditCount = auditLog.filter((a) => a.workspaceId === wsId).length;
    return res.json({
      workspaceId: wsId,
      quotaWindow: 'monthly',
      monthlyRequestLimit: 50000,
      requestsRecorded: wsAuditCount,
      activeApps: appsCount,
      activeTokens: tokensCount,
      activeWebhooks: subsCount,
      webhookDeliveriesCount: deliveries.length,
      webhookFailedCount: failedDeliveries,
    });
  });

  // ==========================================================================
  // Section 6: Authoritative Versioned Commercial Catalogue & Price Settings
  // ==========================================================================
  const packageCatalogStore = new Map<
    CommercialPackageDefinition['code'],
    CommercialPackageDefinition
  >(
    AUTHORITATIVE_PACKAGES.map((p) => [
      p.code,
      {
        ...p,
        entitledModules: [...p.entitledModules],
        highlights: [...p.highlights],
      },
    ])
  );
  const priceVersionStore = new Map<string, PriceVersionRecord>(
    DEFAULT_PRICE_VERSIONS.map((v) => [v.id, { ...v }])
  );
  const processedBillingEventIds = new Set<string>();

  async function loadAllPriceVersions(): Promise<PriceVersionRecord[]> {
    const merged = new Map<string, PriceVersionRecord>(priceVersionStore);
    if (isPostgresConfigured()) {
      const dbRows = await listPriceVersionsDb().catch(() => []);
      for (const r of dbRows) {
        merged.set(r.id, {
          id: r.id,
          packageCode: r.packageCode as PriceVersionRecord['packageCode'],
          versionNumber: r.versionNumber,
          currency: r.currency as PriceVersionRecord['currency'],
          minorUnitExponent: r.minorUnitExponent,
          monthlyMinorUnits: r.monthlyMinorUnits,
          annualTotalMinorUnits: r.annualTotalMinorUnits,
          status: r.status as PriceVersionStatus,
          effectiveFromUtc: r.effectiveFromUtc,
          effectiveToUtc: r.effectiveToUtc ?? null,
          taxDisplayMode: r.taxDisplayMode === 'inclusive' ? 'inclusive' : 'exclusive',
          approvedBy: r.approvedBy ?? null,
          approvedAtUtc: r.approvedAtUtc ?? null,
          notes: r.notes ?? '',
          createdAtUtc: r.createdAt,
        });
      }
    }
    return Array.from(merged.values());
  }

  app.get('/api/v1/catalogue', async (_req, res) => {
    const versions = await loadAllPriceVersions();
    const published = versions.filter((v) => v.status === 'active' || v.status === 'scheduled');
    return res.json({
      catalogueVersion: '2026.12-authoritative',
      packages: Array.from(packageCatalogStore.values()),
      priceVersions: published,
    });
  });

  app.get(
    '/api/v1/operator/packages',
    requireScope('audit:read'),
    (_req, res) => {
      return res.json({ packages: Array.from(packageCatalogStore.values()) });
    }
  );

  app.put(
    '/api/v1/operator/packages/:code',
    requireScope('tokens:manage'),
    (req: AuthedApiRequest, res) => {
      const code = paramStr(req.params.code) as CommercialPackageDefinition['code'];
      const currentList = Array.from(packageCatalogStore.values());
      const body = (req.body ?? {}) as Partial<CommercialPackageDefinition>;
      const result = updateCommercialPackage(currentList, code, body);
      if (!result.ok) {
        return problem(res, 422, 'INVALID_PACKAGE_UPDATE', result.error);
      }
      for (const pkg of result.packages) {
        packageCatalogStore.set(pkg.code, pkg);
      }
      recordAudit({
        workspaceId: 'ws-meridian',
        actor: req.authActor ?? 'platform_superadmin',
        actorRole: 'platform_superadmin',
        action: 'catalogue.package_updated',
        resourceType: 'package',
        resourceId: result.updated.code,
        outcome: 'allowed',
        detail: `Updated package "${result.updated.name}" (seats=${result.updated.seatLimit}, active=${result.updated.active}).`,
      });
      return res.json({ package: result.updated, packages: result.packages });
    }
  );

  app.get(
    '/api/v1/operator/price-versions',
    requireScope('audit:read'),
    async (_req, res) => {
      const versions = await loadAllPriceVersions();
      return res.json({
        packages: Array.from(packageCatalogStore.values()),
        priceVersions: versions,
      });
    }
  );

  app.post(
    '/api/v1/operator/price-versions',
    requireScope('tokens:manage'),
    async (req: AuthedApiRequest, res) => {
      const body = (req.body ?? {}) as {
        packageCode?: PriceVersionRecord['packageCode'];
        currency?: PriceVersionRecord['currency'];
        monthlyMinorUnits?: number;
        annualTotalMinorUnits?: number;
        effectiveFromUtc?: string;
        effectiveToUtc?: string | null;
        taxDisplayMode?: 'exclusive' | 'inclusive';
        notes?: string;
      };
      const existing = await loadAllPriceVersions();
      const created = createDraftPriceVersion({
        versions: existing,
        packageCode: body.packageCode ?? 'solo',
        currency: body.currency ?? 'USD',
        monthlyMinorUnits: Number(body.monthlyMinorUnits ?? 0),
        annualTotalMinorUnits: Number(body.annualTotalMinorUnits ?? 0),
        effectiveFromUtc:
          body.effectiveFromUtc ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        effectiveToUtc: body.effectiveToUtc ?? null,
        taxDisplayMode: body.taxDisplayMode ?? 'exclusive',
        notes: body.notes ?? '',
      });
      if (!created.ok) {
        return problem(res, 422, 'INVALID_PRICE_VERSION', created.error);
      }
      const draft = created.version;
      priceVersionStore.set(draft.id, draft);
      if (isPostgresConfigured()) {
        await upsertPriceVersionDb({
          id: draft.id,
          packageCode: draft.packageCode,
          versionNumber: draft.versionNumber,
          currency: draft.currency,
          minorUnitExponent: draft.minorUnitExponent,
          monthlyMinorUnits: draft.monthlyMinorUnits,
          annualTotalMinorUnits: draft.annualTotalMinorUnits,
          status: draft.status,
          effectiveFromUtc: draft.effectiveFromUtc,
          effectiveToUtc: draft.effectiveToUtc,
          taxDisplayMode: draft.taxDisplayMode,
          approvedBy: draft.approvedBy,
          approvedAtUtc: draft.approvedAtUtc,
          notes: draft.notes,
          createdAt: draft.createdAtUtc,
        }).catch(() => null);
      }
      recordAudit({
        workspaceId: 'ws-meridian',
        actor: req.authActor ?? 'platform_superadmin',
        actorRole: 'platform_superadmin',
        action: 'catalogue.price_version_created',
        resourceType: 'price_version',
        resourceId: draft.id,
        outcome: 'allowed',
        detail: `Created draft price version ${draft.id} (${draft.packageCode} ${draft.currency}).`,
      });
      return res.status(201).json({ priceVersion: draft });
    }
  );

  app.post(
    '/api/v1/operator/price-versions/:versionId/transition',
    requireScope('tokens:manage'),
    async (req: AuthedApiRequest, res) => {
      const versionId = paramStr(req.params.versionId);
      const targetStatus = (req.body as { targetStatus?: PriceVersionStatus })?.targetStatus;
      if (!targetStatus) {
        return problem(res, 400, 'MISSING_TARGET_STATUS', 'targetStatus is required.');
      }
      const all = await loadAllPriceVersions();
      const result = transitionPriceVersion({
        versions: all,
        versionId,
        nextStatus: targetStatus,
        actorName: req.authActor ?? 'platform_superadmin',
      });
      if (!result.ok) {
        return problem(res, 409, 'INVALID_PRICE_TRANSITION', result.error);
      }
      for (const v of result.versions) {
        priceVersionStore.set(v.id, v);
      }
      const updated = result.updated;
      if (isPostgresConfigured()) {
        for (const v of result.versions) {
          if (v.packageCode === updated.packageCode && v.currency === updated.currency) {
            await upsertPriceVersionDb({
              id: v.id,
              packageCode: v.packageCode,
              versionNumber: v.versionNumber,
              currency: v.currency,
              minorUnitExponent: v.minorUnitExponent,
              monthlyMinorUnits: v.monthlyMinorUnits,
              annualTotalMinorUnits: v.annualTotalMinorUnits,
              status: v.status,
              effectiveFromUtc: v.effectiveFromUtc,
              effectiveToUtc: v.effectiveToUtc,
              taxDisplayMode: v.taxDisplayMode,
              approvedBy: v.approvedBy,
              approvedAtUtc: v.approvedAtUtc,
              notes: v.notes,
              createdAt: v.createdAtUtc,
            }).catch(() => null);
          }
        }
      }
      recordAudit({
        workspaceId: 'ws-meridian',
        actor: req.authActor ?? 'platform_superadmin',
        actorRole: 'platform_superadmin',
        action: `catalogue.price_version_${targetStatus}`,
        resourceType: 'price_version',
        resourceId: updated.id,
        outcome: 'allowed',
        detail: `Transitioned price version ${updated.id} to ${targetStatus}.`,
      });
      return res.json({ priceVersion: updated });
    }
  );

  // Idempotent Sandbox Subscription Billing Webhook (isolated from Client Surveying Invoices)
  app.post(
    '/api/v1/billing/webhook',
    requireScope('webhooks:dispatch'),
    async (req: AuthedApiRequest, res) => {
      const body = (req.body ?? {}) as {
        eventId?: string;
        workspaceId?: string;
        provider?: string;
        eventType?: string;
        payload?: Record<string, unknown>;
      };
      const eventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
      const wsId = resolveWorkspaceId(req, body.workspaceId ?? 'ws-meridian');
      const eventType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
      if (!eventId || !eventType) {
        return problem(res, 400, 'INVALID_BILLING_EVENT', 'eventId and eventType are required.');
      }

      const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      let duplicate = processedBillingEventIds.has(eventId);
      if (!duplicate && isPostgresConfigured()) {
        await ensureWorkspaceExists({ id: wsId, slug: wsId, name: wsId }).catch(() => null);
        const dbRes = await recordSubscriptionEventIdempotentDb({
          id: `subevt-${crypto.randomUUID().slice(0, 8)}`,
          eventId,
          workspaceId: wsId,
          provider: body.provider || 'sandbox',
          eventType,
          payloadJson: body.payload ?? {},
          processedAt: now,
        });
        duplicate = dbRes.duplicate;
      }
      processedBillingEventIds.add(eventId);

      if (!duplicate) {
        recordAudit({
          workspaceId: wsId,
          actor: `billing:${body.provider || 'sandbox'}`,
          actorRole: 'platform_superadmin',
          action: 'subscription.webhook_processed',
          resourceType: 'subscription_event',
          resourceId: eventId,
          outcome: 'allowed',
          detail: `Processed idempotent subscription billing event "${eventType}" (${eventId}).`,
        });
      }

      return res.status(200).json({
        eventId,
        workspaceId: wsId,
        eventType,
        duplicate,
        applied: !duplicate,
        processedAtUtc: now,
      });
    }
  );

  // ==========================================================================
  // R12: Shared Mobile & Web Work-Exchange API (/api/v2/*)
  // ==========================================================================
  const v2OpIdempotency = new Map<string, { status: string; entityId: string; revisionId?: string }>();

  app.get('/api/v2/assignments', requireScope('parcels:read'), async (req: AuthedApiRequest, res) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const assigneeMemberId =
      typeof req.query.assigneeMemberId === 'string' && req.query.assigneeMemberId.trim()
        ? req.query.assigneeMemberId.trim()
        : undefined;

    let allSurveys: StoredSurveyRecord[] = Array.from(surveyStore.values()).filter(
      (s) => s.workspaceId === wsId
    );
    if (isPostgresConfigured()) {
      const dbRows = await listSurveysDb(wsId).catch(() => []);
      const seen = new Set(allSurveys.map((s) => s.id));
      for (const r of dbRows) {
        if (!seen.has(r.id)) allSurveys.push(mapDbRowToStoredSurvey(r));
      }
    }
    const filtered = assigneeMemberId
      ? allSurveys.filter((s) => s.assigneeMemberId === assigneeMemberId)
      : allSurveys;

    return res.json({
      schemaVersion: 'markstone-assignment-v2',
      workspaceId: wsId,
      items: filtered.map((s) => ({
        assignmentId: s.assignmentId ?? `asgn-${s.id}`,
        surveyId: s.id,
        projectId: s.projectId,
        clientId: s.clientId,
        parcelId: s.parcelId,
        title: s.title,
        type: s.type,
        status: s.status,
        assigneeMemberId: s.assigneeMemberId,
        assigneeName: s.assigneeName,
        currentRevisionId: s.currentRevisionId,
        updatedAtUtc: s.updatedAt,
      })),
    });
  });

  app.get(
    '/api/v2/assignments/:assignmentId/pack',
    requireScope('parcels:read'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const assignmentId = paramStr(req.params.assignmentId);
      let allSurveys: StoredSurveyRecord[] = Array.from(surveyStore.values()).filter(
        (s) => s.workspaceId === wsId
      );
      if (isPostgresConfigured()) {
        const dbRows = await listSurveysDb(wsId).catch(() => []);
        const seen = new Set(allSurveys.map((s) => s.id));
        for (const r of dbRows) {
          if (!seen.has(r.id)) allSurveys.push(mapDbRowToStoredSurvey(r));
        }
      }
      const match = allSurveys.find(
        (s) => s.assignmentId === assignmentId || `asgn-${s.id}` === assignmentId || s.id === assignmentId
      );
      if (!match) {
        return problem(res, 404, 'ASSIGNMENT_NOT_FOUND', 'Assignment pack not found in workspace.');
      }
      const parcelEntry = match.parcelId ? parcelStore.get(match.parcelId) : null;
      return res.json({
        schemaVersion: 'markstone-assignment-v2',
        packId: `pack-${match.id}-${match.currentRevisionId}`,
        generatedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        workspaceId: wsId,
        assignment: {
          assignmentId: match.assignmentId ?? `asgn-${match.id}`,
          assigneeMemberId: match.assigneeMemberId,
          assigneeName: match.assigneeName,
          status: match.status,
        },
        survey: match,
        parcel: parcelEntry ? parcelEntry.record : null,
      });
    }
  );

  app.post(
    '/api/v2/sync/operations',
    requireScope('workspace:sync'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const body = (req.body ?? {}) as {
        deviceId?: string;
        platform?: 'android' | 'ios' | 'web';
        operations?: Array<{
          operationId: string;
          idempotencyKey: string;
          entityType: 'survey' | 'observation' | 'evidence';
          entityId: string;
          baseRevisionId?: string;
          payload: Record<string, unknown>;
        }>;
      };
      const ops = Array.isArray(body.operations) ? body.operations : [];
      const results: Array<{
        operationId: string;
        entityId: string;
        status: 'applied' | 'duplicate' | 'conflict' | 'rejected';
        reason?: string;
        revisionId?: string;
      }> = [];

      for (const op of ops) {
        const key = `${wsId}:${op.idempotencyKey || op.operationId}`;
        const prev = v2OpIdempotency.get(key);
        if (prev) {
          results.push({
            operationId: op.operationId,
            entityId: op.entityId,
            status: 'duplicate',
            revisionId: prev.revisionId,
          });
          continue;
        }
        if (op.entityType === 'survey') {
          const existing = await findSurveyScoped(wsId, op.entityId).catch(() => null);
          if (existing && op.baseRevisionId) {
            const baseRev = existing.revisions.find((r) => r.revisionId === op.baseRevisionId);
            if (baseRev?.frozen) {
              results.push({
                operationId: op.operationId,
                entityId: op.entityId,
                status: 'conflict',
                reason: `Base revision ${op.baseRevisionId} is frozen; sync against successor revision.`,
                revisionId: existing.currentRevisionId,
              });
              continue;
            }
          }
          const nextRevId = String(op.payload.currentRevisionId ?? existing?.currentRevisionId ?? `${op.entityId}-r1`);
          const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
          const updated: StoredSurveyRecord = {
            ...(existing ?? {
              id: op.entityId,
              workspaceId: wsId,
              experience: await resolveAuthoritativeWorkspaceExperience(wsId),
              projectId: (op.payload.projectId as string | null) ?? null,
              clientId: (op.payload.clientId as string | null) ?? null,
              parcelId: (op.payload.parcelId as string | null) ?? null,
              title: String(op.payload.title ?? 'Mobile Field Survey'),
              type: String(op.payload.type ?? 'boundary'),
              status: String(op.payload.status ?? 'in_progress'),
              assigneeMemberId: (op.payload.assigneeMemberId as string | null) ?? null,
              assignmentId: (op.payload.assignmentId as string | null) ?? null,
              assigneeName: String(op.payload.assigneeName ?? req.authActor ?? 'Fieldworker'),
              assigneeEmail: '',
              crs: String(op.payload.crs ?? 'EPSG:4326'),
              method: String(op.payload.method ?? 'gps'),
              currentRevisionId: nextRevId,
              revisions: [{ revisionId: nextRevId, versionNumber: 1, frozen: false, status: 'in_progress' }],
              notes: String(op.payload.notes ?? ''),
              updatedAt: now,
            }),
            status: String(op.payload.status ?? existing?.status ?? 'in_progress'),
            notes: typeof op.payload.notes === 'string' ? op.payload.notes : (existing?.notes ?? ''),
            currentRevisionId: nextRevId,
            revisions: Array.isArray(op.payload.revisions)
              ? (op.payload.revisions as StoredSurveyRecord['revisions'])
              : (existing?.revisions ?? [{ revisionId: nextRevId, versionNumber: 1, frozen: false, status: 'in_progress' }]),
            updatedAt: now,
          };
          if (isPostgresConfigured()) {
            await ensureWorkspaceExists({ id: wsId, slug: wsId, name: wsId }).catch(() => null);
            await upsertSurveyDb({
              ...updated,
              revisionsJson: updated.revisions,
              syncState: 'synced',
              createdAt: now,
            });
          }
          surveyStore.set(updated.id, updated);
          v2OpIdempotency.set(key, { status: 'applied', entityId: updated.id, revisionId: nextRevId });
          results.push({
            operationId: op.operationId,
            entityId: op.entityId,
            status: 'applied',
            revisionId: nextRevId,
          });
        } else {
          v2OpIdempotency.set(key, { status: 'applied', entityId: op.entityId });
          results.push({ operationId: op.operationId, entityId: op.entityId, status: 'applied' });
        }
      }

      return res.json({
        workspaceId: wsId,
        deviceId: body.deviceId ?? 'unknown-device',
        platform: body.platform ?? 'web',
        operationResults: results,
        serverTimeUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      });
    }
  );

  app.post('/api/v2/evidence', requireScope('parcels:write'), handleUploadEvidence);
  app.get('/api/v2/evidence/:blobId', requireScope('parcels:read'), handleDownloadEvidence);

  app.get('/api/v2/sync/changes', requireScope('workspace:sync'), async (req: AuthedApiRequest, res) => {
    const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
    const since = typeof req.query.since === 'string' ? req.query.since : '';
    let allSurveys: StoredSurveyRecord[] = Array.from(surveyStore.values()).filter(
      (s) => s.workspaceId === wsId
    );
    if (isPostgresConfigured()) {
      const dbRows = await listSurveysDb(wsId).catch(() => []);
      const seen = new Set(allSurveys.map((s) => s.id));
      for (const r of dbRows) {
        if (!seen.has(r.id)) allSurveys.push(mapDbRowToStoredSurvey(r));
      }
    }
    const changes = since ? allSurveys.filter((s) => s.updatedAt > since) : allSurveys;
    return res.json({
      workspaceId: wsId,
      cursor: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      surveys: changes,
    });
  });

  app.post(
    '/api/v2/surveys/:surveyId/review',
    requireScope('parcels:write'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const surveyId = paramStr(req.params.surveyId);
      const body = (req.body ?? {}) as {
        decision?: 'approved' | 'changes_requested';
        comment?: string;
        reviewerName?: string;
      };
      if (body.decision !== 'approved' && body.decision !== 'changes_requested') {
        return problem(res, 400, 'INVALID_REVIEW_DECISION', 'decision must be approved or changes_requested.');
      }
      const existing = await findSurveyScoped(wsId, surveyId).catch(() => null);
      if (!existing) {
        return problem(res, 404, 'SURVEY_NOT_FOUND', 'Survey not found in workspace.');
      }
      const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const frozenRevs = existing.revisions.map((r) =>
        r.revisionId === existing.currentRevisionId
          ? { ...r, frozen: true, status: body.decision, reviewComment: body.comment ?? '' }
          : r
      );
      let nextCurrentRevId = existing.currentRevisionId;
      if (body.decision === 'changes_requested') {
        const nextNum = existing.revisions.length + 1;
        nextCurrentRevId = `${existing.id}-r${nextNum}`;
        frozenRevs.push({
          revisionId: nextCurrentRevId,
          versionNumber: nextNum,
          parentRevisionId: existing.currentRevisionId,
          frozen: false,
          status: 'draft',
          createdAtUtc: now,
        });
      }
      const updated: StoredSurveyRecord = {
        ...existing,
        status: body.decision,
        currentRevisionId: nextCurrentRevId,
        revisions: frozenRevs,
        updatedAt: now,
      };
      if (isPostgresConfigured()) {
        await upsertSurveyDb({
          ...updated,
          revisionsJson: updated.revisions,
          syncState: 'synced',
          createdAt: existing.updatedAt,
        });
      }
      surveyStore.set(updated.id, updated);
      recordAudit({
        workspaceId: wsId,
        actor: body.reviewerName || req.authActor || 'qa_reviewer',
        actorRole: 'qa_reviewer',
        action: `survey.review_${body.decision}`,
        resourceType: 'survey',
        resourceId: surveyId,
        outcome: 'allowed',
        detail: `Recorded ${body.decision} on ${surveyId}; active revision is now ${nextCurrentRevId}.`,
      });
      return res.json({ survey: updated, activeRevisionId: nextCurrentRevId });
    }
  );

  app.post(
    '/api/v2/deliverables/:deliverableId/publish',
    requireScope('parcels:write'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const deliverableId = paramStr(req.params.deliverableId);
      const artifact = deliverableArtifactStore.get(deliverableId);
      if (!artifact || artifact.workspaceId !== wsId) {
        return problem(res, 404, 'DELIVERABLE_NOT_FOUND', 'Deliverable artifact not found.');
      }
      if (artifact.watermarked) {
        return problem(
          res,
          422,
          'UNAPPROVED_DELIVERABLE',
          'Unapproved watermarked draft deliverables cannot be published to the Client Portal.'
        );
      }
      artifact.status = 'shared';
      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'workspace-admin',
        action: 'deliverable.published_portal',
        resourceType: 'deliverable',
        resourceId: deliverableId,
        outcome: 'allowed',
        detail: `Published approved deliverable ${deliverableId} to Client Portal.`,
      });
      return res.json({
        deliverableId,
        status: 'shared',
        revisionId: artifact.surveyRevisionId,
        publishedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      });
    }
  );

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
      const headerMetaRaw = req.header('x-markstone-vertex-meta');
      let candidateMeta: PersistedVertexLockMeta[] | undefined;
      if (headerMetaRaw) {
        try {
          const parsed = JSON.parse(headerMetaRaw);
          if (Array.isArray(parsed)) candidateMeta = parsed as PersistedVertexLockMeta[];
        } catch {
          // ignore invalid optional header
        }
      }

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
        // V3.0 G11: Server-side enforcement of locked boundary points
        const existingMeta = extractPersistedVertexMeta(existing.record);
        if (existingMeta.some((m) => m.locked)) {
          const lockCheck = assertVertexLocksPreserved({
            existingMeta,
            candidateParts: normalizeGeometryToParts(body.geometry),
            candidateMeta,
          });
          if (!lockCheck.ok) {
            return problem(res, 409, 'VERTEX_LOCK_VIOLATION', lockCheck.error);
          }
        }
      }

      const publishedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const mergedMetadata =
        candidateMeta !== undefined
          ? { ...(existing?.record.metadata ?? {}), vertexMeta: candidateMeta }
          : existing?.record.metadata;
      const nextRecord: LocalParcelRecord = existing
        ? {
            ...existing.record,
            workspaceId: existing.workspaceId,
            revision: body,
            history: [...existing.record.history, body],
            metadata: mergedMetadata,
          }
        : {
            id: body.parcelId,
            workspaceId,
            origin: 'local-draft',
            sourceLabel: 'Markstone API v1',
            revision: body,
            history: [body],
            metadata: mergedMetadata,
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

  app.get(
    '/api/v1/parcels/:parcelId/geojson',
    requireScope('parcels:read'),
    (req, res) => {
      const entry = parcelStore.get(paramStr(req.params.parcelId));
      if (!entry) {
        return problem(res, 404, 'PARCEL_NOT_FOUND', 'Parcel not found in API publication store.');
      }
      try {
        const body = exportRevisionToGeoJson(entry.record.revision);
        const fileName = `${entry.record.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'parcel'}.geojson`;
        res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        return res.send(body);
      } catch {
        return problem(res, 500, 'GEOJSON_EXPORT_FAILED', 'Failed to render GeoJSON for parcel.');
      }
    }
  );

  app.get('/api/v1/parcels/:parcelId/kml', requireScope('parcels:read'), (req, res) => {
    const entry = parcelStore.get(paramStr(req.params.parcelId));
    if (!entry) {
      return problem(res, 404, 'PARCEL_NOT_FOUND', 'Parcel not found in API publication store.');
    }
    try {
      const body = exportRevisionToKml(entry.record.revision);
      const fileName = `${entry.record.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'parcel'}.kml`;
      res.setHeader('Content-Type', 'application/vnd.google-earth.kml+xml; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(body);
    } catch {
      return problem(res, 500, 'KML_EXPORT_FAILED', 'Failed to render KML for parcel.');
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

  // Controlled Webhook Delivery Retry (redacted secrets & audit logged)
  app.post(
    '/api/v1/webhooks/deliveries/:deliveryId/retry',
    requireScope('webhooks:dispatch'),
    async (req: AuthedApiRequest, res) => {
      const wsId = resolveWorkspaceId(req, req.authWorkspaceId ?? 'ws-meridian');
      const deliveryId = paramStr(req.params.deliveryId);
      const original = webhookLog.find((w) => w.id === deliveryId && w.workspaceId === wsId);
      if (!original) {
        return problem(res, 404, 'DELIVERY_NOT_FOUND', 'Webhook delivery record not found.');
      }
      const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const retried: WebhookDeliveryEvent = {
        ...original,
        id: crypto.randomUUID(),
        status: 'staged',
        httpStatus: 200,
        deliveredAt: now,
        detail: `Controlled retry staged for ${original.endpointHost} (original delivery ${original.id}, auth headers redacted).`,
      };
      webhookLog.unshift(retried);
      recordAudit({
        workspaceId: wsId,
        actor: req.authActor ?? 'workspace-developer',
        action: 'webhook.delivery_retry',
        resourceType: 'webhook_delivery',
        resourceId: retried.id,
        outcome: 'allowed',
        detail: retried.detail,
      });
      return res.status(200).json({ delivery: retried });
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
      app.use(
        '/assets',
        express.static(path.join(distDir, 'assets'), {
          maxAge: '1y',
          immutable: true,
          fallthrough: true,
        }),
      );
      app.use(
        express.static(distDir, {
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            }
          },
        }),
      );
      app.get('/{*splat}', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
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
