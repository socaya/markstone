import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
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
} from 'lucide-react';
import {
  exportParcelsToShapefileZip,
  importShapefileFromZip,
} from '../engine/shapefileEngine';
import { formatArea } from '../engine/surveyEngine';
import { buildVitalArchitectPackage } from '../engine/vitalArchitect';
import type {
  AreaUnit,
  LocalParcelRecord,
  ParcelRevision,
  VitalArchitectSitePackage,
} from '../types/parcel';

interface ApiGisHubWorkspaceProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  areaUnit: AreaUnit;
  initialTab?: HubTab;
  onImportRevisions: (revisions: ParcelRevision[], sourceLabel: string) => void;
  onApiActivity?: () => void;
  onShapefileExported?: () => void;
  onOpenReviewWorkspace?: (tab?: 'print' | 'validation' | 'specs' | 'settings') => void;
}

type HubTab = 'vitalarchitect' | 'shapefiles' | 'api';

interface ApiTokenSummary {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

interface SyncEventItem {
  id: string;
  parcelId: string;
  alias: string;
  mode: string;
  endpointHost: string;
  setbackM: number;
  signatureSha256: string;
  status: string;
  httpStatus: number | null;
  syncedAt: string;
  detail: string;
}

export const ApiGisHubWorkspace: React.FC<ApiGisHubWorkspaceProps> = ({
  parcels,
  selectedParcelId,
  areaUnit,
  initialTab = 'vitalarchitect',
  onImportRevisions,
  onApiActivity,
  onShapefileExported,
  onOpenReviewWorkspace,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // VitalArchitect Bridge state
  const [vaParcelId, setVaParcelId] = useState<string>(
    selectedParcelId || parcels[0]?.id || ''
  );
  const [setbackM, setSetbackM] = useState<number>(3);
  const [webhookUrl, setWebhookUrl] = useState<string>('');
  const [dryRun, setDryRun] = useState<boolean>(true);
  const [sitePkg, setSitePkg] = useState<VitalArchitectSitePackage | null>(null);
  const [syncEvents, setSyncEvents] = useState<SyncEventItem[]>([]);
  const [syncing, setSyncing] = useState(false);

  // Shapefile Manager state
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
  const [newTokenName, setNewTokenName] = useState('VitalArchitect Production Bridge');
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [explorerEndpoint, setExplorerEndpoint] = useState<string>('/api/v1/health');
  const [explorerOutput, setExplorerOutput] = useState<string>('');

  const vaParcel = parcels.find((p) => p.id === vaParcelId) ?? parcels[0] ?? null;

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

  // Refresh VitalArchitect live preview package whenever parcel or setback changes
  useEffect(() => {
    if (!vaParcel) return;
    let active = true;
    buildVitalArchitectPackage(vaParcel.revision, setbackM).then((pkg) => {
      if (active) setSitePkg(pkg);
    });
    return () => {
      active = false;
    };
  }, [vaParcel, setbackM]);

  // Load master key status, tokens, and sync log once session token is acquired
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
    fetch('/api/v1/integrations/vitalarchitect/sync-log', { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.events) setSyncEvents(d.events);
      })
      .catch(() => {});
  }, [sessionToken]);

  const handleGenerateMasterKey = async () => {
    if (!sessionToken) return;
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
      setNotice({
        kind: 'ok',
        text: 'Generated and activated MARKSTONE_API_KEY on the live Markstone API server (SHA-256 hash in memory). Save it in AI Studio Settings → Secrets to persist across restarts.',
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

  const handleSyncVitalArchitect = async () => {
    if (!vaParcel) return;
    setSyncing(true);
    setNotice(null);
    try {
      if (sessionToken) {
        const res = await fetch('/api/v1/integrations/vitalarchitect/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({
            parcelId: vaParcel.revision.parcelId,
            revision: vaParcel.revision,
            setbackM,
            webhookUrl: webhookUrl.trim() || undefined,
            dryRun,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setNotice({ kind: 'error', text: data.message || 'VitalArchitect sync failed.' });
          return;
        }
        setSitePkg(data.sitePackage);
        setSyncEvents((prev) => [data.event, ...prev]);
        onApiActivity?.();
        setNotice({ kind: 'ok', text: data.event.detail });
      } else if (sitePkg) {
        setNotice({
          kind: 'ok',
          text: 'Generated local signed VitalArchitect site package (offline mode).',
        });
      }
    } catch {
      setNotice({ kind: 'error', text: 'Failed to reach Markstone API sync endpoint.' });
    } finally {
      setSyncing(false);
    }
  };

  const handleDownloadVitalArchitectJson = () => {
    if (!sitePkg || !vaParcel) return;
    const blob = new Blob([JSON.stringify(sitePkg, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${vaParcel.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-vitalarchitect.json`;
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
    if (!sessionToken) return;
    try {
      const res = await fetch('/api/v1/integrations/tokens', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          name: newTokenName,
          scopes: ['parcels:read', 'parcels:write', 'shapefiles:manage', 'vitalarchitect:sync'],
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
    } catch {
      setNotice({ kind: 'error', text: 'Failed to create integration token.' });
    }
  };

  const handleRevokeToken = async (id: string) => {
    if (!sessionToken) return;
    const res = await fetch(`/api/v1/integrations/tokens/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    if (res.ok) {
      setTokens((prev) => prev.filter((t) => t.id !== id));
    }
  };

  const handleRunExplorer = async () => {
    try {
      const headers: Record<string, string> = {};
      if (sessionToken && explorerEndpoint !== '/api/v1/health' && explorerEndpoint !== '/api/v1/openapi.json') {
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
  const curlExample = `curl -H "Authorization: Bearer <MARKSTONE_API_TOKEN>" \\\n  "${originUrl}/api/v1/integrations/vitalarchitect/boundaries/${vaParcel?.revision.parcelId ?? '<parcelId>'}?setbackM=${setbackM}"`;

  return (
    <div className="flex flex-col gap-4">
      {/* Sub-navigation bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
          {(
            [
              { id: 'vitalarchitect', label: 'VitalArchitect Bridge', icon: Building2 },
              { id: 'shapefiles', label: 'ESRI Shapefile Manager', icon: FileArchive },
              { id: 'api', label: 'Markstone API & Tokens', icon: Code2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === t.id
                    ? 'bg-white text-[#122E26] shadow-xs'
                    : 'text-slate-600 hover:text-[#122E26]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600">
          {onOpenReviewWorkspace && (
            <button
              type="button"
              onClick={() => onOpenReviewWorkspace('validation')}
              className="px-2.5 py-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium whitespace-nowrap"
            >
              QA Suite, Print &amp; Backup
            </button>
          )}
          <div>
            API Service:{' '}
            <span className={`font-semibold ${apiOnline ? 'text-[#00634F]' : 'text-amber-800'}`}>
              {apiOnline === null ? 'Connecting…' : apiOnline ? 'Markstone API v1 Active' : 'Offline Fallback'}
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-2 rounded-md border text-xs flex items-center justify-between ${
            notice.kind === 'ok'
              ? 'bg-[#E6F4EE] border-[#00634F]/25 text-[#122E26]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline font-medium">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: VITALARCHITECT ARCHITECTURAL BOUNDARY BRIDGE */}
      {activeTab === 'vitalarchitect' && (
        <div className="grid grid-cols-1 lg:grid-cols-[390px_minmax(0,1fr)] gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4 text-xs">
            <div>
              <h2 className="text-sm font-semibold text-[#122E26]">
                VitalArchitect Boundary Integration
              </h2>
              <p className="text-slate-500 mt-0.5">
                Packages validated WGS84 parcel geometry, UTM/EPSG projection, local metric ENU
                site coordinates, and buildable setback envelopes for direct import into
                VitalArchitect.
              </p>
            </div>

            <div className="space-y-2.5">
              <label className="block space-y-1">
                <span className="font-medium text-[#122E26]">Parcel to Load into VitalArchitect</span>
                <select
                  value={vaParcel?.id ?? ''}
                  onChange={(e) => setVaParcelId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                >
                  {parcels.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.revision.alias} ({formatArea(p.revision.metrics.netM2, areaUnit)})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-[#122E26]">
                  Architectural Perimeter Setback (metres)
                </span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={setbackM}
                  onChange={(e) => setSetbackM(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-[#122E26]">
                  VitalArchitect HTTPS Webhook URL (Optional)
                </span>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => {
                    setWebhookUrl(e.target.value);
                    if (e.target.value.trim()) setDryRun(false);
                  }}
                  placeholder="https://api.vitalarchitect.example/v1/sites/intake"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono text-[11px]"
                />
              </label>

              <label className="inline-flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={dryRun}
                  onChange={(e) => setDryRun(e.target.checked)}
                  className="accent-[#00634F]"
                />
                Stage on Markstone API for pull (no outbound webhook push)
              </label>
            </div>

            {sitePkg && (
              <dl className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Projected CRS</dt>
                  <dd className="font-mono font-semibold text-[#122E26]">
                    EPSG:{sitePkg.projection.projectedUtmEpsg} ({sitePkg.projection.utmZone})
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Gross / Net Site Area</dt>
                  <dd className="font-mono tabular-nums text-[#122E26]">
                    {formatArea(sitePkg.metrics.netM2, areaUnit)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Buildable Envelope ({setbackM} m setback)</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#00634F]">
                    {formatArea(sitePkg.metrics.buildableEnvelopeM2, areaUnit)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">SHA-256 Provenance</dt>
                  <dd className="font-mono text-slate-700">
                    {sitePkg.signatureSha256.slice(0, 14)}…
                  </dd>
                </div>
              </dl>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={syncing || !vaParcel}
                onClick={handleSyncVitalArchitect}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#00634F] text-white font-medium hover:bg-[#004D3D] disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {syncing ? 'Syncing…' : 'Publish & Sync'}
              </button>
              <button
                type="button"
                disabled={!sitePkg}
                onClick={handleDownloadVitalArchitectJson}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border border-slate-300 bg-white text-[#122E26] font-medium hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                Download Site JSON
              </button>
            </div>
          </div>

          {/* Right: Live Payload Preview + Pull Snippet + Sync History */}
          <div className="flex flex-col gap-4 min-w-0">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-semibold text-[#122E26]">
                  VitalArchitect Site Pull Request & Payload (`vitalarchitect-site-v1`)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(curlExample, 'curl')}
                  className="inline-flex items-center gap-1 text-[#00634F] font-medium"
                >
                  {copiedId === 'curl' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === 'curl' ? 'Copied' : 'Copy cURL'}
                </button>
              </div>
              <pre className="p-3 bg-slate-900 text-emerald-200 text-[11px] font-mono overflow-x-auto">
                {curlExample}
              </pre>
              <pre className="p-4 bg-slate-50 text-slate-800 text-[11px] font-mono max-h-64 overflow-auto border-t border-slate-200">
                {sitePkg ? JSON.stringify(sitePkg, null, 2) : 'Select a parcel to preview payload.'}
              </pre>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 text-xs font-semibold text-[#122E26]">
                VitalArchitect Sync Audit Log ({syncEvents.length})
              </div>
              {syncEvents.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No sync events recorded yet. Click "Publish & Sync" to stage or deliver a signed
                  site boundary package.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-2 px-4 font-medium">Parcel</th>
                      <th className="py-2 px-4 font-medium">Target</th>
                      <th className="py-2 px-4 font-medium">Status</th>
                      <th className="py-2 px-4 font-medium">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {syncEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-2 px-4 font-medium text-[#122E26]">{ev.alias}</td>
                        <td className="py-2 px-4 font-mono text-[11px] text-slate-600">
                          {ev.endpointHost}
                        </td>
                        <td className="py-2 px-4 capitalize font-medium text-[#00634F]">
                          {ev.status}
                        </td>
                        <td className="py-2 px-4 font-mono tabular-nums text-slate-500">
                          {ev.syncedAt}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ESRI SHAPEFILE MANAGER (.SHP/.SHX/.DBF/.PRJ/.ZIP) */}
      {activeTab === 'shapefiles' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Create & Export Shapefile Bundle */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
            <div>
              <h2 className="text-sm font-semibold text-[#122E26]">
                Create & Export ESRI Shapefile Archive (.zip)
              </h2>
              <p className="text-slate-500 mt-0.5">
                Generates standards-compliant binary <code>.shp</code> (Polygon Type 5, ESRI
                winding), <code>.shx</code> index, <code>.dbf</code> attribute table, WGS84{' '}
                <code>.prj</code>, and <code>.cpg</code> ready for QGIS, ArcGIS, AutoCAD Civil 3D,
                and VitalArchitect.
              </p>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-[#122E26]">Shapefile Layer Name</span>
              <input
                type="text"
                value={shpLayerName}
                onChange={(e) => setShpLayerName(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono"
              />
            </label>

            <div className="space-y-1.5 max-h-60 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100">
              {parcels.map((p) => {
                const checked = selectedShpIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 cursor-pointer hover:bg-slate-50"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedShpIds((prev) =>
                            checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                          )
                        }
                        className="accent-[#00634F]"
                      />
                      <span className="font-medium text-[#122E26] truncate">
                        {p.revision.alias}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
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
                className="text-[#00634F] underline font-medium"
              >
                {selectedShpIds.length === parcels.length ? 'Clear selection' : 'Select all parcels'}
              </button>
              <button
                type="button"
                onClick={handleExportShapefileBatch}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#00634F] text-white font-medium hover:bg-[#004D3D]"
              >
                <FileArchive className="w-3.5 h-3.5" />
                Build & Download .shp.zip ({selectedShpIds.length})
              </button>
            </div>
          </div>

          {/* Import & Inspect Existing Shapefile */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
            <div>
              <h2 className="text-sm font-semibold text-[#122E26]">
                Inspect & Import ESRI Shapefile (.zip)
              </h2>
              <p className="text-slate-500 mt-0.5">
                Upload a zipped Shapefile containing <code>.shp</code> and optional{' '}
                <code>.dbf</code> / <code>.prj</code> files. Markstone converts ESRI winding to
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
              className="w-full py-6 border-2 border-dashed border-slate-300 rounded-lg hover:border-[#00634F] hover:bg-[#E6F4EE]/40 flex flex-col items-center gap-2 text-slate-600 transition-colors"
            >
              <Upload className="w-5 h-5 text-[#00634F]" />
              <span className="font-medium text-[#122E26]">
                Select ESRI Shapefile Archive (.zip / .shp.zip)
              </span>
              <span className="text-[11px] text-slate-500">
                Max 5 MB · Supports Polygon, PolygonZ & PolygonM
              </span>
            </button>

            {shpInspectSummary && (
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#122E26]">{shpInspectSummary.fileName}</span>
                  <span className="font-mono text-[#00634F]">
                    {shpInspectSummary.featureCount} feature
                    {shpInspectSummary.featureCount === 1 ? '' : 's'} ·{' '}
                    {shpInspectSummary.totalVertices} vertices
                  </span>
                </div>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {shpInspectSummary.revisions.map((rev) => (
                    <div
                      key={rev.revisionId}
                      className="flex items-center justify-between py-1 border-b border-slate-200/70 last:border-0"
                    >
                      <span className="font-medium text-[#122E26]">{rev.alias}</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {formatArea(rev.metrics.netM2, areaUnit)}
                      </span>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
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
                  className="w-full py-2 rounded-md bg-[#00634F] text-white font-medium hover:bg-[#004D3D]"
                >
                  Commit {shpInspectSummary.revisions.length} Feature
                  {shpInspectSummary.revisions.length === 1 ? '' : 's'} to Portfolio
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: LIVE MARKSTONE API EXPLORER, MARKSTONE_API_KEY & SCOPED TOKENS */}
      {activeTab === 'api' && (
        <div className="space-y-4">
          {/* MARKSTONE_API_KEY Server Master Key Provisioning Card */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-0.5 max-w-2xl">
                <h2 className="text-sm font-semibold text-[#122E26] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#00634F]" />
                  MARKSTONE_API_KEY Server Key
                </h2>
                <p className="text-slate-600">
                  Generates a 256-bit cryptographic API key and applies its SHA-256 hash immediately
                  to the running Markstone REST API v1 server. To persist across server restarts and
                  keep secrets out of GitHub, add the generated value in AI Studio{' '}
                  <span className="font-medium text-[#122E26]">Settings → Secrets</span> as{' '}
                  <code className="font-mono text-[#122E26]">MARKSTONE_API_KEY</code>.
                </p>
              </div>
              <button
                type="button"
                disabled={!sessionToken || generatingMasterKey}
                onClick={handleGenerateMasterKey}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#00634F] text-white font-medium hover:bg-[#004D3D] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {generatingMasterKey
                  ? 'Generating…'
                  : masterKeyStatus?.configured
                    ? 'Rotate & Apply Key'
                    : 'Generate & Apply MARKSTONE_API_KEY'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[11px] text-slate-600 pt-2 border-t border-slate-100">
              <span>
                Status:{' '}
                <strong className={masterKeyStatus?.configured ? 'text-[#00634F]' : 'text-amber-800'}>
                  {masterKeyStatus?.configured
                    ? masterKeyStatus.source === 'env'
                      ? 'Active (Environment Secret)'
                      : 'Active (Live Server Runtime)'
                    : 'Not Yet Generated'}
                </strong>
              </span>
              {masterKeyStatus?.prefix && (
                <span>
                  Active Prefix:{' '}
                  <code className="font-mono text-[#122E26]">{masterKeyStatus.prefix}</code>
                </span>
              )}
              {masterKeyStatus?.activatedAt && (
                <span>
                  Activated UTC:{' '}
                  <code className="font-mono tabular-nums text-slate-700">
                    {masterKeyStatus.activatedAt}
                  </code>
                </span>
              )}
            </div>

            {generatedMasterKey && (
              <div className="p-3.5 rounded-md bg-amber-50 border border-amber-300 text-amber-950 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    MARKSTONE_API_KEY Active Now — Copy &amp; Store Safely (Shown Once)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(generatedMasterKey, 'master-raw')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-amber-300 text-amber-950 font-medium hover:bg-amber-100/50"
                    >
                      {copiedId === 'master-raw' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedId === 'master-raw' ? 'Copied Key' : 'Copy Key'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(`MARKSTONE_API_KEY=${generatedMasterKey}`, 'master-env')
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-amber-300 text-amber-950 font-medium hover:bg-amber-100/50"
                    >
                      {copiedId === 'master-env' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedId === 'master-env' ? 'Copied .env Line' : 'Copy .env Line'}
                    </button>
                    <button
                      type="button"
                      onClick={handleVerifyMasterKey}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#00634F] text-white font-medium hover:bg-[#004D3D]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify Live Auth
                    </button>
                  </div>
                </div>
                <code className="block break-all font-mono text-[11px] bg-white px-3 py-2 rounded border border-amber-200 text-slate-900">
                  {generatedMasterKey}
                </code>
                {masterKeyVerified && (
                  <div className="text-[11px] font-medium text-[#00634F]">{masterKeyVerified}</div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[400px_minmax(0,1fr)] gap-4">
            {/* Left: Scoped Integration Token Manager */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4 text-xs">
              <div>
                <h2 className="text-sm font-semibold text-[#122E26] flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-[#00634F]" />
                  Scoped Connector Tokens
                </h2>
                <p className="text-slate-500 mt-0.5">
                  Issue least-privilege Bearer tokens for VitalArchitect, QGIS plugins, or
                  enterprise ERP pipelines. Only SHA-256 hashes are stored on the server.
                </p>
              </div>

            <form onSubmit={handleCreateToken} className="flex gap-2">
              <input
                type="text"
                value={newTokenName}
                onChange={(e) => setNewTokenName(e.target.value)}
                placeholder="Token name"
                className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded"
              />
              <button
                type="submit"
                disabled={!sessionToken}
                className="px-3 py-1.5 rounded bg-[#00634F] text-white font-medium hover:bg-[#004D3D] whitespace-nowrap disabled:opacity-50"
              >
                Create Key
              </button>
            </form>

            {revealedToken && (
              <div className="p-3 rounded-md bg-amber-50 border border-amber-300 text-amber-950 space-y-1.5">
                <div className="font-semibold">Copy your new API token now (shown once)</div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 break-all font-mono text-[11px] bg-white px-2 py-1 rounded border border-amber-200">
                    {revealedToken}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(revealedToken, 'tok')}
                    className="p-1.5 rounded bg-white border border-amber-200 text-amber-900"
                  >
                    {copiedId === 'tok' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
              {tokens.length === 0 ? (
                <div className="p-4 text-center text-slate-500">
                  No external integration keys created yet.
                </div>
              ) : (
                tokens.map((t) => (
                  <div key={t.id} className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-[#122E26] truncate">{t.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {t.prefix} · {t.scopes.join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeToken(t.id)}
                      className="p-1.5 text-slate-400 hover:text-red-700 shrink-0"
                      title="Revoke token"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right: Interactive Live REST API Console */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Select Markstone API endpoint"
                value={explorerEndpoint}
                onChange={(e) => setExplorerEndpoint(e.target.value)}
                className="flex-1 min-w-[260px] px-2.5 py-1.5 border border-slate-200 rounded bg-white font-mono"
              >
                <option value="/api/v1/health">GET /api/v1/health</option>
                <option value="/api/v1/openapi.json">GET /api/v1/openapi.json (OpenAPI 3.1)</option>
                <option value="/api/v1/parcels">GET /api/v1/parcels</option>
                {vaParcel && (
                  <option value={`/api/v1/parcels/${vaParcel.revision.parcelId}`}>
                    GET /api/v1/parcels/{vaParcel.revision.parcelId.slice(0, 8)}…
                  </option>
                )}
                {vaParcel && (
                  <option
                    value={`/api/v1/integrations/vitalarchitect/boundaries/${vaParcel.revision.parcelId}?setbackM=${setbackM}`}
                  >
                    GET /api/v1/integrations/vitalarchitect/boundaries/…
                  </option>
                )}
              </select>

              <button
                type="button"
                onClick={handleRunExplorer}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#00634F] text-white font-medium hover:bg-[#004D3D] whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Run Live Request
              </button>

              <a
                href="/api/v1/openapi.json"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                OpenAPI JSON
              </a>
            </div>

            <pre className="flex-1 p-4 bg-slate-900 text-slate-100 font-mono text-[11px] min-h-[340px] max-h-[480px] overflow-auto">
              {explorerOutput ||
                'Click "Run Live Request" to inspect live responses from the Markstone REST API v1 server.'}
            </pre>
          </div>
          </div>
        </div>
      )}
    </div>
  );
};
