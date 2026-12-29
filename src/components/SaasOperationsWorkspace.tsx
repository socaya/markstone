import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileText,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
} from 'lucide-react';
import {
  calculateSurveyQuote,
  loadRateCard,
  loadSaasInvoices,
  loadSaasJobs,
  loadSubscription,
  PLAN_CATALOG,
  saveRateCard,
  saveSaasInvoices,
  saveSaasJobs,
  saveSubscription,
} from '../engine/saasStore';
import { formatArea } from '../engine/surveyEngine';
import type {
  AreaUnit,
  InvoiceStatus,
  JobCardStatus,
  LocalParcelRecord,
  PricingRateCard,
  SubscriptionPlanId,
  SubscriptionState,
  SurveyInvoice,
  SurveyJobCard,
  SurveyServiceType,
} from '../types/parcel';

interface SaasOperationsWorkspaceProps {
  parcels: LocalParcelRecord[];
  areaUnit: AreaUnit;
  shapefileExportCount: number;
  apiCallCount: number;
  initialTab?: OpsTab;
  onTabChange?: (tab: OpsTab) => void;
  onOpenParcel: (parcelId: string) => void;
  onOpenSubdivision: (parcelId: string) => void;
}

type OpsTab = 'jobs' | 'invoicing' | 'billing';

const SERVICE_LABELS: Record<SurveyServiceType, string> = {
  'plot-boundary': 'Plot Boundary Survey',
  'large-land-survey': 'Large Land Survey',
  'subdivision-beaconing': 'Subdivision & Road Design',
  'topographic-gis': 'Topographic & GIS Mapping',
  'gis-cad-handoff': 'GIS / CAD Boundary API Package',
};

const JOB_STATUS_LABELS: Record<JobCardStatus, string> = {
  planned: 'Planned',
  assigned: 'Field Assigned',
  'in-progress': 'In Progress',
  'qa-review': 'QA Review',
  completed: 'Completed',
};

const CURRENCY_SYMBOL: Record<PricingRateCard['currency'], string> = {
  USD: '$',
  UGX: 'UGX ',
  KES: 'KES ',
  EUR: '€',
};

function fmtMoney(amount: number, currency: PricingRateCard['currency']): string {
  return `${CURRENCY_SYMBOL[currency]}${amount.toLocaleString(undefined, {
    minimumFractionDigits: currency === 'UGX' ? 0 : 2,
    maximumFractionDigits: currency === 'UGX' ? 0 : 2,
  })}`;
}

export const SaasOperationsWorkspace: React.FC<SaasOperationsWorkspaceProps> = ({
  parcels,
  areaUnit,
  shapefileExportCount,
  apiCallCount,
  initialTab = 'jobs',
  onTabChange,
  onOpenParcel,
  onOpenSubdivision,
}) => {
  const [activeTab, setActiveTab] = useState<OpsTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const switchTab = (next: OpsTab) => {
    setActiveTab(next);
    onTabChange?.(next);
  };
  const [jobs, setJobs] = useState<SurveyJobCard[]>(loadSaasJobs);
  const [rates, setRates] = useState<PricingRateCard>(loadRateCard);
  const [invoices, setInvoices] = useState<SurveyInvoice[]>(loadSaasInvoices);
  const [subscription, setSubscription] = useState<SubscriptionState>(loadSubscription);

  // Jobs filter & new job form
  const [jobSearch, setJobSearch] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState<'all' | JobCardStatus>('all');
  const [selectedJobId, setSelectedJobId] = useState<string>(() => loadSaasJobs()[0]?.id ?? '');
  const [showNewJobForm, setShowNewJobForm] = useState(false);

  const [newJobTitle, setNewJobTitle] = useState('');
  const [newJobClient, setNewJobClient] = useState('');
  const [newJobContact, setNewJobContact] = useState('');
  const [newJobService, setNewJobService] = useState<SurveyServiceType>('subdivision-beaconing');
  const [newJobParcelId, setNewJobParcelId] = useState<string>(parcels[0]?.id ?? '');
  const [newJobLead, setNewJobLead] = useState('R. K. Mukasa, Reg. Surveyor');
  const [newJobKit, setNewJobKit] =
    useState<SurveyJobCard['equipmentKit']>('RTK Dual-Freq GNSS');
  const [newJobLots, setNewJobLots] = useState(12);
  const [newJobDate, setNewJobDate] = useState('2027-01-06');

  // Quote builder & invoice preview state
  const [quoteParcelId, setQuoteParcelId] = useState<string>(parcels[0]?.id ?? '');
  const [quoteService, setQuoteService] = useState<SurveyServiceType>('subdivision-beaconing');
  const [quoteClient, setQuoteClient] = useState('Kampala Ridge Estates Ltd');
  const [quoteEmail, setQuoteEmail] = useState('accounts@kampalaridge.example');
  const [quoteLots, setQuoteLots] = useState(16);
  const [quoteIncludeRoad, setQuoteIncludeRoad] = useState(true);
  const [quoteIncludePack, setQuoteIncludePack] = useState(true);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    () => loadSaasInvoices()[0]?.id ?? ''
  );
  const [opsNotice, setOpsNotice] = useState<string | null>(null);

  useEffect(() => {
    saveSaasJobs(jobs);
  }, [jobs]);

  useEffect(() => {
    saveRateCard(rates);
  }, [rates]);

  useEffect(() => {
    saveSaasInvoices(invoices);
  }, [invoices]);

  useEffect(() => {
    saveSubscription(subscription);
  }, [subscription]);

  const filteredJobs = useMemo(() => {
    const q = jobSearch.trim().toLowerCase();
    return jobs.filter((j) => {
      if (jobStatusFilter !== 'all' && j.status !== jobStatusFilter) return false;
      if (!q) return true;
      return (
        j.jobCode.toLowerCase().includes(q) ||
        j.title.toLowerCase().includes(q) ||
        j.clientName.toLowerCase().includes(q) ||
        j.parcelAlias.toLowerCase().includes(q)
      );
    });
  }, [jobs, jobSearch, jobStatusFilter]);

  const activeJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) ?? filteredJobs[0] ?? null,
    [jobs, selectedJobId, filteredJobs]
  );

  const quoteParcel = useMemo(
    () => parcels.find((p) => p.id === quoteParcelId) ?? parcels[0] ?? null,
    [parcels, quoteParcelId]
  );

  const liveQuote = useMemo(() => {
    return calculateSurveyQuote({
      serviceType: quoteService,
      areaM2: quoteParcel?.revision.metrics.netM2 ?? 10000,
      lotCount: quoteLots,
      includeRoadDesign: quoteIncludeRoad,
      includeShapefilePack: quoteIncludePack,
      rates,
    });
  }, [quoteService, quoteParcel, quoteLots, quoteIncludeRoad, quoteIncludePack, rates]);

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedInvoiceId) ?? invoices[0] ?? null,
    [invoices, selectedInvoiceId]
  );

  const activePlan =
    PLAN_CATALOG.find((p) => p.id === subscription.planId) ?? PLAN_CATALOG[1];

  const handleCreateJob = (e: React.FormEvent) => {
    e.preventDefault();
    const linked = parcels.find((p) => p.id === newJobParcelId) ?? parcels[0] ?? null;
    const code = `MS-2026-${String(107 + jobs.length).padStart(4, '0')}`;
    const created: SurveyJobCard = {
      id: `job-${crypto.randomUUID().slice(0, 8)}`,
      jobCode: code,
      title:
        newJobTitle.trim() ||
        `${linked?.revision.alias ?? 'Field Parcel'} — ${SERVICE_LABELS[newJobService]}`,
      clientName: newJobClient.trim() || 'Private Landowner',
      clientContact: newJobContact.trim() || 'client@example.org',
      serviceType: newJobService,
      parcelId: linked?.id ?? null,
      parcelAlias: linked?.revision.alias ?? 'Unassigned Parcel',
      location: linked?.metadata?.location || 'WGS84 Survey Datum',
      estimatedAreaM2: linked?.revision.metrics.netM2 ?? 5000,
      targetLotCount: newJobService === 'subdivision-beaconing' ? newJobLots : 1,
      surveyorLead: newJobLead.trim() || 'Assigned Lead',
      equipmentKit: newJobKit,
      scheduledDate: newJobDate,
      dueDate: newJobDate,
      status: 'planned',
      priority: 'standard',
      checklist: [
        { id: 'c1', label: 'Verify control datum & GNSS calibration', done: false },
        { id: 'c2', label: 'Complete boundary occupation / road layout', done: false },
        { id: 'c3', label: 'Run topology QA & generate deliverables', done: false },
      ],
      notes: '',
      createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    setJobs((prev) => [created, ...prev]);
    setSelectedJobId(created.id);
    setShowNewJobForm(false);
    setNewJobTitle('');
    setNewJobClient('');
    setNewJobContact('');
    setOpsNotice(`Created job card ${created.jobCode} for ${created.clientName}.`);
  };

  const handleUpdateJobStatus = (jobId: string, status: JobCardStatus) => {
    setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, status } : j)));
  };

  const handleToggleChecklist = (jobId: string, checkId: string) => {
    setJobs((prev) =>
      prev.map((j) =>
        j.id === jobId
          ? {
              ...j,
              checklist: j.checklist.map((c) =>
                c.id === checkId ? { ...c, done: !c.done } : c
              ),
            }
          : j
      )
    );
  };

  const handleDeleteJob = (jobId: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
  };

  const handleGenerateInvoiceFromJob = (job: SurveyJobCard) => {
    const q = calculateSurveyQuote({
      serviceType: job.serviceType,
      areaM2: job.estimatedAreaM2,
      lotCount: job.targetLotCount,
      includeRoadDesign: job.serviceType === 'subdivision-beaconing',
      includeShapefilePack: true,
      rates,
    });
    const invNum = `INV-2026-${String(1043 + invoices.length)}`;
    const inv: SurveyInvoice = {
      id: `inv-${crypto.randomUUID().slice(0, 8)}`,
      invoiceNumber: invNum,
      jobId: job.id,
      jobCode: job.jobCode,
      clientName: job.clientName,
      clientEmail: job.clientContact,
      currency: rates.currency,
      issuedDate: new Date().toISOString().slice(0, 10),
      dueDate: job.dueDate,
      status: 'issued',
      items: q.items,
      subtotal: q.subtotal,
      taxRatePct: rates.taxRatePct,
      taxAmount: q.taxAmount,
      grandTotal: q.grandTotal,
      paidAt: null,
      notes: `Generated from Job Card ${job.jobCode} (${job.parcelAlias}).`,
    };
    setInvoices((prev) => [inv, ...prev]);
    setSelectedInvoiceId(inv.id);
    switchTab('invoicing');
    setOpsNotice(`Issued invoice ${inv.invoiceNumber} for ${job.clientName}.`);
  };

  const handleCreateInvoiceFromQuote = () => {
    const invNum = `INV-2026-${String(1043 + invoices.length)}`;
    const inv: SurveyInvoice = {
      id: `inv-${crypto.randomUUID().slice(0, 8)}`,
      invoiceNumber: invNum,
      jobId: null,
      jobCode: 'DIRECT-QUOTE',
      clientName: quoteClient.trim() || 'Survey Client',
      clientEmail: quoteEmail.trim() || 'billing@client.example',
      currency: rates.currency,
      issuedDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      status: 'issued',
      items: liveQuote.items,
      subtotal: liveQuote.subtotal,
      taxRatePct: rates.taxRatePct,
      taxAmount: liveQuote.taxAmount,
      grandTotal: liveQuote.grandTotal,
      paidAt: null,
      notes: `Quote based on ${quoteParcel?.revision.alias ?? 'parcel'} (${formatArea(quoteParcel?.revision.metrics.netM2 ?? 0, areaUnit)}).`,
    };
    setInvoices((prev) => [inv, ...prev]);
    setSelectedInvoiceId(inv.id);
    setOpsNotice(`Created invoice ${inv.invoiceNumber} (${fmtMoney(inv.grandTotal, inv.currency)}).`);
  };

  const handleSetInvoiceStatus = (invId: string, status: InvoiceStatus) => {
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === invId
          ? {
              ...inv,
              status,
              paidAt: status === 'paid' ? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') : null,
            }
          : inv
      )
    );
  };

  const handleSwitchPlan = (planId: SubscriptionPlanId) => {
    const target = PLAN_CATALOG.find((p) => p.id === planId);
    if (!target) return;
    const price =
      subscription.billingCycle === 'annual' ? target.annualUsd * 12 : target.monthlyUsd;
    setSubscription((prev) => ({
      ...prev,
      planId,
      billingHistory: [
        {
          id: `bh-${crypto.randomUUID().slice(0, 6)}`,
          date: new Date().toISOString().slice(0, 10),
          description: `Switched to ${target.name} (${prev.billingCycle})`,
          amountUsd: price,
          status: 'upcoming',
        },
        ...prev.billingHistory,
      ],
    }));
    setOpsNotice(`Updated organization subscription to ${target.name}.`);
  };

  // Revenue KPI rollups
  const billingTotals = useMemo(() => {
    const paid = invoices
      .filter((i) => i.status === 'paid')
      .reduce((s, i) => s + i.grandTotal, 0);
    const outstanding = invoices
      .filter((i) => i.status === 'issued' || i.status === 'overdue')
      .reduce((s, i) => s + i.grandTotal, 0);
    const activeJobs = jobs.filter((j) => j.status !== 'completed').length;
    return { paid, outstanding, activeJobs };
  }, [invoices, jobs]);

  return (
    <div className="flex flex-col gap-4">
      {/* Sub-navigation & High-Level Operational KPI Strip */}
      <div className="no-print bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
          {(
            [
              { id: 'jobs', label: 'Survey Planning & Job Cards', icon: ClipboardList },
              { id: 'invoicing', label: 'Pricing & Invoicing', icon: Receipt },
              { id: 'billing', label: 'Billing & Subscriptions', icon: CreditCard },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === t.id
                    ? 'bg-white text-ms-ink shadow-xs'
                    : 'text-slate-600 hover:text-ms-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-5 text-xs">
          <div>
            <span className="text-slate-500">Active Jobs: </span>
            <span className="font-mono font-semibold tabular-nums text-ms-ink">
              {billingTotals.activeJobs}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Collected: </span>
            <span className="font-mono font-semibold tabular-nums text-ms-brand">
              {fmtMoney(billingTotals.paid, rates.currency)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Outstanding: </span>
            <span className="font-mono font-semibold tabular-nums text-amber-800">
              {fmtMoney(billingTotals.outstanding, rates.currency)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Plan: </span>
            <span className="font-semibold text-ms-ink">{activePlan.name}</span>
          </div>
        </div>
      </div>

      {opsNotice && (
        <div className="no-print px-4 py-2 rounded-md bg-ms-brand-subtle border border-ms-brand/25 text-xs text-ms-ink flex items-center justify-between">
          <span>{opsNotice}</span>
          <button
            type="button"
            onClick={() => setOpsNotice(null)}
            className="underline font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: SURVEY PLANNING & JOB CARDS */}
      {activeTab === 'jobs' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={jobSearch}
                    onChange={(e) => setJobSearch(e.target.value)}
                    placeholder="Search job code, client, or parcel…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md"
                  />
                </div>
                <select
                  aria-label="Filter jobs by status"
                  value={jobStatusFilter}
                  onChange={(e) => setJobStatusFilter(e.target.value as 'all' | JobCardStatus)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                >
                  <option value="all">All statuses</option>
                  <option value="planned">Planned</option>
                  <option value="assigned">Field Assigned</option>
                  <option value="in-progress">In Progress</option>
                  <option value="qa-review">QA Review</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowNewJobForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-ms-brand text-white hover:bg-ms-brand-hover whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Job Card
              </button>
            </div>

            {showNewJobForm && (
              <form
                onSubmit={handleCreateJob}
                className="p-4 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
              >
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-slate-600 font-medium">Survey Job Title</span>
                  <input
                    type="text"
                    required
                    value={newJobTitle}
                    onChange={(e) => setNewJobTitle(e.target.value)}
                    placeholder="e.g., Wakiso 12-Acre Subdivision & Road Network"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">Service Type</span>
                  <select
                    value={newJobService}
                    onChange={(e) => setNewJobService(e.target.value as SurveyServiceType)}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                  >
                    {Object.entries(SERVICE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">Client Organization</span>
                  <input
                    type="text"
                    required
                    value={newJobClient}
                    onChange={(e) => setNewJobClient(e.target.value)}
                    placeholder="Client name"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">Client Contact / Email</span>
                  <input
                    type="text"
                    value={newJobContact}
                    onChange={(e) => setNewJobContact(e.target.value)}
                    placeholder="client@organization.com"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">Linked Parcel</span>
                  <select
                    value={newJobParcelId}
                    onChange={(e) => setNewJobParcelId(e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                  >
                    {parcels.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.revision.alias}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">Equipment Kit</span>
                  <select
                    value={newJobKit}
                    onChange={(e) =>
                      setNewJobKit(e.target.value as SurveyJobCard['equipmentKit'])
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                  >
                    <option value="RTK Dual-Freq GNSS">RTK Dual-Freq GNSS</option>
                    <option value="Total Station + GNSS">Total Station + GNSS</option>
                    <option value="Handheld GNSS + Tape">Handheld GNSS + Tape</option>
                    <option value="UAV Photogrammetry + GCP">UAV Photogrammetry + GCP</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">Lead Surveyor</span>
                  <input
                    type="text"
                    value={newJobLead}
                    onChange={(e) => setNewJobLead(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">Target Date</span>
                  <input
                    type="date"
                    value={newJobDate}
                    onChange={(e) => setNewJobDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">Target Lots (Subdivision)</span>
                  <input
                    type="number"
                    min={1}
                    value={newJobLots}
                    onChange={(e) => setNewJobLots(Number(e.target.value) || 1)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white font-mono tabular-nums"
                  />
                </label>
                <div className="sm:col-span-3 flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowNewJobForm(false)}
                    className="px-3 py-1.5 rounded border border-slate-200 bg-white text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded bg-ms-brand text-white font-medium hover:bg-ms-brand-hover"
                  >
                    Save Job Card
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Job Code</th>
                    <th className="py-2.5 px-4 font-medium">Assignment & Client</th>
                    <th className="py-2.5 px-4 font-medium">Service</th>
                    <th className="py-2.5 px-4 font-medium text-right">Area</th>
                    <th className="py-2.5 px-4 font-medium">Due</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredJobs.map((job) => {
                    const isSel = activeJob?.id === job.id;
                    return (
                      <tr
                        key={job.id}
                        onClick={() => setSelectedJobId(job.id)}
                        className={`cursor-pointer ${
                          isSel ? 'bg-ms-brand-subtle' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-mono font-semibold text-ms-ink whitespace-nowrap">
                          {job.jobCode}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-ms-ink">{job.title}</div>
                          <div className="text-[11px] text-slate-500">
                            {job.clientName} · {job.surveyorLead}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                          {SERVICE_LABELS[job.serviceType]}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {formatArea(job.estimatedAreaM2, areaUnit)}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {job.dueDate}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap font-medium">
                          <span
                            className={
                              job.status === 'completed'
                                ? 'text-ms-brand'
                                : job.status === 'qa-review'
                                  ? 'text-blue-700'
                                  : job.status === 'in-progress'
                                    ? 'text-amber-800'
                                    : 'text-slate-600'
                            }
                          >
                            {JOB_STATUS_LABELS[job.status]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Job Card Inspector & Field Dispatch Actions */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
            {activeJob ? (
              <div className="divide-y divide-slate-200 text-xs">
                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-500">
                      {activeJob.jobCode} · {SERVICE_LABELS[activeJob.serviceType]}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteJob(activeJob.id)}
                      className="p-1 text-slate-400 hover:text-red-700"
                      title="Delete job card"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <h3 className="text-sm font-semibold text-ms-ink">{activeJob.title}</h3>
                  <div className="text-slate-600">
                    Client: <span className="font-medium text-ms-ink">{activeJob.clientName}</span>{' '}
                    ({activeJob.clientContact})
                  </div>
                </div>

                <div className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ms-ink">Workflow Stage</span>
                    <select
                      aria-label="Job workflow stage"
                      value={activeJob.status}
                      onChange={(e) =>
                        handleUpdateJobStatus(activeJob.id, e.target.value as JobCardStatus)
                      }
                      className="px-2.5 py-1 border border-slate-200 rounded bg-white font-medium text-ms-ink"
                    >
                      {Object.entries(JOB_STATUS_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                    <div>
                      <dt className="text-slate-500">Linked Parcel</dt>
                      <dd className="font-medium text-ms-ink">{activeJob.parcelAlias}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Surveyor Lead</dt>
                      <dd className="font-medium text-ms-ink">{activeJob.surveyorLead}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Instrument Kit</dt>
                      <dd className="font-medium text-ms-ink">{activeJob.equipmentKit}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Estimated Area</dt>
                      <dd className="font-mono tabular-nums font-medium text-ms-ink">
                        {formatArea(activeJob.estimatedAreaM2, areaUnit)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="p-4 space-y-2">
                  <div className="font-semibold text-ms-ink">Field & QA Checklist</div>
                  <div className="space-y-1.5">
                    {activeJob.checklist.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-start gap-2 cursor-pointer text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => handleToggleChecklist(activeJob.id, item.id)}
                          className="mt-0.5 accent-ms-brand"
                        />
                        <span className={item.done ? 'line-through text-slate-400' : ''}>
                          {item.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="p-4 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {activeJob.parcelId && (
                      <button
                        type="button"
                        onClick={() => onOpenParcel(activeJob.parcelId!)}
                        className="px-3 py-2 rounded-md border border-slate-300 bg-white text-ms-ink font-medium hover:bg-slate-50"
                      >
                        Inspect Parcel
                      </button>
                    )}
                    {activeJob.parcelId && (
                      <button
                        type="button"
                        onClick={() => onOpenSubdivision(activeJob.parcelId!)}
                        className="px-3 py-2 rounded-md border border-slate-300 bg-white text-ms-ink font-medium hover:bg-slate-50"
                      >
                        Plan Subdivision
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGenerateInvoiceFromJob(activeJob)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-ms-brand text-white font-medium hover:bg-ms-brand-hover"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Generate Invoice from Job Card
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">
                Select a job card to inspect field checklist and billing actions.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PRICING RATE CARD, QUOTE ESTIMATOR & INVOICING */}
      {activeTab === 'invoicing' && (
        <div className="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-4">
          {/* Left: Service Rate Card & Live Quote Builder */}
          <div className="no-print flex flex-col gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ms-ink">Service Rate Card</h3>
                <select
                  aria-label="Billing currency"
                  value={rates.currency}
                  onChange={(e) =>
                    setRates({ ...rates, currency: e.target.value as PricingRateCard['currency'] })
                  }
                  className="px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                >
                  <option value="USD">USD ($)</option>
                  <option value="UGX">UGX</option>
                  <option value="KES">KES</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-600">Mobilization Base</span>
                  <input
                    type="number"
                    value={rates.mobilizationBase}
                    onChange={(e) =>
                      setRates({ ...rates, mobilizationBase: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Plot Survey / Acre</span>
                  <input
                    type="number"
                    value={rates.plotBoundaryPerAcre}
                    onChange={(e) =>
                      setRates({ ...rates, plotBoundaryPerAcre: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Large Land / Ha</span>
                  <input
                    type="number"
                    value={rates.largeLandPerHectare}
                    onChange={(e) =>
                      setRates({ ...rates, largeLandPerHectare: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Subdivision / Lot</span>
                  <input
                    type="number"
                    value={rates.subdivisionPerLot}
                    onChange={(e) =>
                      setRates({ ...rates, subdivisionPerLot: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Road Network Design</span>
                  <input
                    type="number"
                    value={rates.roadNetworkDesignFee}
                    onChange={(e) =>
                      setRates({ ...rates, roadNetworkDesignFee: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">VAT / Tax (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={rates.taxRatePct}
                    onChange={(e) =>
                      setRates({ ...rates, taxRatePct: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </label>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-ms-ink">Instant Quote Builder</h3>
              <div className="space-y-2">
                <label className="block space-y-1">
                  <span className="text-slate-600">Parcel for Area Sizing</span>
                  <select
                    value={quoteParcelId}
                    onChange={(e) => setQuoteParcelId(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  >
                    {parcels.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.revision.alias} ({formatArea(p.revision.metrics.netM2, areaUnit)})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-slate-600">Service Scope</span>
                    <select
                      value={quoteService}
                      onChange={(e) => setQuoteService(e.target.value as SurveyServiceType)}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                    >
                      {Object.entries(SERVICE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">Subdivision Lots</span>
                    <input
                      type="number"
                      min={0}
                      value={quoteLots}
                      onChange={(e) => setQuoteLots(Number(e.target.value) || 0)}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={quoteClient}
                    onChange={(e) => setQuoteClient(e.target.value)}
                    placeholder="Client name"
                    className="px-2.5 py-1.5 border border-slate-200 rounded"
                  />
                  <input
                    type="email"
                    value={quoteEmail}
                    onChange={(e) => setQuoteEmail(e.target.value)}
                    placeholder="Client email"
                    className="px-2.5 py-1.5 border border-slate-200 rounded"
                  />
                </div>

                <div className="flex flex-col gap-1.5 pt-1 text-slate-700">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={quoteIncludeRoad}
                      onChange={(e) => setQuoteIncludeRoad(e.target.checked)}
                      className="accent-ms-brand"
                    />
                    Include Universal Access Road Network Design
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={quoteIncludePack}
                      onChange={(e) => setQuoteIncludePack(e.target.checked)}
                      className="accent-ms-brand"
                    />
                    Include ESRI Shapefile & Signed Boundary API Pack
                  </label>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                <div>
                  <div className="text-slate-500">Estimated Total (incl. {rates.taxRatePct}% tax)</div>
                  <div className="text-base font-mono font-bold tabular-nums text-ms-brand">
                    {fmtMoney(liveQuote.grandTotal, rates.currency)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCreateInvoiceFromQuote}
                  className="px-3.5 py-2 rounded-md bg-ms-brand text-white font-medium hover:bg-ms-brand-hover whitespace-nowrap"
                >
                  Issue Invoice
                </button>
              </div>
            </div>
          </div>

          {/* Right: Invoice Register & Printable Tax Invoice Sheet */}
          <div className="flex flex-col gap-4 min-w-0">
            <div className="no-print bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 font-semibold text-xs text-ms-ink">
                Invoice Ledger ({invoices.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-2 px-4 font-medium">Invoice #</th>
                      <th className="py-2 px-4 font-medium">Client</th>
                      <th className="py-2 px-4 font-medium">Issued</th>
                      <th className="py-2 px-4 font-medium">Status</th>
                      <th className="py-2 px-4 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoices.map((inv) => (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedInvoiceId(inv.id)}
                        className={`cursor-pointer ${
                          selectedInvoice?.id === inv.id ? 'bg-ms-brand-subtle' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2 px-4 font-mono font-semibold text-ms-ink">
                          {inv.invoiceNumber}
                        </td>
                        <td className="py-2 px-4 text-slate-800">{inv.clientName}</td>
                        <td className="py-2 px-4 font-mono tabular-nums text-slate-600">
                          {inv.issuedDate}
                        </td>
                        <td className="py-2 px-4 capitalize font-medium">
                          <span
                            className={
                              inv.status === 'paid'
                                ? 'text-ms-brand'
                                : inv.status === 'overdue'
                                  ? 'text-red-700'
                                  : 'text-amber-800'
                            }
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-2 px-4 text-right font-mono font-semibold tabular-nums text-ms-ink">
                          {fmtMoney(inv.grandTotal, inv.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedInvoice && (
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <div className="text-base font-bold text-ms-ink">
                      {subscription.organizationName}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      Tax Invoice · {selectedInvoice.invoiceNumber} · Job {selectedInvoice.jobCode}
                    </div>
                  </div>
                  <div className="no-print flex items-center gap-2">
                    {selectedInvoice.status !== 'paid' && (
                      <button
                        type="button"
                        onClick={() => handleSetInvoiceStatus(selectedInvoice.id, 'paid')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ms-brand text-white font-medium hover:bg-ms-brand-hover"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Paid
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-ms-ink font-medium hover:bg-slate-50"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Invoice
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-slate-500">Billed To</div>
                    <div className="font-semibold text-ms-ink mt-0.5">
                      {selectedInvoice.clientName}
                    </div>
                    <div className="text-slate-600">{selectedInvoice.clientEmail}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums space-y-0.5">
                    <div>Issued: {selectedInvoice.issuedDate}</div>
                    <div>Due: {selectedInvoice.dueDate}</div>
                    <div className="font-sans font-semibold capitalize text-ms-brand">
                      Status: {selectedInvoice.status}
                    </div>
                  </div>
                </div>

                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-y border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-2 px-3 font-medium">Description</th>
                      <th className="py-2 px-3 font-medium text-right">Qty</th>
                      <th className="py-2 px-3 font-medium text-right">Rate</th>
                      <th className="py-2 px-3 font-medium text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedInvoice.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 px-3 text-ms-ink">{item.description}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {fmtMoney(item.unitPrice, selectedInvoice.currency)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-medium tabular-nums text-ms-ink">
                          {fmtMoney(item.total, selectedInvoice.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex justify-end">
                  <dl className="w-64 space-y-1.5 font-mono tabular-nums">
                    <div className="flex justify-between text-slate-600">
                      <dt>Subtotal</dt>
                      <dd>{fmtMoney(selectedInvoice.subtotal, selectedInvoice.currency)}</dd>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <dt>Tax ({selectedInvoice.taxRatePct}%)</dt>
                      <dd>{fmtMoney(selectedInvoice.taxAmount, selectedInvoice.currency)}</dd>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-ms-ink border-t border-slate-200 pt-1.5">
                      <dt>Total Due</dt>
                      <dd>{fmtMoney(selectedInvoice.grandTotal, selectedInvoice.currency)}</dd>
                    </div>
                  </dl>
                </div>

                {selectedInvoice.notes && (
                  <div className="pt-3 border-t border-slate-200 text-slate-500">
                    {selectedInvoice.notes}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BILLING & SUBSCRIPTIONS */}
      {activeTab === 'billing' && (
        <div className="space-y-4">
          {/* Active Subscription & Real Usage Summary */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-ms-ink">
                  {subscription.organizationName} · {activePlan.name}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {subscription.paymentMethodSummary} · Next renewal {subscription.nextRenewalDate} ·{' '}
                  {subscription.billingEmail}
                </p>
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md text-xs">
                <button
                  type="button"
                  onClick={() => setSubscription({ ...subscription, billingCycle: 'monthly' })}
                  className={`px-3 py-1.5 rounded font-medium ${
                    subscription.billingCycle === 'monthly'
                      ? 'bg-white text-ms-ink shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setSubscription({ ...subscription, billingCycle: 'annual' })}
                  className={`px-3 py-1.5 rounded font-medium ${
                    subscription.billingCycle === 'annual'
                      ? 'bg-white text-ms-ink shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Annual (Save 20%)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 text-xs">
              <div className="space-y-1">
                <div className="text-slate-500">Portfolio Parcels</div>
                <div className="text-lg font-mono font-bold tabular-nums text-ms-ink">
                  {parcels.length}
                </div>
                <div className="text-[11px] text-slate-500">Limit: {activePlan.limits.activeParcels}</div>
              </div>
              <div className="space-y-1">
                <div className="text-slate-500">Team Seats</div>
                <div className="text-lg font-mono font-bold tabular-nums text-ms-ink">
                  {subscription.seatsUsed} / {activePlan.limits.teamSeats}
                </div>
                <div className="text-[11px] text-slate-500">Licensed surveyors & GIS analysts</div>
              </div>
              <div className="space-y-1">
                <div className="text-slate-500">Shapefile (.zip) Exports</div>
                <div className="text-lg font-mono font-bold tabular-nums text-ms-ink">
                  {subscription.shapefileExportsThisMonth + shapefileExportCount}
                </div>
                <div className="text-[11px] text-slate-500">
                  Allowance: {activePlan.limits.shapefileExportsPerMo}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-slate-500">Markstone REST API Calls</div>
                <div className="text-lg font-mono font-bold tabular-nums text-ms-ink">
                  {(subscription.apiCallsThisMonth + apiCallCount).toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-500">
                  Allowance: {activePlan.limits.restApiCalls}
                </div>
              </div>
            </div>
          </div>

          {/* Plan Tier Comparison Grid (concrete limits, named by audience) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {PLAN_CATALOG.map((plan) => {
              const isCurrent = plan.id === subscription.planId;
              const price =
                subscription.billingCycle === 'annual' ? plan.annualUsd : plan.monthlyUsd;
              return (
                <div
                  key={plan.id}
                  className={`bg-white rounded-lg p-5 flex flex-col justify-between gap-4 border ${
                    isCurrent ? 'border-ms-brand ring-1 ring-ms-brand/20' : 'border-slate-200'
                  }`}
                >
                  <div className="space-y-3">
                    <div>
                      <div className="text-xs text-slate-500">{plan.audience}</div>
                      <h3 className="text-base font-bold text-ms-ink mt-0.5">{plan.name}</h3>
                    </div>

                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-mono font-bold tabular-nums text-ms-ink">
                        ${price}
                      </span>
                      <span className="text-xs text-slate-500">
                        / month {subscription.billingCycle === 'annual' ? '(billed annually)' : ''}
                      </span>
                    </div>

                    <dl className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Plots</dt>
                        <dd className="font-medium text-ms-ink text-right">
                          {plan.limits.activeParcels}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Large Land Cap</dt>
                        <dd className="font-medium text-ms-ink text-right">
                          {plan.limits.largeLandMaxHa}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Road Subdivision</dt>
                        <dd className="font-medium text-ms-ink text-right">
                          {plan.limits.subdivisionPlanner}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Shapefiles</dt>
                        <dd className="font-medium text-ms-ink text-right">
                          {plan.limits.shapefileExportsPerMo}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Markstone REST API</dt>
                        <dd className="font-medium text-ms-ink text-right">
                          {plan.limits.restApiCalls}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Satellite & RTK</dt>
                        <dd className="font-medium text-ms-ink text-right">
                          {plan.limits.satelliteGisRtk}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <button
                    type="button"
                    disabled={isCurrent}
                    onClick={() => handleSwitchPlan(plan.id)}
                    className={`w-full py-2 px-3 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                      isCurrent
                        ? 'bg-ms-brand-subtle text-ms-brand cursor-default'
                        : 'bg-ms-brand text-white hover:bg-ms-brand-hover'
                    }`}
                  >
                    {isCurrent ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Current Plan
                      </>
                    ) : (
                      `Switch to ${plan.name}`
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Subscription Billing History */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 text-xs font-semibold text-ms-ink flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-ms-brand" />
              Subscription Billing Ledger
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2 px-4 font-medium">Date</th>
                  <th className="py-2 px-4 font-medium">Description</th>
                  <th className="py-2 px-4 font-medium">Status</th>
                  <th className="py-2 px-4 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subscription.billingHistory.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2 px-4 font-mono tabular-nums text-slate-600">{row.date}</td>
                    <td className="py-2 px-4 text-ms-ink">{row.description}</td>
                    <td className="py-2 px-4 capitalize font-medium text-slate-700">
                      {row.status}
                    </td>
                    <td className="py-2 px-4 text-right font-mono font-semibold tabular-nums text-ms-ink">
                      ${row.amountUsd.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
