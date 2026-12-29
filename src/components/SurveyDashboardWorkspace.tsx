import React, { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  FileArchive,
  KeyRound,
  Layers,
  Printer,
  Route,
  Search,
  Webhook,
} from 'lucide-react';
import { loadSaasInvoices, loadSaasJobs, loadSubscription, PLAN_CATALOG } from '../engine/saasStore';
import { formatArea } from '../engine/surveyEngine';
import type {
  AreaUnit,
  LocalParcelRecord,
  QualityReviewRecord,
} from '../types/parcel';
import {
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
  | 'subdivision'
  | 'quality'
  | 'projects'
  | 'ops-jobs'
  | 'ops-invoicing'
  | 'ops-billing'
  | 'gis-webhooks'
  | 'gis-shapefiles'
  | 'gis-api'
  | 'sync-audit'
  | 'review';

interface SurveyDashboardWorkspaceProps {
  parcels: LocalParcelRecord[];
  qualityReviews?: QualityReviewRecord[];
  workspaceName?: string;
  workspaceTier?: string;
  areaUnit: AreaUnit;
  shapefileExportCount: number;
  apiCallCount: number;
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
    case 'field-active':
      return { key: 'in_progress', label: 'Field Active' };
    case 'scheduled':
      return { key: 'planned', label: 'Scheduled' };
    default:
      return { key: 'draft', label: status };
  }
}

export const SurveyDashboardWorkspace: React.FC<SurveyDashboardWorkspaceProps> = ({
  parcels,
  qualityReviews = [],
  workspaceName,
  workspaceTier,
  areaUnit,
  shapefileExportCount,
  apiCallCount,
  onNavigate,
  onOpenParcel,
  onOpenSubdivision,
  onOpenPrintPlan,
}) => {
  const jobs = useMemo(() => loadSaasJobs(), []);
  const invoices = useMemo(() => loadSaasInvoices(), []);
  const subscription = useMemo(() => loadSubscription(), []);
  const activePlan =
    PLAN_CATALOG.find((p) => p.id === subscription.planId) ?? PLAN_CATALOG[1];

  const [apiKeyStatus, setApiKeyStatus] = useState<MasterKeyBrief | null>(null);
  const [parcelQuery, setParcelQuery] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const boot = await fetch('/api/v1/session/bootstrap');
        if (!boot.ok) return;
        const { sessionToken } = (await boot.json()) as { sessionToken: string };
        const res = await fetch('/api/v1/integrations/master-key/status', {
          headers: { Authorization: `Bearer ${sessionToken}` },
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
  }, []);

  const activeParcels = useMemo(
    () => parcels.filter((p) => !p.metadata?.archived),
    [parcels]
  );

  const visibleParcels = useMemo(() => {
    const q = parcelQuery.trim().toLowerCase();
    if (!q) return activeParcels;
    return activeParcels.filter(
      (p) =>
        p.revision.alias.toLowerCase().includes(q) ||
        (p.metadata?.reference ?? '').toLowerCase().includes(q) ||
        p.revision.methods.join(' ').toLowerCase().includes(q)
    );
  }, [activeParcels, parcelQuery]);

  const totalNetAreaM2 = useMemo(
    () => activeParcels.reduce((sum, p) => sum + p.revision.metrics.netM2, 0),
    [activeParcels]
  );
  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status !== 'completed'),
    [jobs]
  );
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
        .reduce((sum, i) => sum + i.grandTotal, 0),
    [invoices]
  );
  const paidUsd = useMemo(
    () =>
      invoices
        .filter((i) => i.status === 'paid')
        .reduce((sum, i) => sum + i.grandTotal, 0),
    [invoices]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Operations Overview"
        description={`${workspaceName || subscription.organizationName} · WGS84 Ellipsoidal · ${workspaceTier ? `${workspaceTier.charAt(0).toUpperCase()}${workspaceTier.slice(1)}` : activePlan.name} Plan`}
        actions={
          <>
            <Button variant="outline" onClick={() => onNavigate('plots')}>
              <Layers className="w-4 h-4 text-ms-secondary" />
              Open Map Explorer
            </Button>
            <Button variant="primary" onClick={() => onNavigate('subdivision')}>
              <Route className="w-4 h-4" />
              Plan Subdivision
            </Button>
          </>
        }
      />

      {/* Structured 4-Column Operations Strip (Surveying Instrument Band, Tabular Numerals) */}
      <section
        aria-label="Practice metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-ms-surface border border-ms-border rounded-[8px] divide-y sm:divide-y-0 sm:divide-x divide-ms-border overflow-hidden"
      >
        <div className="px-5 py-4 space-y-1">
          <div className="text-xs font-medium text-ms-secondary">Measured Land Portfolio</div>
          <div className="text-[24px] leading-tight font-semibold font-mono tracking-[-0.02em] tabular-nums text-ms-brand">
            {formatArea(totalNetAreaM2, areaUnit)}
          </div>
          <div className="text-xs text-ms-muted">
            {activeParcels.length} parcel{activeParcels.length === 1 ? '' : 's'} · {pendingQaCount} pending QA
          </div>
        </div>

        <div className="px-5 py-4 space-y-1">
          <div className="text-xs font-medium text-ms-secondary">Active Field Job Cards</div>
          <div className="text-[24px] leading-tight font-semibold font-mono tracking-[-0.02em] tabular-nums text-ms-ink">
            {activeJobs.length}
          </div>
          <div className="text-xs text-ms-muted">
            {jobs.length} total orders · {jobs.filter((j) => j.status === 'qa-review').length} awaiting review
          </div>
        </div>

        <div className="px-5 py-4 space-y-1">
          <div className="text-xs font-medium text-ms-secondary">Outstanding Receivables</div>
          <div className="text-[24px] leading-tight font-semibold font-mono tracking-[-0.02em] tabular-nums text-ms-ink">
            ${outstandingUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-xs text-ms-muted">
            ${paidUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} collected · {invoices.length} invoices
          </div>
        </div>

        <div className="px-5 py-4 space-y-1">
          <div className="text-xs font-medium text-ms-secondary">REST API &amp; GIS Output</div>
          <div className="font-display text-[22px] leading-tight font-semibold tracking-[-0.02em] text-ms-ink">
            {apiKeyStatus?.configured ? 'Key Active' : 'Local Ready'}
          </div>
          <div className="text-xs text-ms-muted">
            {apiKeyStatus?.prefix
              ? `Prefix ${apiKeyStatus.prefix} · ${subscription.shapefileExportsThisMonth + shapefileExportCount} SHP exports`
              : `${subscription.apiCallsThisMonth + apiCallCount} API calls · ${subscription.shapefileExportsThisMonth + shapefileExportCount} SHP exports`}
          </div>
        </div>
      </section>

      {/* Compact Tool Launch Bar (Tinted Surveying Instrument Strip) */}
      <section
        aria-label="Surveying tools"
        className="flex flex-wrap items-center justify-between gap-2 bg-ms-surface-secondary border border-ms-border rounded-[8px] px-4 py-2.5"
      >
        <span className="text-xs font-semibold text-ms-ink">Direct workflows</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: 'Field Capture & GNSS', icon: Compass, target: 'field' as DashboardRouteTarget },
            { label: 'Road Subdivision', icon: Route, target: 'subdivision' as DashboardRouteTarget },
            { label: 'ESRI Shapefiles', icon: FileArchive, target: 'gis-shapefiles' as DashboardRouteTarget },
            { label: 'API Keys', icon: KeyRound, target: 'gis-api' as DashboardRouteTarget },
            { label: 'Boundary Webhooks', icon: Webhook, target: 'gis-webhooks' as DashboardRouteTarget },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <Button
                key={tool.label}
                variant="outline"
                size="sm"
                onClick={() => onNavigate(tool.target)}
              >
                <Icon className="w-3.5 h-3.5 text-ms-brand" />
                {tool.label}
              </Button>
            );
          })}
        </div>
      </section>

      {/* Primary Operational Data Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-5">
        {/* Measured Land Register Table */}
        <section className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-ms-surface-secondary border-b border-ms-border flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-[16px] font-semibold tracking-[-0.015em] text-ms-ink">
              Measured Land Register
            </h2>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Filter measured parcels"
                  value={parcelQuery}
                  onChange={(e) => setParcelQuery(e.target.value)}
                  placeholder="Filter parcels…"
                  className="h-8 w-44 pl-8 pr-2.5 text-xs bg-ms-surface border border-ms-border rounded-[6px] text-ms-ink placeholder:text-ms-muted"
                />
              </div>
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
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-ms-border bg-ms-surface-secondary text-xs text-ms-secondary">
                    <th className="py-2.5 px-4 font-medium">Parcel</th>
                    <th className="py-2.5 px-3 font-medium">QA Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Net Area</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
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
                      <tr key={p.id} className="hover:bg-ms-surface-hover transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-ms-ink">{p.revision.alias}</div>
                          <div className="text-xs text-ms-muted">
                            {p.metadata?.reference || p.sourceLabel} · {p.revision.methods.join(', ')}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusIndicator status={qaStatus.key} label={qaStatus.label} />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ms-ink whitespace-nowrap">
                          {formatArea(p.revision.metrics.netM2, areaUnit)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => onOpenParcel(p.id)}
                            className="text-ms-brand hover:underline font-medium"
                          >
                            Map
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenSubdivision(p.id)}
                            className="text-ms-secondary hover:text-ms-ink hover:underline"
                          >
                            Subdivide
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPrintPlan(p.id)}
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

        {/* Active Survey Job Cards Queue */}
        <section className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden flex flex-col shadow-xs">
          <div className="px-4 py-3 border-b border-ms-border bg-ms-surface-secondary flex items-center justify-between gap-2">
            <h2 className="font-display text-[16px] font-semibold tracking-[-0.015em] text-ms-ink">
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
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-ms-border bg-ms-surface-secondary text-xs text-ms-secondary">
                  <th className="py-2.5 px-4 font-medium">Job</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ms-border">
                {jobs.slice(0, 6).map((job) => {
                  const st = mapJobStatus(job.status);
                  return (
                    <tr key={job.id} className="hover:bg-ms-surface-hover transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-ms-ink truncate max-w-[230px]">
                          {job.clientName}
                        </div>
                        <div className="text-xs text-ms-muted truncate max-w-[230px]">
                          <span className="font-mono">{job.jobCode}</span> · {job.parcelAlias}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusIndicator status={st.key} label={st.label} />
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-ms-secondary whitespace-nowrap">
                        {job.dueDate}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 border-t border-ms-border bg-ms-surface-secondary/50 flex items-center justify-between text-xs">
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
