import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Box,
  Code2,
  Copy,
  KeyRound,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
  Webhook,
} from 'lucide-react';
import { fetchWithSession } from '../engine/apiSession';
import type { DeveloperSection } from '../engine/navigationRouter';
import type {
  AreaUnit,
  LocalParcelRecord,
  ParcelRevision,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import { ApiGisHubWorkspace } from './ApiGisHubWorkspace';
import { Badge, Button, EmptyState, NoticeBanner, PageHeader, StatusIndicator } from './ui/DesignSystem';

interface DeveloperAppRecord {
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

interface DeveloperUsageSummary {
  workspaceId: string;
  quotaWindow: string;
  monthlyRequestLimit: number;
  requestsRecorded: number;
  activeApps: number;
  activeTokens: number;
  activeWebhooks: number;
  webhookDeliveriesCount: number;
  webhookFailedCount: number;
}

interface WebhookDeliveryRow {
  id: string;
  workspaceId: string;
  eventType: string;
  endpointHost: string;
  status: 'delivered' | 'staged' | 'failed';
  httpStatus: number | null;
  signatureSha256: string;
  deliveredAt: string;
  detail: string;
}

interface DeveloperWorkspaceProps {
  workspace: WorkspaceTenant;
  role: WorkspaceRole;
  activeSection: DeveloperSection;
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  areaUnit: AreaUnit;
  canManageApiKeys: boolean;
  onSelectSection: (section: DeveloperSection) => void;
  onReturnToWorkspace: () => void;
  onImportRevisions: (revisions: ParcelRevision[], sourceLabel: string) => void;
  onApiActivity: () => void;
  onShapefileExported: () => void;
  onAudit: (action: string, targetType: string, targetId: string, summary: string) => void;
}

const DEV_NAV: Array<{
  id: DeveloperSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: Code2 },
  { id: 'applications', label: 'Applications', icon: Box },
  { id: 'api-reference', label: 'API Reference', icon: BookOpen },
  { id: 'api-keys', label: 'API Keys & Tokens', icon: KeyRound },
  { id: 'sandbox', label: 'Sandbox', icon: Terminal },
  { id: 'webhooks', label: 'Webhooks', icon: Webhook },
  { id: 'deliveries', label: 'Deliveries & Logs', icon: RefreshCw },
  { id: 'gis-packages', label: 'GIS & Boundary Packages', icon: Layers },
  { id: 'usage', label: 'Usage & Quotas', icon: Activity },
];

const AVAILABLE_SCOPES = [
  'parcels:read',
  'parcels:write',
  'shapefiles:manage',
  'subdivisions:plan',
  'webhooks:dispatch',
  'workspace:sync',
  'audit:read',
];

export const DeveloperWorkspace: React.FC<DeveloperWorkspaceProps> = ({
  workspace,
  role,
  activeSection,
  parcels,
  selectedParcelId,
  areaUnit,
  canManageApiKeys,
  onSelectSection,
  onReturnToWorkspace,
  onImportRevisions,
  onApiActivity,
  onShapefileExported,
  onAudit,
}) => {
  const wsId = workspace.id;
  const [apps, setApps] = useState<DeveloperAppRecord[]>([]);
  const [usage, setUsage] = useState<DeveloperUsageSummary | null>(null);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryRow[]>([]);
  const [openApiJson, setOpenApiJson] = useState<string>('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New Developer App form
  const [appName, setAppName] = useState('');
  const [appDesc, setAppDesc] = useState('');
  const [appEnv, setAppEnv] = useState<'sandbox' | 'production'>('sandbox');
  const [appScopes, setAppScopes] = useState<string[]>(['parcels:read', 'webhooks:dispatch']);

  // Sandbox runner state
  const [sandboxMethod, setSandboxMethod] = useState<'GET' | 'POST'>('GET');
  const [sandboxPath, setSandboxPath] = useState('/api/v1/health');
  const [sandboxBody, setSandboxBody] = useState('{\n  "title": "Sandbox Survey",\n  "method": "gps",\n  "crs": "EPSG:4326"\n}');
  const [sandboxStatus, setSandboxStatus] = useState<number | null>(null);
  const [sandboxOutput, setSandboxOutput] = useState<string>('');
  const [sandboxBusy, setSandboxBusy] = useState(false);

  const loadDeveloperData = useCallback(async () => {
    try {
      const [appsRes, usageRes, delivRes] = await Promise.all([
        fetchWithSession(`/api/v1/developer/apps?workspaceId=${encodeURIComponent(wsId)}`, {
          headers: { 'x-workspace-id': wsId },
        }),
        fetchWithSession(`/api/v1/developer/usage?workspaceId=${encodeURIComponent(wsId)}`, {
          headers: { 'x-workspace-id': wsId },
        }),
        fetchWithSession(`/api/v1/webhooks/deliveries?workspaceId=${encodeURIComponent(wsId)}`, {
          headers: { 'x-workspace-id': wsId },
        }),
      ]);
      if (appsRes.ok) {
        const data = (await appsRes.json()) as { apps?: DeveloperAppRecord[] };
        setApps(data.apps ?? []);
      }
      if (usageRes.ok) {
        setUsage((await usageRes.json()) as DeveloperUsageSummary);
      }
      if (delivRes.ok) {
        const d = (await delivRes.json()) as { deliveries?: WebhookDeliveryRow[] };
        setDeliveries(d.deliveries ?? []);
      }
    } catch {
      // Offline mode graceful fallback
    }
  }, [wsId]);

  useEffect(() => {
    void loadDeveloperData();
  }, [loadDeveloperData]);

  useEffect(() => {
    if (activeSection === 'api-reference' && !openApiJson) {
      fetch('/api/v1/openapi.json')
        .then((r) => (r.ok ? r.json() : null))
        .then((spec) => {
          if (spec) setOpenApiJson(JSON.stringify(spec, null, 2));
        })
        .catch(() => {});
    }
  }, [activeSection, openApiJson]);

  const handleCreateApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appName.trim()) return;
    setErrorMsg(null);
    const res = await fetchWithSession('/api/v1/developer/apps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-workspace-id': wsId },
      body: JSON.stringify({
        name: appName.trim(),
        description: appDesc.trim(),
        environment: appEnv,
        scopes: appScopes,
      }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      setErrorMsg(err.message ?? 'Could not create developer application.');
      return;
    }
    setAppName('');
    setAppDesc('');
    setNotice(`Registered developer application "${appName.trim()}".`);
    onAudit('developer.app_created', 'developer_app', wsId, `Registered developer app "${appName.trim()}".`);
    onApiActivity();
    await loadDeveloperData();
  };

  const handleDeleteApp = async (appId: string) => {
    const res = await fetchWithSession(`/api/v1/developer/apps/${encodeURIComponent(appId)}`, {
      method: 'DELETE',
      headers: { 'x-workspace-id': wsId },
    });
    if (res.ok) {
      setNotice(`Removed developer application ${appId}.`);
      await loadDeveloperData();
    }
  };

  const handleRetryDelivery = async (deliveryId: string) => {
    const res = await fetchWithSession(
      `/api/v1/webhooks/deliveries/${encodeURIComponent(deliveryId)}/retry`,
      {
        method: 'POST',
        headers: { 'x-workspace-id': wsId },
      }
    );
    if (res.ok) {
      setNotice(`Staged controlled retry for delivery ${deliveryId} (secrets redacted).`);
      await loadDeveloperData();
    } else {
      setErrorMsg('Unable to retry delivery record.');
    }
  };

  const handleRunSandbox = async () => {
    setSandboxBusy(true);
    setErrorMsg(null);
    try {
      const cleanPath = sandboxPath.startsWith('/api/') ? sandboxPath : `/api/v1/${sandboxPath.replace(/^\/+/, '')}`;
      const init: RequestInit = {
        method: sandboxMethod,
        headers: { 'x-workspace-id': wsId, 'Content-Type': 'application/json' },
      };
      if (sandboxMethod === 'POST') {
        init.body = sandboxBody;
      }
      const res = await fetchWithSession(cleanPath, init);
      setSandboxStatus(res.status);
      const text = await res.text();
      try {
        setSandboxOutput(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setSandboxOutput(text);
      }
      onApiActivity();
    } catch (err) {
      setSandboxStatus(null);
      setSandboxOutput(err instanceof Error ? err.message : 'Sandbox request failed.');
    } finally {
      setSandboxBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-ms-canvas text-ms-ink flex flex-col">
      {/* Dedicated Developer Workspace Top Header */}
      <header className="h-12 bg-ms-rail-bg text-ms-rail-text px-4 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            size="sm"
            variant="ghost"
            className="text-ms-rail-text hover:bg-ms-rail-hover"
            onClick={onReturnToWorkspace}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to workspace
          </Button>
          <span className="text-ms-rail-muted">|</span>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold truncate">
              Markstone Developer Workspace — {workspace.name}
            </div>
            <div className="text-[10.5px] text-ms-rail-muted font-mono truncate">
              Workspace {workspace.id} · Experience: {workspace.experience} · Role: {role}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge tone="neutral">Sandbox &amp; REST API v1/v2</Badge>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[225px_minmax(0,1fr)] min-h-0">
        {/* Developer Workspace Dedicated Left Rail */}
        <aside className="bg-ms-surface border-r border-ms-border p-2.5 space-y-1">
          <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-ms-muted">
            Developer Console
          </div>
          {DEV_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center gap-2 px-2.5 py-2 text-[12.5px] text-left transition-colors ${
                  active
                    ? 'bg-ms-brand-subtle text-ms-brand font-semibold'
                    : 'text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </aside>

        {/* Developer Main Content */}
        <main className="p-4 lg:p-6 space-y-4 overflow-y-auto">
          {notice && (
            <NoticeBanner tone="success" onDismiss={() => setNotice(null)}>
              {notice}
            </NoticeBanner>
          )}
          {errorMsg && (
            <NoticeBanner tone="error" onDismiss={() => setErrorMsg(null)}>
              {errorMsg}
            </NoticeBanner>
          )}

          {activeSection === 'overview' && (
            <div className="space-y-4">
              <PageHeader
                title="Developer Overview"
                description="Build automated surveying integrations, boundary package pipelines, and offline mobile sync bridges isolated to this workspace."
                actions={
                  <Button size="sm" variant="primary" onClick={() => onSelectSection('sandbox')}>
                    <Play className="w-3.5 h-3.5" />
                    Open Sandbox
                  </Button>
                }
              />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="bg-ms-surface border border-ms-border p-3.5">
                  <div className="text-ms-muted">Registered Apps</div>
                  <div className="text-lg font-mono font-bold text-ms-ink mt-0.5">
                    {usage?.activeApps ?? apps.length}
                  </div>
                </div>
                <div className="bg-ms-surface border border-ms-border p-3.5">
                  <div className="text-ms-muted">Active API Keys</div>
                  <div className="text-lg font-mono font-bold text-ms-ink mt-0.5">
                    {usage?.activeTokens ?? 0}
                  </div>
                </div>
                <div className="bg-ms-surface border border-ms-border p-3.5">
                  <div className="text-ms-muted">Webhook Subscriptions</div>
                  <div className="text-lg font-mono font-bold text-ms-ink mt-0.5">
                    {usage?.activeWebhooks ?? 0}
                  </div>
                </div>
                <div className="bg-ms-surface border border-ms-border p-3.5">
                  <div className="text-ms-muted">Monthly Quota Usage</div>
                  <div className="text-lg font-mono font-bold text-ms-brand mt-0.5">
                    {usage ? `${usage.requestsRecorded} / ${usage.monthlyRequestLimit.toLocaleString()}` : '—'}
                  </div>
                </div>
              </div>
              <section className="bg-ms-surface border border-ms-border p-4 space-y-2 text-[12.5px]">
                <h2 className="text-[14px] font-semibold text-ms-ink">
                  Workspace Boundary &amp; Security Guarantees
                </h2>
                <p className="text-ms-secondary leading-relaxed">
                  Developer credentials are strictly scoped to workspace{' '}
                  <code className="font-mono text-ms-ink">{workspace.id}</code>. API tokens are shown
                  once on creation, stored as SHA-256 digests, and never expose tenant operator controls
                  or cross-workspace data.
                </p>
              </section>
            </div>
          )}

          {activeSection === 'applications' && (
            <div className="space-y-4">
              <PageHeader
                title="Developer Applications"
                description="Register client applications for sandbox testing and production GIS/CAD integration."
              />

              {canManageApiKeys && (
                <form
                  onSubmit={handleCreateApp}
                  className="bg-ms-surface border border-ms-border p-4 space-y-3 text-[12.5px]"
                >
                  <div className="font-semibold text-ms-ink">Register New Application</div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <input
                      required
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      placeholder="Application name (e.g. QGIS Cadastre Bridge)"
                      className="h-8 px-2.5 text-ms-ink"
                    />
                    <input
                      value={appDesc}
                      onChange={(e) => setAppDesc(e.target.value)}
                      placeholder="Purpose or integration description"
                      className="h-8 px-2.5 text-ms-ink"
                    />
                    <select
                      value={appEnv}
                      onChange={(e) => setAppEnv(e.target.value as 'sandbox' | 'production')}
                      className="h-8 px-2 text-ms-ink"
                    >
                      <option value="sandbox">Sandbox Environment</option>
                      <option value="production">Production Environment</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11.5px] text-ms-secondary">Requested scopes:</span>
                    {AVAILABLE_SCOPES.map((sc) => {
                      const checked = appScopes.includes(sc);
                      return (
                        <label key={sc} className="inline-flex items-center gap-1 text-[11.5px] font-mono">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setAppScopes((prev) =>
                                checked ? prev.filter((x) => x !== sc) : [...prev, sc]
                              )
                            }
                          />
                          {sc}
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" variant="primary">
                      <Plus className="w-3.5 h-3.5" />
                      Create Application
                    </Button>
                  </div>
                </form>
              )}

              <section className="bg-ms-surface border border-ms-border p-4 space-y-2">
                {apps.length === 0 ? (
                  <EmptyState
                    icon={<Box className="w-5 h-5" />}
                    title="No applications registered"
                    description="Create a sandbox or production application above to manage scoped integrations."
                  />
                ) : (
                  <div className="divide-y divide-ms-border text-[12.5px]">
                    {apps.map((app) => (
                      <div key={app.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-ms-ink flex items-center gap-2">
                            {app.name}
                            <Badge tone={app.environment === 'production' ? 'brand' : 'neutral'}>
                              {app.environment}
                            </Badge>
                          </div>
                          <div className="text-[11.5px] text-ms-secondary">{app.description || 'No description'}</div>
                          <div className="text-[11px] font-mono text-ms-muted mt-0.5">
                            ID: {app.id} · Scopes: {app.scopes.join(', ')}
                          </div>
                        </div>
                        {canManageApiKeys && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleDeleteApp(app.id)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeSection === 'api-reference' && (
            <div className="space-y-3">
              <PageHeader
                title="OpenAPI 3.1 Reference"
                description="Live server contract covering v1 parcels, surveys, evidence, deliverables, webhooks, commercial catalogue, and v2 mobile work exchange."
                actions={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (openApiJson && navigator.clipboard) {
                        void navigator.clipboard.writeText(openApiJson);
                        setNotice('Copied OpenAPI specification JSON to clipboard.');
                      }
                    }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Spec JSON
                  </Button>
                }
              />
              <pre className="bg-ms-surface border border-ms-border p-4 text-[11px] font-mono overflow-x-auto max-h-[540px] text-ms-ink">
                {openApiJson || 'Loading OpenAPI specification from /api/v1/openapi.json…'}
              </pre>
            </div>
          )}

          {(activeSection === 'api-keys' ||
            activeSection === 'webhooks' ||
            activeSection === 'gis-packages') && (
            <ApiGisHubWorkspace
              workspaceId={workspace.id}
              parcels={parcels}
              selectedParcelId={selectedParcelId}
              areaUnit={areaUnit}
              initialTab={
                activeSection === 'webhooks'
                  ? 'webhooks'
                  : activeSection === 'gis-packages'
                    ? 'shapefiles'
                    : 'api'
              }
              canManageApiKeys={canManageApiKeys}
              onImportRevisions={onImportRevisions}
              onApiActivity={onApiActivity}
              onShapefileExported={onShapefileExported}
              onAuditRecord={onAudit}
              onOpenReviewWorkspace={onReturnToWorkspace}
            />
          )}

          {activeSection === 'sandbox' && (
            <div className="space-y-3">
              <PageHeader
                title="Interactive API Sandbox"
                description="Execute authenticated workspace-scoped requests against the live Markstone API without exposing secrets in logs."
              />
              <section className="bg-ms-surface border border-ms-border p-4 space-y-3 text-[12.5px]">
                <div className="flex flex-wrap gap-1.5 text-[11.5px]">
                  {[
                    { label: 'Health', method: 'GET' as const, path: '/api/v1/health' },
                    { label: 'List Surveys', method: 'GET' as const, path: `/api/v1/surveys?workspaceId=${wsId}` },
                    { label: 'Catalogue', method: 'GET' as const, path: '/api/v1/catalogue' },
                    { label: 'v2 Assignments', method: 'GET' as const, path: `/api/v2/assignments?workspaceId=${wsId}` },
                    { label: 'Create Survey (POST)', method: 'POST' as const, path: `/api/v1/surveys?workspaceId=${wsId}` },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setSandboxMethod(preset.method);
                        setSandboxPath(preset.path);
                      }}
                      className="px-2.5 py-1 bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover font-mono"
                    >
                      {preset.method} {preset.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="HTTP Method"
                    value={sandboxMethod}
                    onChange={(e) => setSandboxMethod(e.target.value as 'GET' | 'POST')}
                    className="h-8 px-2 font-mono text-ms-ink"
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                  </select>
                  <input
                    value={sandboxPath}
                    onChange={(e) => setSandboxPath(e.target.value)}
                    className="flex-1 min-w-[240px] h-8 px-2.5 font-mono text-ms-ink"
                  />
                  <Button size="sm" variant="primary" disabled={sandboxBusy} onClick={() => void handleRunSandbox()}>
                    <Play className="w-3.5 h-3.5" />
                    {sandboxBusy ? 'Running…' : 'Send Request'}
                  </Button>
                </div>

                {sandboxMethod === 'POST' && (
                  <textarea
                    rows={5}
                    value={sandboxBody}
                    onChange={(e) => setSandboxBody(e.target.value)}
                    className="w-full p-2.5 font-mono text-[11.5px] text-ms-ink"
                  />
                )}

                {sandboxStatus !== null && (
                  <div className="space-y-1.5">
                    <div className="text-[11.5px] font-mono text-ms-secondary">
                      Response Status: <strong className="text-ms-ink">HTTP {sandboxStatus}</strong>
                    </div>
                    <pre className="bg-ms-surface-secondary p-3 text-[11px] font-mono overflow-x-auto max-h-80 text-ms-ink">
                      {sandboxOutput}
                    </pre>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeSection === 'deliveries' && (
            <div className="space-y-3">
              <PageHeader
                title="Webhook Deliveries & Redacted Logs"
                description="Inspect delivery attempts with redacted signing secrets and trigger controlled retries."
                actions={
                  <Button size="sm" variant="outline" onClick={() => void loadDeveloperData()}>
                    <RefreshCw className="w-3.5 h-3.5" />
                    Refresh
                  </Button>
                }
              />
              <section className="bg-ms-surface border border-ms-border p-4">
                {deliveries.length === 0 ? (
                  <EmptyState
                    icon={<Webhook className="w-5 h-5" />}
                    title="No webhook deliveries recorded"
                    description="Stage or dispatch a signed boundary package from the Webhooks section to view delivery telemetry."
                  />
                ) : (
                  <div className="divide-y divide-ms-border text-[12.5px]">
                    {deliveries.map((d) => (
                      <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-medium text-ms-ink">
                            {d.eventType} → <span className="font-mono">{d.endpointHost}</span>
                          </div>
                          <div className="text-[11px] text-ms-secondary">{d.detail}</div>
                          <div className="text-[11px] font-mono text-ms-muted">
                            {d.deliveredAt} · HTTP {d.httpStatus ?? '—'} · Sig: {d.signatureSha256.slice(0, 14)}… [redacted]
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusIndicator
                            status={
                              d.status === 'delivered'
                                ? 'approved'
                                : d.status === 'failed'
                                  ? 'rejected'
                                  : 'review'
                            }
                            label={d.status}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleRetryDelivery(d.id)}
                          >
                            <RefreshCw className="w-3 h-3" />
                            Retry
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeSection === 'usage' && (
            <div className="space-y-3">
              <PageHeader
                title="API Usage & Quotas"
                description="Current workspace API consumption, active credentials, and webhook delivery reliability."
              />
              <section className="bg-ms-surface border border-ms-border p-4 space-y-3 text-[12.5px]">
                <dl className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <dt className="text-ms-muted">Quota Window</dt>
                    <dd className="font-mono font-semibold text-ms-ink mt-0.5">
                      {usage?.quotaWindow ?? 'monthly'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ms-muted">Recorded Requests</dt>
                    <dd className="font-mono font-semibold text-ms-ink mt-0.5">
                      {usage?.requestsRecorded ?? 0} / {(usage?.monthlyRequestLimit ?? 50000).toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ms-muted">Webhook Delivery Errors</dt>
                    <dd className="font-mono font-semibold text-ms-ink mt-0.5">
                      {usage?.webhookFailedCount ?? 0} of {usage?.webhookDeliveriesCount ?? 0}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
