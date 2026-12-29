import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  ClipboardList,
  Compass,
  FileArchive,
  KeyRound,
  Layers,
  MapPin,
  Printer,
  Receipt,
  Route,
} from 'lucide-react';
import { loadSaasInvoices, loadSaasJobs, loadSubscription, PLAN_CATALOG } from '../engine/saasStore';
import { formatArea } from '../engine/surveyEngine';
import type { AreaUnit, LocalParcelRecord } from '../types/parcel';

export type DashboardRouteTarget =
  | 'plots'
  | 'field'
  | 'subdivision'
  | 'ops-jobs'
  | 'ops-invoicing'
  | 'ops-billing'
  | 'gis-vitalarchitect'
  | 'gis-shapefiles'
  | 'gis-api'
  | 'review';

interface SurveyDashboardWorkspaceProps {
  parcels: LocalParcelRecord[];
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

export const SurveyDashboardWorkspace: React.FC<SurveyDashboardWorkspaceProps> = ({
  parcels,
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
  const totalNetAreaM2 = useMemo(
    () => activeParcels.reduce((sum, p) => sum + p.revision.metrics.netM2, 0),
    [activeParcels]
  );
  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status !== 'completed'),
    [jobs]
  );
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
    <div className="space-y-6">
      {/* Executive Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#122E26]">
            Surveying Practice Overview
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            {subscription.organizationName} · WGS84 Geodesic Engine · {activePlan.name} Plan
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('gis-api')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-[#122E26] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#00634F]" />
            {apiKeyStatus?.configured ? 'Manage API Key' : 'Generate MARKSTONE_API_KEY'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('subdivision')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#00634F] text-white hover:bg-[#004D3D] whitespace-nowrap shrink-0"
          >
            <Route className="w-3.5 h-3.5" />
            Plan Road-Access Subdivision
          </button>
        </div>
      </div>

      {/* 4-Column Practice KPI Strip (Single-Elevation, Zero Nested Cards, Tabular Figures) */}
      <section
        aria-label="Practice metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500">Active Land Portfolio</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#122E26]">
            {formatArea(totalNetAreaM2, areaUnit)}
          </div>
          <div className="text-[11px] text-slate-500">
            {activeParcels.length} validated parcel{activeParcels.length === 1 ? '' : 's'} · WGS84
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500">Active Field Job Cards</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#122E26]">
            {activeJobs.length}
          </div>
          <div className="text-[11px] text-slate-500">
            {jobs.length} total orders · {jobs.filter((j) => j.status === 'qa-review').length} in QA review
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500">Invoiced &amp; Pending Fees</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#00634F]">
            ${outstandingUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-500">
            ${paidUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} collected · {invoices.length} invoices
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500">Markstone API &amp; GIS Bridge</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#122E26]">
            {apiKeyStatus?.configured ? 'Active' : 'Ready'}
          </div>
          <div className="text-[11px] text-slate-500">
            {apiKeyStatus?.prefix
              ? `Key ${apiKeyStatus.prefix} (${apiKeyStatus.source === 'env' ? 'Env Secret' : 'Live Session'})`
              : `${subscription.apiCallsThisMonth + apiCallCount} API calls · ${subscription.shapefileExportsThisMonth + shapefileExportCount} SHP exports`}
          </div>
        </div>
      </section>

      {/* Primary Surveying Workflows Grid */}
      <section aria-label="Core surveying modules" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          {
            title: 'Satellite GIS & RTK GPS',
            desc: 'Inspect parcel boundaries over Google Satellite & Hybrid imagery, run geodesic rulers, setback rings, and decode NMEA-0183 RTK fixes.',
            cta: 'Open Satellite GIS',
            icon: Layers,
            target: 'plots' as DashboardRouteTarget,
          },
          {
            title: 'Universal Road Subdivision',
            desc: 'Subdivide large estates with automated spine and double-loaded feeder lanes guaranteeing 100% road frontage and zero landlocked plots.',
            cta: 'Open Subdivision Planner',
            icon: Route,
            target: 'subdivision' as DashboardRouteTarget,
          },
          {
            title: 'ESRI Shapefile Studio',
            desc: 'Generate standards-compliant binary .shp, .shx, .dbf, .prj, and .cpg archives or inspect and import existing zipped Shapefiles.',
            cta: 'Manage Shapefiles',
            icon: FileArchive,
            target: 'gis-shapefiles' as DashboardRouteTarget,
          },
          {
            title: 'VitalArchitect Site Bridge',
            desc: 'Publish signed vitalarchitect-site-v1 packages with UTM projection, local metric ENU coordinates, and buildable setback envelopes.',
            cta: 'Sync to VitalArchitect',
            icon: Building2,
            target: 'gis-vitalarchitect' as DashboardRouteTarget,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => onNavigate(card.target)}
              className="text-left bg-white border border-slate-200 rounded-lg p-4 hover:border-[#00634F] transition-colors flex flex-col justify-between gap-4 group"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#122E26]">
                  <Icon className="w-4 h-4 text-[#00634F] shrink-0" />
                  <span>{card.title}</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{card.desc}</p>
              </div>
              <div className="inline-flex items-center gap-1 text-xs font-medium text-[#00634F] group-hover:underline">
                <span>{card.cta}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </button>
          );
        })}
      </section>

      {/* Operational Data Tables: Active Field Jobs + Parcel Register */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Active Survey Job Queue */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#00634F]" />
              <h2 className="text-sm font-semibold text-[#122E26]">Active Survey Job Cards</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('ops-jobs')}
              className="text-xs font-medium text-[#00634F] hover:underline whitespace-nowrap"
            >
              All Job Cards
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Job Code</th>
                  <th className="py-2.5 px-4 font-medium">Client / Site</th>
                  <th className="py-2.5 px-4 font-medium">Equipment</th>
                  <th className="py-2.5 px-4 font-medium text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.slice(0, 5).map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-medium text-[#122E26] whitespace-nowrap">
                      {job.jobCode}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#122E26] truncate max-w-[200px]">
                        {job.clientName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                        {job.parcelAlias} · {job.status}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {job.equipmentKit}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {job.dueDate}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => onNavigate('ops-invoicing')}
              className="inline-flex items-center gap-1 text-slate-700 hover:text-[#00634F] font-medium"
            >
              <Receipt className="w-3.5 h-3.5" />
              Build Survey Quote / Invoice
            </button>
            <button
              type="button"
              onClick={() => onNavigate('field')}
              className="inline-flex items-center gap-1 text-[#00634F] font-medium hover:underline"
            >
              <Compass className="w-3.5 h-3.5" />
              Start Field Capture
            </button>
          </div>
        </section>

        {/* Measured Land Portfolio Register */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#00634F]" />
              <h2 className="text-sm font-semibold text-[#122E26]">Measured Land Register</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('plots')}
              className="text-xs font-medium text-[#00634F] hover:underline whitespace-nowrap"
            >
              Open GIS Map
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Parcel Alias</th>
                  <th className="py-2.5 px-4 font-medium text-right">Net Area</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeParcels.slice(0, 5).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#122E26]">{p.revision.alias}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.metadata?.reference || p.sourceLabel} · {p.revision.methods.join(', ')}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-[#00634F] whitespace-nowrap">
                      {formatArea(p.revision.metrics.netM2, areaUnit)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => onOpenParcel(p.id)}
                        className="text-[#00634F] hover:underline font-medium"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSubdivision(p.id)}
                        className="text-slate-600 hover:text-[#122E26] hover:underline"
                      >
                        Subdivide
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPrintPlan(p.id)}
                        className="inline-flex items-center gap-0.5 text-slate-600 hover:text-[#122E26] hover:underline"
                        title="Open A4/A3 Vector Print Plan"
                      >
                        <Printer className="w-3 h-3" />
                        Plan
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
