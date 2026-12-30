import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Briefcase,
  Calculator,
  ClipboardCheck,
  CloudUpload,
  Compass,
  FileOutput,
  Layers,
  MapPin,
  Plus,
  Printer,
  Search,
} from 'lucide-react';
import { detectPortfolioOverlaps } from '../engine/geodesyTools';
import type { CanonicalLocation } from '../engine/navigationRouter';
import { hasPermission } from '../engine/platformStore';
import { loadInvoices, loadJobs } from '../engine/saasStore';
import { formatArea, normalizeGeometryToParts } from '../engine/surveyEngine';
import type {
  AreaUnit,
  AuditEventRecord,
  DeliverableRecord,
  LocalParcelRecord,
  QualityReviewRecord,
  SurveyProjectRecord,
  SurveyRecord,
  SyncConflictRecord,
  SyncQueueItem,
  WorkspaceRole,
  WorkspaceTenant,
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
  workspace: WorkspaceTenant;
  role: WorkspaceRole;
  parcels: LocalParcelRecord[];
  surveys: SurveyRecord[];
  projects: SurveyProjectRecord[];
  deliverables: DeliverableRecord[];
  assignedSurveyIds: Set<string>;
  qualityReviews?: QualityReviewRecord[];
  auditEvents?: AuditEventRecord[];
  syncConflicts?: SyncConflictRecord[];
  syncQueue?: SyncQueueItem[];
  lastCloudSyncUtc?: string | null;
  onSyncNow?: () => Promise<void>;
  syncBusy?: boolean;
  areaUnit: AreaUnit;
  dataRevisionKey?: number;
  onNavigateCanonical: (loc: CanonicalLocation) => void;
  onStartNewSurvey: () => void;
  onOpenParcel: (parcelId: string) => void;
  onOpenPrintPlan: (parcelId: string) => void;
}

function mapSurveyStatus(status: SurveyRecord['status']): { key: OperationalStatus; label: string } {
  switch (status) {
    case 'approved':
    case 'completed':
      return { key: 'approved', label: status === 'approved' ? 'Approved' : 'Completed' };
    case 'submitted':
      return { key: 'review', label: 'In Review' };
    case 'changes_requested':
      return { key: 'rejected', label: 'Changes Req.' };
    case 'archived':
      return { key: 'archived', label: 'Archived' };
    default:
      return { key: 'draft', label: 'Draft' };
  }
}

export const SurveyDashboardWorkspace: React.FC<SurveyDashboardWorkspaceProps> = ({
  workspace,
  role,
  parcels,
  surveys,
  projects,
  deliverables,
  assignedSurveyIds,
  qualityReviews = [],
  auditEvents = [],
  syncConflicts = [],
  syncQueue = [],
  lastCloudSyncUtc,
  onSyncNow,
  syncBusy = false,
  areaUnit,
  dataRevisionKey = 0,
  onNavigateCanonical,
  onStartNewSurvey,
  onOpenParcel,
  onOpenPrintPlan,
}) => {
  const isPersonal = workspace.experience === 'personal';
  const canReadProjects = hasPermission(role, 'projects.read');
  const canManageProjects = hasPermission(role, 'projects.manage');
  const canReadFinancials = hasPermission(role, 'financials.read');
  const canApprove = hasPermission(role, 'survey.approve');
  const canReadAudit = hasPermission(role, 'audit.read');
  const canEdit = hasPermission(role, 'survey.edit');

  const jobs = useMemo(
    () => (isPersonal || !canReadProjects ? [] : loadJobs(workspace.id)),
    [workspace.id, isPersonal, canReadProjects, dataRevisionKey]
  );
  const invoices = useMemo(
    () => (isPersonal || !canReadFinancials ? [] : loadInvoices(workspace.id)),
    [workspace.id, isPersonal, canReadFinancials, dataRevisionKey]
  );

  const [parcelQuery, setParcelQuery] = useState('');
  const [sortBy, setSortBy] = useState<'area' | 'name'>('area');

  const activeParcels = useMemo(
    () => parcels.filter((p) => !p.metadata?.archived),
    [parcels]
  );
  const overlapFindings = useMemo(() => detectPortfolioOverlaps(activeParcels), [activeParcels]);
  const openConflicts = useMemo(
    () => syncConflicts.filter((c) => c.status === 'open'),
    [syncConflicts]
  );
  const pendingQueueCount = useMemo(
    () => syncQueue.filter((q) => q.status === 'pending' || q.status === 'failed').length,
    [syncQueue]
  );

  const visibleSurveys = useMemo(() => {
    if (!isPersonal && !canReadProjects) {
      return surveys.filter((s) => assignedSurveyIds.has(s.id));
    }
    return surveys;
  }, [surveys, isPersonal, canReadProjects, assignedSurveyIds]);

  const draftSurveys = useMemo(
    () => visibleSurveys.filter((s) => s.status === 'draft' || s.status === 'changes_requested'),
    [visibleSurveys]
  );
  const reviewQueueSurveys = useMemo(
    () => visibleSurveys.filter((s) => s.status === 'submitted'),
    [visibleSurveys]
  );
  const activeProjects = useMemo(
    () => projects.filter((p) => !p.archivedAtUtc && p.status !== 'delivered'),
    [projects]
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

  const outstandingUsd = useMemo(
    () =>
      invoices
        .filter((i) => i.status === 'issued' || i.status === 'overdue')
        .reduce((sum, i) => sum + Math.max(0, i.grandTotal - (i.amountPaid ?? 0)), 0),
    [invoices]
  );

  // Portfolio Geographic SVG Preview
  const portfolioPreview = useMemo(() => {
    const W = 440;
    const H = 188;
    type ShapeEntry = { id: string; alias: string; areaLabel: string; parts: [number, number][][][] };
    const rawShapes: ShapeEntry[] = [];
    let minLat = Infinity;
    let maxLat = -Infinity;

    for (const p of activeParcels) {
      const parts = normalizeGeometryToParts(p.revision.geometry);
      if (!parts.length) continue;
      parts.forEach((poly) =>
        poly.forEach((ring) =>
          ring.forEach(([, lat]) => {
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
          })
        )
      );
      rawShapes.push({
        id: p.id,
        alias: p.revision.alias,
        areaLabel: formatArea(p.revision.metrics.netM2, areaUnit),
        parts,
      });
    }
    if (!rawShapes.length || !Number.isFinite(minLat)) return null;

    const refLat = (minLat + maxLat) / 2;
    const cosL = Math.max(0.15, Math.cos((refLat * Math.PI) / 180));
    const proj = ([lon, lat]: [number, number]): [number, number] => [lon * cosL, -lat];

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of rawShapes) {
      s.parts.forEach((poly) =>
        poly.forEach((ring) =>
          ring.forEach((pt) => {
            const [x, y] = proj(pt);
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          })
        )
      );
    }

    const spanX = Math.max(maxX - minX, 0.00025);
    const spanY = Math.max(maxY - minY, 0.00025);
    const scale = Math.min((W * 0.84) / spanX, (H * 0.82) / spanY);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const toSvg = (pt: [number, number]): [number, number] => {
      const [px, py] = proj(pt);
      return [W / 2 + (px - midX) * scale, H / 2 + (py - midY) * scale];
    };

    const items = rawShapes.map((s) => {
      const partPaths = s.parts.map((poly) => {
        const d = poly
          .map((ring) => {
            const pts = ring.map((pt) => toSvg(pt).map((n) => n.toFixed(1)).join(','));
            return `M ${pts.join(' L ')} Z`;
          })
          .join(' ');
        const ext = (poly[0] ?? []).slice(0, -1).map((pt) => toSvg(pt));
        const xs = ext.map((p) => p[0]);
        const ys = ext.map((p) => p[1]);
        const pMinX = Math.min(...xs);
        const pMaxX = Math.max(...xs);
        const pMinY = Math.min(...ys);
        const pMaxY = Math.max(...ys);
        return {
          d,
          cx: (pMinX + pMaxX) / 2,
          cy: (pMinY + pMaxY) / 2,
          w: pMaxX - pMinX,
          h: pMaxY - pMinY,
        };
      });
      const labelTarget = [...partPaths].sort((a, b) => b.w * b.h - a.w * a.h)[0];
      return { id: s.id, alias: s.alias, areaLabel: s.areaLabel, partPaths, labelTarget };
    });

    return { W, H, items };
  }, [activeParcels, areaUnit]);

  // Role-appropriate primary CTA for Professional mode
  const primaryCta = useMemo(() => {
    if (isPersonal) {
      return {
        label: 'New Survey',
        onClick: onStartNewSurvey,
      };
    }
    if (!canReadProjects && draftSurveys[0]) {
      return {
        label: 'Resume Survey',
        onClick: () =>
          onNavigateCanonical({
            surface: 'workspace',
            workspaceId: workspace.id,
            destination: 'surveys',
            surveyId: draftSurveys[0].id,
            tab: 'capture',
            revisionId: draftSurveys[0].currentRevisionId,
          }),
      };
    }
    if (role === 'qa_reviewer' && reviewQueueSurveys[0]) {
      return {
        label: 'Review Next',
        onClick: () =>
          onNavigateCanonical({
            surface: 'workspace',
            workspaceId: workspace.id,
            destination: 'surveys',
            surveyId: reviewQueueSurveys[0].id,
            tab: 'review',
            revisionId: reviewQueueSurveys[0].currentRevisionId,
          }),
      };
    }
    if (canManageProjects) {
      return {
        label: 'New Project',
        onClick: () =>
          onNavigateCanonical({
            surface: 'workspace',
            workspaceId: workspace.id,
            destination: 'projects',
            view: 'new',
          }),
      };
    }
    return {
      label: 'New Survey',
      onClick: onStartNewSurvey,
    };
  }, [
    isPersonal,
    canReadProjects,
    draftSurveys,
    role,
    reviewQueueSurveys,
    canManageProjects,
    onStartNewSurvey,
    onNavigateCanonical,
    workspace.id,
  ]);

  return (
    <div className="space-y-3">
      <PageHeader
        title={isPersonal ? 'Personal Land & Survey Overview' : 'Practice Dashboard'}
        description={`${workspace.name} · ${isPersonal ? 'Personal Workspace (Offline-First)' : 'Professional Workspace'} · WGS84 Ellipsoidal`}
        actions={
          <>
            {onSyncNow && (
              <Button variant="secondary" size="sm" disabled={syncBusy} onClick={() => void onSyncNow()}>
                <CloudUpload className="w-3.5 h-3.5 text-ms-brand" />
                {syncBusy ? 'Syncing…' : lastCloudSyncUtc ? 'Synced' : 'Sync Now'}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                onNavigateCanonical({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'map',
                })
              }
            >
              <Layers className="w-3.5 h-3.5 text-ms-secondary" />
              Map Explorer
            </Button>
            {canEdit && (
              <Button variant="primary" size="sm" onClick={primaryCta.onClick}>
                <Plus className="w-3.5 h-3.5" />
                {primaryCta.label}
              </Button>
            )}
          </>
        }
      />

      {/* Role- and Experience-Scoped KPI Grid */}
      <section aria-label="Workspace overview metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() =>
            onNavigateCanonical({
              surface: 'workspace',
              workspaceId: workspace.id,
              destination: 'land',
            })
          }
          className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface border border-ms-border"
        >
          <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-ms-secondary">
            <span>{isPersonal ? 'My Land Portfolio' : 'Land & Properties'}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100" />
          </div>
          <div className="text-[20px] leading-snug font-bold tabular-nums text-ms-brand">
            {formatArea(totalNetAreaM2, areaUnit)}
          </div>
          <div className="text-[11.5px] text-ms-muted">
            {activeParcels.length} parcel{activeParcels.length === 1 ? '' : 's'}
          </div>
        </button>

        {isPersonal ? (
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'surveys',
              })
            }
            className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface border border-ms-border"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-ms-secondary">
              <span>My Surveys</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100" />
            </div>
            <div className="text-[20px] leading-snug font-bold tabular-nums text-ms-ink">
              {visibleSurveys.length}
            </div>
            <div className="text-[11.5px] text-ms-muted">
              {draftSurveys.length} active draft{draftSurveys.length === 1 ? '' : 's'}
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: canReadProjects ? 'projects' : 'surveys',
                view: !canReadProjects ? 'assigned' : undefined,
              })
            }
            className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface border border-ms-border"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-ms-secondary">
              <span>{canReadProjects ? 'Active Projects' : 'My Assignments'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100" />
            </div>
            <div className="text-[20px] leading-snug font-bold tabular-nums text-ms-ink">
              {canReadProjects ? activeProjects.length : visibleSurveys.length}
            </div>
            <div className="text-[11.5px] text-ms-muted">
              {canReadProjects
                ? `${visibleSurveys.length} surveys · ${jobs.filter((j) => j.status !== 'completed').length} jobs`
                : `${draftSurveys.length} active draft(s) assigned`}
            </div>
          </button>
        )}

        {isPersonal ? (
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'reports',
              })
            }
            className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface border border-ms-border"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-ms-secondary">
              <span>Saved Outputs</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100" />
            </div>
            <div className="text-[20px] leading-snug font-bold tabular-nums text-ms-ink">
              {deliverables.length}
            </div>
            <div className="text-[11.5px] text-ms-muted">Print plans, GeoJSON, DXF &amp; SHP</div>
          </button>
        ) : canApprove ? (
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'projects',
                view: 'review',
              })
            }
            className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface border border-ms-border"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-ms-secondary">
              <span>Review Queue</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100" />
            </div>
            <div className="text-[20px] leading-snug font-bold tabular-nums text-ms-ink">
              {reviewQueueSurveys.length}
            </div>
            <div className="text-[11.5px] text-ms-muted">
              {qualityReviews.filter((r) => r.status === 'approved').length} approved revisions
            </div>
          </button>
        ) : canReadFinancials ? (
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'projects',
                view: 'financials',
              })
            }
            className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface border border-ms-border"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-ms-secondary">
              <span>Outstanding Invoices</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100" />
            </div>
            <div className="text-[20px] leading-snug font-bold tabular-nums text-ms-ink">
              ${outstandingUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="text-[11.5px] text-ms-muted">{invoices.length} total invoices</div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'reports',
              })
            }
            className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface border border-ms-border"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-ms-secondary">
              <span>Deliverables</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100" />
            </div>
            <div className="text-[20px] leading-snug font-bold tabular-nums text-ms-ink">
              {deliverables.length}
            </div>
            <div className="text-[11.5px] text-ms-muted">Print plans &amp; CAD/GIS exports</div>
          </button>
        )}

        <button
          type="button"
          onClick={() =>
            onNavigateCanonical({
              surface: 'workspace',
              workspaceId: workspace.id,
              destination: 'settings',
              settingsSection: 'offline-sync',
            })
          }
          className="ms-interactive-tile group text-left px-3.5 py-2.5 space-y-0.5 bg-ms-surface border border-ms-border"
        >
          <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-ms-secondary">
            <span>Device Storage &amp; Sync</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-ms-muted opacity-0 group-hover:opacity-100" />
          </div>
          <div className="text-[19px] leading-snug font-bold text-ms-ink">
            {openConflicts.length > 0
              ? `${openConflicts.length} Conflict${openConflicts.length > 1 ? 's' : ''}`
              : pendingQueueCount > 0
                ? `${pendingQueueCount} Pending Sync`
                : 'Saved on Device'}
          </div>
          <div className="text-[11.5px] text-ms-muted truncate">
            {overlapFindings.length > 0
              ? `${overlapFindings.length} boundary overlap alert(s)`
              : lastCloudSyncUtc
                ? `Last synced ${lastCloudSyncUtc.slice(0, 10)}`
                : 'Offline-first local storage active'}
          </div>
        </button>
      </section>

      {/* Direct Shortcuts Strip */}
      <section aria-label="Direct shortcuts" className="flex flex-wrap items-center justify-between gap-2 bg-ms-surface border border-ms-border px-3.5 py-2">
        <span className="text-[11.5px] font-semibold text-ms-secondary">Direct shortcuts</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {canEdit && (
            <Button variant="outline" size="sm" onClick={onStartNewSurvey}>
              <Compass className="w-3.5 h-3.5 text-ms-brand" />
              New Survey
            </Button>
          )}
          {!isPersonal && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                onNavigateCanonical({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: canReadProjects ? 'projects' : 'surveys',
                  view: 'assigned',
                })
              }
            >
              <Briefcase className="w-3.5 h-3.5 text-ms-brand" />
              My Assignments ({visibleSurveys.filter((s) => assignedSurveyIds.has(s.id)).length})
            </Button>
          )}
          {!isPersonal && canApprove && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                onNavigateCanonical({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'projects',
                  view: 'review',
                })
              }
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-ms-brand" />
              Review Queue ({reviewQueueSurveys.length})
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'tools',
              })
            }
          >
            <Calculator className="w-3.5 h-3.5 text-ms-brand" />
            Survey Tools (COGO &amp; CRS)
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'reports',
              })
            }
          >
            <FileOutput className="w-3.5 h-3.5 text-ms-brand" />
            Reports &amp; Exports
          </Button>
        </div>
      </section>

      {/* Active Surveys + Spatial Footprint */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-3">
        <section className="bg-ms-surface border border-ms-border flex flex-col">
          <div className="px-3.5 py-2 bg-ms-surface-secondary border-b border-ms-border flex items-center justify-between gap-2">
            <h2 className="text-[13.5px] font-semibold text-ms-ink">
              {isPersonal ? 'Active Survey Drafts' : 'Active Surveys'}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                onNavigateCanonical({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: isPersonal || !canReadProjects ? 'surveys' : 'projects',
                })
              }
            >
              View All →
            </Button>
          </div>
          <div className="divide-y divide-ms-border text-[12.5px]">
            {visibleSurveys.length === 0 ? (
              <div className="p-5 text-center text-ms-muted">No surveys started yet.</div>
            ) : (
              visibleSurveys.slice(0, 6).map((s) => {
                const st = mapSurveyStatus(s.status);
                const curRev =
                  s.revisions.find((r) => r.revisionId === s.currentRevisionId) ?? s.revisions[0];
                return (
                  <div
                    key={s.id}
                    onClick={() =>
                      onNavigateCanonical({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'surveys',
                        surveyId: s.id,
                        tab: s.status === 'draft' || s.status === 'changes_requested' ? 'capture' : 'overview',
                        revisionId: curRev?.revisionId,
                      })
                    }
                    className="px-3.5 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-ms-surface-hover"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-ms-ink truncate">{s.title}</div>
                      <div className="text-[11px] text-ms-muted font-mono">
                        {`R${curRev?.versionNumber ?? 1}`} · {s.type} · {s.updatedAtUtc.slice(0, 10)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusIndicator status={st.key} label={st.label} />
                      <span className="text-[11.5px] font-medium text-ms-brand">
                        {s.status === 'draft' || s.status === 'changes_requested' ? 'Resume' : 'Open'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="bg-ms-surface border border-ms-border flex flex-col">
          <div className="px-3.5 py-2 bg-ms-surface-secondary border-b border-ms-border flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-[13.5px] font-semibold text-ms-ink">Spatial Footprint</h2>
              {overlapFindings.length > 0 && (
                <Badge tone="warning">
                  <AlertTriangle className="w-3 h-3 mr-1 inline" />
                  {overlapFindings.length} overlap(s)
                </Badge>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                onNavigateCanonical({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'map',
                })
              }
            >
              Map Explorer →
            </Button>
          </div>
          <div className="p-2 flex-1 flex items-center justify-center bg-ms-surface-secondary/45">
            {portfolioPreview ? (
              <svg
                viewBox={`0 0 ${portfolioPreview.W} ${portfolioPreview.H}`}
                className="w-full h-[178px] block"
                aria-label="Portfolio parcels spatial preview"
              >
                {portfolioPreview.items.map((item) => (
                  <g key={item.id} className="cursor-pointer group" onClick={() => onOpenParcel(item.id)}>
                    <title>{`${item.alias} · ${item.areaLabel}`}</title>
                    {item.partPaths.map((part, pIdx) => (
                      <path
                        key={`${item.id}-p-${pIdx}`}
                        d={part.d}
                        fill="var(--ms-brand-subtle)"
                        fillRule="evenodd"
                        stroke="var(--ms-brand)"
                        strokeWidth="1.5"
                      />
                    ))}
                    {item.labelTarget && item.labelTarget.w >= 46 && item.labelTarget.h >= 24 && (
                      <text
                        x={item.labelTarget.cx}
                        y={item.labelTarget.cy + 3}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="700"
                        fill="var(--ms-text)"
                        pointerEvents="none"
                      >
                        {item.alias.length > 16 ? `${item.alias.slice(0, 15)}…` : item.alias}
                      </text>
                    )}
                  </g>
                ))}
              </svg>
            ) : (
              <div className="text-[12px] text-ms-muted py-8">No parcel geometry captured yet.</div>
            )}
          </div>
        </section>
      </div>

      {/* Measured Land Register + Authorized Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-3">
        <section className="bg-ms-surface border border-ms-border overflow-hidden flex flex-col">
          <div className="px-3.5 py-2 bg-ms-surface-secondary border-b border-ms-border flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[13.5px] font-semibold text-ms-ink">
              {isPersonal ? 'My Land Parcels' : 'Land Register'}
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
                  className="h-7 w-40 pl-7 pr-2 text-[11.5px] bg-ms-surface! text-ms-ink"
                />
              </div>
              <button
                type="button"
                onClick={() => setSortBy((prev) => (prev === 'area' ? 'name' : 'area'))}
                className="inline-flex items-center gap-1 h-7 px-2 text-[11.5px] font-medium bg-ms-surface text-ms-secondary hover:text-ms-ink"
              >
                <ArrowUpDown className="w-3 h-3" />
                {sortBy === 'area' ? 'Area' : 'Name'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            {visibleParcels.length === 0 ? (
              <EmptyState
                icon={<MapPin className="w-5 h-5" />}
                title="No matching parcels"
                description="Capture a new survey or clear your search filter."
              />
            ) : (
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-ms-surface-secondary/55 text-[11px] text-ms-secondary">
                    <th className="py-1.5 px-3.5 font-medium">Parcel</th>
                    <th className="py-1.5 px-2.5 font-medium text-right">Net Area</th>
                    <th className="py-1.5 px-3.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ms-border">
                  {visibleParcels.slice(0, 6).map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => onOpenParcel(p.id)}
                      className="cursor-pointer hover:bg-ms-surface-hover"
                    >
                      <td className="py-1.5 px-3.5">
                        <div className="font-medium text-ms-ink">{p.revision.alias}</div>
                        <div className="text-[11px] text-ms-muted">
                          {p.metadata?.reference || p.sourceLabel}
                        </div>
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
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenPrintPlan(p.id);
                          }}
                          className="inline-flex items-center gap-1 text-ms-secondary hover:text-ms-ink hover:underline"
                        >
                          <Printer className="w-3 h-3" />
                          Plan
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Activity Feed (strictly gated for audit.read in Professional, or local recent events in Personal) */}
        <section className="bg-ms-surface border border-ms-border flex flex-col">
          <div className="px-3.5 py-2 bg-ms-surface-secondary border-b border-ms-border flex items-center justify-between gap-2">
            <h2 className="text-[13.5px] font-semibold text-ms-ink flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-ms-brand" />
              {isPersonal ? 'Recent Local Activity' : canReadAudit ? 'Workspace Audit Activity' : 'Deliverables & Sync'}
            </h2>
            {!isPersonal && canReadAudit && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  onNavigateCanonical({
                    surface: 'workspace',
                    workspaceId: workspace.id,
                    destination: 'settings',
                    settingsSection: 'audit',
                  })
                }
              >
                Audit Log →
              </Button>
            )}
          </div>
          <div className="divide-y divide-ms-border flex-1 max-h-[210px] overflow-y-auto text-[12px]">
            {!isPersonal && !canReadAudit ? (
              deliverables.length === 0 ? (
                <div className="p-5 text-ms-muted text-center">No recent outputs yet.</div>
              ) : (
                deliverables.slice(0, 5).map((d) => (
                  <div key={d.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-ms-ink truncate">{d.title}</div>
                      <div className="text-[10.5px] font-mono text-ms-muted">
                        {d.format.toUpperCase()} · {d.status}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-ms-muted">{d.generatedAtUtc.slice(0, 10)}</span>
                  </div>
                ))
              )
            ) : auditEvents.length === 0 ? (
              <div className="p-5 text-ms-muted text-center">No recent activity recorded.</div>
            ) : (
              auditEvents.slice(0, 5).map((ev) => (
                <div key={ev.id} className="px-3.5 py-2 flex items-start justify-between gap-2">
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
    </div>
  );
};
