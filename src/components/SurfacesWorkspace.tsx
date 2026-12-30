import React, { useMemo, useState } from 'react';
import {
  Activity,
  Briefcase,
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  FileArchive,
  Lock,
  MessageSquare,
  Plus,
  Receipt,
  ShieldCheck,
  Sliders,
  ToggleLeft,
  ToggleRight,
  Users,
} from 'lucide-react';
import { buildBoundaryExportPackage } from '../engine/boundaryPackage';
import { exportParcelsToDxf } from '../engine/geodesyTools';
import {
  defaultSettingsFor,
  getActiveClientShares,
  isPlatformOperator,
  ROLE_LABELS,
} from '../engine/platformStore';
import { loadInvoices } from '../engine/saasStore';
import { exportParcelsToShapefileZip } from '../engine/shapefileEngine';
import { formatArea, normalizeGeometryToParts } from '../engine/surveyEngine';
import type {
  AreaUnit,
  AuditEventRecord,
  ClientDirectoryRecord,
  ClientShareComment,
  LocalParcelRecord,
  ModuleRegistryItem,
  Position,
  SaasTierId,
  ShareGrantRecord,
  SurveyProjectRecord,
  WorkspaceMemberRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import {
  Badge,
  Button,
  EmptyState,
  MarkstoneLogo,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
} from './ui/DesignSystem';

interface ClientPortalSurfaceProps {
  workspaceId?: string;
  clients: ClientDirectoryRecord[];
  selectedClientId: string;
  onSelectClientId: (clientId: string) => void;
  shareGrants: ShareGrantRecord[];
  parcels: LocalParcelRecord[];
  projects?: SurveyProjectRecord[];
  areaUnit: AreaUnit;
  onAddShareComment?: (grantId: string, comment: ClientShareComment) => void;
  onReturnToWorkspace: () => void;
}

function ParcelThumbSvg({ parcel }: { parcel: LocalParcelRecord }) {
  const geo = useMemo(() => {
    const parts = normalizeGeometryToParts(parcel.revision.geometry);
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    parts.forEach((poly) =>
      poly.forEach((ring) =>
        ring.forEach(([lon, lat]) => {
          minLon = Math.min(minLon, lon);
          maxLon = Math.max(maxLon, lon);
          minLat = Math.min(minLat, lat);
          maxLat = Math.max(maxLat, lat);
        })
      )
    );
    if (!Number.isFinite(minLon)) return null;
    const W = 380;
    const H = 140;
    const midLat = (minLat + maxLat) / 2;
    const cosL = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
    const spanLon = Math.max((maxLon - minLon) * cosL, 0.00005);
    const spanLat = Math.max(maxLat - minLat, 0.00005);
    const scale = Math.min((W * 0.78) / spanLon, (H * 0.78) / spanLat);
    const cx = (minLon + maxLon) / 2;
    const cy = (minLat + maxLat) / 2;
    const proj = (pt: Position): [number, number] => [
      W / 2 + (pt[0] - cx) * cosL * scale,
      H / 2 - (pt[1] - cy) * scale,
    ];
    return { W, H, parts, proj };
  }, [parcel]);

  if (!geo) return null;

  return (
    <div className="bg-ms-surface-secondary p-2">
      <svg
        viewBox={`0 0 ${geo.W} ${geo.H}`}
        className="w-full h-32 block"
        role="img"
        aria-label={`Vector map preview for ${parcel.revision.alias}`}
      >
        {geo.parts.map((poly, idx) => {
          const d = poly
            .map((ring) => {
              const pts = ring.map((pt) => geo.proj(pt).map((n) => n.toFixed(1)).join(','));
              return `M ${pts.join(' L ')} Z`;
            })
            .join(' ');
          return (
            <path
              key={idx}
              d={d}
              fill="rgba(36, 81, 166, 0.16)"
              fillRule="evenodd"
              stroke="#2451a6"
              strokeWidth={2}
            />
          );
        })}
      </svg>
    </div>
  );
}

export const ClientPortalSurface: React.FC<ClientPortalSurfaceProps> = ({
  workspaceId = 'ws-meridian',
  clients,
  selectedClientId,
  onSelectClientId,
  shareGrants,
  parcels,
  projects = [],
  areaUnit,
  onAddShareComment,
  onReturnToWorkspace,
}) => {
  const activeClient =
    clients.find((c) => c.id === selectedClientId) ?? clients[0] ?? null;

  const activeShares = useMemo(
    () => (activeClient ? getActiveClientShares(shareGrants, activeClient.id) : []),
    [shareGrants, activeClient]
  );

  const clientProjects = useMemo(
    () => (activeClient ? projects.filter((p) => p.clientId === activeClient.id) : []),
    [projects, activeClient]
  );

  const clientInvoices = useMemo(() => {
    if (!activeClient) return [];
    const all = loadInvoices(workspaceId);
    return all.filter(
      (i) =>
        i.clientId === activeClient.id ||
        i.clientName.toLowerCase() === activeClient.name.toLowerCase()
    );
  }, [workspaceId, activeClient]);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentDecision, setCommentDecision] = useState<
    Record<string, ClientShareComment['decision']>
  >({});

  const handleDownloadSharedBoundary = async (grant: ShareGrantRecord) => {
    const parcel = parcels.find((p) => p.revision.parcelId === grant.parcelId);
    if (!parcel) return;
    setDownloadingId(`${grant.id}-json`);
    try {
      const pkg = await buildBoundaryExportPackage(parcel.revision, 3);
      const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${parcel.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-boundary-v1.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadShapefile = async (grant: ShareGrantRecord) => {
    const parcel = parcels.find((p) => p.revision.parcelId === grant.parcelId);
    if (!parcel) return;
    setDownloadingId(`${grant.id}-shp`);
    try {
      const { zipBytes, fileName } = await exportParcelsToShapefileZip(
        [parcel],
        parcel.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '_')
      );
      const blob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadDxf = (grant: ShareGrantRecord) => {
    const parcel = parcels.find((p) => p.revision.parcelId === grant.parcelId);
    if (!parcel) return;
    const dxf = exportParcelsToDxf([parcel]);
    const blob = new Blob([dxf.dxfText], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${parcel.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.dxf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitClientFeedback = (grant: ShareGrantRecord) => {
    const text = (commentDrafts[grant.id] ?? '').trim();
    if (!text || !activeClient || !onAddShareComment) return;
    onAddShareComment(grant.id, {
      id: `cmt-${Date.now().toString(36)}`,
      authorName: activeClient.name,
      message: text,
      decision: commentDecision[grant.id] ?? 'comment',
      createdAtUtc: new Date().toISOString(),
    });
    setCommentDrafts((prev) => ({ ...prev, [grant.id]: '' }));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={activeClient ? `${activeClient.name} — Client Portal` : 'Client Portal'}
        description="Authorised read-only portal displaying shared survey deliverables, project milestones, invoices, and client review sign-off."
        actions={
          <>
            <select
              aria-label="Preview client portal as"
              value={activeClient?.id ?? ''}
              onChange={(e) => onSelectClientId(e.target.value)}
              className="h-8 px-2.5 text-xs text-ms-ink"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  Client: {c.name}
                </option>
              ))}
            </select>
            <Button variant="outline" size="sm" onClick={onReturnToWorkspace}>
              <ExternalLink className="w-3.5 h-3.5" />
              Return to Workspace
            </Button>
          </>
        }
      />

      {/* Shared Parcel Deliverables */}
      {activeShares.length === 0 ? (
        <div className="bg-ms-surface">
          <EmptyState
            title="No active shared revisions"
            description="No survey revisions are currently shared with this client, or previous shares have been revoked."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {activeShares.map((grant) => {
            const parcel = parcels.find((p) => p.revision.parcelId === grant.parcelId);
            return (
              <div key={grant.id} className="bg-ms-surface p-4 space-y-3 text-[12.5px]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-ms-ink truncate">
                      {grant.parcelAlias}
                    </h2>
                    <div className="font-mono text-[11px] text-ms-muted mt-0.5">
                      Rev {grant.revisionId.slice(0, 12)}… · Shared by {grant.grantedBy} · Expires{' '}
                      {grant.expiresAtUtc.slice(0, 10)}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-ms-brand shrink-0">
                    {parcel ? formatArea(parcel.revision.metrics.netM2, areaUnit) : '—'}
                  </span>
                </div>

                {parcel && <ParcelThumbSvg parcel={parcel} />}

                {parcel && (
                  <dl className="grid grid-cols-3 gap-2 bg-ms-surface-secondary p-2.5 text-xs">
                    <div>
                      <dt className="text-ms-muted">Perimeter</dt>
                      <dd className="font-mono tabular-nums text-ms-ink font-medium mt-0.5">
                        {parcel.revision.metrics.outerM.toFixed(1)} m
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ms-muted">Capture</dt>
                      <dd className="text-ms-ink font-medium truncate mt-0.5">
                        {parcel.revision.methods.join(', ')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ms-muted">Access</dt>
                      <dd className="text-ms-ink font-medium mt-0.5">
                        {grant.scope === 'view_and_download' ? 'View + Download' : 'View Only'}
                      </dd>
                    </div>
                  </dl>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-ms-muted">
                    Indicative survey delivery — not a statutory title deed.
                  </span>
                  {grant.scope === 'view_and_download' && parcel ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={downloadingId === `${grant.id}-shp`}
                        onClick={() => handleDownloadShapefile(grant)}
                      >
                        <FileArchive className="w-3.5 h-3.5" />
                        .shp.zip
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDownloadDxf(grant)}
                      >
                        <Download className="w-3.5 h-3.5" />
                        DXF
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={downloadingId === `${grant.id}-json`}
                        onClick={() => handleDownloadSharedBoundary(grant)}
                      >
                        <Download className="w-3.5 h-3.5" />
                        JSON
                      </Button>
                    </div>
                  ) : (
                    <StatusIndicator status="active" label="View-only scope" />
                  )}
                </div>

                {/* Client Comments & Sign-Off */}
                <div className="bg-ms-surface-secondary/60 p-2.5 space-y-2 text-xs">
                  <div className="font-semibold text-ms-ink flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-ms-brand" />
                    Client Review &amp; Sign-Off ({grant.clientComments?.length ?? 0})
                  </div>
                  {(grant.clientComments?.length ?? 0) > 0 && (
                    <div className="space-y-1.5">
                      {grant.clientComments!.map((c) => (
                        <div key={c.id} className="bg-ms-surface p-2 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-ms-ink">{c.authorName}</span>
                            <Badge
                              tone={
                                c.decision === 'approved_by_client'
                                  ? 'success'
                                  : c.decision === 'change_requested'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {c.decision.replace(/_/g, ' ')}
                            </Badge>
                          </div>
                          <div className="text-ms-secondary">{c.message}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {onAddShareComment && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <select
                        value={commentDecision[grant.id] ?? 'comment'}
                        onChange={(e) =>
                          setCommentDecision((prev) => ({
                            ...prev,
                            [grant.id]: e.target.value as ClientShareComment['decision'],
                          }))
                        }
                        className="h-7 px-2 text-[11.5px]"
                      >
                        <option value="comment">Comment</option>
                        <option value="approved_by_client">Client Sign-Off</option>
                        <option value="change_requested">Request Clarification</option>
                      </select>
                      <input
                        type="text"
                        value={commentDrafts[grant.id] ?? ''}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({ ...prev, [grant.id]: e.target.value }))
                        }
                        placeholder="Add sign-off remark or question…"
                        className="flex-1 min-w-[160px] h-7 px-2 text-[11.5px]"
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => submitClientFeedback(grant)}
                      >
                        Post
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Client Projects & Invoices Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        <div className="bg-ms-surface overflow-hidden">
          <div className="px-3.5 py-2.5 bg-ms-surface-secondary/70 font-semibold text-ms-ink flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-ms-brand" />
            Assigned Survey Projects ({clientProjects.length})
          </div>
          {clientProjects.length === 0 ? (
            <div className="p-4 text-ms-muted">No active projects linked to this client.</div>
          ) : (
            <div className="divide-y divide-ms-surface-secondary">
              {clientProjects.map((proj) => {
                const done = proj.tasks.filter((t) => t.done).length;
                return (
                  <div key={proj.id} className="p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ms-ink">
                        {proj.code} — {proj.title}
                      </span>
                      <Badge tone={proj.status === 'delivered' ? 'success' : 'brand'}>
                        {proj.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-ms-muted">
                      Lead: {proj.leadSurveyor} · Due {proj.dueDate} · Milestones: {done}/
                      {proj.tasks.length}
                    </div>
                    <div className="space-y-1 pt-1">
                      {proj.tasks.map((t) => (
                        <div key={t.id} className="flex items-center gap-1.5 text-[11.5px]">
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              t.done ? 'text-ms-success' : 'text-ms-muted/50'
                            }`}
                          />
                          <span className={t.done ? 'line-through text-ms-muted' : 'text-ms-ink'}>
                            {t.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-ms-surface overflow-hidden">
          <div className="px-3.5 py-2.5 bg-ms-surface-secondary/70 font-semibold text-ms-ink flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5 text-ms-brand" />
            Client Statements &amp; Invoices ({clientInvoices.length})
          </div>
          {clientInvoices.length === 0 ? (
            <div className="p-4 text-ms-muted">No invoices recorded for this client yet.</div>
          ) : (
            <div className="divide-y divide-ms-surface-secondary">
              {clientInvoices.map((inv) => {
                const paid = inv.amountPaid ?? (inv.status === 'paid' ? inv.grandTotal : 0);
                const bal = Math.max(0, inv.grandTotal - paid);
                return (
                  <div
                    key={inv.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-mono font-semibold text-ms-ink">{inv.invoiceNumber}</div>
                      <div className="text-[11px] text-ms-muted">
                        Issued {inv.issuedDate} · Due {inv.dueDate}
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-semibold text-ms-ink">
                        {inv.currency} {inv.grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </div>
                      <div className="text-[11px] text-ms-muted">
                        {bal <= 0.01 ? 'Paid in full' : `Balance ${inv.currency} ${bal.toFixed(2)}`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface PlatformOperatorSurfaceProps {
  currentRole: WorkspaceRole;
  workspaces: WorkspaceTenant[];
  modules: ModuleRegistryItem[];
  members?: WorkspaceMemberRecord[];
  auditEvents: AuditEventRecord[];
  onToggleModule: (moduleKey: string) => void;
  onUpdateModuleTier: (moduleKey: string, tier: SaasTierId) => void;
  onUpdateWorkspaceTier: (workspaceId: string, tier: SaasTierId) => void;
  onCreateWorkspace?: (workspace: WorkspaceTenant) => void;
  onToggleWorkspaceStatus?: (workspaceId: string) => void;
  onReturnToWorkspace: () => void;
}

const TIER_MONTHLY_MRR: Record<SaasTierId, number> = {
  personal: 0,
  professional: 49,
  business: 149,
  enterprise: 399,
};

export const PlatformOperatorSurface: React.FC<PlatformOperatorSurfaceProps> = ({
  currentRole,
  workspaces,
  modules,
  members = [],
  auditEvents,
  onToggleModule,
  onUpdateModuleTier,
  onUpdateWorkspaceTier,
  onCreateWorkspace,
  onToggleWorkspaceStatus,
  onReturnToWorkspace,
}) => {
  const [showNewWs, setShowNewWs] = useState(false);
  const [wsName, setWsName] = useState('');
  const [wsCountry, setWsCountry] = useState('Uganda');
  const [wsTier, setWsTier] = useState<SaasTierId>('professional');
  const [healthResult, setHealthResult] = useState<string | null>(null);

  if (!isPlatformOperator(currentRole)) {
    return (
      <div className="bg-ms-surface p-10 text-center space-y-3">
        <Lock className="w-6 h-6 text-ms-error mx-auto" />
        <h1 className="text-base font-semibold text-ms-ink">
          Platform Operator Console Restricted
        </h1>
        <p className="text-[13px] text-ms-secondary max-w-md mx-auto">
          Access denied by default. The Platform Operator Console requires the{' '}
          <code className="font-mono text-ms-ink">platform_superadmin</code> role.
        </p>
        <div className="pt-1">
          <Button variant="primary" onClick={onReturnToWorkspace}>
            Return to Subscriber Workspace
          </Button>
        </div>
      </div>
    );
  }

  const totalMrr = workspaces
    .filter((w) => w.status === 'active')
    .reduce((sum, w) => sum + (TIER_MONTHLY_MRR[w.tier] ?? 0), 0);

  const handleAddWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim() || !onCreateWorkspace) return;
    const slug = wsName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const created: WorkspaceTenant = {
      id: `ws-${Date.now().toString(36)}`,
      slug: slug || `tenant-${Date.now().toString(36)}`,
      name: wsName.trim(),
      experience: wsTier === 'personal' ? 'personal' : 'professional',
      tier: wsTier,
      country: wsCountry.trim() || 'Uganda',
      defaultUnit: 'acres',
      seatCount: 1,
      seatLimit:
        wsTier === 'enterprise' ? 50 : wsTier === 'business' ? 12 : wsTier === 'professional' ? 5 : 1,
      activeParcelsCount: 0,
      status: 'active',
      settings: defaultSettingsFor(wsName.trim(), 'SRB-NEW', wsCountry.trim() || 'Uganda'),
    };
    onCreateWorkspace(created);
    setWsName('');
    setShowNewWs(false);
  };

  const handleRunHealthCheck = async () => {
    try {
      const res = await fetch('/api/v1/health');
      const data = await res.json();
      setHealthResult(
        `HTTP ${res.status} · API ${data.version ?? 'v1'} · DB: ${data.database ?? 'configured'} · Time: ${data.timestamp ?? new Date().toISOString()}`
      );
    } catch {
      setHealthResult('Health probe unreachable (running in offline browser mode).');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Platform Operator Console"
        description="Manage tenant organisations, seat capacity, versioned modules, cross-tenant members, and live system health."
        actions={
          <div className="flex items-center gap-2">
            <MarkstoneLogo />
            <Button variant="outline" size="sm" onClick={handleRunHealthCheck}>
              <Activity className="w-3.5 h-3.5" />
              Check API &amp; DB Health
            </Button>
            <Button variant="outline" size="sm" onClick={onReturnToWorkspace}>
              Exit Console
            </Button>
          </div>
        }
      />

      {healthResult && (
        <NoticeBanner tone="success" onDismiss={() => setHealthResult(null)}>
          {healthResult}
        </NoticeBanner>
      )}

      {/* Platform KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-ms-surface p-3.5">
          <div className="text-ms-muted">Active Tenants</div>
          <div className="text-lg font-mono font-bold text-ms-ink mt-0.5">
            {workspaces.filter((w) => w.status === 'active').length} / {workspaces.length}
          </div>
        </div>
        <div className="bg-ms-surface p-3.5">
          <div className="text-ms-muted">Estimated Platform MRR</div>
          <div className="text-lg font-mono font-bold text-ms-brand mt-0.5">
            ${totalMrr.toLocaleString()}/mo
          </div>
        </div>
        <div className="bg-ms-surface p-3.5">
          <div className="text-ms-muted">Registered Staff Seats</div>
          <div className="text-lg font-mono font-bold text-ms-ink mt-0.5">{members.length}</div>
        </div>
        <div className="bg-ms-surface p-3.5">
          <div className="text-ms-muted">Enabled Modules</div>
          <div className="text-lg font-mono font-bold text-ms-ink mt-0.5">
            {modules.filter((m) => m.enabled).length} / {modules.length}
          </div>
        </div>
      </div>

      {/* Tenant Workspaces */}
      <section className="bg-ms-surface overflow-hidden">
        <div className="px-4 py-2.5 bg-ms-surface-secondary/70 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
          <span className="font-semibold text-ms-ink inline-flex items-center gap-2">
            <Building2 className="w-4 h-4 text-ms-brand" />
            Tenant Workspaces ({workspaces.length})
          </span>
          {onCreateWorkspace && (
            <Button variant="primary" size="sm" onClick={() => setShowNewWs((v) => !v)}>
              <Plus className="w-3.5 h-3.5" />
              New Tenant Workspace
            </Button>
          )}
        </div>

        {showNewWs && onCreateWorkspace && (
          <form
            onSubmit={handleAddWorkspace}
            className="p-3 bg-ms-surface-secondary grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
          >
            <input
              type="text"
              required
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder="Organisation name"
              className="h-8 px-2.5"
            />
            <input
              type="text"
              value={wsCountry}
              onChange={(e) => setWsCountry(e.target.value)}
              placeholder="Country"
              className="h-8 px-2.5"
            />
            <select
              value={wsTier}
              onChange={(e) => setWsTier(e.target.value as SaasTierId)}
              className="h-8 px-2 capitalize"
            >
              <option value="personal">Personal</option>
              <option value="professional">Professional</option>
              <option value="business">Business</option>
              <option value="enterprise">Enterprise</option>
            </select>
            <div className="flex gap-1.5">
              <Button type="submit" variant="primary" size="sm" className="flex-1">
                Create Tenant
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setShowNewWs(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-ms-surface-secondary text-ms-secondary">
                <th className="py-2 px-3 font-medium">Organisation</th>
                <th className="py-2 px-3 font-medium">Country</th>
                <th className="py-2 px-3 font-medium">Seats</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 px-3 font-medium">Plan Entitlement Tier</th>
                <th className="py-2 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ms-surface-secondary">
              {workspaces.map((ws) => (
                <tr key={ws.id} className="hover:bg-ms-surface-hover">
                  <td className="py-2 px-3">
                    <div className="font-medium text-ms-ink">{ws.name}</div>
                    <div className="font-mono text-[11px] text-ms-muted">{ws.slug}</div>
                  </td>
                  <td className="py-2 px-3 text-ms-secondary">{ws.country}</td>
                  <td className="py-2 px-3 font-mono tabular-nums text-ms-ink">
                    {ws.seatCount} / {ws.seatLimit ?? '∞'}
                  </td>
                  <td className="py-2 px-3">
                    <Badge tone={ws.status === 'active' ? 'success' : 'error'}>
                      {ws.status}
                    </Badge>
                  </td>
                  <td className="py-2 px-3">
                    <select
                      aria-label={`Plan tier for ${ws.name}`}
                      value={ws.tier}
                      onChange={(e) =>
                        onUpdateWorkspaceTier(ws.id, e.target.value as SaasTierId)
                      }
                      className="h-7 px-2 text-xs text-ms-ink capitalize"
                    >
                      <option value="personal">Personal ($0)</option>
                      <option value="professional">Professional ($49)</option>
                      <option value="business">Business ($149)</option>
                      <option value="enterprise">Enterprise ($399)</option>
                    </select>
                  </td>
                  <td className="py-2 px-3 text-right">
                    {onToggleWorkspaceStatus && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onToggleWorkspaceStatus(ws.id)}
                      >
                        {ws.status === 'active' ? 'Suspend' : 'Activate'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Versioned Module Registry */}
      <section className="bg-ms-surface overflow-hidden">
        <div className="px-4 py-2.5 bg-ms-surface-secondary/70 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
          <span className="font-semibold text-ms-ink inline-flex items-center gap-2">
            <Sliders className="w-4 h-4 text-ms-brand" />
            Versioned Module Registry ({modules.filter((m) => m.enabled).length}/{modules.length}{' '}
            enabled)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-ms-surface-secondary text-ms-secondary">
                <th className="py-2 px-3 font-medium">Module</th>
                <th className="py-2 px-3 font-medium">Group</th>
                <th className="py-2 px-3 font-medium">Min Tier</th>
                <th className="py-2 px-3 font-medium">RBAC</th>
                <th className="py-2 px-3 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ms-surface-secondary">
              {modules.map((mod) => (
                <tr key={mod.key} className="hover:bg-ms-surface-hover">
                  <td className="py-2 px-3">
                    <div className="font-medium text-ms-ink">
                      {mod.name}{' '}
                      <span className="font-mono text-[11px] text-ms-muted">v{mod.version}</span>
                    </div>
                    <div className="text-[11px] text-ms-secondary">{mod.description}</div>
                  </td>
                  <td className="py-2 px-3 text-ms-secondary whitespace-nowrap">{mod.group}</td>
                  <td className="py-2 px-3">
                    <select
                      aria-label={`Minimum plan tier for ${mod.name}`}
                      value={mod.minTier}
                      onChange={(e) =>
                        onUpdateModuleTier(mod.key, e.target.value as SaasTierId)
                      }
                      className="h-7 px-2 text-xs text-ms-ink capitalize"
                    >
                      <option value="personal">Personal</option>
                      <option value="professional">Professional</option>
                      <option value="business">Business</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px] text-ms-secondary">
                    {mod.requiredPermissions.length > 0
                      ? mod.requiredPermissions.join(', ')
                      : 'member'}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => onToggleModule(mod.key)}
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        mod.enabled ? 'text-ms-brand' : 'text-ms-muted'
                      }`}
                    >
                      {mod.enabled ? (
                        <>
                          <ToggleRight className="w-5 h-5" />
                          Enabled
                        </>
                      ) : (
                        <>
                          <ToggleLeft className="w-5 h-5" />
                          Disabled
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cross-Tenant Staff Directory + Audit Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <section className="bg-ms-surface overflow-hidden">
          <div className="px-4 py-2.5 bg-ms-surface-secondary/70 font-semibold text-xs text-ms-ink flex items-center gap-2">
            <Users className="w-4 h-4 text-ms-brand" />
            Cross-Tenant Member Directory ({members.length})
          </div>
          <div className="divide-y divide-ms-surface-secondary text-xs max-h-64 overflow-y-auto">
            {members.map((m) => (
              <div key={m.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-ms-ink truncate">{m.fullName}</div>
                  <div className="text-[11px] text-ms-muted truncate">
                    {m.email} · {m.workspaceId}
                  </div>
                </div>
                <Badge tone="neutral">{ROLE_LABELS[m.role]}</Badge>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-ms-surface overflow-hidden">
          <div className="px-4 py-2.5 bg-ms-surface-secondary/70 font-semibold text-xs text-ms-ink flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-ms-brand" />
            Recent Platform Audit Events ({auditEvents.length})
          </div>
          <div className="divide-y divide-ms-surface-secondary text-xs max-h-64 overflow-y-auto">
            {auditEvents.slice(0, 10).map((ev) => (
              <div key={ev.id} className="px-3.5 py-2 flex items-center justify-between gap-3">
                <div className="min-w-0 truncate">
                  <span className="font-mono text-ms-brand">{ev.action}</span>
                  <span className="text-ms-muted mx-1.5">·</span>
                  <span className="text-ms-ink">{ev.summary}</span>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-ms-muted shrink-0">
                  {ev.timestampUtc.slice(0, 19).replace('T', ' ')}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
