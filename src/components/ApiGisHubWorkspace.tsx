import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileArchive,
  KeyRound,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  Webhook,
} from 'lucide-react';
import { buildBoundaryExportPackage } from '../engine/boundaryPackage';
import {
  exportParcelsToShapefileZip,
  importShapefileFromZip,
} from '../engine/shapefileEngine';
import { formatArea } from '../engine/surveyEngine';
import type {
  AreaUnit,
  BoundaryExportPackage,
  LocalParcelRecord,
  ParcelRevision,
} from '../types/parcel';
import {
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
} from './ui/DesignSystem';

export type HubTab = 'api' | 'webhooks' | 'shapefiles';

interface ApiGisHubWorkspaceProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  areaUnit: AreaUnit;
  initialTab?: HubTab;
  onTabChange?: (tab: HubTab) => void;
  canManageApiKeys?: boolean;
  onImportRevisions: (revisions: ParcelRevision[], sourceLabel: string) => void;
  onApiActivity?: () => void;
  onShapefileExported?: () => void;
  onAuditRecord?: (action: string, targetType: string, targetId: string, summary: string) => void;
  onOpenReviewWorkspace?: (tab?: 'print' | 'validation' | 'specs' | 'settings') => void;
}

interface ApiTokenSummary {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

interface WebhookDeliveryItem {
  id: string;
  parcelId: string;
  alias: string;
  mode: string;
  endpointHost: string;
  setbackM: number;
  signatureSha256: string;
  status: string;
  httpStatus: number | null;
  deliveredAt: string;
  detail: string;
}

const INPUT_CLASS =
  'w-full h-9 px-3 border border-ms-border rounded-[6px] bg-ms-surface text-[13px] text-ms-ink placeholder:text-ms-muted';

export const ApiGisHubWorkspace: React.FC<ApiGisHubWorkspaceProps> = ({
  parcels,
  selectedParcelId,
  areaUnit,
  initialTab = 'api',
  onTabChange,
  canManageApiKeys = true,
  onImportRevisions,
  onApiActivity,
  onShapefileExported,
  onAuditRecord,
  onOpenReviewWorkspace,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const switchTab = (next: HubTab) => {
    setActiveTab(next);
    onTabChange?.(next);
  };

  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Generic Boundary Package & Webhook state
  const [selectedExportParcelId, setSelectedExportParcelId] = useState<string>(
    selectedParcelId || parcels[0]?.id || ''
  );
  const [setbackM, setSetbackM] = useState<number>(3);
  const [webhookUrl, setWebhookUrl] = useState<string>('');
  const [dryRun, setDryRun] = useState<boolean>(true);
  const [boundaryPkg, setBoundaryPkg] = useState<BoundaryExportPackage | null>(null);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryItem[]>([]);
  const [dispatching, setDispatching] = useState(false);

  // Shapefile Studio state
  const [selectedShpIds, setSelectedShpIds] = useState<string[]>(() =>
    parcels.slice(0, 4).map((p) => p.id)
  );
  const [shpLayerName, setShpLayerName] = useState('markstone_boundaries');
  const [shpInspectSummary, setShpInspectSummary] = useState<{
    fileName: string;
    featureCount: number;
    totalVertices: number;
    prjDetected: boolean;
    revisions: ParcelRevision[];
  } | null>(null);
  const shpFileInputRef = useRef<HTMLInputElement | null>(null);

  // API Explorer, Master MARKSTONE_API_KEY & Scoped Tokens state
  const [masterKeyStatus, setMasterKeyStatus] = useState<{
    configured: boolean;
    source: 'env' | 'runtime' | 'unset';
    prefix: string | null;
    activatedAt: string | null;
    persistedInEnv: boolean;
  } | null>(null);
  const [generatedMasterKey, setGeneratedMasterKey] = useState<string | null>(null);
  const [generatingMasterKey, setGeneratingMasterKey] = useState(false);
  const [masterKeyVerified, setMasterKeyVerified] = useState<string | null>(null);

  const [tokens, setTokens] = useState<ApiTokenSummary[]>([]);
  const [newTokenName, setNewTokenName] = useState('GIS & CAD Integration Client');
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [explorerEndpoint, setExplorerEndpoint] = useState<string>('/api/v1/health');
  const [explorerOutput, setExplorerOutput] = useState<string>('');

  const exportParcel = parcels.find((p) => p.id === selectedExportParcelId) ?? parcels[0] ?? null;

  // Bootstrap ephemeral same-origin session token into React memory only
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const healthRes = await fetch('/api/v1/health');
        if (active) setApiOnline(healthRes.ok);
        const bootRes = await fetch('/api/v1/session/bootstrap');
        if (bootRes.ok) {
          const data = (await bootRes.json()) as { sessionToken: string };
          if (active) setSessionToken(data.sessionToken);
        }
      } catch {
        if (active) setApiOnline(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Refresh signed markstone-boundary-v1 preview whenever parcel or setback changes
  useEffect(() => {
    if (!exportParcel) return;
    let active = true;
    buildBoundaryExportPackage(exportParcel.revision, setbackM).then((pkg) => {
      if (active) setBoundaryPkg(pkg);
    });
    return () => {
      active = false;
    };
  }, [exportParcel, setbackM]);

  // Load master key status, tokens, and webhook delivery log once session token is acquired
  useEffect(() => {
    if (!sessionToken) return;
    const headers = { Authorization: `Bearer ${sessionToken}` };
    fetch('/api/v1/integrations/master-key/status', { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setMasterKeyStatus(d);
      })
      .catch(() => {});
    fetch('/api/v1/integrations/tokens', { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.tokens) setTokens(d.tokens);
      })
      .catch(() => {});
    fetch('/api/v1/webhooks/deliveries', { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.deliveries) setDeliveries(d.deliveries);
      })
      .catch(() => {});
  }, [sessionToken]);

  const handleGenerateMasterKey = async () => {
    if (!sessionToken || !canManageApiKeys) return;
    setGeneratingMasterKey(true);
    setMasterKeyVerified(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/integrations/master-key/generate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ kind: 'error', text: data.message || 'Could not generate MARKSTONE_API_KEY.' });
        return;
      }
      setGeneratedMasterKey(data.key);
      setMasterKeyStatus({
        configured: true,
        source: data.envOverrideActive ? 'env' : 'runtime',
        prefix: data.prefix,
        activatedAt: data.activatedAt,
        persistedInEnv: Boolean(data.envOverrideActive),
      });
      onApiActivity?.();
      onAuditRecord?.(
        'api_key.rotate',
        'api_key',
        data.prefix,
        `Generated & activated MARKSTONE_API_KEY (${data.prefix})`
      );
      setNotice({
        kind: 'ok',
        text: 'Generated and activated MARKSTONE_API_KEY on the live Markstone REST API v1 server (SHA-256 hash stored in memory). Save it in AI Studio Settings → Secrets to persist across restarts.',
      });
    } catch {
      setNotice({ kind: 'error', text: 'Failed to contact Markstone API key provisioning endpoint.' });
    } finally {
      setGeneratingMasterKey(false);
    }
  };

  const handleVerifyMasterKey = async () => {
    if (!generatedMasterKey) return;
    try {
      const res = await fetch('/api/v1/parcels', {
        headers: { Authorization: `Bearer ${generatedMasterKey}` },
      });
      if (res.ok) {
        const data = await res.json();
        setMasterKeyVerified(
          `Verified HTTP 200 OK — ${Array.isArray(data.items) ? data.items.length : 0} published parcels accessible.`
        );
        onApiActivity?.();
      } else {
        setMasterKeyVerified(`Verification failed (HTTP ${res.status}).`);
      }
    } catch {
      setMasterKeyVerified('Network error while verifying key.');
    }
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDispatchWebhook = async () => {
    if (!exportParcel) return;
    setDispatching(true);
    setNotice(null);
    try {
      if (sessionToken) {
        const res = await fetch('/api/v1/webhooks/dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({
            parcelId: exportParcel.revision.parcelId,
            revision: exportParcel.revision,
            setbackM,
            webhookUrl: webhookUrl.trim() || undefined,
            dryRun,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setNotice({ kind: 'error', text: data.message || 'Boundary dispatch failed.' });
          return;
        }
        setBoundaryPkg(data.boundaryPackage);
        setDeliveries((prev) => [data.delivery, ...prev]);
        onApiActivity?.();
        onAuditRecord?.(
          'webhook.dispatch',
          'parcel',
          exportParcel.revision.parcelId,
          `Dispatched markstone-boundary-v1 for "${exportParcel.revision.alias}" (${data.delivery.status})`
        );
        setNotice({ kind: 'ok', text: data.delivery.detail });
      } else if (boundaryPkg) {
        setNotice({
          kind: 'ok',
          text: 'Generated local signed markstone-boundary-v1 package (offline mode).',
        });
      }
    } catch {
      setNotice({ kind: 'error', text: 'Failed to reach Markstone REST API webhook endpoint.' });
    } finally {
      setDispatching(false);
    }
  };

  const handleDownloadBoundaryJson = () => {
    if (!boundaryPkg || !exportParcel) return;
    const blob = new Blob([JSON.stringify(boundaryPkg, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportParcel.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-boundary-v1.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportShapefileBatch = async () => {
    const chosen = parcels.filter((p) => selectedShpIds.includes(p.id));
    if (chosen.length === 0) {
      setNotice({ kind: 'error', text: 'Select at least one parcel to build a Shapefile.' });
      return;
    }
    const { zipBytes, fileName, featureCount } = await exportParcelsToShapefileZip(
      chosen,
      shpLayerName
    );
    const blob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    onShapefileExported?.();
    onAuditRecord?.(
      'shapefile.export',
      'shapefile',
      fileName,
      `Exported ESRI Shapefile "${fileName}" with ${featureCount} polygon feature(s)`
    );
    setNotice({
      kind: 'ok',
      text: `Created ESRI Shapefile bundle "${fileName}" (.shp, .shx, .dbf, .prj, .cpg) with ${featureCount} polygon feature${featureCount === 1 ? '' : 's'}.`,
    });
  };

  const handleUploadShapefileZip: React.ChangeEventHandler<HTMLInputElement> = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = await importShapefileFromZip(buf, file.name);
      if (!parsed.ok) {
        setNotice({ kind: 'error', text: parsed.error });
        return;
      }
      setShpInspectSummary({
        fileName: file.name,
        featureCount: parsed.features.length,
        totalVertices: parsed.totalVertices,
        prjDetected: Boolean(parsed.prjText),
        revisions: parsed.features.map((f) => f.revision),
      });
      setNotice({
        kind: 'ok',
        text: `Parsed ${parsed.features.length} polygon feature${parsed.features.length === 1 ? '' : 's'} from "${file.name}".`,
      });
    } catch {
      setNotice({ kind: 'error', text: `Failed to inspect "${file.name}".` });
    }
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionToken || !canManageApiKeys) return;
    try {
      const res = await fetch('/api/v1/integrations/tokens', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          name: newTokenName,
          scopes: ['parcels:read', 'parcels:write', 'shapefiles:manage', 'webhooks:dispatch'],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ kind: 'error', text: data.message || 'Could not create API token.' });
        return;
      }
      setRevealedToken(data.token);
      setTokens((prev) => [
        {
          id: data.id,
          name: data.name,
          prefix: data.prefix,
          scopes: data.scopes,
          createdAt: data.createdAt,
          lastUsedAt: null,
        },
        ...prev,
      ]);
      onApiActivity?.();
      onAuditRecord?.('api_token.create', 'api_token', data.id, `Issued scoped API token "${data.name}"`);
    } catch {
      setNotice({ kind: 'error', text: 'Failed to create integration token.' });
    }
  };

  const handleRevokeToken = async (id: string) => {
    if (!sessionToken || !canManageApiKeys) return;
    const res = await fetch(`/api/v1/integrations/tokens/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (res.ok) {
      setTokens((prev) => prev.filter((t) => t.id !== id));
      onAuditRecord?.('api_token.revoke', 'api_token', id, `Revoked scoped API token ${id}`);
    }
  };

  const handleRunExplorer = async () => {
    try {
      const headers: Record<string, string> = {};
      if (
        sessionToken &&
        explorerEndpoint !== '/api/v1/health' &&
        explorerEndpoint !== '/api/v1/openapi.json'
      ) {
        headers.Authorization = `Bearer ${sessionToken}`;
      }
      const res = await fetch(explorerEndpoint, { headers });
      const text = await res.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // Keep raw text
      }
      setExplorerOutput(`HTTP ${res.status} ${res.statusText}\n\n${formatted}`);
      onApiActivity?.();
    } catch (err) {
      setExplorerOutput(
        `Request failed: ${err instanceof Error ? err.message : 'Network error'}`
      );
    }
  };

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://markstone.app';
  const curlExample = `curl -H "Authorization: Bearer <MARKSTONE_API_KEY>" \\\n  "${originUrl}/api/v1/parcels/${exportParcel?.revision.parcelId ?? '<parcelId>'}/boundary-package?setbackM=${setbackM}"`;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={activeTab === 'shapefiles' ? 'ESRI Shapefile Studio' : 'Markstone API & Integrations'}
        description="Manage REST API v1 keys, inspect OpenAPI 3.1 endpoints, dispatch signed boundary packages, and exchange standard ESRI Shapefiles."
        actions={
          <>
            {onOpenReviewWorkspace && (
              <Button variant="outline" onClick={() => onOpenReviewWorkspace('validation')}>
                QA Suite, Print &amp; Backup
              </Button>
            )}
            <StatusIndicator
              status={apiOnline === null ? 'planned' : apiOnline ? 'active' : 'review'}
              label={
                apiOnline === null
                  ? 'Connecting…'
                  : apiOnline
                    ? 'Markstone API v1.3 Active'
                    : 'Offline Fallback'
              }
            />
          </>
        }
      />

      {/* Sub-navigation bar */}
      <div className="bg-ms-surface border border-ms-border rounded-[8px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-0.5 bg-ms-surface-secondary border border-ms-border rounded-[6px]">
          {(
            [
              { id: 'api', label: 'Markstone API & Keys', icon: Code2 },
              { id: 'webhooks', label: 'Boundary Packages & Webhooks', icon: Webhook },
              { id: 'shapefiles', label: 'ESRI Shapefile Studio', icon: FileArchive },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[4px] whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === t.id
                    ? 'bg-ms-surface text-ms-ink border border-ms-border'
                    : 'text-ms-secondary hover:text-ms-ink border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <a
          href="/api/v1/openapi.json"
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium text-ms-brand hover:underline"
        >
          OpenAPI 3.1 Specification →
        </a>
      </div>

      {notice && (
        <NoticeBanner
          tone={notice.kind === 'ok' ? 'success' : 'error'}
          onDismiss={() => setNotice(null)}
        >
          {notice.text}
        </NoticeBanner>
      )}

      {/* TAB 1: LIVE MARKSTONE API EXPLORER, MARKSTONE_API_KEY & SCOPED TOKENS */}
      {activeTab === 'api' && (
        <div className="space-y-4">
          {/* MARKSTONE_API_KEY Server Master Key Provisioning Card */}
          <div className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-3 text-[13px]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <h2 className="text-sm font-semibold text-ms-ink flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-ms-brand" />
                  MARKSTONE_API_KEY Server Key
                </h2>
                <p className="text-xs text-ms-secondary leading-relaxed">
                  Generates a 256-bit cryptographic API key and applies its SHA-256 hash immediately
                  to the running Markstone REST API v1 server. To persist across restarts without
                  committing secrets to Git, store the value in AI Studio{' '}
                  <span className="font-medium text-ms-ink">Settings → Secrets</span> as{' '}
                  <code className="font-mono text-ms-ink">MARKSTONE_API_KEY</code>.
                </p>
              </div>
              <Button
                variant="primary"
                disabled={!sessionToken || generatingMasterKey || !canManageApiKeys}
                onClick={handleGenerateMasterKey}
                title={
                  canManageApiKeys
                    ? 'Generate and activate MARKSTONE_API_KEY'
                    : 'Current role lacks api_keys.manage permission'
                }
              >
                <KeyRound className="w-3.5 h-3.5" />
                {generatingMasterKey
                  ? 'Generating…'
                  : masterKeyStatus?.configured
                    ? 'Rotate & Apply Key'
                    : 'Generate & Apply MARKSTONE_API_KEY'}
              </Button>
            </div>

            {!canManageApiKeys && (
              <NoticeBanner tone="info">
                API key generation and revocation require the <code className="font-mono">api_keys.manage</code>{' '}
                permission (Organisation Owner or Platform Operator).
              </NoticeBanner>
            )}

            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs text-ms-secondary pt-2.5 border-t border-ms-border">
              <StatusIndicator
                status={masterKeyStatus?.configured ? 'active' : 'review'}
                label={
                  masterKeyStatus?.configured
                    ? masterKeyStatus.source === 'env'
                      ? 'Active (Environment Secret)'
                      : 'Active (Live Server Runtime)'
                    : 'Not Yet Generated'
                }
              />
              {masterKeyStatus?.prefix && (
                <span>
                  Active Prefix:{' '}
                  <code className="font-mono text-ms-ink">{masterKeyStatus.prefix}</code>
                </span>
              )}
              {masterKeyStatus?.activatedAt && (
                <span>
                  Activated UTC:{' '}
                  <code className="font-mono tabular-nums text-ms-ink">
                    {masterKeyStatus.activatedAt}
                  </code>
                </span>
              )}
            </div>

            {generatedMasterKey && (
              <div className="p-3.5 rounded-[6px] bg-ms-warning-subtle border border-ms-warning/30 text-ms-ink space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold">
                    MARKSTONE_API_KEY Active Now — Copy &amp; Store Safely (Shown Once)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopy(generatedMasterKey, 'master-raw')}
                    >
                      {copiedId === 'master-raw' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedId === 'master-raw' ? 'Copied Key' : 'Copy Key'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleCopy(`MARKSTONE_API_KEY=${generatedMasterKey}`, 'master-env')
                      }
                    >
                      {copiedId === 'master-env' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedId === 'master-env' ? 'Copied .env Line' : 'Copy .env Line'}
                    </Button>
                    <Button variant="primary" size="sm" onClick={handleVerifyMasterKey}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify Live Auth
                    </Button>
                  </div>
                </div>
                <code className="block break-all font-mono text-xs bg-ms-surface px-3 py-2 rounded-[6px] border border-ms-border text-ms-ink">
                  {generatedMasterKey}
                </code>
                {masterKeyVerified && (
                  <div className="text-xs font-medium text-ms-success">{masterKeyVerified}</div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[400px_minmax(0,1fr)] gap-4">
            {/* Left: Scoped Integration Token Manager */}
            <div className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-4 text-[13px]">
              <div>
                <h2 className="text-sm font-semibold text-ms-ink flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-ms-brand" />
                  Scoped REST API Tokens
                </h2>
                <p className="text-xs text-ms-secondary mt-0.5">
                  Issue least-privilege Bearer tokens for external GIS, CAD, ERP, or custom
                  integrations. Only SHA-256 hashes are retained on the server.
                </p>
              </div>

              <form onSubmit={handleCreateToken} className="flex gap-2">
                <input
                  type="text"
                  value={newTokenName}
                  onChange={(e) => setNewTokenName(e.target.value)}
                  placeholder="Client integration name"
                  className={INPUT_CLASS}
                />
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!sessionToken || !canManageApiKeys}
                >
                  Create Key
                </Button>
              </form>

              {revealedToken && (
                <div className="p-3 rounded-[6px] bg-ms-warning-subtle border border-ms-warning/30 text-ms-ink space-y-1.5">
                  <div className="text-xs font-semibold">Copy your new API token now (shown once)</div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 break-all font-mono text-[11px] bg-ms-surface px-2.5 py-1.5 rounded-[4px] border border-ms-border">
                      {revealedToken}
                    </code>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopy(revealedToken, 'tok')}
                      aria-label="Copy token"
                    >
                      {copiedId === 'tok' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </Button>
                  </div>
                </div>
              )}

              <div className="divide-y divide-ms-border border border-ms-border rounded-[6px]">
                {tokens.length === 0 ? (
                  <div className="p-5 text-center text-xs text-ms-muted">
                    No external integration keys created yet.
                  </div>
                ) : (
                  tokens.map((t) => (
                    <div key={t.id} className="p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-ms-ink truncate">{t.name}</div>
                        <div className="font-mono text-[11px] text-ms-muted truncate">
                          {t.prefix} · {t.scopes.join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canManageApiKeys}
                        onClick={() => handleRevokeToken(t.id)}
                        className="p-1.5 text-ms-muted hover:text-ms-error disabled:opacity-40 shrink-0 rounded-[4px]"
                        title="Revoke token"
                        aria-label={`Revoke token ${t.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Right: Interactive Live REST API Console */}
            <div className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden flex flex-col">
              <div className="p-3.5 border-b border-ms-border flex flex-wrap items-center gap-2">
                <select
                  aria-label="Select Markstone API endpoint"
                  value={explorerEndpoint}
                  onChange={(e) => setExplorerEndpoint(e.target.value)}
                  className="flex-1 min-w-[260px] h-9 px-3 border border-ms-border rounded-[6px] bg-ms-surface text-xs text-ms-ink font-mono"
                >
                  <option value="/api/v1/health">GET /api/v1/health</option>
                  <option value="/api/v1/openapi.json">GET /api/v1/openapi.json (OpenAPI 3.1)</option>
                  <option value="/api/v1/parcels">GET /api/v1/parcels</option>
                  {exportParcel && (
                    <option value={`/api/v1/parcels/${exportParcel.revision.parcelId}`}>
                      GET /api/v1/parcels/{exportParcel.revision.parcelId.slice(0, 8)}…
                    </option>
                  )}
                  {exportParcel && (
                    <option
                      value={`/api/v1/parcels/${exportParcel.revision.parcelId}/boundary-package?setbackM=${setbackM}`}
                    >
                      GET /api/v1/parcels/…/boundary-package?setbackM={setbackM}
                    </option>
                  )}
                  <option value="/api/v1/workspaces">GET /api/v1/workspaces</option>
                  <option value="/api/v1/modules">GET /api/v1/modules (Registry)</option>
                  <option value="/api/v1/audit">GET /api/v1/audit (Audit Ledger)</option>
                  <option value="/api/v1/webhooks/deliveries">GET /api/v1/webhooks/deliveries</option>
                </select>

                <Button variant="primary" onClick={handleRunExplorer}>
                  <Play className="w-3.5 h-3.5" />
                  Run Live Request
                </Button>

                <a
                  href="/api/v1/openapi.json"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[6px] border border-ms-border bg-ms-surface text-xs font-medium text-ms-ink hover:bg-ms-surface-hover whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  OpenAPI JSON
                </a>
              </div>

              <pre className="flex-1 p-4 bg-[#181D23] text-slate-100 font-mono text-xs min-h-[340px] max-h-[480px] overflow-auto">
                {explorerOutput ||
                  'Click "Run Live Request" to inspect live responses from the Markstone REST API v1 server.'}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SIGNED BOUNDARY PACKAGES & GENERIC HTTPS WEBHOOKS */}
      {activeTab === 'webhooks' && (
        <div className="grid grid-cols-1 lg:grid-cols-[390px_minmax(0,1fr)] gap-4">
          <div className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-4 text-[13px] h-fit">
            <div>
              <h2 className="text-sm font-semibold text-ms-ink">
                Standard Boundary Package &amp; Webhook Dispatch
              </h2>
              <p className="text-xs text-ms-secondary mt-0.5 leading-relaxed">
                Packages validated WGS84 parcel geometry, UTM/EPSG projection, local metric ENU
                coordinates, and optional inward setback envelope into a signed{' '}
                <code className="font-mono">markstone-boundary-v1</code> payload for any downstream
                GIS, CAD, or ERP API.
              </p>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ms-ink">Parcel to Export or Dispatch</span>
                <select
                  value={exportParcel?.id ?? ''}
                  onChange={(e) => setSelectedExportParcelId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {parcels.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.revision.alias} ({formatArea(p.revision.metrics.netM2, areaUnit)})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-ms-ink">
                  Perimeter Setback Envelope (metres)
                </span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={setbackM}
                  onChange={(e) => setSetbackM(Number(e.target.value) || 0)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-ms-ink">
                  Target HTTPS Webhook URL (Optional)
                </span>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => {
                    setWebhookUrl(e.target.value);
                    if (e.target.value.trim()) setDryRun(false);
                  }}
                  placeholder="https://api.example.org/webhooks/markstone"
                  className={`${INPUT_CLASS} font-mono text-xs`}
                />
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-ms-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={dryRun}
                  onChange={(e) => setDryRun(e.target.checked)}
                  className="accent-ms-brand"
                />
                Stage on Markstone API for pull (no outbound webhook push)
              </label>
            </div>

            {boundaryPkg && (
              <dl className="p-3 rounded-[6px] bg-ms-surface-secondary border border-ms-border space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-ms-muted">Projected CRS</dt>
                  <dd className="font-mono font-semibold text-ms-ink">
                    EPSG:{boundaryPkg.projection.projectedUtmEpsg} ({boundaryPkg.projection.utmZone})
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ms-muted">Gross / Net Site Area</dt>
                  <dd className="font-mono tabular-nums text-ms-ink">
                    {formatArea(boundaryPkg.metrics.netM2, areaUnit)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ms-muted">Buildable Envelope ({setbackM} m setback)</dt>
                  <dd className="font-mono font-semibold tabular-nums text-ms-brand">
                    {formatArea(boundaryPkg.metrics.buildableEnvelopeM2, areaUnit)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ms-muted">SHA-256 Provenance</dt>
                  <dd className="font-mono text-ms-secondary">
                    {boundaryPkg.signatureSha256.slice(0, 14)}…
                  </dd>
                </div>
              </dl>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="primary"
                disabled={dispatching || !exportParcel}
                onClick={handleDispatchWebhook}
              >
                <Send className="w-3.5 h-3.5" />
                {dispatching ? 'Dispatching…' : 'Publish & Dispatch'}
              </Button>
              <Button
                variant="outline"
                disabled={!boundaryPkg}
                onClick={handleDownloadBoundaryJson}
              >
                <Download className="w-3.5 h-3.5" />
                Download JSON
              </Button>
            </div>
          </div>

          {/* Right: Live Payload Preview + Pull Snippet + Delivery Log */}
          <div className="flex flex-col gap-4 min-w-0">
            <div className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-ms-border flex items-center justify-between text-xs">
                <span className="font-semibold text-ms-ink">
                  REST Pull Example &amp; Signed Payload (<code className="font-mono">markstone-boundary-v1</code>)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(curlExample, 'curl')}
                  className="inline-flex items-center gap-1 text-ms-brand font-medium hover:underline"
                >
                  {copiedId === 'curl' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === 'curl' ? 'Copied' : 'Copy cURL'}
                </button>
              </div>
              <pre className="p-3 bg-[#181D23] text-slate-100 text-xs font-mono overflow-x-auto">
                {curlExample}
              </pre>
              <pre className="p-4 bg-ms-surface-secondary text-ms-ink text-[11px] font-mono max-h-64 overflow-auto border-t border-ms-border">
                {boundaryPkg ? JSON.stringify(boundaryPkg, null, 2) : 'Select a parcel to preview payload.'}
              </pre>
            </div>

            <div className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden">
              <div className="px-4 py-3 border-b border-ms-border text-[13px] font-semibold text-ms-ink">
                Webhook &amp; API Delivery Log ({deliveries.length})
              </div>
              {deliveries.length === 0 ? (
                <EmptyState
                  title="No webhook deliveries yet"
                  description="Click Publish & Dispatch to stage or send a signed markstone-boundary-v1 payload."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="border-b border-ms-border bg-ms-surface-secondary text-xs text-ms-secondary">
                        <th className="py-2.5 px-4 font-medium">Parcel</th>
                        <th className="py-2.5 px-4 font-medium">Target</th>
                        <th className="py-2.5 px-4 font-medium">Status</th>
                        <th className="py-2.5 px-4 font-medium">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ms-border">
                      {deliveries.map((ev) => (
                        <tr key={ev.id} className="hover:bg-ms-surface-hover">
                          <td className="py-2.5 px-4 font-medium text-ms-ink">{ev.alias}</td>
                          <td className="py-2.5 px-4 font-mono text-xs text-ms-secondary">
                            {ev.endpointHost}
                          </td>
                          <td className="py-2.5 px-4">
                            <StatusIndicator status="active" label={ev.status} />
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-ms-muted">
                            {ev.deliveredAt}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ESRI SHAPEFILE STUDIO (.SHP/.SHX/.DBF/.PRJ/.ZIP) */}
      {activeTab === 'shapefiles' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Create & Export Shapefile Bundle */}
          <div className="bg-ms-surface border border-ms-border rounded-[8px] p-5 space-y-4 text-[13px]">
            <div>
              <h2 className="text-sm font-semibold text-ms-ink">
                Create &amp; Export ESRI Shapefile Archive (.zip)
              </h2>
              <p className="text-xs text-ms-secondary mt-0.5 leading-relaxed">
                Generates standards-compliant binary <code className="font-mono">.shp</code>{' '}
                (Polygon Type 5, ESRI winding), <code className="font-mono">.shx</code> index,{' '}
                <code className="font-mono">.dbf</code> attribute table, WGS84{' '}
                <code className="font-mono">.prj</code>, and <code className="font-mono">.cpg</code>{' '}
                ready for QGIS, ArcGIS, AutoCAD Civil 3D, and any GIS/CAD toolchain.
              </p>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Shapefile Layer Name</span>
              <input
                type="text"
                value={shpLayerName}
                onChange={(e) => setShpLayerName(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </label>

            <div className="max-h-60 overflow-y-auto border border-ms-border rounded-[6px] divide-y divide-ms-border">
              {parcels.map((p) => {
                const checked = selectedShpIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 cursor-pointer hover:bg-ms-surface-hover"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedShpIds((prev) =>
                            checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                          )
                        }
                        className="accent-ms-brand"
                      />
                      <span className="font-medium text-ms-ink truncate">
                        {p.revision.alias}
                      </span>
                    </span>
                    <span className="font-mono text-xs tabular-nums text-ms-secondary shrink-0">
                      {formatArea(p.revision.metrics.netM2, areaUnit)}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setSelectedShpIds(
                    selectedShpIds.length === parcels.length ? [] : parcels.map((p) => p.id)
                  )
                }
                className="text-xs text-ms-brand underline font-medium"
              >
                {selectedShpIds.length === parcels.length ? 'Clear selection' : 'Select all parcels'}
              </button>
              <Button variant="primary" onClick={handleExportShapefileBatch}>
                <FileArchive className="w-3.5 h-3.5" />
                Build &amp; Download .shp.zip ({selectedShpIds.length})
              </Button>
            </div>
          </div>

          {/* Import & Inspect Existing Shapefile */}
          <div className="bg-ms-surface border border-ms-border rounded-[8px] p-5 space-y-4 text-[13px]">
            <div>
              <h2 className="text-sm font-semibold text-ms-ink">
                Inspect &amp; Import ESRI Shapefile (.zip)
              </h2>
              <p className="text-xs text-ms-secondary mt-0.5 leading-relaxed">
                Upload a zipped Shapefile containing <code className="font-mono">.shp</code> and
                optional <code className="font-mono">.dbf</code> /{' '}
                <code className="font-mono">.prj</code> files. Markstone converts ESRI winding to
                canonical WGS84 RFC 7946 and recomputes exact ellipsoidal areas.
              </p>
            </div>

            <input
              ref={shpFileInputRef}
              type="file"
              accept=".zip"
              onChange={handleUploadShapefileZip}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => shpFileInputRef.current?.click()}
              className="w-full py-6 border border-dashed border-ms-border-strong rounded-[8px] hover:border-ms-brand hover:bg-ms-brand-subtle/40 flex flex-col items-center gap-2 text-ms-secondary transition-colors"
            >
              <Upload className="w-5 h-5 text-ms-brand" />
              <span className="font-medium text-ms-ink">
                Select ESRI Shapefile Archive (.zip / .shp.zip)
              </span>
              <span className="text-xs text-ms-muted">
                Max 5 MB · Supports Polygon, PolygonZ &amp; PolygonM
              </span>
            </button>

            {shpInspectSummary && (
              <div className="p-4 rounded-[6px] bg-ms-surface-secondary border border-ms-border space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-ms-ink">{shpInspectSummary.fileName}</span>
                  <span className="font-mono text-ms-brand">
                    {shpInspectSummary.featureCount} feature
                    {shpInspectSummary.featureCount === 1 ? '' : 's'} ·{' '}
                    {shpInspectSummary.totalVertices} vertices
                  </span>
                </div>
                <div className="space-y-1 max-h-40 overflow-y-auto text-xs">
                  {shpInspectSummary.revisions.map((rev) => (
                    <div
                      key={rev.revisionId}
                      className="flex items-center justify-between py-1.5 border-b border-ms-border last:border-0"
                    >
                      <span className="font-medium text-ms-ink">{rev.alias}</span>
                      <span className="font-mono tabular-nums text-ms-secondary">
                        {formatArea(rev.metrics.netM2, areaUnit)}
                      </span>
                    </div>
                  ))}
                </div>
                <Button
                  variant="primary"
                  className="w-full"
                  onClick={() => {
                    onImportRevisions(
                      shpInspectSummary.revisions,
                      `ESRI Shapefile: ${shpInspectSummary.fileName}`
                    );
                    setNotice({
                      kind: 'ok',
                      text: `Imported ${shpInspectSummary.revisions.length} Shapefile polygon(s) into Local Portfolio.`,
                    });
                    setShpInspectSummary(null);
                  }}
                >
                  Commit {shpInspectSummary.revisions.length} Feature
                  {shpInspectSummary.revisions.length === 1 ? '' : 's'} to Portfolio
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
