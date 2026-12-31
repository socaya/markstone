import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Briefcase,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileArchive,
  Layers,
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
import { fetchWithSession } from '../engine/apiSession';
import {
  CURRENCY_META,
  computePriceSummary,
  createDraftPriceVersion,
  getActivePriceVersion,
  loadAuthoritativePackages,
  loadAuthoritativePriceVersions,
  saveAuthoritativePackages,
  saveAuthoritativePriceVersions,
  subscribeCommercialCatalogue,
  transitionPriceVersion,
  updateCommercialPackage,
  type CommercialPackageDefinition,
  type PriceVersionRecord,
  type PriceVersionStatus,
  type SupportedCurrency,
} from '../engine/commercialCatalogue';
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
  InfoHint,
  MarkstoneLogo,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
} from './ui/DesignSystem';
import { Dialog } from './ui/Dialog';
import { Table } from './ui/Table';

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
              fill="rgba(255, 101, 0, 0.16)"
              fillRule="evenodd"
              stroke="#FF6500"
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
              <div key={grant.id} className="bg-ms-surface p-4 space-y-3 text-[13px]">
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
                  <span className="font-mono tabular-nums font-semibold text-ms-link shrink-0">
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
                    <MessageSquare className="w-3.5 h-3.5 text-ms-link" />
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
                        className="h-7 px-2 text-[12px]"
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
                        className="flex-1 min-w-[160px] h-7 px-2 text-[12px]"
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
            <Briefcase className="w-3.5 h-3.5 text-ms-link" />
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
                        <div key={t.id} className="flex items-center gap-1.5 text-[12px]">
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
            <Receipt className="w-3.5 h-3.5 text-ms-link" />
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

const TIER_TO_PACKAGE_CODE: Record<SaasTierId, CommercialPackageDefinition['code']> = {
  personal: 'personal',
  professional: 'solo',
  business: 'practice',
  enterprise: 'enterprise',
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

  // Section 6: Product Catalogue -> Packages & Price Settings state
  const [packages, setPackages] = useState<CommercialPackageDefinition[]>(() =>
    loadAuthoritativePackages()
  );
  const [priceVersions, setPriceVersions] = useState<PriceVersionRecord[]>(() =>
    loadAuthoritativePriceVersions()
  );
  const [editingPkgCode, setEditingPkgCode] = useState<CommercialPackageDefinition['code'] | null>(
    null
  );
  const [pkgName, setPkgName] = useState('');
  const [pkgAudience, setPkgAudience] = useState('');
  const [pkgTagline, setPkgTagline] = useState('');
  const [pkgSeatLimit, setPkgSeatLimit] = useState('10');
  const [pkgParcelLimitLabel, setPkgParcelLimitLabel] = useState('');
  const [pkgApiQuota, setPkgApiQuota] = useState('25000');
  const [pkgApiQuotaLabel, setPkgApiQuotaLabel] = useState('');
  const [pkgHighlightsText, setPkgHighlightsText] = useState('');
  const [pkgFeatured, setPkgFeatured] = useState(false);
  const [pkgActive, setPkgActive] = useState(true);
  const [pkgNotice, setPkgNotice] = useState<string | null>(null);
  const [pkgError, setPkgError] = useState<string | null>(null);

  const [showNewPriceModal, setShowNewPriceModal] = useState(false);
  const [pvPackage, setPvPackage] = useState<CommercialPackageDefinition['code']>('solo');
  const [pvCurrency, setPvCurrency] = useState<SupportedCurrency>('USD');
  const [pvMonthlyMajor, setPvMonthlyMajor] = useState('29');
  const [pvAnnualTotalMajor, setPvAnnualTotalMajor] = useState('288');
  const [pvEffectiveFrom, setPvEffectiveFrom] = useState('2027-01-01T00:00:00Z');
  const [pvNotes, setPvNotes] = useState('');
  const [pvNotice, setPvNotice] = useState<string | null>(null);
  const [pvError, setPvError] = useState<string | null>(null);
  const [billingEventId, setBillingEventId] = useState('evt-sandbox-001');
  const [billingResult, setBillingResult] = useState<string | null>(null);

  useEffect(() => {
    const syncLocal = () => {
      setPackages(loadAuthoritativePackages());
      setPriceVersions(loadAuthoritativePriceVersions());
    };
    const unsubscribe = subscribeCommercialCatalogue(syncLocal);
    fetchWithSession('/api/v1/operator/price-versions')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (data: {
          packages?: CommercialPackageDefinition[];
          priceVersions?: PriceVersionRecord[];
        } | null) => {
          if (data?.packages?.length) {
            setPackages(data.packages);
            saveAuthoritativePackages(data.packages);
          }
          if (data?.priceVersions?.length) {
            setPriceVersions(data.priceVersions);
            saveAuthoritativePriceVersions(data.priceVersions);
          }
        }
      )
      .catch(() => {});
    return unsubscribe;
  }, []);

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

  const openEditPackageModal = (pkg: CommercialPackageDefinition) => {
    setPkgError(null);
    setEditingPkgCode(pkg.code);
    setPkgName(pkg.name);
    setPkgAudience(pkg.audienceLabel ?? '');
    setPkgTagline(pkg.tagline);
    setPkgSeatLimit(String(pkg.seatLimit));
    setPkgParcelLimitLabel(pkg.parcelLimitLabel);
    setPkgApiQuota(String(pkg.apiMonthlyQuota));
    setPkgApiQuotaLabel(pkg.apiQuotaLabel);
    setPkgHighlightsText(pkg.highlights.join('\n'));
    setPkgFeatured(Boolean(pkg.featured));
    setPkgActive(pkg.active);
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPkgCode) return;
    setPkgError(null);
    setPkgNotice(null);
    const highlights = pkgHighlightsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const patch = {
      name: pkgName.trim(),
      audienceLabel: pkgAudience.trim(),
      tagline: pkgTagline.trim(),
      seatLimit: Number(pkgSeatLimit),
      parcelLimitLabel: pkgParcelLimitLabel.trim(),
      apiMonthlyQuota: Number(pkgApiQuota),
      apiQuotaLabel: pkgApiQuotaLabel.trim(),
      highlights,
      featured: pkgFeatured,
      active: pkgActive,
    };
    const result = updateCommercialPackage(packages, editingPkgCode, patch);
    if (!result.ok) {
      setPkgError(result.error);
      return;
    }
    setPackages(result.packages);
    saveAuthoritativePackages(result.packages);
    setEditingPkgCode(null);
    setPkgNotice(
      `Published "${result.updated.name}" live across Public SaaS Pricing, Plan-First Onboarding, and Workspace Billing.`
    );

    void fetchWithSession(`/api/v1/operator/packages/${editingPkgCode}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {});
  };

  const getTierMonthlyUsd = (tier: SaasTierId): number => {
    const pv = getActivePriceVersion(priceVersions, TIER_TO_PACKAGE_CODE[tier], 'USD');
    return pv ? pv.monthlyMinorUnits / 100 : 0;
  };

  const totalMrr = workspaces
    .filter((w) => w.status === 'active')
    .reduce((sum, w) => sum + getTierMonthlyUsd(w.tier), 0);

  const handleCreateDraftPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    setPvError(null);
    setPvNotice(null);
    const meta = CURRENCY_META[pvCurrency];
    const mult = Math.pow(10, meta.minorUnitExponent);
    const monthlyMinorUnits = Math.round(Number(pvMonthlyMajor) * mult);
    const annualTotalMinorUnits = Math.round(Number(pvAnnualTotalMajor) * mult);

    const created = createDraftPriceVersion({
      versions: priceVersions,
      packageCode: pvPackage,
      currency: pvCurrency,
      monthlyMinorUnits,
      annualTotalMinorUnits,
      effectiveFromUtc: pvEffectiveFrom.trim(),
      notes: pvNotes.trim(),
    });
    if (!created.ok) {
      setPvError(created.error);
      return;
    }
    setPriceVersions(created.versions);
    saveAuthoritativePriceVersions(created.versions);
    setPvNotes('');
    setShowNewPriceModal(false);
    setPvNotice(`Created Draft Price Version ${created.version.id} (${pvPackage} · ${pvCurrency}).`);

    // Mirror to backend when server is reachable
    void fetchWithSession('/api/v1/operator/price-versions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageCode: pvPackage,
        currency: pvCurrency,
        monthlyMinorUnits,
        annualTotalMinorUnits,
        effectiveFromUtc: pvEffectiveFrom.trim(),
        notes: pvNotes.trim(),
      }),
    }).catch(() => {});
  };

  const handleTransitionPrice = (versionId: string, nextStatus: PriceVersionStatus) => {
    setPvError(null);
    const res = transitionPriceVersion({
      versions: priceVersions,
      versionId,
      nextStatus,
      actorName: 'Platform Operator',
    });
    if (!res.ok) {
      setPvError(res.error);
      return;
    }
    setPriceVersions(res.versions);
    saveAuthoritativePriceVersions(res.versions);
    setPvNotice(
      `Price version ${res.updated.id} transitioned to "${nextStatus}"${nextStatus === 'active' ? ' and synced live to SaaS Pricing.' : '.'}`
    );

    void fetchWithSession(`/api/v1/operator/price-versions/${encodeURIComponent(versionId)}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStatus: nextStatus }),
    }).catch(() => {});
  };

  const handleSendSandboxBillingEvent = async () => {
    setBillingResult(null);
    try {
      const res = await fetchWithSession('/api/v1/billing/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: billingEventId.trim() || `evt-${Date.now().toString(36)}`,
          workspaceId: workspaces[0]?.id ?? 'ws-meridian',
          provider: 'sandbox',
          eventType: 'subscription.renewed',
          payload: { source: 'operator-console-sandbox' },
        }),
      });
      const data = (await res.json()) as {
        eventId?: string;
        duplicate?: boolean;
        applied?: boolean;
        message?: string;
      };
      if (!res.ok) {
        setBillingResult(data.message ?? 'Billing webhook failed.');
      } else {
        setBillingResult(
          data.duplicate
            ? `Idempotent replay detected: event "${data.eventId}" was already processed and ignored.`
            : `Processed sandbox subscription event "${data.eventId}" (isolated from client surveying invoices).`
        );
      }
    } catch {
      setBillingResult('Billing webhook endpoint unreachable in offline browser mode.');
    }
  };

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
          <div className="text-lg font-mono font-bold text-ms-link mt-0.5">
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
        <div className="px-4 py-2.5 bg-ms-surface-secondary/70 flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="font-semibold text-ms-ink inline-flex items-center gap-2">
            <Building2 className="w-4 h-4 text-ms-link" />
            Tenant Workspaces ({workspaces.length})
          </span>
          {onCreateWorkspace && (
            <Button variant="primary" size="sm" onClick={() => setShowNewWs(true)}>
              <Plus className="w-3.5 h-3.5" />
              New Tenant Workspace
            </Button>
          )}
        </div>

        <Dialog
          open={Boolean(showNewWs && onCreateWorkspace)}
          onClose={() => setShowNewWs(false)}
          title="Create Tenant Workspace"
          description="Provision a new isolated subscriber workspace on the Markstone platform."
          size="md"
          footer={
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setShowNewWs(false)}>
                Cancel
              </Button>
              <Button type="submit" form="new-tenant-ws-form" variant="primary" size="sm">
                Create Tenant
              </Button>
            </>
          }
        >
          <form id="new-tenant-ws-form" onSubmit={handleAddWorkspace} className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="text-ms-secondary font-medium">Organisation Name *</span>
              <input
                type="text"
                required
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="e.g., Nile Geomatics Associates"
                className="w-full h-9 px-2.5"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-ms-secondary font-medium">Country</span>
                <input
                  type="text"
                  value={wsCountry}
                  onChange={(e) => setWsCountry(e.target.value)}
                  placeholder="Uganda"
                  className="w-full h-9 px-2.5"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-ms-secondary font-medium">Plan Entitlement Tier</span>
                <select
                  value={wsTier}
                  onChange={(e) => setWsTier(e.target.value as SaasTierId)}
                  className="w-full h-9 px-2 capitalize"
                >
                  <option value="personal">Personal</option>
                  <option value="professional">Solo / Professional</option>
                  <option value="business">Practice / Business</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </label>
            </div>
          </form>
        </Dialog>

        <Table<WorkspaceTenant>
          dense
          paginate
          defaultPageSize={25}
          tableId="surfaces.workspaces"
          columnVisibilityToggle
          rows={workspaces}
          rowKey={(ws) => ws.id}
          columns={[
            {
              id: 'organisation',
              header: 'Organisation',
              sortable: true,
              sortKey: (ws) => ws.name,
              cell: (ws) => (
                <>
                  <div className="font-medium text-ms-ink">{ws.name}</div>
                  <div className="font-mono text-[11px] text-ms-muted">{ws.slug}</div>
                </>
              ),
            },
            {
              id: 'country',
              header: 'Country',
              sortable: true,
              sortKey: (ws) => ws.country,
              cell: (ws) => <span className="text-ms-secondary">{ws.country}</span>,
            },
            {
              id: 'seats',
              header: 'Seats',
              numeric: true,
              sortable: true,
              sortKey: (ws) => ws.seatCount,
              cell: (ws) => (
                <>
                  {ws.seatCount} / {ws.seatLimit ?? '∞'}
                </>
              ),
            },
            {
              id: 'status',
              header: 'Status',
              sortable: true,
              sortKey: (ws) => ws.status,
              cell: (ws) => (
                <Badge tone={ws.status === 'active' ? 'success' : 'error'}>{ws.status}</Badge>
              ),
            },
            {
              id: 'tier',
              header: 'Plan Entitlement Tier',
              sortable: true,
              sortKey: (ws) => ws.tier,
              cell: (ws) => (
                <select
                  aria-label={`Plan tier for ${ws.name}`}
                  value={ws.tier}
                  onChange={(e) => onUpdateWorkspaceTier(ws.id, e.target.value as SaasTierId)}
                  className="h-7 px-2 text-xs text-ms-ink capitalize"
                >
                  <option value="personal">Personal (${getTierMonthlyUsd('personal')})</option>
                  <option value="professional">
                    Solo / Professional (${getTierMonthlyUsd('professional')})
                  </option>
                  <option value="business">
                    Practice / Business (${getTierMonthlyUsd('business')})
                  </option>
                  <option value="enterprise">
                    Enterprise (${getTierMonthlyUsd('enterprise')})
                  </option>
                </select>
              ),
            },
            {
              id: 'actions',
              header: '',
              align: 'right',
              cell: (ws) =>
                onToggleWorkspaceStatus && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onToggleWorkspaceStatus(ws.id)}
                  >
                    {ws.status === 'active' ? 'Suspend' : 'Activate'}
                  </Button>
                ),
            },
          ]}
        />
      </section>

      {/* Subscription Packages (Live SaaS & Platform Catalogue) */}
      <section className="bg-ms-surface overflow-hidden">
        <div className="px-4 py-2.5 bg-ms-surface-secondary/70 flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="font-semibold text-ms-ink inline-flex items-center gap-2">
            <Layers className="w-4 h-4 text-ms-link" />
            Subscription Packages — Live SaaS &amp; Platform Catalogue ({packages.length})
          </span>
          <span className="text-[11px] text-ms-muted">
            Edits publish live to Public SaaS Pricing, Plan-First Onboarding &amp; Workspace Billing
          </span>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {pkgNotice && (
            <NoticeBanner tone="success" onDismiss={() => setPkgNotice(null)}>
              {pkgNotice}
            </NoticeBanner>
          )}
          <Table<CommercialPackageDefinition>
            dense
            rows={packages}
            rowKey={(p) => p.code}
            columns={[
              {
                id: 'name',
                header: 'Package',
                cell: (p) => (
                  <div>
                    <div className="font-semibold text-ms-ink flex items-center gap-2">
                      <span>{p.name}</span>
                      {p.featured && <Badge tone="brand">Featured</Badge>}
                    </div>
                    <div className="text-[11px] text-ms-muted">
                      {p.audienceLabel || p.tagline}
                    </div>
                  </div>
                ),
              },
              {
                id: 'seats',
                header: 'Seats / Parcels',
                cell: (p) => (
                  <div className="font-mono text-[11px] text-ms-secondary">
                    <div>Up to {p.seatLimit} seat{p.seatLimit === 1 ? '' : 's'}</div>
                    <div>{p.parcelLimitLabel}</div>
                  </div>
                ),
              },
              {
                id: 'api',
                header: 'API Quota',
                cell: (p) => (
                  <span className="font-mono text-[11px] text-ms-secondary">{p.apiQuotaLabel}</span>
                ),
              },
              {
                id: 'tariff',
                header: 'Active USD / UGX',
                cell: (p) => {
                  const usd = getActivePriceVersion(priceVersions, p.code, 'USD');
                  const ugx = getActivePriceVersion(priceVersions, p.code, 'UGX');
                  return (
                    <div className="font-mono text-[11px] text-ms-ink">
                      <div>
                        USD: {usd ? `${computePriceSummary(usd).monthlyFormatted}/mo` : 'Custom'}
                      </div>
                      <div className="text-ms-muted">
                        UGX: {ugx ? `${computePriceSummary(ugx).monthlyFormatted}/mo` : '—'}
                      </div>
                    </div>
                  );
                },
              },
              {
                id: 'visibility',
                header: 'SaaS Visibility',
                cell: (p) => (
                  <Badge tone={p.active ? 'success' : 'neutral'}>
                    {p.active ? 'Published' : 'Hidden'}
                  </Badge>
                ),
              },
              {
                id: 'edit',
                header: '',
                align: 'right',
                cell: (p) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEditPackageModal(p)}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Package
                  </Button>
                ),
              },
            ]}
          />
        </div>

        <Dialog
          open={editingPkgCode !== null}
          onClose={() => setEditingPkgCode(null)}
          title={`Edit Subscription Package — ${pkgName || editingPkgCode || ''}`}
          description="Changes immediately sync to the public Markstone SaaS pricing schedule, plan-first workspace launch, and workspace billing."
          size="xl"
          footer={
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditingPkgCode(null)}>
                Cancel
              </Button>
              <Button type="submit" form="operator-edit-package-form" variant="primary" size="sm">
                Save &amp; Publish Live
              </Button>
            </>
          }
        >
          <form
            id="operator-edit-package-form"
            onSubmit={(e) => void handleSavePackage(e)}
            className="space-y-4 text-xs"
          >
            {pkgError && <NoticeBanner tone="error">{pkgError}</NoticeBanner>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-ms-secondary font-medium">Package Name *</span>
                <input
                  type="text"
                  required
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  className="w-full h-9 px-2.5 text-ms-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-ms-secondary font-medium">Audience Subtitle</span>
                <input
                  type="text"
                  value={pkgAudience}
                  onChange={(e) => setPkgAudience(e.target.value)}
                  placeholder="e.g., For multi-crew surveying & planning firms"
                  className="w-full h-9 px-2.5 text-ms-ink"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-ms-secondary font-medium">Package Tagline *</span>
              <input
                type="text"
                required
                value={pkgTagline}
                onChange={(e) => setPkgTagline(e.target.value)}
                className="w-full h-9 px-2.5 text-ms-ink"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-ms-secondary font-medium">Included Seat Limit *</span>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  required
                  value={pkgSeatLimit}
                  onChange={(e) => setPkgSeatLimit(e.target.value)}
                  className="w-full h-9 px-2.5 font-mono text-ms-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-ms-secondary font-medium">Parcel Capacity Label *</span>
                <input
                  type="text"
                  required
                  value={pkgParcelLimitLabel}
                  onChange={(e) => setPkgParcelLimitLabel(e.target.value)}
                  className="w-full h-9 px-2.5 text-ms-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-ms-secondary font-medium">Monthly API Quota</span>
                <input
                  type="number"
                  min={0}
                  value={pkgApiQuota}
                  onChange={(e) => setPkgApiQuota(e.target.value)}
                  className="w-full h-9 px-2.5 font-mono text-ms-ink"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-ms-secondary font-medium">API Quota Display Label</span>
              <input
                type="text"
                value={pkgApiQuotaLabel}
                onChange={(e) => setPkgApiQuotaLabel(e.target.value)}
                placeholder="e.g., 25,000 API calls / mo"
                className="w-full h-9 px-2.5 text-ms-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-ms-secondary font-medium">
                Package Highlights (one capability per line) *
              </span>
              <textarea
                rows={4}
                required
                value={pkgHighlightsText}
                onChange={(e) => setPkgHighlightsText(e.target.value)}
                className="w-full p-2.5 text-ms-ink font-sans"
              />
            </label>
            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pkgActive}
                  onChange={(e) => setPkgActive(e.target.checked)}
                />
                <span className="text-ms-ink font-medium">Published on Public SaaS &amp; Billing</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pkgFeatured}
                  onChange={(e) => setPkgFeatured(e.target.checked)}
                />
                <span className="text-ms-ink font-medium">Mark as Recommended Package</span>
              </label>
            </div>
          </form>
        </Dialog>
      </section>

      {/* Product Catalogue -> Price Settings (Authoritative Versioned Tariffs) */}
      <section className="bg-ms-surface overflow-hidden">
        <div className="px-4 py-2.5 bg-ms-surface-secondary/70 flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="font-semibold text-ms-ink inline-flex items-center gap-2">
            <Receipt className="w-4 h-4 text-ms-link" />
            Product Catalogue — Price Settings ({priceVersions.length} versions)
            <InfoHint
              label="Staged tariff governance"
              content="Prices are stored in exact integer minor units. Activating a version retires the prior active tariff for that package and currency and updates SaaS pricing live."
            />
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-ms-muted hidden sm:inline">
              Draft → Approved → Active → Retired
            </span>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setPvError(null);
                setShowNewPriceModal(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              New Price Version
            </Button>
          </div>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {pvNotice && (
            <NoticeBanner tone="success" onDismiss={() => setPvNotice(null)}>
              {pvNotice}
            </NoticeBanner>
          )}
          {pvError && (
            <NoticeBanner tone="error" onDismiss={() => setPvError(null)}>
              {pvError}
            </NoticeBanner>
          )}

          <Dialog
            open={showNewPriceModal}
            onClose={() => setShowNewPriceModal(false)}
            title="Create Multi-Currency Price Version"
            description="Draft a new tariff in USD, UGX, KES, or EUR. Approve and activate it to publish immediately on the public SaaS pricing page."
            size="lg"
            footer={
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowNewPriceModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" form="operator-new-price-form" variant="primary" size="sm">
                  Create Draft Version
                </Button>
              </>
            }
          >
            <form
              id="operator-new-price-form"
              onSubmit={(e) => void handleCreateDraftPrice(e)}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Package</span>
                  <select
                    value={pvPackage}
                    onChange={(e) =>
                      setPvPackage(e.target.value as CommercialPackageDefinition['code'])
                    }
                    className="w-full h-9 px-2.5 text-ms-ink"
                  >
                    {packages.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Currency</span>
                  <select
                    value={pvCurrency}
                    onChange={(e) => setPvCurrency(e.target.value as SupportedCurrency)}
                    className="w-full h-9 px-2.5 text-ms-ink"
                  >
                    {Object.values(CURRENCY_META).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label} ({c.minorUnitExponent} dec)
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Monthly Rate ({pvCurrency})</span>
                  <input
                    type="number"
                    min="0"
                    step={CURRENCY_META[pvCurrency].minorUnitExponent === 0 ? '1' : '0.01'}
                    value={pvMonthlyMajor}
                    onChange={(e) => setPvMonthlyMajor(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono text-ms-ink"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">
                    Annual Total ({pvCurrency} / full year)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step={CURRENCY_META[pvCurrency].minorUnitExponent === 0 ? '1' : '0.01'}
                    value={pvAnnualTotalMajor}
                    onChange={(e) => setPvAnnualTotalMajor(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono text-ms-ink"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Effective From (ISO UTC)</span>
                  <input
                    value={pvEffectiveFrom}
                    onChange={(e) => setPvEffectiveFrom(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono text-ms-ink"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Tariff Notes</span>
                  <input
                    value={pvNotes}
                    onChange={(e) => setPvNotes(e.target.value)}
                    placeholder="e.g., 2027 East Africa regional schedule"
                    className="w-full h-9 px-2.5 text-ms-ink"
                  />
                </label>
              </div>
            </form>
          </Dialog>

          <Table<PriceVersionRecord>
            dense
            paginate
            defaultPageSize={25}
            tableId="surfaces.priceVersions"
            columnVisibilityToggle
            rows={priceVersions}
            rowKey={(v) => v.id}
            columns={[
              {
                id: 'version',
                header: 'Version',
                sortable: true,
                sortKey: (v) => v.versionNumber,
                cell: (v) => (
                  <span className="font-mono text-[11px] text-ms-muted">
                    v{v.versionNumber} · {v.currency}
                  </span>
                ),
              },
              {
                id: 'package',
                header: 'Package',
                sortable: true,
                sortKey: (v) => v.packageCode,
                cell: (v) => (
                  <span className="font-medium text-ms-ink capitalize">{v.packageCode}</span>
                ),
              },
              {
                id: 'monthly',
                header: 'Monthly',
                numeric: true,
                cell: (v) => (
                  <span className="font-mono">{computePriceSummary(v).monthlyFormatted}</span>
                ),
              },
              {
                id: 'annualTotal',
                header: 'Annual Total',
                numeric: true,
                cell: (v) => (
                  <span className="font-mono">
                    {computePriceSummary(v).annualTotalFormatted}/yr
                  </span>
                ),
              },
              {
                id: 'savings',
                header: 'Equiv / Savings',
                cell: (v) => {
                  const summary = computePriceSummary(v);
                  return (
                    <span className="text-[11px] text-ms-secondary">
                      {summary.annualMonthlyEquivalentFormatted}/mo · saves{' '}
                      {summary.annualSavingsFormatted} ({summary.annualDiscountPct}%)
                    </span>
                  );
                },
              },
              {
                id: 'status',
                header: 'Status',
                sortable: true,
                sortKey: (v) => v.status,
                cell: (v) => (
                  <Badge
                    tone={
                      v.status === 'active'
                        ? 'success'
                        : v.status === 'retired'
                          ? 'neutral'
                          : 'brand'
                    }
                  >
                    {v.status}
                  </Badge>
                ),
              },
              {
                id: 'lifecycle',
                header: '',
                align: 'right',
                cell: (v) => (
                  <span className="space-x-1 whitespace-nowrap">
                    {v.status === 'draft' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleTransitionPrice(v.id, 'approved')}
                      >
                        Approve
                      </Button>
                    )}
                    {v.status === 'approved' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleTransitionPrice(v.id, 'scheduled')}
                        >
                          Schedule
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => handleTransitionPrice(v.id, 'active')}
                        >
                          Activate
                        </Button>
                      </>
                    )}
                    {v.status === 'scheduled' && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => handleTransitionPrice(v.id, 'active')}
                      >
                        Activate
                      </Button>
                    )}
                    {v.status === 'active' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleTransitionPrice(v.id, 'retired')}
                      >
                        Retire
                      </Button>
                    )}
                  </span>
                ),
              },
            ]}
          />

          {/* Sandbox Billing Webhook Idempotency Tester */}
          <div className="bg-ms-surface-secondary p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="font-semibold text-ms-ink">
                Sandbox Subscription Billing Webhook (Idempotency Check)
              </div>
              <div className="text-[11px] text-ms-secondary">
                Platform subscription billing events are strictly isolated from client surveying invoices.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={billingEventId}
                onChange={(e) => setBillingEventId(e.target.value)}
                placeholder="Event ID"
                className="h-7 px-2 font-mono text-[11px] bg-ms-surface! text-ms-ink w-44"
              />
              <Button size="sm" variant="outline" onClick={() => void handleSendSandboxBillingEvent()}>
                Send / Replay Sandbox Event
              </Button>
            </div>
            {billingResult && (
              <div className="w-full text-[12px] font-mono text-ms-ink pt-1">{billingResult}</div>
            )}
          </div>
        </div>
      </section>

      {/* Versioned Module Registry */}
      <section className="bg-ms-surface overflow-hidden">
        <div className="px-4 py-2.5 bg-ms-surface-secondary/70 flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="font-semibold text-ms-ink inline-flex items-center gap-2">
            <Sliders className="w-4 h-4 text-ms-link" />
            Versioned Module Registry ({modules.filter((m) => m.enabled).length}/{modules.length}{' '}
            enabled)
          </span>
        </div>
        <Table<ModuleRegistryItem>
          dense
          paginate
          defaultPageSize={50}
          tableId="surfaces.modules"
          columnVisibilityToggle
          rows={modules}
          rowKey={(mod) => mod.key}
          columns={[
            {
              id: 'module',
              header: 'Module',
              sortable: true,
              sortKey: (m) => m.name,
              cell: (mod) => (
                <>
                  <div className="font-medium text-ms-ink">
                    {mod.name}{' '}
                    <span className="font-mono text-[11px] text-ms-muted">v{mod.version}</span>
                  </div>
                  <div className="text-[11px] text-ms-secondary">{mod.description}</div>
                </>
              ),
            },
            {
              id: 'group',
              header: 'Group',
              sortable: true,
              sortKey: (m) => m.group,
              cell: (mod) => <span className="text-ms-secondary whitespace-nowrap">{mod.group}</span>,
            },
            {
              id: 'minTier',
              header: 'Min Tier',
              sortable: true,
              sortKey: (m) => m.minTier,
              cell: (mod) => (
                <select
                  aria-label={`Minimum plan tier for ${mod.name}`}
                  value={mod.minTier}
                  onChange={(e) => onUpdateModuleTier(mod.key, e.target.value as SaasTierId)}
                  className="h-7 px-2 text-xs text-ms-ink capitalize"
                >
                  <option value="personal">Personal</option>
                  <option value="professional">Professional</option>
                  <option value="business">Business</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              ),
            },
            {
              id: 'rbac',
              header: 'RBAC',
              cell: (mod) => (
                <span className="font-mono text-[11px] text-ms-secondary">
                  {mod.requiredPermissions.length > 0
                    ? mod.requiredPermissions.join(', ')
                    : 'member'}
                </span>
              ),
            },
            {
              id: 'status',
              header: 'Status',
              align: 'right',
              sortable: true,
              sortKey: (m) => (m.enabled ? 1 : 0),
              cell: (mod) => (
                <button
                  type="button"
                  onClick={() => onToggleModule(mod.key)}
                  aria-label={mod.enabled ? `Disable ${mod.name}` : `Enable ${mod.name}`}
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    mod.enabled ? 'text-ms-link' : 'text-ms-muted'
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
              ),
            },
          ]}
        />
      </section>

      {/* Cross-Tenant Staff Directory + Audit Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <section className="bg-ms-surface overflow-hidden">
          <div className="px-4 py-2.5 bg-ms-surface-secondary/70 font-semibold text-xs text-ms-ink flex items-center gap-2">
            <Users className="w-4 h-4 text-ms-link" />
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
            <ShieldCheck className="w-4 h-4 text-ms-link" />
            Recent Platform Audit Events ({auditEvents.length})
          </div>
          <div className="divide-y divide-ms-surface-secondary text-xs max-h-64 overflow-y-auto">
            {auditEvents.slice(0, 10).map((ev) => (
              <div key={ev.id} className="px-3.5 py-2 flex items-center justify-between gap-3">
                <div className="min-w-0 truncate">
                  <span className="font-mono text-ms-link">{ev.action}</span>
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
