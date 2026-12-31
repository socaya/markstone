import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Briefcase,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  CloudUpload,
  Compass,
  FileOutput,
  Layers,
  Map as MapIcon,
  Plus,
  Printer,
  Scissors,
  Search,
} from 'lucide-react';
import { detectPortfolioOverlaps } from '../engine/geodesyTools';
import type { CanonicalLocation } from '../engine/navigationRouter';
import { hasPermission } from '../engine/platformStore';
import { computeDeduplicatedPortfolioAreaM2 } from '../engine/landSubdivisionEngine';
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
import type { OperationalStatus } from './ui/DesignSystem';
import { Table } from './ui/Table';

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

// Strict Markstone Brand tonal ramp (Charcoal, Brand Orange, Burnt Orange, Neutral Slates)
const TENURE_COLORS: Record<string, string> = {
  Freehold: '#191F24',
  Mailo: '#FF6500',
  Leasehold: '#4A545E',
  Customary: '#B44200',
  Other: '#76808A',
  Unspecified: '#BCC3CA',
};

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
  const [rightFeedTab, setRightFeedTab] = useState<'surveys' | 'activity'>('surveys');
  const [hoveredParcelId, setHoveredParcelId] = useState<string | null>(null);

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
  const completedSurveys = useMemo(
    () => visibleSurveys.filter((s) => s.status === 'approved' || s.status === 'completed'),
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
            (p.metadata?.location ?? '').toLowerCase().includes(q) ||
            (p.metadata?.tenure ?? '').toLowerCase().includes(q)
        );
    return [...filtered].sort((a, b) =>
      sortBy === 'area'
        ? b.revision.metrics.netM2 - a.revision.metrics.netM2
        : a.revision.alias.localeCompare(b.revision.alias)
    );
  }, [activeParcels, parcelQuery, sortBy]);

  const totalNetAreaM2 = useMemo(
    () => computeDeduplicatedPortfolioAreaM2(activeParcels).totalAreaM2,
    [activeParcels]
  );

  const secondaryAreaLabel = useMemo(() => {
    if (areaUnit === 'acres') return formatArea(totalNetAreaM2, 'ha');
    return formatArea(totalNetAreaM2, 'acres');
  }, [totalNetAreaM2, areaUnit]);

  const tenureBreakdown = useMemo(() => {
    const map = new Map<string, { tenure: string; count: number; areaM2: number }>();
    let sumArea = 0;
    for (const p of activeParcels) {
      const tenure = p.metadata?.tenure || 'Unspecified';
      const cur = map.get(tenure) ?? { tenure, count: 0, areaM2: 0 };
      cur.count += 1;
      cur.areaM2 += p.revision.metrics.netM2;
      sumArea += p.revision.metrics.netM2;
      map.set(tenure, cur);
    }
    const rows = Array.from(map.values()).sort((a, b) => b.areaM2 - a.areaM2);
    return rows.map((r) => ({
      ...r,
      pct: sumArea > 0 ? Math.round((r.areaM2 / sumArea) * 100) : 0,
      color: TENURE_COLORS[r.tenure] ?? '#767D84',
    }));
  }, [activeParcels]);

  const outstandingUsd = useMemo(
    () =>
      invoices
        .filter((i) => i.status === 'issued' || i.status === 'overdue')
        .reduce((sum, i) => sum + Math.max(0, i.grandTotal - (i.amountPaid ?? 0)), 0),
    [invoices]
  );

  // Portfolio Geographic SVG Preview
  const portfolioPreview = useMemo(() => {
    const W = 520;
    const H = 224;
    type ShapeEntry = {
      id: string;
      alias: string;
      areaLabel: string;
      tenure: string;
      parts: [number, number][][][];
    };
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
        tenure: p.metadata?.tenure || 'Unspecified',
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
    const scale = Math.min((W * 0.84) / spanX, (H * 0.8) / spanY);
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
      return {
        id: s.id,
        alias: s.alias,
        areaLabel: s.areaLabel,
        tenure: s.tenure,
        partPaths,
        labelTarget,
      };
    });

    return { W, H, items };
  }, [activeParcels, areaUnit]);

  const hoveredItem = useMemo(
    () => portfolioPreview?.items.find((i) => i.id === hoveredParcelId) ?? null,
    [portfolioPreview, hoveredParcelId]
  );

  // Role-appropriate primary CTA
  const primaryCta = useMemo(() => {
    if (isPersonal) {
      return { label: 'New Survey', onClick: onStartNewSurvey };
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
    return { label: 'New Survey', onClick: onStartNewSurvey };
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

  const totalSurveyCount = Math.max(1, visibleSurveys.length);

  return (
    <div data-testid="dashboard-workspace" className="space-y-4">
      {/* 1. EXECUTIVE WORKSPACE HEADER & ACTION STRIP */}
      <section className="bg-[var(--msb-surface)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="text-[12px] font-semibold text-[var(--msb-secondary)]">
            {workspace.name} · {isPersonal ? 'Personal Land & Survey Workspace' : 'Survey Practice Operations'}
          </div>
          <h1 className="font-display text-[22px] sm:text-[24px] font-bold text-[var(--msb-text)] leading-tight tracking-tight">
            {isPersonal ? 'Land & Survey Overview' : 'Practice Dashboard'}
          </h1>
          <p className="text-[13px] text-[var(--msb-secondary)]">
            WGS84 ellipsoidal geometry · Arc 1960 / UTM Zone 36N ready · Offline-first device storage
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onSyncNow && (
            <button
              type="button"
              disabled={syncBusy}
              onClick={() => void onSyncNow()}
              className="h-9 px-3.5 bg-[var(--msb-subtle)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CloudUpload className="w-4 h-4 text-[var(--msb-link)]" aria-hidden="true" />
              <span>{syncBusy ? 'Syncing…' : lastCloudSyncUtc ? 'Synced' : 'Sync Now'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'map',
              })
            }
            className="h-9 px-3.5 bg-[#191F24] text-white hover:bg-[#2B333A] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MapIcon className="w-4 h-4 text-[#FF6500]" aria-hidden="true" />
            <span>Open Map Explorer</span>
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={primaryCta.onClick}
              className="ms-btn-action h-9 px-4 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{primaryCta.label}</span>
            </button>
          )}
        </div>
      </section>

      {/* 2. EXECUTIVE 4-COLUMN KPI GRID (Surface-contrast, zero harsh borders, full unit names) */}
      <section aria-label="Workspace overview metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {/* KPI 1: Measured Land Area */}
        <button
          type="button"
          onClick={() =>
            onNavigateCanonical({
              surface: 'workspace',
              workspaceId: workspace.id,
              destination: 'land',
            })
          }
          className="group text-left bg-[var(--msb-surface)] hover:bg-[var(--msb-selected)] p-4 transition-colors cursor-pointer relative overflow-hidden"
        >
          <span className="absolute top-0 left-0 right-0 h-[3px] bg-[#FF6500]" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[var(--msb-secondary)]">
            <span>{isPersonal ? 'Measured Land Portfolio' : 'Total Measured Land'}</span>
            <ArrowUpRight className="w-4 h-4 text-[var(--msb-secondary)] opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="mt-2 font-mono text-[22px] leading-tight font-bold tabular-nums text-[var(--msb-text)]">
            {formatArea(totalNetAreaM2, areaUnit)}
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-[var(--msb-secondary)]">
            <span className="font-mono">{secondaryAreaLabel}</span>
            <span>
              {activeParcels.length} parcel{activeParcels.length === 1 ? '' : 's'}
            </span>
          </div>
        </button>

        {/* KPI 2: Surveys / Active Projects */}
        <button
          type="button"
          onClick={() =>
            onNavigateCanonical({
              surface: 'workspace',
              workspaceId: workspace.id,
              destination: isPersonal || !canReadProjects ? 'surveys' : 'projects',
              view: !isPersonal && !canReadProjects ? 'assigned' : undefined,
            })
          }
          className="group text-left bg-[var(--msb-surface)] hover:bg-[var(--msb-selected)] p-4 transition-colors cursor-pointer relative overflow-hidden"
        >
          <span className="absolute top-0 left-0 right-0 h-[3px] bg-[#191F24]" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[var(--msb-secondary)]">
            <span>{isPersonal ? 'Field & Remote Surveys' : canReadProjects ? 'Active Projects' : 'My Assignments'}</span>
            <ArrowUpRight className="w-4 h-4 text-[var(--msb-secondary)] opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="mt-2 font-mono text-[22px] leading-tight font-bold tabular-nums text-[var(--msb-text)]">
            {isPersonal ? visibleSurveys.length : canReadProjects ? activeProjects.length : visibleSurveys.length}
          </div>
          <div className="mt-1.5 text-[12px] text-[var(--msb-secondary)]">
            {isPersonal
              ? `${draftSurveys.length} active draft${draftSurveys.length === 1 ? '' : 's'} · ${completedSurveys.length} completed`
              : canReadProjects
                ? `${visibleSurveys.length} surveys · ${jobs.filter((j) => j.status !== 'completed').length} open field jobs`
                : `${draftSurveys.length} active draft${draftSurveys.length === 1 ? '' : 's'} assigned`}
          </div>
        </button>

        {/* KPI 3: Review Queue / Receivables / Deliverables */}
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
            className="group text-left bg-[var(--msb-surface)] hover:bg-[var(--msb-selected)] p-4 transition-colors cursor-pointer relative overflow-hidden"
          >
            <span className="absolute top-0 left-0 right-0 h-[3px] bg-[#191F24]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[var(--msb-secondary)]">
              <span>Saved Plans &amp; Exports</span>
              <ArrowUpRight className="w-4 h-4 text-[var(--msb-secondary)] opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <div className="mt-2 font-mono text-[22px] leading-tight font-bold tabular-nums text-[var(--msb-text)]">
              {deliverables.length}
            </div>
            <div className="mt-1.5 text-[12px] text-[var(--msb-secondary)]">
              Print plans, GeoJSON, DXF &amp; Shapefile
            </div>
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
            className="group text-left bg-[var(--msb-surface)] hover:bg-[var(--msb-selected)] p-4 transition-colors cursor-pointer relative overflow-hidden"
          >
            <span className="absolute top-0 left-0 right-0 h-[3px] bg-[#191F24]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[var(--msb-secondary)]">
              <span>QA Review Queue</span>
              <ArrowUpRight className="w-4 h-4 text-[var(--msb-secondary)] opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <div className="mt-2 font-mono text-[22px] leading-tight font-bold tabular-nums text-[var(--msb-text)]">
              {reviewQueueSurveys.length}
            </div>
            <div className="mt-1.5 text-[12px] text-[var(--msb-secondary)]">
              {qualityReviews.filter((r) => r.status === 'approved').length} approved revisions ·{' '}
              {canReadFinancials
                ? `$${outstandingUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })} open invoices`
                : `${deliverables.length} deliverables`}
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
            className="group text-left bg-[var(--msb-surface)] hover:bg-[var(--msb-selected)] p-4 transition-colors cursor-pointer relative overflow-hidden"
          >
            <span className="absolute top-0 left-0 right-0 h-[3px] bg-[#191F24]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[var(--msb-secondary)]">
              <span>Outstanding Receivables</span>
              <ArrowUpRight className="w-4 h-4 text-[var(--msb-secondary)] opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <div className="mt-2 font-mono text-[22px] leading-tight font-bold tabular-nums text-[var(--msb-text)]">
              ${outstandingUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="mt-1.5 text-[12px] text-[var(--msb-secondary)]">
              {invoices.length} invoice{invoices.length === 1 ? '' : 's'} tracked
            </div>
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
            className="group text-left bg-[var(--msb-surface)] hover:bg-[var(--msb-selected)] p-4 transition-colors cursor-pointer relative overflow-hidden"
          >
            <span className="absolute top-0 left-0 right-0 h-[3px] bg-[#191F24]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[var(--msb-secondary)]">
              <span>Deliverables</span>
              <ArrowUpRight className="w-4 h-4 text-[var(--msb-secondary)] opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <div className="mt-2 font-mono text-[22px] leading-tight font-bold tabular-nums text-[var(--msb-text)]">
              {deliverables.length}
            </div>
            <div className="mt-1.5 text-[12px] text-[var(--msb-secondary)]">Print plans &amp; GIS exports</div>
          </button>
        )}

        {/* KPI 4: Boundary Quality & Storage Sync */}
        <button
          type="button"
          onClick={() =>
            onNavigateCanonical({
              surface: 'workspace',
              workspaceId: workspace.id,
              destination: overlapFindings.length > 0 ? 'map' : 'settings',
              settingsSection: overlapFindings.length > 0 ? undefined : 'offline-sync',
            })
          }
          className="group text-left bg-[var(--msb-surface)] hover:bg-[var(--msb-selected)] p-4 transition-colors cursor-pointer relative overflow-hidden"
        >
          <span
            className="absolute top-0 left-0 right-0 h-[3px]"
            style={{
              backgroundColor:
                overlapFindings.length > 0 || openConflicts.length > 0 ? '#FF6500' : '#191F24',
            }}
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[var(--msb-secondary)]">
            <span>Spatial Integrity &amp; Storage</span>
            <ArrowUpRight className="w-4 h-4 text-[var(--msb-secondary)] opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="mt-2 flex items-center gap-2 text-[19px] leading-tight font-bold text-[var(--msb-text)]">
            {overlapFindings.length > 0 ? (
              <>
                <AlertTriangle className="w-5 h-5 text-[#FF6500] shrink-0" />
                <span>{overlapFindings.length} Overlap Alert{overlapFindings.length === 1 ? '' : 's'}</span>
              </>
            ) : openConflicts.length > 0 ? (
              <>
                <AlertTriangle className="w-5 h-5 text-[#FF6500] shrink-0" />
                <span>{openConflicts.length} Sync Conflict{openConflicts.length === 1 ? '' : 's'}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5 text-[var(--msb-text)] shrink-0" />
                <span>0 Boundary Overlaps</span>
              </>
            )}
          </div>
          <div className="mt-1.5 text-[12px] text-[var(--msb-secondary)] truncate">
            {pendingQueueCount > 0
              ? `${pendingQueueCount} change${pendingQueueCount === 1 ? '' : 's'} pending cloud sync`
              : lastCloudSyncUtc
                ? `Cloud synced ${lastCloudSyncUtc.slice(0, 10)}`
                : 'Saved locally · works fully offline'}
          </div>
        </button>
      </section>

      {/* 3. DIRECT WORKFLOW LAUNCHER STRIP */}
      <section aria-label="Workspace workflow shortcuts" className="bg-[var(--msb-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12px] font-bold uppercase tracking-wide text-[var(--msb-secondary)]">
          Quick Actions
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={onStartNewSurvey}
              className="h-8 px-3 bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] text-[var(--msb-text)] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-[#FF6500]" aria-hidden="true" />
              <span>New Field Survey</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'map',
              })
            }
            className="h-8 px-3 bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] text-[var(--msb-text)] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#FF6500]" aria-hidden="true" />
            <span>Plot on Satellite Map</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'land',
              })
            }
            className="h-8 px-3 bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] text-[var(--msb-text)] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5 text-[var(--msb-secondary)]" aria-hidden="true" />
            <span>Divide Land &amp; Parcels</span>
          </button>
          {!isPersonal && (
            <button
              type="button"
              onClick={() =>
                onNavigateCanonical({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: canReadProjects ? 'projects' : 'surveys',
                  view: 'assigned',
                })
              }
              className="h-8 px-3 bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] text-[var(--msb-text)] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Briefcase className="w-3.5 h-3.5 text-[var(--msb-secondary)]" aria-hidden="true" />
              <span>Assignments ({visibleSurveys.filter((s) => assignedSurveyIds.has(s.id)).length})</span>
            </button>
          )}
          {!isPersonal && canApprove && (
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
              className="h-8 px-3 bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] text-[var(--msb-text)] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-[var(--msb-secondary)]" aria-hidden="true" />
              <span>Review Queue ({reviewQueueSurveys.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'tools',
              })
            }
            className="h-8 px-3 bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] text-[var(--msb-text)] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Calculator className="w-3.5 h-3.5 text-[var(--msb-secondary)]" aria-hidden="true" />
            <span>COGO &amp; CRS Tools</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'reports',
              })
            }
            className="h-8 px-3 bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] text-[var(--msb-text)] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileOutput className="w-3.5 h-3.5 text-[var(--msb-secondary)]" aria-hidden="true" />
            <span>Reports &amp; Exports</span>
          </button>
        </div>
      </section>

      {/* 4. SPATIAL INTELLIGENCE & PORTFOLIO ANALYTICS ROW */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-4">
        {/* Left: Interactive Spatial Footprint Preview */}
        <section className="bg-[var(--msb-surface)] flex flex-col">
          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold text-[var(--msb-text)]">Spatial Portfolio Footprint</h2>
              <p className="text-[12px] text-[var(--msb-secondary)]">
                {hoveredItem
                  ? `${hoveredItem.alias} · ${hoveredItem.areaLabel} · ${hoveredItem.tenure}`
                  : 'Click any parcel outline below to open and inspect it in Map Explorer.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigateCanonical({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'map',
                })
              }
              className="text-[12px] font-bold text-[var(--msb-link)] hover:underline cursor-pointer"
            >
              Open Map Explorer →
            </button>
          </div>
          <div className="px-4 pb-4 flex-1 flex flex-col">
            <div className="bg-[var(--msb-subtle)] flex-1 flex items-center justify-center p-2 min-h-[228px]">
              {portfolioPreview ? (
                <svg
                  viewBox={`0 0 ${portfolioPreview.W} ${portfolioPreview.H}`}
                  className="w-full h-[224px] block"
                  aria-label="Portfolio parcels spatial preview"
                >
                  {portfolioPreview.items.map((item) => {
                    const isHovered = hoveredParcelId === item.id;
                    return (
                      <g
                        key={item.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredParcelId(item.id)}
                        onMouseLeave={() => setHoveredParcelId(null)}
                        onClick={() => onOpenParcel(item.id)}
                      >
                        <title>{`${item.alias} · ${item.areaLabel}`}</title>
                        {item.partPaths.map((part, pIdx) => (
                          <path
                            key={`${item.id}-p-${pIdx}`}
                            d={part.d}
                            fill={isHovered ? 'rgba(255, 101, 0, 0.24)' : 'rgba(25, 31, 36, 0.10)'}
                            fillRule="evenodd"
                            stroke={isHovered ? '#FF6500' : '#191F24'}
                            strokeWidth={isHovered ? 2.4 : 1.5}
                          />
                        ))}
                        {item.labelTarget && item.labelTarget.w >= 46 && item.labelTarget.h >= 24 && (
                          <text
                            x={item.labelTarget.cx}
                            y={item.labelTarget.cy + 3}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="700"
                            fill="var(--msb-text)"
                            pointerEvents="none"
                          >
                            {item.alias.length > 18 ? `${item.alias.slice(0, 17)}…` : item.alias}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              ) : (
                <div className="text-[13px] text-[var(--msb-secondary)] py-10 text-center space-y-2">
                  <div>No parcel boundaries captured in this workspace yet.</div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateCanonical({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'map',
                      })
                    }
                    className="ms-btn-action h-8 px-3.5 text-[12px] cursor-pointer"
                  >
                    Plot first parcel on map
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Right: Land Composition & Survey Pipeline Breakdown */}
        <section className="bg-[var(--msb-surface)] p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-bold text-[var(--msb-text)]">Land Tenure Distribution</h2>
              <span className="font-mono text-[12px] text-[var(--msb-secondary)]">
                {formatArea(totalNetAreaM2, areaUnit)}
              </span>
            </div>

            {tenureBreakdown.length === 0 ? (
              <div className="p-4 bg-[var(--msb-subtle)] text-[12px] text-[var(--msb-secondary)]">
                Add parcels to see area breakdown by land tenure.
              </div>
            ) : (
              <>
                {/* Clean Stacked Proportion Bar */}
                <div className="h-3 w-full bg-[var(--msb-subtle)] flex overflow-hidden">
                  {tenureBreakdown.map((t) => (
                    <div
                      key={t.tenure}
                      title={`${t.tenure}: ${formatArea(t.areaM2, areaUnit)} (${t.pct}%)`}
                      style={{
                        width: `${Math.max(4, t.pct)}%`,
                        backgroundColor: t.color,
                      }}
                    />
                  ))}
                </div>

                {/* Tabular Breakdown Rows */}
                <div className="space-y-2 text-[12px]">
                  {tenureBreakdown.map((t) => (
                    <div key={t.tenure} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 shrink-0"
                          style={{ backgroundColor: t.color }}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-[var(--msb-text)] truncate">{t.tenure}</span>
                        <span className="text-[var(--msb-secondary)]">
                          ({t.count} parcel{t.count === 1 ? '' : 's'})
                        </span>
                      </div>
                      <div className="font-mono tabular-nums text-[var(--msb-text)] shrink-0">
                        {formatArea(t.areaM2, areaUnit)}{' '}
                        <span className="text-[var(--msb-secondary)]">({t.pct}%)</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Survey Workflow Pipeline */}
          <div className="pt-3 bg-[var(--msb-subtle)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold text-[var(--msb-text)]">Survey Pipeline</span>
              <span className="font-mono text-[12px] text-[var(--msb-secondary)]">
                {visibleSurveys.length} total
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[12px]">
              <div className="bg-[var(--msb-surface)] p-2.5">
                <div className="text-[11px] text-[var(--msb-secondary)]">Draft / Active</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[var(--msb-text)]">
                  {draftSurveys.length}
                </div>
                <div className="mt-1 h-1 bg-[var(--msb-subtle)]">
                  <div
                    className="h-full bg-[#FF6500]"
                    style={{ width: `${Math.round((draftSurveys.length / totalSurveyCount) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="bg-[var(--msb-surface)] p-2.5">
                <div className="text-[11px] text-[var(--msb-secondary)]">In Review</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[var(--msb-text)]">
                  {reviewQueueSurveys.length}
                </div>
                <div className="mt-1 h-1 bg-[var(--msb-subtle)]">
                  <div
                    className="h-full bg-[#545E67]"
                    style={{ width: `${Math.round((reviewQueueSurveys.length / totalSurveyCount) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="bg-[var(--msb-surface)] p-2.5">
                <div className="text-[11px] text-[var(--msb-secondary)]">Completed</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[var(--msb-text)]">
                  {completedSurveys.length}
                </div>
                <div className="mt-1 h-1 bg-[var(--msb-subtle)]">
                  <div
                    className="h-full bg-[#191F24]"
                    style={{ width: `${Math.round((completedSurveys.length / totalSurveyCount) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 5. MEASURED LAND REGISTER + SURVEYS / ACTIVITY PANEL */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-4">
        {/* Left: Searchable Parcel Register */}
        <section className="bg-[var(--msb-surface)] overflow-hidden flex flex-col">
          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold text-[var(--msb-text)]">
                {isPersonal ? 'My Land Parcels' : 'Measured Land Register'}
              </h2>
              <p className="text-[12px] text-[var(--msb-secondary)]">
                {visibleParcels.length} of {activeParcels.length} active parcel{activeParcels.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--msb-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Filter measured parcels"
                  value={parcelQuery}
                  onChange={(e) => setParcelQuery(e.target.value)}
                  placeholder="Filter name, ref, tenure…"
                  className="h-8 w-44 pl-8 pr-2.5 text-[12px] bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                />
              </div>
              <button
                type="button"
                onClick={() => setSortBy((prev) => (prev === 'area' ? 'name' : 'area'))}
                className="inline-flex items-center gap-1 h-8 px-2.5 text-[12px] font-semibold bg-[var(--msb-subtle)] text-[var(--msb-secondary)] hover:text-[var(--msb-text)] cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{sortBy === 'area' ? 'Largest' : 'A–Z'}</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto">
            <Table<LocalParcelRecord>
              dense
              rows={visibleParcels.slice(0, 8)}
              rowKey={(p) => p.id}
              onRowClick={(p) => onOpenParcel(p.id)}
              empty={<>Capture a new survey or clear your search filter.</>}
              columns={[
                {
                  id: 'parcel',
                  header: 'Parcel & Reference',
                  sortable: true,
                  sortKey: (p) => p.revision.alias,
                  cell: (p) => (
                    <div>
                      <div className="font-semibold text-[var(--msb-text)]">{p.revision.alias}</div>
                      <div className="text-[11px] text-[var(--msb-secondary)]">
                        {[p.metadata?.reference || p.sourceLabel, p.metadata?.tenure]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                  ),
                },
                {
                  id: 'area',
                  header: 'Measured Area',
                  numeric: true,
                  sortable: true,
                  sortKey: (p) => p.revision.metrics.netM2,
                  cell: (p) => (
                    <span className="font-mono font-semibold text-[var(--msb-text)]">
                      {formatArea(p.revision.metrics.netM2, areaUnit)}
                    </span>
                  ),
                },
                {
                  id: 'actions',
                  header: '',
                  align: 'right',
                  cell: (p) => (
                    <span className="whitespace-nowrap inline-flex items-center gap-3 text-[12px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenParcel(p.id);
                        }}
                        className="text-[var(--msb-link)] hover:underline font-semibold cursor-pointer"
                      >
                        Map
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPrintPlan(p.id);
                        }}
                        className="inline-flex items-center gap-1 text-[var(--msb-secondary)] hover:text-[var(--msb-text)] hover:underline cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Plan</span>
                      </button>
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </section>

        {/* Right: Tabbed Active Surveys / Audit Activity */}
        <section className="bg-[var(--msb-surface)] flex flex-col">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="inline-flex bg-[var(--msb-subtle)] p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => setRightFeedTab('surveys')}
                className={`h-7 px-3 font-semibold cursor-pointer ${
                  rightFeedTab === 'surveys'
                    ? 'bg-[var(--msb-surface)] text-[var(--msb-text)]'
                    : 'text-[var(--msb-secondary)] hover:text-[var(--msb-text)]'
                }`}
              >
                {isPersonal ? 'Survey Drafts' : 'Active Surveys'} ({visibleSurveys.length})
              </button>
              <button
                type="button"
                onClick={() => setRightFeedTab('activity')}
                className={`h-7 px-3 font-semibold cursor-pointer inline-flex items-center gap-1.5 ${
                  rightFeedTab === 'activity'
                    ? 'bg-[var(--msb-surface)] text-[var(--msb-text)]'
                    : 'text-[var(--msb-secondary)] hover:text-[var(--msb-text)]'
                }`}
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{canReadAudit && !isPersonal ? 'Audit Log' : 'Activity'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onNavigateCanonical({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination:
                    rightFeedTab === 'surveys'
                      ? isPersonal || !canReadProjects
                        ? 'surveys'
                        : 'projects'
                      : !isPersonal && canReadAudit
                        ? 'settings'
                        : 'reports',
                  settingsSection:
                    rightFeedTab === 'activity' && !isPersonal && canReadAudit
                      ? 'audit'
                      : undefined,
                })
              }
              className="text-[12px] font-bold text-[var(--msb-link)] hover:underline cursor-pointer"
            >
              View all →
            </button>
          </div>

          <div className="flex-1 max-h-[300px] overflow-y-auto px-4 pb-4 space-y-1.5 text-[13px]">
            {rightFeedTab === 'surveys' ? (
              visibleSurveys.length === 0 ? (
                <div className="p-6 bg-[var(--msb-subtle)] text-center text-[var(--msb-secondary)]">
                  No surveys started yet.
                </div>
              ) : (
                visibleSurveys.slice(0, 7).map((s) => {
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
                          tab:
                            s.status === 'draft' || s.status === 'changes_requested'
                              ? 'capture'
                              : 'overview',
                          revisionId: curRev?.revisionId,
                        })
                      }
                      className="px-3 py-2.5 bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--msb-text)] truncate">{s.title}</div>
                        <div className="text-[11px] text-[var(--msb-secondary)] font-mono">
                          {`R${curRev?.versionNumber ?? 1}`} · {s.type} · {s.updatedAtUtc.slice(0, 10)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className={`text-[11px] font-semibold ${
                            st.key === 'rejected' || st.key === 'review'
                              ? 'text-[#B44200]'
                              : st.key === 'approved'
                                ? 'text-[var(--msb-text)]'
                                : 'text-[var(--msb-secondary)]'
                          }`}
                        >
                          {st.label}
                        </span>
                        <span className="text-[12px] font-semibold text-[var(--msb-link)]">
                          {s.status === 'draft' || s.status === 'changes_requested' ? 'Resume' : 'Open'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )
            ) : !isPersonal && !canReadAudit ? (
              deliverables.length === 0 ? (
                <div className="p-6 bg-[var(--msb-subtle)] text-[var(--msb-secondary)] text-center">
                  No recent exports yet.
                </div>
              ) : (
                deliverables.slice(0, 7).map((d) => (
                  <div
                    key={d.id}
                    className="px-3 py-2.5 bg-[var(--msb-subtle)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--msb-text)] truncate">{d.title}</div>
                      <div className="text-[11px] font-mono text-[var(--msb-secondary)]">
                        {d.format.toUpperCase()} · {d.status}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--msb-secondary)]">
                      {d.generatedAtUtc.slice(0, 10)}
                    </span>
                  </div>
                ))
              )
            ) : auditEvents.length === 0 ? (
              <div className="p-6 bg-[var(--msb-subtle)] text-[var(--msb-secondary)] text-center">
                No recent activity recorded.
              </div>
            ) : (
              auditEvents.slice(0, 7).map((ev) => (
                <div
                  key={ev.id}
                  className="px-3 py-2.5 bg-[var(--msb-subtle)] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[var(--msb-text)] truncate font-medium">{ev.summary}</div>
                    <div className="text-[11px] font-mono text-[var(--msb-secondary)]">
                      {ev.actorName} · {ev.action}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--msb-secondary)] whitespace-nowrap">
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
