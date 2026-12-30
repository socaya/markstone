import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Calculator,
  CloudUpload,
  Compass,
  FileArchive,
  KeyRound,
  Layers,
  MapPin,
  Printer,
  Route,
  Search,
  Webhook,
} from 'lucide-react';
import { detectPortfolioOverlaps } from '../engine/geodesyTools';
import {
  loadInvoices,
  loadJobs,
  loadSubscription,
  PLAN_CATALOG,
} from '../engine/saasStore';
import { formatArea, normalizeGeometryToParts } from '../engine/surveyEngine';
import type {
  AreaUnit,
  AuditEventRecord,
  LocalParcelRecord,
  QualityReviewRecord,
  SyncConflictRecord,
} from '../types/parcel';
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  StatusIndicator,
  type OperationalStatus,
} from './ui/DesignSystem';

export type DashboardRouteTarget =
  | 'plots'
  | 'properties'
  | 'field'
  | 'points'
  | 'cogo'
  | 'layers'
  | 'documents'
  | 'subdivision'
  | 'quality'
  | 'projects'
  | 'ops-jobs'
  | 'ops-invoicing'
  | 'ops-billing'
  | 'gis-webhooks'
  | 'gis-shapefiles'
  | 'gis-api'
  | 'team'
  | 'settings'
  | 'sync-audit'
  | 'review';

interface SurveyDashboardWorkspaceProps {
  workspaceId: string;
  parcels: LocalParcelRecord[];
  qualityReviews?: QualityReviewRecord[];
  auditEvents?: AuditEventRecord[];
  syncConflicts?: SyncConflictRecord[];
  lastCloudSyncUtc?: string | null;
  onSyncNow?: () => Promise<void>;
  syncBusy?: boolean;
  workspaceName?: string;
  workspaceTier?: string;
  areaUnit: AreaUnit;
  shapefileExportCount: number;
  apiCallCount: number;
  dataRevisionKey?: number;
  onNavigate: (target: DashboardRouteTarget) => void;
  onOpenParcel: (parcelId: string) => void;
  onOpenSubdivision: (parcelId: string) => void;
  onOpenPrintPlan: (parcelId: string) => void;
}

interface MasterKeyBrief {
  configured: boolean;
  source: 'env' | 'runtime' | 'unset';
  prefix: string | null;
}

function mapJobStatus(status: string): { key: OperationalStatus; label: string } {
  switch (status) {
    case 'completed':
      return { key: 'approved', label: 'Completed' };
    case 'qa-review':
      return { key: 'review', label: 'QA Review' };
    case 'in-progress':
    case 'field-active':
      return { key: 'in_progress', label: 'Field Active' };
    case 'assigned':
    case 'planned':
    case 'scheduled':
      return { key: 'planned', label: 'Planned' };
    default:
      return { key: 'draft', label: status };
  }
}

export const SurveyDashboardWorkspace: React.FC<SurveyDashboardWorkspaceProps> = ({
  workspaceId,
  parcels,
  qualityReviews = [],
  auditEvents = [],
  syncConflicts = [],
  lastCloudSyncUtc,
  onSyncNow,
  syncBusy = false,
  workspaceName,
  workspaceTier,
  areaUnit,
  shapefileExportCount,
  apiCallCount,
  dataRevisionKey = 0,
  onNavigate,
  onOpenParcel,
  onOpenSubdivision,
  onOpenPrintPlan,
}) => {
  // Live reactive reads scoped by workspaceId & dataRevisionKey (no stale [] cache)
  const jobs = useMemo(() => loadJobs(workspaceId), [workspaceId, dataRevisionKey]);
  const invoices = useMemo(() => loadInvoices(workspaceId), [workspaceId, dataRevisionKey]);
  const subscription = useMemo(() => loadSubscription(workspaceId), [workspaceId, dataRevisionKey]);
  const activePlan =
    PLAN_CATALOG.find((p) => p.id === subscription.planId) ?? PLAN_CATALOG[1];

  const [apiKeyStatus, setApiKeyStatus] = useState<MasterKeyBrief | null>(null);
  const [parcelQuery, setParcelQuery] = useState('');
  const [sortBy, setSortBy] = useState<'area' | 'name'>('area');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const boot = await fetch('/api/v1/session/bootstrap');
        if (!boot.ok) return;
        const { sessionToken } = (await boot.json()) as { sessionToken: string };
        const res = await fetch('/api/v1/integrations/master-key/status', {
          headers: {
            Authorization: `Bearer ${sessionToken}`,
            'X-Workspace-Id': workspaceId,
          },
        });
        if (res.ok && active) {
          setApiKeyStatus((await res.json()) as MasterKeyBrief);
        }
      } catch {
        // Offline mode fallback
      }
    })();
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const activeParcels = useMemo(
    () => parcels.filter((p) => !p.metadata?.archived),
    [parcels]
  );

  const overlapFindings = useMemo(() => detectPortfolioOverlaps(activeParcels), [activeParcels]);
  const openConflicts = useMemo(
    () => syncConflicts.filter((c) => c.status === 'open'),
    [syncConflicts]
  );

  const visibleParcels = useMemo(() => {
    const q = parcelQuery.trim().toLowerCase();
    const filtered = !q
      ? activeParcels
      : activeParcels.filter(
          (p) =>
            p.revision.alias.toLowerCase().includes(q) ||
            (p.metadata?.reference ?? '').toLowerCase().includes(q) ||
            p.revision.methods.join(' ').toLowerCase().includes(q)
        );
    return [...filtered].sort((a, b) =>
      sortBy === 'area'
        ? b.revision.metrics.netM2 - a.revision.metrics.netM2
        : a.revision.alias.localeCompare(b.revision.alias)
    );
  }, [activeParcels, parcelQuery, sortBy]);

  const totalNetAreaM2 = useMemo(
    () => activeParcels.reduce((sum, p) => sum + p.revision.metrics.netM2, 0),
    [activeParcels]
  );
  const activeJobs = useMemo(() => jobs.filter((j) => j.status !== 'completed'), [jobs]);
  const pendingQaCount = useMemo(() => {
    const approvedIds = new Set(
      qualityReviews.filter((r) => r.status === 'approved').map((r) => r.revisionId)
    );
    return activeParcels.filter((p) => !approvedIds.has(p.revision.revisionId)).length;
  }, [activeParcels, qualityReviews]);

  const outstandingUsd = useMemo(
    () =>
      invoices
        .filter((i) => i.status === 'issued' || i.status === 'overdue')
        .reduce((sum, i) => sum + Math.max(0, i.grandTotal - (i.amountPaid ?? 0)), 0),
    [invoices]
  );
  const paidUsd = useMemo(
    () => invoices.reduce((sum, i) => sum + (i.amountPaid ?? (i.status === 'paid' ? i.grandTotal : 0)), 0),
    [invoices]
  );

  // Interactive Portfolio Geographic SVG Preview
  const portfolioPreview = useMemo(() => {
    const shapes: Array<{ id: string; alias: string; points: [number, number][] }> = [];
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    for (const p of activeParcels) {
      const parts = normalizeGeometryToParts(p.revision.geometry);
      if (!parts.length || parts[0][0].length < 4) continue;
      const ring = parts[0][0];
      for (const [lon, lat] of ring) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      shapes.push({ id: p.id, alias: p.revision.alias, points: ring });
    }
    if (!shapes.length || !Number.isFinite(minLon)) return null;
    const spanX = Math.max(0.0005, maxLon - minLon);
    const spanY = Math.max(0.0005, maxLat - minLat);
    const padX = spanX * 0.12;
    const padY = spanY * 0.12;
    const W = 360;
    const H = 150;
    const mapX = (lon: number) => ((lon - (minLon - padX)) / (spanX + padX * 2)) * W;
    const mapY = (lat: number) => H - ((lat - (minLat - padY)) / (spanY + padY * 2)) * H;

    return {
      W,
      H,
      items: shapes.map((s) => ({
        id: s.id,
        alias: s.alias,
        d: s.points.map((pt, i) => `${i === 0 ? 'M' : 'L'}${mapX(pt[0]).toFixed(1)},${mapY(pt[1]).toFixed(1)}`).join(' ') + ' Z',
        cx: mapX(s.points.reduce((a, b) => a + b[0], 0) / s.points.length),
        cy: mapY(s.points.reduce((a, b) => a + b[1], 0) / s.points.length),
      })),
    };
  }, [activeParcels]);

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="Operations Overview"
        description={`${workspaceName || subscription.organizationName} · WGS84 Ellipsoidal · ${workspaceTier ? `${workspaceTier.charAt(0).toUpperCase()}${workspaceTier.slice(1)}` : activePlan.name} Plan`}
        actions={
          <>
            {onSyncNow && (
              <Button variant="secondary" size="sm" disabled={syncBusy} onClick={() => void onSyncNow()}>
                <CloudUpload className="w-3.5 h-3.5 text-ms-brand" />
                {syncBusy ? 'Syncing…' : lastCloudSyncUtc ? 'Synced' : 'Sync PostgreSQL'}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => onNavigate('plots')}>
              <Layers className="w-3.5 h-3.5 text-ms-secondary" />
              Map Explorer
            </Button>
            <Button variant="primary" size="sm" onClick={() => onNavigate('subdivision')}>
              <Route className="w-3.5 h-3.5" />
              Plan Subdivision
            </Button>
          </>
        }
      />

      {/* Interactive 4-Column Borderless Tonal KPI Grid */}
      <section aria-label="Practice metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => onNavigate('plots')}
          className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface"
        >
          <div className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-ms-secondary">
            <span>Measured Land Portfolio</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100 group-hover:text-ms-brand transition-opacity" />
          </div>
          <div className="text-[20px] leading-tight font-semibold font-mono tracking-[-0.02em] tabular-nums text-ms-brand">
            {formatArea(totalNetAreaM2, areaUnit)}
          </div>
          <div className="text-[11.5px] text-ms-muted">
            {activeParcels.length} parcel{activeParcels.length === 1 ? '' : 's'} · {pendingQaCount} pending QA
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ops-jobs')}
          className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface"
        >
          <div className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-ms-secondary">
            <span>Active Field Job Cards</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100 group-hover:text-ms-brand transition-opacity" />
          </div>
          <div className="text-[20px] leading-tight font-semibold font-mono tracking-[-0.02em] tabular-nums text-ms-ink">
            {activeJobs.length}
          </div>
          <div className="text-[11.5px] text-ms-muted">
            {jobs.length} total orders · {jobs.filter((j) => j.status === 'qa-review').length} awaiting QA
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ops-invoicing')}
          className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface"
        >
          <div className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-ms-secondary">
            <span>Outstanding Balance</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100 group-hover:text-ms-brand transition-opacity" />
          </div>
          <div className="text-[20px] leading-tight font-semibold font-mono tracking-[-0.02em] tabular-nums text-ms-ink">
            ${outstandingUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11.5px] text-ms-muted">
            ${paidUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} collected · {invoices.length} invoices
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(openConflicts.length > 0 ? 'sync-audit' : 'gis-api')}
          className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface"
        >
          <div className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-ms-secondary">
            <span>Sync, Topology &amp; API</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100 group-hover:text-ms-brand transition-opacity" />
          </div>
          <div className="font-display text-[19px] leading-tight font-semibold tracking-[-0.02em] text-ms-ink flex items-center gap-2">
            {openConflicts.length > 0
              ? `${openConflicts.length} Sync Conflict${openConflicts.length > 1 ? 's' : ''}`
              : apiKeyStatus?.configured
                ? 'API Key Active'
                : 'Workspace Ready'}
          </div>
          <div className="text-[11.5px] text-ms-muted truncate">
            {overlapFindings.length > 0
              ? `${overlapFindings.length} boundary overlap alert(s)`
              : `${subscription.apiCallsThisMonth + apiCallCount} API calls · ${subscription.shapefileExportsThisMonth + shapefileExportCount} SHP exports`}
          </div>
        </button>
      </section>

      {/* Direct Workflow Strip */}
      <section aria-label="Surveying tools" className="flex flex-wrap items-center justify-between gap-2 bg-ms-surface px-3.5 py-2">
        <span className="text-[11.5px] font-semibold text-ms-secondary">Direct workflows</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: 'Field Capture', icon: Compass, target: 'field' as DashboardRouteTarget },
            { label: 'Points & Beacons', icon: MapPin, target: 'points' as DashboardRouteTarget },
            { label: 'COGO & CRS', icon: Calculator, target: 'cogo' as DashboardRouteTarget },
            { label: 'Subdivision', icon: Route, target: 'subdivision' as DashboardRouteTarget },
            { label: 'Shapefile & DXF', icon: FileArchive, target: 'gis-shapefiles' as DashboardRouteTarget },
            { label: 'API Keys', icon: KeyRound, target: 'gis-api' as DashboardRouteTarget },
            { label: 'Webhooks', icon: Webhook, target: 'gis-webhooks' as DashboardRouteTarget },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <Button key={tool.label} variant="outline" size="sm" onClick={() => onNavigate(tool.target)}>
                <Icon className="w-3.5 h-3.5 text-ms-brand" />
                {tool.label}
              </Button>
            );
          })}
        </div>
      </section>

      {/* Portfolio Geographic Preview + Live Activity Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-2.5">
        {/* Portfolio Vector Map Preview */}
        <section className="bg-ms-surface flex flex-col">
          <div className="px-3.5 py-2 bg-ms-surface-secondary flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-[13.5px] font-semibold text-ms-ink">
                Portfolio Spatial Footprint
              </h2>
              {overlapFindings.length > 0 && (
                <Badge tone="warning">
                  <AlertTriangle className="w-3 h-3 mr-1 inline" />
                  {overlapFindings.length} overlap(s)
                </Badge>
              )}
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('plots')}>
              Full Satellite GIS →
            </Button>
          </div>
          <div className="p-2.5 flex-1 flex items-center justify-center bg-ms-surface-secondary/35">
            {portfolioPreview ? (
              <svg
                viewBox={`0 0 ${portfolioPreview.W} ${portfolioPreview.H}`}
                className="w-full h-[145px]"
                aria-label="Portfolio parcels spatial preview"
              >
                {portfolioPreview.items.map((item) => (
                  <g
                    key={item.id}
                    className="cursor-pointer group"
                    onClick={() => onOpenParcel(item.id)}
                  >
                    <path
                      d={item.d}
                      fill="var(--ms-brand-subtle)"
                      stroke="var(--ms-brand)"
                      strokeWidth="1.5"
                      className="transition-opacity group-hover:opacity-80"
                    />
                    <circle cx={item.cx} cy={item.cy} r="2.5" fill="var(--ms-brand)" />
                    <text
                      x={item.cx + 5}
                      y={item.cy + 3}
                      fontSize="8.5"
                      fill="var(--ms-text)"
                      fontFamily="var(--font-mono)"
                    >
                      {item.alias.slice(0, 18)}
                    </text>
                  </g>
                ))}
              </svg>
            ) : (
              <div className="text-[12px] text-ms-muted py-8">
                No geometry captured in this workspace yet.
              </div>
            )}
          </div>
        </section>

        {/* Recent Field & Governance Activity Feed */}
        <section className="bg-ms-surface flex flex-col">
          <div className="px-3.5 py-2 bg-ms-surface-secondary flex items-center justify-between gap-2">
            <h2 className="font-display text-[13.5px] font-semibold text-ms-ink flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-ms-brand" />
              Recent Workspace Activity
            </h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('sync-audit')}>
              Audit Ledger →
            </Button>
          </div>
          <div className="divide-y flex-1 max-h-[168px] overflow-y-auto text-[12px]">
            {auditEvents.length === 0 ? (
              <div className="p-4 text-ms-muted text-center">No recent events recorded.</div>
            ) : (
              auditEvents.slice(0, 5).map((ev) => (
                <div key={ev.id} className="px-3.5 py-1.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-ms-ink truncate">{ev.summary}</div>
                    <div className="text-[10.5px] font-mono text-ms-muted">
                      {ev.actorName} · {ev.action}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-ms-muted whitespace-nowrap">
                    {ev.timestampUtc.slice(0, 10)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Primary Operational Data Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-2.5">
        <section className="bg-ms-surface overflow-hidden flex flex-col">
          <div className="px-3.5 py-2 bg-ms-surface-secondary flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[14.5px] font-semibold tracking-[-0.015em] text-ms-ink">
              Measured Land Register
            </h2>
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="w-3 h-3 text-ms-muted absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Filter measured parcels"
                  value={parcelQuery}
                  onChange={(e) => setParcelQuery(e.target.value)}
                  placeholder="Filter parcels…"
                  className="h-7 w-40 pl-7 pr-2 text-[11.5px] bg-ms-surface! text-ms-ink placeholder:text-ms-muted"
                />
              </div>
              <button
                type="button"
                onClick={() => setSortBy((prev) => (prev === 'area' ? 'name' : 'area'))}
                title={`Sort by ${sortBy === 'area' ? 'name' : 'area'}`}
                className="inline-flex items-center gap-1 h-7 px-2 text-[11.5px] font-medium bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink"
              >
                <ArrowUpDown className="w-3 h-3" />
                {sortBy === 'area' ? 'Area' : 'Name'}
              </button>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('plots')}>
                Map View
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            {visibleParcels.length === 0 ? (
              <EmptyState
                title="No matching parcels"
                description="Adjust your search term or capture a new boundary in Field Capture."
                action={
                  <Button variant="outline" size="sm" onClick={() => setParcelQuery('')}>
                    Clear Filter
                  </Button>
                }
              />
            ) : (
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-ms-surface-secondary/55 text-[11px] text-ms-secondary">
                    <th className="py-1.5 px-3.5 font-medium">Parcel</th>
                    <th className="py-1.5 px-2.5 font-medium">QA Status</th>
                    <th className="py-1.5 px-2.5 font-medium text-right">Net Area</th>
                    <th className="py-1.5 px-3.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ms-border">
                  {visibleParcels.slice(0, 7).map((p) => {
                    const revQa = qualityReviews.find(
                      (r) => r.revisionId === p.revision.revisionId
                    );
                    const qaStatus: { key: OperationalStatus; label: string } =
                      revQa?.status === 'approved'
                        ? { key: 'approved', label: 'Approved' }
                        : revQa?.status === 'changes_requested'
                          ? { key: 'rejected', label: 'Changes Req.' }
                          : revQa?.status === 'overridden'
                            ? { key: 'review', label: 'Overridden' }
                            : { key: 'draft', label: 'Unreviewed' };

                    return (
                      <tr
                        key={p.id}
                        onClick={() => onOpenParcel(p.id)}
                        className="cursor-pointer hover:bg-ms-brand-subtle/60 transition-colors"
                      >
                        <td className="py-1.5 px-3.5">
                          <div className="font-medium text-ms-ink leading-snug">
                            {p.revision.alias}
                          </div>
                          <div className="text-[11px] text-ms-muted">
                            {p.metadata?.reference || p.sourceLabel} · {p.revision.methods.join(', ')}
                          </div>
                        </td>
                        <td className="py-1.5 px-2.5">
                          <StatusIndicator status={qaStatus.key} label={qaStatus.label} />
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[12px] text-ms-ink whitespace-nowrap">
                          {formatArea(p.revision.metrics.netM2, areaUnit)}
                        </td>
                        <td className="py-1.5 px-3.5 text-right whitespace-nowrap space-x-2 text-[11.5px]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenParcel(p.id);
                            }}
                            className="text-ms-brand hover:underline font-medium"
                          >
                            Map
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenSubdivision(p.id);
                            }}
                            className="text-ms-secondary hover:text-ms-ink hover:underline"
                          >
                            Subdivide
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenPrintPlan(p.id);
                            }}
                            className="inline-flex items-center gap-1 text-ms-secondary hover:text-ms-ink hover:underline"
                            title="Open vector survey print plan"
                          >
                            <Printer className="w-3 h-3" />
                            Plan
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <section className="bg-ms-surface overflow-hidden flex flex-col">
          <div className="px-3.5 py-2 bg-ms-surface-secondary flex items-center justify-between gap-2">
            <h2 className="font-display text-[14.5px] font-semibold tracking-[-0.015em] text-ms-ink">
              Survey Job Queue
            </h2>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => onNavigate('quality')}>
                QA Queue
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('ops-jobs')}>
                All Jobs
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="bg-ms-surface-secondary/55 text-[11px] text-ms-secondary">
                  <th className="py-1.5 px-3.5 font-medium">Job</th>
                  <th className="py-1.5 px-2.5 font-medium">Status</th>
                  <th className="py-1.5 px-3.5 font-medium text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ms-border">
                {jobs.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-[12px] text-ms-muted">
                      No jobs scheduled in this workspace yet.
                    </td>
                  </tr>
                ) : (
                  jobs.slice(0, 6).map((job) => {
                    const st = mapJobStatus(job.status);
                    return (
                      <tr
                        key={job.id}
                        onClick={() => onNavigate('ops-jobs')}
                        className="cursor-pointer hover:bg-ms-brand-subtle/60 transition-colors"
                      >
                        <td className="py-1.5 px-3.5">
                          <div className="font-medium text-ms-ink leading-snug truncate max-w-[230px]">
                            {job.clientName}
                          </div>
                          <div className="text-[11px] text-ms-muted truncate max-w-[230px]">
                            <span className="font-mono">{job.jobCode}</span> · {job.parcelAlias}
                          </div>
                        </td>
                        <td className="py-1.5 px-2.5">
                          <StatusIndicator status={st.key} label={st.label} />
                        </td>
                        <td className="py-1.5 px-3.5 text-right font-mono tabular-nums text-[11.5px] text-ms-secondary whitespace-nowrap">
                          {job.dueDate}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-3.5 py-2 bg-ms-surface-secondary/60 flex items-center justify-between text-[11.5px]">
            <button
              type="button"
              onClick={() => onNavigate('ops-invoicing')}
              className="text-ms-secondary hover:text-ms-ink font-medium"
            >
              Quotes &amp; Invoicing →
            </button>
            <button
              type="button"
              onClick={() => onNavigate('properties')}
              className="text-ms-brand hover:underline font-medium"
            >
              Properties &amp; Tenure →
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
