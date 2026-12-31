import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  CURRENCY_META,
  computePriceSummary,
  getActivePriceVersion,
  loadAuthoritativePackages,
  loadAuthoritativePriceVersions,
  subscribeCommercialCatalogue,
  type CommercialPackageDefinition,
  type PriceVersionRecord,
  type SupportedCurrency,
} from '../engine/commercialCatalogue';
import {
  applyInvoicePayment,
  buildSurveyQuoteItems,
  loadInvoices,
  loadJobs,
  loadRateCard,
  loadSubscription,
  PLAN_CATALOG,
  saveInvoices,
  saveJobs,
  saveRateCard,
  saveSubscription,
} from '../engine/saasStore';
import { formatArea } from '../engine/surveyEngine';
import type {
  AreaUnit,
  ClientDirectoryRecord,
  InvoicePaymentRecord,
  InvoiceStatus,
  JobCardStatus,
  LocalParcelRecord,
  PricingRateCard,
  SubscriptionPlanId,
  SubscriptionState,
  SurveyInvoice,
  SurveyJobCard,
  SurveyProjectRecord,
  SurveyServiceType,
  WorkspaceSettings,
} from '../types/parcel';
import { Badge, Button, NoticeBanner, PageHeader } from './ui/DesignSystem';
import { Dialog } from './ui/Dialog';
import { SavedViews } from './ui/SavedViews';
import { Table } from './ui/Table';

interface SaasOperationsWorkspaceProps {
  workspaceId: string;
  workspaceSettings?: WorkspaceSettings;
  parcels: LocalParcelRecord[];
  clients?: ClientDirectoryRecord[];
  projects?: SurveyProjectRecord[];
  areaUnit: AreaUnit;
  shapefileExportCount: number;
  apiCallCount: number;
  initialTab?: OpsTab;
  onTabChange?: (tab: OpsTab) => void;
  onOperationsChange?: () => void;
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

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const SaasOperationsWorkspace: React.FC<SaasOperationsWorkspaceProps> = ({
  workspaceId,
  workspaceSettings,
  parcels,
  clients = [],
  projects = [],
  areaUnit,
  shapefileExportCount,
  apiCallCount,
  initialTab = 'jobs',
  onTabChange,
  onOperationsChange,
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

  // Workspace-scoped persistent state
  const [jobs, setJobs] = useState<SurveyJobCard[]>(() => loadJobs(workspaceId));
  const [rates, setRates] = useState<PricingRateCard>(() => loadRateCard(workspaceId));
  const [invoices, setInvoices] = useState<SurveyInvoice[]>(() => loadInvoices(workspaceId));
  const [subscription, setSubscription] = useState<SubscriptionState>(() =>
    loadSubscription(workspaceId)
  );

  // Reload whenever active workspace switches
  useEffect(() => {
    const nextJobs = loadJobs(workspaceId);
    const nextInvoices = loadInvoices(workspaceId);
    setJobs(nextJobs);
    setRates(loadRateCard(workspaceId));
    setInvoices(nextInvoices);
    setSubscription(loadSubscription(workspaceId));
    setSelectedJobId(nextJobs[0]?.id ?? '');
    setSelectedInvoiceId(nextInvoices[0]?.id ?? '');
  }, [workspaceId]);

  // Jobs filter, create & edit state
  const [jobSearch, setJobSearch] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState<'all' | JobCardStatus>('all');
  const [selectedJobId, setSelectedJobId] = useState<string>(() => loadJobs(workspaceId)[0]?.id ?? '');
  const [showNewJobForm, setShowNewJobForm] = useState(false);
  const [editingJobId, setEditingJobId] = useState<string | null>(null);

  const [newJobTitle, setNewJobTitle] = useState('');
  const [newJobClientId, setNewJobClientId] = useState<string>(clients[0]?.id ?? '');
  const [newJobProjectId, setNewJobProjectId] = useState<string>(projects[0]?.id ?? '');
  const [newJobClient, setNewJobClient] = useState(clients[0]?.name ?? '');
  const [newJobContact, setNewJobContact] = useState(clients[0]?.contactEmail ?? '');
  const [newJobService, setNewJobService] = useState<SurveyServiceType>('subdivision-beaconing');
  const [newJobParcelId, setNewJobParcelId] = useState<string>(parcels[0]?.id ?? '');
  const [newJobLead, setNewJobLead] = useState('R. K. Mukasa, Reg. Surveyor');
  const [newJobKit, setNewJobKit] =
    useState<SurveyJobCard['equipmentKit']>('RTK Dual-Freq GNSS');
  const [newJobLots, setNewJobLots] = useState(12);
  const [newJobDate, setNewJobDate] = useState('2027-01-06');
  const [newJobNotes, setNewJobNotes] = useState('');

  // Quote builder & invoice payment state
  const [quoteParcelId, setQuoteParcelId] = useState<string>(parcels[0]?.id ?? '');
  const [quoteService, setQuoteService] = useState<SurveyServiceType>('subdivision-beaconing');
  const [quoteClientId, setQuoteClientId] = useState<string>(clients[0]?.id ?? '');
  const [quoteClient, setQuoteClient] = useState(
    clients[0]?.name ?? 'Kampala Ridge Developers Ltd'
  );
  const [quoteEmail, setQuoteEmail] = useState(
    clients[0]?.contactEmail ?? 'estates@kampalaridge.example'
  );
  const [quoteLots, setQuoteLots] = useState(16);
  const [quoteIncludeRoad, setQuoteIncludeRoad] = useState(true);
  const [quoteIncludePack, setQuoteIncludePack] = useState(true);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    () => loadInvoices(workspaceId)[0]?.id ?? ''
  );

  // Payment entry form
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] =
    useState<InvoicePaymentRecord['method']>('bank_transfer');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [opsNotice, setOpsNotice] = useState<string | null>(null);

  const persistJobs = (next: SurveyJobCard[]) => {
    setJobs(next);
    saveJobs(next, workspaceId);
    onOperationsChange?.();
  };

  const persistRates = (next: PricingRateCard) => {
    setRates(next);
    saveRateCard(next, workspaceId);
    onOperationsChange?.();
  };

  const persistInvoices = (next: SurveyInvoice[]) => {
    setInvoices(next);
    saveInvoices(next, workspaceId);
    onOperationsChange?.();
  };

  const persistSubscription = (next: SubscriptionState) => {
    setSubscription(next);
    saveSubscription(next, workspaceId);
    onOperationsChange?.();
  };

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
    return buildSurveyQuoteItems({
      serviceType: quoteService,
      areaM2: quoteParcel?.revision.metrics.netM2 ?? 10000,
      lotCount: quoteLots,
      includeRoadNetwork: quoteIncludeRoad,
      includeShapefileApiPack: quoteIncludePack,
      rates,
    });
  }, [quoteService, quoteParcel, quoteLots, quoteIncludeRoad, quoteIncludePack, rates]);

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedInvoiceId) ?? invoices[0] ?? null,
    [invoices, selectedInvoiceId]
  );

  const [cataloguePackages, setCataloguePackages] = useState<CommercialPackageDefinition[]>(() =>
    loadAuthoritativePackages()
  );
  const [cataloguePrices, setCataloguePrices] = useState<PriceVersionRecord[]>(() =>
    loadAuthoritativePriceVersions()
  );
  const [billingCurrency, setBillingCurrency] = useState<SupportedCurrency>('USD');

  useEffect(() => {
    const syncLocal = () => {
      setCataloguePackages(loadAuthoritativePackages());
      setCataloguePrices(loadAuthoritativePriceVersions());
    };
    const unsubscribe = subscribeCommercialCatalogue(syncLocal);
    fetch('/api/v1/catalogue')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (data: {
          packages?: CommercialPackageDefinition[];
          priceVersions?: PriceVersionRecord[];
        } | null) => {
          if (data?.packages?.length) setCataloguePackages(data.packages);
          if (data?.priceVersions?.length) setCataloguePrices(data.priceVersions);
        }
      )
      .catch(() => {});
    return unsubscribe;
  }, []);

  const planCodeForSubscriptionId = (
    planId: SubscriptionPlanId
  ): CommercialPackageDefinition['code'] => planId;

  const subscriptionIdForPackageCode = (
    code: CommercialPackageDefinition['code']
  ): SubscriptionPlanId => {
    if (code === 'enterprise') return 'enterprise';
    if (code === 'practice') return 'practice';
    return 'solo';
  };

  const activeCommercialPackage = useMemo(() => {
    const code = planCodeForSubscriptionId(subscription.planId);
    return (
      cataloguePackages.find((p) => p.code === code) ??
      cataloguePackages.find((p) => p.active) ??
      cataloguePackages[0]
    );
  }, [cataloguePackages, subscription.planId]);

  const activePlan = useMemo(() => {
    const fallback = PLAN_CATALOG.find((p) => p.id === subscription.planId) ?? PLAN_CATALOG[1];
    if (!activeCommercialPackage) return fallback;
    const pvUsd = getActivePriceVersion(cataloguePrices, activeCommercialPackage.code, 'USD');
    return {
      ...fallback,
      name: activeCommercialPackage.name,
      tagline: activeCommercialPackage.tagline,
      seatLimit: activeCommercialPackage.seatLimit,
      parcelLimitLabel: activeCommercialPackage.parcelLimitLabel,
      apiQuotaLabel: activeCommercialPackage.apiQuotaLabel,
      highlights: activeCommercialPackage.highlights,
      monthlyUsd: pvUsd ? Math.round(pvUsd.monthlyMinorUnits / 100) : fallback.monthlyUsd,
      annualUsd: pvUsd ? Math.round(pvUsd.annualTotalMinorUnits / 1200) : fallback.annualUsd,
    };
  }, [activeCommercialPackage, cataloguePrices, subscription.planId]);

  const openEditJob = (job: SurveyJobCard) => {
    setEditingJobId(job.id);
    setNewJobTitle(job.title);
    setNewJobClientId(job.clientId ?? '');
    setNewJobProjectId(job.projectId ?? '');
    setNewJobClient(job.clientName);
    setNewJobContact(job.clientContact);
    setNewJobService(job.serviceType);
    setNewJobParcelId(job.parcelId ?? parcels[0]?.id ?? '');
    setNewJobLead(job.surveyorLead);
    setNewJobKit(job.equipmentKit);
    setNewJobLots(job.targetLotCount);
    setNewJobDate(job.dueDate);
    setNewJobNotes(job.notes);
    setShowNewJobForm(true);
  };

  const resetJobForm = () => {
    setEditingJobId(null);
    setShowNewJobForm(false);
    setNewJobTitle('');
    setNewJobNotes('');
  };

  const handleSaveJob = (e: React.FormEvent) => {
    e.preventDefault();
    const linked = parcels.find((p) => p.id === newJobParcelId) ?? parcels[0] ?? null;

    if (editingJobId) {
      const updated = jobs.map((j) =>
        j.id === editingJobId
          ? {
              ...j,
              title: newJobTitle.trim() || j.title,
              clientId: newJobClientId || undefined,
              projectId: newJobProjectId || undefined,
              clientName: newJobClient.trim() || j.clientName,
              clientContact: newJobContact.trim() || j.clientContact,
              serviceType: newJobService,
              parcelId: linked?.id ?? j.parcelId,
              parcelAlias: linked?.revision.alias ?? j.parcelAlias,
              estimatedAreaM2: linked?.revision.metrics.netM2 ?? j.estimatedAreaM2,
              targetLotCount: newJobService === 'subdivision-beaconing' ? newJobLots : 1,
              surveyorLead: newJobLead.trim() || j.surveyorLead,
              equipmentKit: newJobKit,
              dueDate: newJobDate,
              notes: newJobNotes.trim(),
            }
          : j
      );
      persistJobs(updated);
      setOpsNotice(`Updated job card "${newJobTitle.trim() || editingJobId}".`);
      resetJobForm();
      return;
    }

    const code = `MS-2026-${String(107 + jobs.length).padStart(4, '0')}`;
    const created: SurveyJobCard = {
      id: `job-${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jobCode: code,
      title:
        newJobTitle.trim() ||
        `${linked?.revision.alias ?? 'Field Parcel'} — ${SERVICE_LABELS[newJobService]}`,
      clientId: newJobClientId || undefined,
      projectId: newJobProjectId || undefined,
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
      notes: newJobNotes.trim(),
      createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    persistJobs([created, ...jobs]);
    setSelectedJobId(created.id);
    resetJobForm();
    setOpsNotice(`Created job card ${created.jobCode} for ${created.clientName}.`);
  };

  const handleUpdateJobStatus = (jobId: string, status: JobCardStatus) => {
    persistJobs(jobs.map((j) => (j.id === jobId ? { ...j, status } : j)));
  };

  const handleToggleChecklist = (jobId: string, checkId: string) => {
    persistJobs(
      jobs.map((j) =>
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
    persistJobs(jobs.filter((j) => j.id !== jobId));
    setOpsNotice('Deleted job card from workspace.');
  };

  const handleGenerateInvoiceFromJob = (job: SurveyJobCard) => {
    const q = buildSurveyQuoteItems({
      serviceType: job.serviceType,
      areaM2: job.estimatedAreaM2,
      lotCount: job.targetLotCount,
      includeRoadNetwork: job.serviceType === 'subdivision-beaconing',
      includeShapefileApiPack: true,
      rates,
    });
    const invNum = `INV-2026-${String(1043 + invoices.length)}`;
    const inv: SurveyInvoice = {
      id: `inv-${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      invoiceNumber: invNum,
      jobId: job.id,
      jobCode: job.jobCode,
      clientId: job.clientId,
      clientName: job.clientName,
      clientEmail: job.clientContact,
      currency: rates.currency,
      issuedDate: new Date().toISOString().slice(0, 10),
      dueDate: job.dueDate,
      status: 'issued',
      items: q.items,
      payments: [],
      subtotal: q.subtotal,
      taxRatePct: rates.taxRatePct,
      taxAmount: q.taxAmount,
      grandTotal: q.grandTotal,
      amountPaid: 0,
      paidAt: null,
      notes: `Generated from Job Card ${job.jobCode} (${job.parcelAlias}).`,
    };
    persistInvoices([inv, ...invoices]);
    setSelectedInvoiceId(inv.id);
    switchTab('invoicing');
    setOpsNotice(`Issued invoice ${inv.invoiceNumber} for ${job.clientName}.`);
  };

  const handleCreateInvoiceFromQuote = () => {
    const invNum = `INV-2026-${String(1043 + invoices.length)}`;
    const inv: SurveyInvoice = {
      id: `inv-${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      invoiceNumber: invNum,
      jobId: null,
      jobCode: 'DIRECT-QUOTE',
      clientId: quoteClientId || undefined,
      clientName: quoteClient.trim() || 'Survey Client',
      clientEmail: quoteEmail.trim() || 'billing@client.example',
      currency: rates.currency,
      issuedDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      status: 'issued',
      items: liveQuote.items,
      payments: [],
      subtotal: liveQuote.subtotal,
      taxRatePct: rates.taxRatePct,
      taxAmount: liveQuote.taxAmount,
      grandTotal: liveQuote.grandTotal,
      amountPaid: 0,
      paidAt: null,
      notes: `Quote based on ${quoteParcel?.revision.alias ?? 'parcel'} (${formatArea(quoteParcel?.revision.metrics.netM2 ?? 0, areaUnit)}).`,
    };
    persistInvoices([inv, ...invoices]);
    setSelectedInvoiceId(inv.id);
    setOpsNotice(
      `Created invoice ${inv.invoiceNumber} (${fmtMoney(inv.grandTotal, inv.currency)}).`
    );
  };

  const handleSetInvoiceStatus = (invId: string, status: InvoiceStatus) => {
    persistInvoices(
      invoices.map((inv) => {
        if (inv.id !== invId) return inv;
        if (status === 'paid') {
          const remaining = Math.max(0, Number((inv.grandTotal - (inv.amountPaid ?? 0)).toFixed(2)));
          if (remaining > 0.01) {
            return applyInvoicePayment(inv, {
              date: new Date().toISOString().slice(0, 10),
              amount: remaining,
              method: 'bank_transfer',
              reference: `SETTLED-${inv.invoiceNumber}`,
              notes: 'Marked paid in full.',
            });
          }
        }
        return {
          ...inv,
          status,
          paidAt: status === 'paid' ? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') : null,
        };
      })
    );
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;

    const updated = invoices.map((inv) =>
      inv.id === selectedInvoice.id
        ? applyInvoicePayment(inv, {
            date: new Date().toISOString().slice(0, 10),
            amount: amt,
            method: payMethod,
            reference: payRef.trim() || `RCPT-${Date.now().toString(36).toUpperCase()}`,
            notes: payNotes.trim() || 'Recorded client payment.',
          })
        : inv
    );
    persistInvoices(updated);
    setPayAmount('');
    setPayRef('');
    setPayNotes('');
    setOpsNotice(
      `Recorded ${fmtMoney(amt, selectedInvoice.currency)} receipt against ${selectedInvoice.invoiceNumber}.`
    );
  };

  const handleDeleteInvoice = (invId: string) => {
    persistInvoices(invoices.filter((i) => i.id !== invId));
    setOpsNotice('Removed invoice from ledger.');
  };

  const handleDownloadInvoiceHtml = (inv: SurveyInvoice) => {
    const orgName = workspaceSettings?.organizationName || subscription.organizationName;
    const address = workspaceSettings?.letterheadAddress || 'Registered Geomatics Practice';
    const balance = Math.max(0, inv.grandTotal - (inv.amountPaid ?? 0));
    const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(inv.invoiceNumber)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #191F24; margin: 36px; font-size: 13px; }
  .head { display:flex; justify-content:space-between; border-bottom:2px solid #191F24; padding-bottom:12px; }
  table { width:100%; border-collapse:collapse; margin-top:18px; }
  th, td { padding:8px; border-bottom:1px solid #d5dbe1; text-align:left; }
  th.r, td.r { text-align:right; font-variant-numeric:tabular-nums; }
  .totals { margin-top:16px; width:280px; margin-left:auto; font-variant-numeric:tabular-nums; }
  .row { display:flex; justify-content:space-between; padding:4px 0; }
</style></head>
<body>
  <div class="head">
    <div><strong style="font-size:18px">${escapeHtml(orgName)}</strong><div>${escapeHtml(address)}</div></div>
    <div style="text-align:right;font-variant-numeric:tabular-nums">
      <div><strong>TAX INVOICE ${escapeHtml(inv.invoiceNumber)}</strong></div>
      <div>Issued: ${escapeHtml(inv.issuedDate)} · Due: ${escapeHtml(inv.dueDate)}</div>
      <div>Status: ${escapeHtml(inv.status.toUpperCase())}</div>
    </div>
  </div>
  <div style="margin-top:16px"><strong>Billed To:</strong> ${escapeHtml(inv.clientName)} (${escapeHtml(inv.clientEmail)}) · Job ${escapeHtml(inv.jobCode)}</div>
  <table>
    <thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit Rate</th><th class="r">Total</th></tr></thead>
    <tbody>
      ${inv.items
        .map(
          (i) =>
            `<tr><td>${escapeHtml(i.description)}</td><td class="r">${i.quantity} ${escapeHtml(i.unit)}</td><td class="r">${escapeHtml(fmtMoney(i.unitPrice, inv.currency))}</td><td class="r">${escapeHtml(fmtMoney(i.total, inv.currency))}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
  <div class="totals">
    <div class="row"><span>Subtotal</span><span>${escapeHtml(fmtMoney(inv.subtotal, inv.currency))}</span></div>
    <div class="row"><span>Tax (${inv.taxRatePct}%)</span><span>${escapeHtml(fmtMoney(inv.taxAmount, inv.currency))}</span></div>
    <div class="row" style="font-weight:700;border-top:1px solid #1f242b;padding-top:6px"><span>Grand Total</span><span>${escapeHtml(fmtMoney(inv.grandTotal, inv.currency))}</span></div>
    <div class="row"><span>Amount Paid</span><span>${escapeHtml(fmtMoney(inv.amountPaid ?? 0, inv.currency))}</span></div>
    <div class="row" style="font-weight:700"><span>Balance Due</span><span>${escapeHtml(fmtMoney(balance, inv.currency))}</span></div>
  </div>
  ${inv.notes ? `<p style="margin-top:20px;color:#4f5966">${escapeHtml(inv.notes)}</p>` : ''}
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.invoiceNumber.toLowerCase()}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportInvoicesCsv = () => {
    const headers = [
      'InvoiceNumber',
      'JobCode',
      'Client',
      'IssuedDate',
      'DueDate',
      'Status',
      'Currency',
      'Subtotal',
      'Tax',
      'GrandTotal',
      'AmountPaid',
      'BalanceDue',
    ];
    const rows = invoices.map((i) => {
      const paid = i.amountPaid ?? 0;
      const bal = Math.max(0, i.grandTotal - paid);
      return [
        i.invoiceNumber,
        i.jobCode,
        `"${i.clientName.replace(/"/g, '""')}"`,
        i.issuedDate,
        i.dueDate,
        i.status,
        i.currency,
        i.subtotal.toFixed(2),
        i.taxAmount.toFixed(2),
        i.grandTotal.toFixed(2),
        paid.toFixed(2),
        bal.toFixed(2),
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `markstone-invoices-${workspaceId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSwitchPlan = (
    planId: SubscriptionPlanId,
    pkgOverride?: CommercialPackageDefinition
  ) => {
    const targetPkg =
      pkgOverride ??
      cataloguePackages.find((p) => p.code === planCodeForSubscriptionId(planId));
    const fallback = PLAN_CATALOG.find((p) => p.id === planId);
    const planName = targetPkg?.name ?? fallback?.name ?? planId;
    const pvUsd = targetPkg
      ? getActivePriceVersion(cataloguePrices, targetPkg.code, 'USD')
      : null;
    const price = pvUsd
      ? Math.round(
          (subscription.billingCycle === 'annual'
            ? pvUsd.annualTotalMinorUnits
            : pvUsd.monthlyMinorUnits) / 100
        )
      : fallback
        ? subscription.billingCycle === 'annual'
          ? fallback.annualUsd * 12
          : fallback.monthlyUsd
        : 0;
    persistSubscription({
      ...subscription,
      planId,
      billingHistory: [
        {
          id: `bh-${crypto.randomUUID().slice(0, 6)}`,
          date: new Date().toISOString().slice(0, 10),
          description: `Switched to ${planName} (${subscription.billingCycle})`,
          amountUsd: price,
          status: 'upcoming',
        },
        ...subscription.billingHistory,
      ],
    });
    setOpsNotice(`Updated organization subscription to ${planName}.`);
  };

  const billingTotals = useMemo(() => {
    const collected = invoices.reduce((s, i) => s + (i.amountPaid ?? (i.status === 'paid' ? i.grandTotal : 0)), 0);
    const outstanding = invoices.reduce((s, i) => {
      const paid = i.amountPaid ?? (i.status === 'paid' ? i.grandTotal : 0);
      return s + Math.max(0, i.grandTotal - paid);
    }, 0);
    const activeJobs = jobs.filter((j) => j.status !== 'completed').length;
    return { collected, outstanding, activeJobs };
  }, [invoices, jobs]);

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title={
          activeTab === 'jobs'
            ? 'Survey Job Cards & Field Dispatch'
            : activeTab === 'invoicing'
              ? 'Rate Card, Quote Estimator & Invoicing'
              : 'Subscription Plan & Usage Quotas'
        }
        description="Workspace-scoped field dispatch, client-linked quotes, partial payment receipts, and subscription billing."
      />

      {/* Sub-navigation & Operational KPI Strip */}
      <div className="no-print bg-ms-surface px-3 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-0.5 p-0.5 bg-ms-surface-secondary">
          {(
            [
              { id: 'jobs', label: 'Job Cards', icon: ClipboardList },
              { id: 'invoicing', label: 'Pricing & Invoicing', icon: Receipt },
              { id: 'billing', label: 'Plan & Billing', icon: CreditCard },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === t.id
                    ? 'bg-ms-surface text-ms-ink'
                    : 'text-ms-secondary hover:text-ms-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span className="text-ms-muted">Active Jobs: </span>
            <span className="font-mono font-semibold tabular-nums text-ms-ink">
              {billingTotals.activeJobs}
            </span>
          </div>
          <div>
            <span className="text-ms-muted">Collected: </span>
            <span className="font-mono font-semibold tabular-nums text-ms-success">
              {fmtMoney(billingTotals.collected, rates.currency)}
            </span>
          </div>
          <div>
            <span className="text-ms-muted">Balance Due: </span>
            <span className="font-mono font-semibold tabular-nums text-ms-warning">
              {fmtMoney(billingTotals.outstanding, rates.currency)}
            </span>
          </div>
          <div>
            <span className="text-ms-muted">Plan: </span>
            <span className="font-semibold text-ms-ink">{activePlan.name}</span>
          </div>
        </div>
      </div>

      {opsNotice && (
        <NoticeBanner tone="success" onDismiss={() => setOpsNotice(null)}>
          {opsNotice}
        </NoticeBanner>
      )}

      {/* TAB 1: SURVEY PLANNING & JOB CARDS */}
      {activeTab === 'jobs' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_370px] gap-3">
          <div className="bg-ms-surface overflow-hidden flex flex-col">
            <div className="p-3 bg-ms-surface-secondary/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-1 min-w-[200px] flex-wrap">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={jobSearch}
                    onChange={(e) => setJobSearch(e.target.value)}
                    placeholder="Search job code, client, or parcel…"
                    aria-label="Search job cards"
                    className="w-full h-8 pl-8 pr-2.5 text-xs"
                  />
                </div>
                <select
                  aria-label="Filter jobs by status"
                  value={jobStatusFilter}
                  onChange={(e) => setJobStatusFilter(e.target.value as 'all' | JobCardStatus)}
                  className="h-8 px-2 text-xs"
                >
                  <option value="all">All statuses</option>
                  <option value="planned">Planned</option>
                  <option value="assigned">Field Assigned</option>
                  <option value="in-progress">In Progress</option>
                  <option value="qa-review">QA Review</option>
                  <option value="completed">Completed</option>
                </select>
                <SavedViews<{ jobSearch: string; jobStatusFilter: 'all' | JobCardStatus }>
                  viewsId="saasops.jobs"
                  currentState={{ jobSearch, jobStatusFilter }}
                  onApply={(s) => {
                    setJobSearch(s.jobSearch);
                    setJobStatusFilter(s.jobStatusFilter);
                  }}
                  isEmpty={(s) =>
                    s.jobSearch.trim().length === 0 && s.jobStatusFilter === 'all'
                  }
                  placeholder="All jobs"
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditingJobId(null);
                  setShowNewJobForm(true);
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                New Job Card
              </Button>
            </div>

            <Dialog
              open={showNewJobForm}
              onClose={resetJobForm}
              title={editingJobId ? 'Edit Job Card' : 'Create Field Job Card'}
              description="Schedule field survey assignments, equipment kits, target lots, and parcel linkage."
              size="xl"
              footer={
                <>
                  <Button type="button" variant="outline" size="sm" onClick={resetJobForm}>
                    Cancel
                  </Button>
                  <Button type="submit" form="job-card-form" variant="primary" size="sm">
                    {editingJobId ? 'Save Changes' : 'Create Job Card'}
                  </Button>
                </>
              }
            >
              <form
                id="job-card-form"
                onSubmit={handleSaveJob}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
              >
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-ms-secondary font-medium">Survey Job Title *</span>
                  <input
                    type="text"
                    required
                    value={newJobTitle}
                    onChange={(e) => setNewJobTitle(e.target.value)}
                    placeholder="e.g., Wakiso 12-Acre Subdivision & Road Network"
                    className="w-full h-8 px-2.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Service Type</span>
                  <select
                    value={newJobService}
                    onChange={(e) => setNewJobService(e.target.value as SurveyServiceType)}
                    className="w-full h-8 px-2"
                  >
                    {Object.entries(SERVICE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {clients.length > 0 && (
                  <label className="space-y-1">
                    <span className="text-ms-secondary font-medium">Directory Client</span>
                    <select
                      value={newJobClientId}
                      onChange={(e) => {
                        const cid = e.target.value;
                        setNewJobClientId(cid);
                        const match = clients.find((c) => c.id === cid);
                        if (match) {
                          setNewJobClient(match.name);
                          setNewJobContact(match.contactEmail);
                        }
                      }}
                      className="w-full h-8 px-2"
                    >
                      <option value="">Custom client…</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Client Name *</span>
                  <input
                    type="text"
                    required
                    value={newJobClient}
                    onChange={(e) => setNewJobClient(e.target.value)}
                    placeholder="Client name"
                    className="w-full h-8 px-2.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Client Contact</span>
                  <input
                    type="text"
                    value={newJobContact}
                    onChange={(e) => setNewJobContact(e.target.value)}
                    placeholder="client@organization.com"
                    className="w-full h-8 px-2.5"
                  />
                </label>
                {projects.length > 0 && (
                  <label className="space-y-1">
                    <span className="text-ms-secondary font-medium">Linked Project</span>
                    <select
                      value={newJobProjectId}
                      onChange={(e) => setNewJobProjectId(e.target.value)}
                      className="w-full h-8 px-2"
                    >
                      <option value="">None</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} — {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Linked Parcel</span>
                  <select
                    value={newJobParcelId}
                    onChange={(e) => setNewJobParcelId(e.target.value)}
                    className="w-full h-8 px-2"
                  >
                    {parcels.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.revision.alias}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Equipment Kit</span>
                  <select
                    value={newJobKit}
                    onChange={(e) =>
                      setNewJobKit(e.target.value as SurveyJobCard['equipmentKit'])
                    }
                    className="w-full h-8 px-2"
                  >
                    <option value="RTK Dual-Freq GNSS">RTK Dual-Freq GNSS</option>
                    <option value="Total Station + GNSS">Total Station + GNSS</option>
                    <option value="Handheld GNSS + Tape">Handheld GNSS + Tape</option>
                    <option value="UAV Photogrammetry + GCP">UAV Photogrammetry + GCP</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Lead Surveyor</span>
                  <input
                    type="text"
                    value={newJobLead}
                    onChange={(e) => setNewJobLead(e.target.value)}
                    className="w-full h-8 px-2.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Due Date</span>
                  <input
                    type="date"
                    value={newJobDate}
                    onChange={(e) => setNewJobDate(e.target.value)}
                    className="w-full h-8 px-2.5 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary font-medium">Target Lots</span>
                  <input
                    type="number"
                    min={1}
                    value={newJobLots}
                    onChange={(e) => setNewJobLots(Number(e.target.value) || 1)}
                    className="w-full h-8 px-2.5 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1 sm:col-span-3">
                  <span className="text-ms-secondary font-medium">Field Instructions / Notes</span>
                  <input
                    type="text"
                    value={newJobNotes}
                    onChange={(e) => setNewJobNotes(e.target.value)}
                    placeholder="Control station reference, access instructions…"
                    className="w-full h-8 px-2.5"
                  />
                </label>
              </form>
            </Dialog>

            <Table<SurveyJobCard>
              dense
              tableId="saasops.jobs"
              columnVisibilityToggle
              paginate
              defaultPageSize={25}
              rows={filteredJobs}
              rowKey={(job) => job.id}
              isRowSelected={(job) => activeJob?.id === job.id}
              onRowClick={(job) => setSelectedJobId(job.id)}
              empty={
                <>No job cards in this workspace yet. Click &ldquo;New Job Card&rdquo; to schedule field work.</>
              }
              columns={[
                {
                  id: 'jobCode',
                  header: 'Job Code',
                  sortable: true,
                  sortKey: (j) => j.jobCode,
                  cell: (j) => (
                    <span className="font-mono font-semibold whitespace-nowrap">{j.jobCode}</span>
                  ),
                },
                {
                  id: 'assignment',
                  header: 'Assignment & Client',
                  sortable: true,
                  sortKey: (j) => j.title,
                  cell: (j) => (
                    <>
                      <div className="font-medium text-ms-ink">{j.title}</div>
                      <div className="text-[11px] text-ms-muted">
                        {j.clientName} · {j.surveyorLead}
                      </div>
                    </>
                  ),
                },
                {
                  id: 'service',
                  header: 'Service',
                  sortable: true,
                  sortKey: (j) => SERVICE_LABELS[j.serviceType],
                  cell: (j) => (
                    <span className="text-ms-secondary whitespace-nowrap">
                      {SERVICE_LABELS[j.serviceType]}
                    </span>
                  ),
                },
                {
                  id: 'area',
                  header: 'Area',
                  numeric: true,
                  sortable: true,
                  sortKey: (j) => j.estimatedAreaM2,
                  cell: (j) => (
                    <span className="whitespace-nowrap">{formatArea(j.estimatedAreaM2, areaUnit)}</span>
                  ),
                },
                {
                  id: 'due',
                  header: 'Due',
                  sortable: true,
                  sortKey: (j) => j.dueDate,
                  cell: (j) => (
                    <span className="font-mono tabular-nums text-ms-secondary whitespace-nowrap">
                      {j.dueDate}
                    </span>
                  ),
                },
                {
                  id: 'status',
                  header: 'Status',
                  sortable: true,
                  sortKey: (j) => JOB_STATUS_LABELS[j.status],
                  cell: (j) => (
                    <Badge
                      tone={
                        j.status === 'completed'
                          ? 'success'
                          : j.status === 'qa-review'
                            ? 'brand'
                            : j.status === 'in-progress'
                              ? 'warning'
                              : 'neutral'
                      }
                    >
                      {JOB_STATUS_LABELS[j.status]}
                    </Badge>
                  ),
                },
              ]}
            />
          </div>

          {/* Right: Job Card Inspector */}
          <div className="bg-ms-surface overflow-hidden flex flex-col">
            {activeJob ? (
              <div className="divide-y divide-ms-surface-secondary text-xs">
                <div className="p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-ms-muted">
                      {activeJob.jobCode} · {SERVICE_LABELS[activeJob.serviceType]}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditJob(activeJob)}
                        className="p-1 text-ms-muted hover:text-ms-link"
                        title="Edit job card"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteJob(activeJob.id)}
                        className="p-1 text-ms-muted hover:text-ms-error"
                        title="Delete job card"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <h3 className="text-sm font-semibold text-ms-ink">{activeJob.title}</h3>
                  <div className="text-ms-secondary">
                    Client: <span className="font-medium text-ms-ink">{activeJob.clientName}</span>{' '}
                    ({activeJob.clientContact})
                  </div>
                  {activeJob.notes && (
                    <div className="text-[11px] text-ms-muted bg-ms-surface-secondary p-2">
                      {activeJob.notes}
                    </div>
                  )}
                </div>

                <div className="p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ms-ink">Workflow Stage</span>
                    <select
                      aria-label="Job workflow stage"
                      value={activeJob.status}
                      onChange={(e) =>
                        handleUpdateJobStatus(activeJob.id, e.target.value as JobCardStatus)
                      }
                      className="h-7 px-2 font-medium text-ms-ink"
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
                      <dt className="text-ms-muted">Linked Parcel</dt>
                      <dd className="font-medium text-ms-ink">{activeJob.parcelAlias}</dd>
                    </div>
                    <div>
                      <dt className="text-ms-muted">Surveyor Lead</dt>
                      <dd className="font-medium text-ms-ink">{activeJob.surveyorLead}</dd>
                    </div>
                    <div>
                      <dt className="text-ms-muted">Instrument Kit</dt>
                      <dd className="font-medium text-ms-ink">{activeJob.equipmentKit}</dd>
                    </div>
                    <div>
                      <dt className="text-ms-muted">Estimated Area</dt>
                      <dd className="font-mono tabular-nums font-medium text-ms-ink">
                        {formatArea(activeJob.estimatedAreaM2, areaUnit)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="p-3.5 space-y-2">
                  <div className="font-semibold text-ms-ink">Field &amp; QA Checklist</div>
                  <div className="space-y-1.5">
                    {activeJob.checklist.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-start gap-2 cursor-pointer text-ms-secondary"
                      >
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => handleToggleChecklist(activeJob.id, item.id)}
                          className="mt-0.5 accent-ms-brand"
                        />
                        <span className={item.done ? 'line-through text-ms-muted' : 'text-ms-ink'}>
                          {item.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {activeJob.parcelId && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onOpenParcel(activeJob.parcelId!)}
                      >
                        Inspect Parcel
                      </Button>
                    )}
                    {activeJob.parcelId && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onOpenSubdivision(activeJob.parcelId!)}
                      >
                        Plan Subdivision
                      </Button>
                    )}
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full"
                    onClick={() => handleGenerateInvoiceFromJob(activeJob)}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Generate Invoice from Job Card
                  </Button>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-ms-muted">
                Select a job card to inspect field checklist and billing actions.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PRICING RATE CARD, QUOTE ESTIMATOR & INVOICING + RECEIPTS */}
      {activeTab === 'invoicing' && (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-3">
          {/* Left: Service Rate Card & Instant Quote Builder */}
          <div className="no-print flex flex-col gap-3">
            <div className="bg-ms-surface p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-ms-ink">Service Rate Card</h3>
                <select
                  aria-label="Billing currency"
                  value={rates.currency}
                  onChange={(e) =>
                    persistRates({
                      ...rates,
                      currency: e.target.value as PricingRateCard['currency'],
                    })
                  }
                  className="h-7 px-2 font-mono"
                >
                  <option value="USD">USD ($)</option>
                  <option value="UGX">UGX</option>
                  <option value="KES">KES</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-ms-secondary">Mobilization Base</span>
                  <input
                    type="number"
                    value={rates.mobilizationBase}
                    onChange={(e) =>
                      persistRates({
                        ...rates,
                        mobilizationBase: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full h-8 px-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Plot Survey / Acre</span>
                  <input
                    type="number"
                    value={rates.plotBoundaryPerAcre}
                    onChange={(e) =>
                      persistRates({
                        ...rates,
                        plotBoundaryPerAcre: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full h-8 px-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Large Land / Ha</span>
                  <input
                    type="number"
                    value={rates.largeLandPerHectare}
                    onChange={(e) =>
                      persistRates({
                        ...rates,
                        largeLandPerHectare: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full h-8 px-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Subdivision / Lot</span>
                  <input
                    type="number"
                    value={rates.subdivisionPerLot}
                    onChange={(e) =>
                      persistRates({
                        ...rates,
                        subdivisionPerLot: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full h-8 px-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Road Network Design</span>
                  <input
                    type="number"
                    value={rates.roadNetworkDesignFee}
                    onChange={(e) =>
                      persistRates({
                        ...rates,
                        roadNetworkDesignFee: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full h-8 px-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">VAT / Tax (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={rates.taxRatePct}
                    onChange={(e) =>
                      persistRates({
                        ...rates,
                        taxRatePct: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full h-8 px-2 font-mono tabular-nums"
                  />
                </label>
              </div>
            </div>

            <div className="bg-ms-surface p-3.5 space-y-2.5 text-xs">
              <h3 className="text-[13px] font-semibold text-ms-ink">Instant Quote Builder</h3>
              <div className="space-y-2">
                <label className="block space-y-1">
                  <span className="text-ms-secondary">Parcel for Area Sizing</span>
                  <select
                    value={quoteParcelId}
                    onChange={(e) => setQuoteParcelId(e.target.value)}
                    className="w-full h-8 px-2"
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
                    <span className="text-ms-secondary">Service Scope</span>
                    <select
                      value={quoteService}
                      onChange={(e) => setQuoteService(e.target.value as SurveyServiceType)}
                      className="w-full h-8 px-2"
                    >
                      {Object.entries(SERVICE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-ms-secondary">Subdivision Lots</span>
                    <input
                      type="number"
                      min={0}
                      value={quoteLots}
                      onChange={(e) => setQuoteLots(Number(e.target.value) || 0)}
                      className="w-full h-8 px-2 font-mono tabular-nums"
                    />
                  </label>
                </div>

                {clients.length > 0 && (
                  <label className="block space-y-1">
                    <span className="text-ms-secondary">Select Client from Directory</span>
                    <select
                      value={quoteClientId}
                      onChange={(e) => {
                        const cid = e.target.value;
                        setQuoteClientId(cid);
                        const match = clients.find((c) => c.id === cid);
                        if (match) {
                          setQuoteClient(match.name);
                          setQuoteEmail(match.contactEmail);
                        }
                      }}
                      className="w-full h-8 px-2"
                    >
                      <option value="">Custom client…</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={quoteClient}
                    onChange={(e) => setQuoteClient(e.target.value)}
                    placeholder="Client name"
                    className="h-8 px-2.5"
                  />
                  <input
                    type="email"
                    value={quoteEmail}
                    onChange={(e) => setQuoteEmail(e.target.value)}
                    placeholder="Client email"
                    className="h-8 px-2.5"
                  />
                </div>

                <div className="flex flex-col gap-1.5 pt-1 text-ms-secondary">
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
                    Include ESRI Shapefile + DXF + Signed API Pack
                  </label>
                </div>
              </div>

              <div className="pt-2 bg-ms-surface-secondary p-2.5 flex items-center justify-between">
                <div>
                  <div className="text-ms-muted">
                    Estimated Total (incl. {rates.taxRatePct}% tax)
                  </div>
                  <div className="text-base font-mono font-bold tabular-nums text-ms-link">
                    {fmtMoney(liveQuote.grandTotal, rates.currency)}
                  </div>
                </div>
                <Button variant="primary" size="sm" onClick={handleCreateInvoiceFromQuote}>
                  Issue Invoice
                </Button>
              </div>
            </div>
          </div>

          {/* Right: Invoice Ledger + Tax Invoice + Partial Payments */}
          <div className="flex flex-col gap-3 min-w-0">
            <div className="no-print bg-ms-surface overflow-hidden">
              <div className="px-3.5 py-2 bg-ms-surface-secondary/70 flex items-center justify-between text-xs">
                <span className="font-semibold text-ms-ink">
                  Invoice Ledger ({invoices.length})
                </span>
                <Button variant="outline" size="sm" onClick={handleExportInvoicesCsv}>
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export CSV
                </Button>
              </div>
              <Table<SurveyInvoice>
                dense
                tableId="saasops.invoices"
                columnVisibilityToggle
                paginate
                defaultPageSize={25}
                rows={invoices}
                rowKey={(inv) => inv.id}
                isRowSelected={(inv) => selectedInvoice?.id === inv.id}
                onRowClick={(inv) => setSelectedInvoiceId(inv.id)}
                empty={<>No invoices issued yet.</>}
                columns={[
                  {
                    id: 'invoiceNumber',
                    header: 'Invoice #',
                    sortable: true,
                    sortKey: (i) => i.invoiceNumber,
                    cell: (i) => (
                      <span className="font-mono font-semibold">{i.invoiceNumber}</span>
                    ),
                  },
                  {
                    id: 'client',
                    header: 'Client',
                    sortable: true,
                    sortKey: (i) => i.clientName,
                    cell: (i) => i.clientName,
                  },
                  {
                    id: 'issued',
                    header: 'Issued',
                    sortable: true,
                    sortKey: (i) => i.issuedDate,
                    cell: (i) => (
                      <span className="font-mono tabular-nums text-ms-secondary">{i.issuedDate}</span>
                    ),
                  },
                  {
                    id: 'status',
                    header: 'Status',
                    sortable: true,
                    sortKey: (i) => i.status,
                    cell: (i) => (
                      <Badge
                        tone={
                          i.status === 'paid'
                            ? 'success'
                            : i.status === 'overdue'
                              ? 'error'
                              : 'warning'
                        }
                      >
                        {i.status}
                      </Badge>
                    ),
                  },
                  {
                    id: 'paidTotal',
                    header: 'Paid / Total',
                    numeric: true,
                    sortable: true,
                    sortKey: (i) => i.grandTotal,
                    cell: (i) => {
                      const paid = i.amountPaid ?? (i.status === 'paid' ? i.grandTotal : 0);
                      return (
                        <>
                          <span className="text-ms-muted">{fmtMoney(paid, i.currency)} / </span>
                          <span className="font-semibold">{fmtMoney(i.grandTotal, i.currency)}</span>
                        </>
                      );
                    },
                  },
                ]}
              />
            </div>

            {selectedInvoice && (() => {
              const paid =
                selectedInvoice.amountPaid ??
                (selectedInvoice.status === 'paid' ? selectedInvoice.grandTotal : 0);
              const balanceDue = Math.max(0, Number((selectedInvoice.grandTotal - paid).toFixed(2)));
              return (
                <div className="bg-ms-surface p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 bg-ms-surface-secondary/50 p-3">
                    <div>
                      <div className="text-sm font-bold text-ms-ink">
                        {workspaceSettings?.organizationName || subscription.organizationName}
                      </div>
                      <div className="text-ms-muted mt-0.5">
                        Tax Invoice · {selectedInvoice.invoiceNumber} · Job{' '}
                        {selectedInvoice.jobCode}
                      </div>
                    </div>
                    <div className="no-print flex flex-wrap items-center gap-1.5">
                      {selectedInvoice.status !== 'paid' && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleSetInvoiceStatus(selectedInvoice.id, 'paid')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Paid
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDownloadInvoiceHtml(selectedInvoice)}
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download HTML
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => window.print()}>
                        <Printer className="w-3.5 h-3.5" />
                        Print
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteInvoice(selectedInvoice.id)}
                        title="Delete invoice"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-ms-error" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-ms-muted">Billed To</div>
                      <div className="font-semibold text-ms-ink mt-0.5">
                        {selectedInvoice.clientName}
                      </div>
                      <div className="text-ms-secondary">{selectedInvoice.clientEmail}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums space-y-0.5">
                      <div>Issued: {selectedInvoice.issuedDate}</div>
                      <div>Due: {selectedInvoice.dueDate}</div>
                      <div className="font-sans font-semibold capitalize text-ms-link">
                        Status: {selectedInvoice.status}
                      </div>
                    </div>
                  </div>

                  <Table<(typeof selectedInvoice.items)[number]>
                    dense
                    rows={selectedInvoice.items}
                    rowKey={(item) => item.id}
                    columns={[
                      {
                        id: 'description',
                        header: 'Description',
                        cell: (item) => item.description,
                      },
                      {
                        id: 'qty',
                        header: 'Qty',
                        numeric: true,
                        cell: (item) => (
                          <span className="text-ms-secondary">
                            {item.quantity} {item.unit}
                          </span>
                        ),
                      },
                      {
                        id: 'rate',
                        header: 'Rate',
                        numeric: true,
                        cell: (item) => (
                          <span className="text-ms-secondary">
                            {fmtMoney(item.unitPrice, selectedInvoice.currency)}
                          </span>
                        ),
                      },
                      {
                        id: 'total',
                        header: 'Line Total',
                        numeric: true,
                        cell: (item) => (
                          <span className="font-medium">
                            {fmtMoney(item.total, selectedInvoice.currency)}
                          </span>
                        ),
                      },
                    ]}
                  />

                  <div className="flex justify-end">
                    <dl className="w-72 space-y-1 font-mono tabular-nums bg-ms-surface-secondary/50 p-3">
                      <div className="flex justify-between text-ms-secondary">
                        <dt>Subtotal</dt>
                        <dd>{fmtMoney(selectedInvoice.subtotal, selectedInvoice.currency)}</dd>
                      </div>
                      <div className="flex justify-between text-ms-secondary">
                        <dt>Tax ({selectedInvoice.taxRatePct}%)</dt>
                        <dd>{fmtMoney(selectedInvoice.taxAmount, selectedInvoice.currency)}</dd>
                      </div>
                      <div className="flex justify-between text-sm font-bold text-ms-ink pt-1">
                        <dt>Grand Total</dt>
                        <dd>{fmtMoney(selectedInvoice.grandTotal, selectedInvoice.currency)}</dd>
                      </div>
                      <div className="flex justify-between text-ms-success">
                        <dt>Paid to Date</dt>
                        <dd>{fmtMoney(paid, selectedInvoice.currency)}</dd>
                      </div>
                      <div className="flex justify-between font-bold text-ms-warning pt-1">
                        <dt>Balance Remaining</dt>
                        <dd>{fmtMoney(balanceDue, selectedInvoice.currency)}</dd>
                      </div>
                    </dl>
                  </div>

                  {/* Partial Payment & Receipt Ledger */}
                  <div className="no-print bg-ms-surface-secondary p-3 space-y-2.5">
                    <div className="font-semibold text-ms-ink flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 text-ms-link" />
                      Payment Receipts ({selectedInvoice.payments?.length ?? 0})
                    </div>
                    {(selectedInvoice.payments?.length ?? 0) > 0 && (
                      <div className="divide-y divide-ms-surface bg-ms-surface">
                        {selectedInvoice.payments!.map((pmt) => (
                          <div
                            key={pmt.id}
                            className="px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                          >
                            <div>
                              <span className="font-mono text-ms-muted">{pmt.date}</span>
                              <span className="mx-1.5 text-ms-muted">·</span>
                              <span className="capitalize font-medium text-ms-ink">
                                {pmt.method.replace('_', ' ')}
                              </span>
                              <span className="font-mono text-ms-secondary ml-1.5">
                                ({pmt.reference})
                              </span>
                              {pmt.notes && (
                                <span className="text-ms-muted ml-1.5">— {pmt.notes}</span>
                              )}
                            </div>
                            <span className="font-mono font-semibold text-ms-success">
                              {fmtMoney(pmt.amount, selectedInvoice.currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {balanceDue > 0.01 && (
                      <form
                        onSubmit={handleRecordPayment}
                        className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1"
                      >
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={balanceDue}
                          required
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          placeholder={`Amount (max ${balanceDue})`}
                          className="h-8 px-2 font-mono"
                        />
                        <select
                          value={payMethod}
                          onChange={(e) =>
                            setPayMethod(e.target.value as InvoicePaymentRecord['method'])
                          }
                          className="h-8 px-2"
                        >
                          <option value="bank_transfer">Bank Transfer / EFT</option>
                          <option value="mobile_money">Mobile Money</option>
                          <option value="cheque">Cheque</option>
                          <option value="card">Card</option>
                          <option value="cash">Cash</option>
                        </select>
                        <input
                          type="text"
                          value={payRef}
                          onChange={(e) => setPayRef(e.target.value)}
                          placeholder="Receipt / Ref #"
                          className="h-8 px-2 font-mono"
                        />
                        <Button type="submit" variant="primary" size="sm">
                          Record Receipt
                        </Button>
                      </form>
                    )}
                  </div>

                  {selectedInvoice.notes && (
                    <div className="pt-2 text-ms-muted">{selectedInvoice.notes}</div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 3: BILLING & SUBSCRIPTIONS */}
      {activeTab === 'billing' && (
        <div className="space-y-3">
          <div className="bg-ms-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 bg-ms-surface-secondary/50 p-3">
              <div>
                <h2 className="text-sm font-semibold text-ms-ink">
                  {workspaceSettings?.organizationName || subscription.organizationName} ·{' '}
                  {activePlan.name}
                </h2>
                <p className="text-xs text-ms-secondary mt-0.5">
                  {subscription.paymentMethodSummary} · Next renewal {subscription.nextRenewalDate}{' '}
                  · {subscription.billingEmail}
                </p>
              </div>
              <div className="flex items-center gap-0.5 p-0.5 bg-ms-surface-secondary text-xs">
                <button
                  type="button"
                  onClick={() => persistSubscription({ ...subscription, billingCycle: 'monthly' })}
                  className={`px-3 py-1 font-medium ${
                    subscription.billingCycle === 'monthly'
                      ? 'bg-ms-surface text-ms-ink'
                      : 'text-ms-secondary'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => persistSubscription({ ...subscription, billingCycle: 'annual' })}
                  className={`px-3 py-1 font-medium ${
                    subscription.billingCycle === 'annual'
                      ? 'bg-ms-surface text-ms-ink'
                      : 'text-ms-secondary'
                  }`}
                >
                  Annual
                </button>
              </div>
              <select
                aria-label="Billing display currency"
                value={billingCurrency}
                onChange={(e) => setBillingCurrency(e.target.value as SupportedCurrency)}
                className="h-7 px-2 text-xs bg-ms-surface-secondary text-ms-ink border border-ms-border"
              >
                {Object.values(CURRENCY_META).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 text-xs">
              <div className="bg-ms-surface-secondary p-3 space-y-0.5">
                <div className="text-ms-muted">Portfolio Parcels</div>
                <div className="text-lg font-mono font-bold tabular-nums text-ms-ink">
                  {parcels.length}
                </div>
                <div className="text-[11px] text-ms-secondary">{activePlan.parcelLimitLabel}</div>
              </div>
              <div className="bg-ms-surface-secondary p-3 space-y-0.5">
                <div className="text-ms-muted">Team Seats</div>
                <div className="text-lg font-mono font-bold tabular-nums text-ms-ink">
                  {subscription.seatsUsed} / {activePlan.seatLimit}
                </div>
                <div className="text-[11px] text-ms-secondary">Licensed surveyors &amp; staff</div>
              </div>
              <div className="bg-ms-surface-secondary p-3 space-y-0.5">
                <div className="text-ms-muted">Shapefile (.zip) Exports</div>
                <div className="text-lg font-mono font-bold tabular-nums text-ms-ink">
                  {subscription.shapefileExportsThisMonth + shapefileExportCount}
                </div>
                <div className="text-[11px] text-ms-secondary">Included in active tier</div>
              </div>
              <div className="bg-ms-surface-secondary p-3 space-y-0.5">
                <div className="text-ms-muted">REST API Calls</div>
                <div className="text-lg font-mono font-bold tabular-nums text-ms-ink">
                  {(subscription.apiCallsThisMonth + apiCallCount).toLocaleString()}
                </div>
                <div className="text-[11px] text-ms-secondary">{activePlan.apiQuotaLabel}</div>
              </div>
            </div>
          </div>

          {/* Live Platform-Configured Plan Tiers */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {cataloguePackages
              .filter((pkg) => pkg.active && pkg.code !== 'personal')
              .map((pkg) => {
                const mappedPlanId = subscriptionIdForPackageCode(pkg.code);
                const isCurrent = mappedPlanId === subscription.planId;
                const pv =
                  getActivePriceVersion(cataloguePrices, pkg.code, billingCurrency) ??
                  getActivePriceVersion(cataloguePrices, pkg.code, 'USD');
                const summary = pv ? computePriceSummary(pv) : null;
                const displayPrice = summary
                  ? subscription.billingCycle === 'annual'
                    ? summary.annualMonthlyEquivalentFormatted
                    : summary.monthlyFormatted
                  : 'Custom';
                return (
                  <div
                    key={pkg.code}
                    className={`p-4 flex flex-col justify-between gap-3 border ${
                      isCurrent
                        ? 'bg-ms-brand-subtle border-ms-brand/40'
                        : 'bg-ms-surface border-ms-border'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-ms-ink">{pkg.name}</h3>
                          {isCurrent && <Badge tone="brand">Active</Badge>}
                        </div>
                        <div className="text-[12px] text-ms-secondary mt-0.5">{pkg.tagline}</div>
                      </div>

                      <div>
                        <div className="flex items-baseline gap-1">
                          <span className="text-2xl font-mono font-bold tabular-nums text-ms-ink">
                            {displayPrice}
                          </span>
                          <span className="text-xs text-ms-muted">
                            / mo {subscription.billingCycle === 'annual' ? '(billed annually)' : ''}
                          </span>
                        </div>
                        {summary && subscription.billingCycle === 'annual' && summary.annualSavingsMinorUnits > 0 && (
                          <div className="text-[11px] text-ms-link font-medium mt-0.5">
                            {summary.annualTotalFormatted}/yr · Save {summary.annualSavingsFormatted} ({summary.annualDiscountPct}%)
                          </div>
                        )}
                      </div>

                      <div className="text-[12px] font-mono text-ms-secondary space-y-1 bg-ms-surface-secondary/60 p-2.5">
                        <div>Seats: up to {pkg.seatLimit}</div>
                        <div>Parcels: {pkg.parcelLimitLabel}</div>
                        <div>API Quota: {pkg.apiQuotaLabel}</div>
                      </div>

                      <ul className="space-y-1.5 text-xs text-ms-secondary">
                        {pkg.highlights.map((h) => (
                          <li key={h} className="flex items-start gap-1.5">
                            <Check className="w-3.5 h-3.5 text-ms-link shrink-0 mt-0.5" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Button
                      variant={isCurrent ? 'outline' : 'primary'}
                      size="sm"
                      disabled={isCurrent}
                      className="w-full"
                      onClick={() => handleSwitchPlan(mappedPlanId, pkg)}
                    >
                      {isCurrent ? 'Current Plan' : `Switch to ${pkg.name}`}
                    </Button>
                  </div>
                );
              })}
          </div>

          {/* Subscription Billing History */}
          <div className="bg-ms-surface overflow-hidden">
            <div className="px-3.5 py-2.5 bg-ms-surface-secondary/70 text-xs font-semibold text-ms-ink flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-ms-link" />
              Subscription Billing Ledger
            </div>
            <Table<(typeof subscription.billingHistory)[number]>
              dense
              rows={subscription.billingHistory}
              rowKey={(row) => row.id}
              empty={<>No billing history yet.</>}
              columns={[
                {
                  id: 'date',
                  header: 'Date',
                  sortable: true,
                  sortKey: (r) => r.date,
                  cell: (r) => (
                    <span className="font-mono tabular-nums text-ms-secondary">{r.date}</span>
                  ),
                },
                {
                  id: 'description',
                  header: 'Description',
                  sortable: true,
                  sortKey: (r) => r.description,
                  cell: (r) => r.description,
                },
                {
                  id: 'status',
                  header: 'Status',
                  sortable: true,
                  sortKey: (r) => r.status,
                  cell: (r) => (
                    <span className="capitalize font-medium text-ms-secondary">{r.status}</span>
                  ),
                },
                {
                  id: 'amount',
                  header: 'Amount',
                  numeric: true,
                  sortable: true,
                  sortKey: (r) => r.amountUsd,
                  cell: (r) => (
                    <span className="font-semibold">${r.amountUsd.toFixed(2)}</span>
                  ),
                },
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
};
