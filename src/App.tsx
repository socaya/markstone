import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Building2,
  ClipboardList,
  Code2,
  Compass,
  Copy,
  CreditCard,
  Edit3,
  FileArchive,
  FolderOpen,
  Layers,
  LayoutDashboard,
  MapPin,
  Menu,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Route,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ApiGisHubWorkspace } from './components/ApiGisHubWorkspace';
import { FieldCaptureWorkspace } from './components/FieldCaptureWorkspace';
import { ImportPreviewModal } from './components/ImportPreviewModal';
import { ParcelInspector } from './components/ParcelInspector';
import { ParcelVectorCanvas } from './components/ParcelVectorCanvas';
import { ReviewWorkspace } from './components/ReviewWorkspace';
import { SaasOperationsWorkspace } from './components/SaasOperationsWorkspace';
import { SatelliteGisMap } from './components/SatelliteGisMap';
import { SubdivisionWorkspace } from './components/SubdivisionWorkspace';
import {
  SurveyDashboardWorkspace,
  type DashboardRouteTarget,
} from './components/SurveyDashboardWorkspace';
import { SYNTHETIC_PARCELS } from './data/fixtures';
import {
  stageLocalFileImport,
  stageShapefileZipImport,
  type StagedImportResult,
} from './engine/importGuard';
import {
  loadParcelsSafely,
  loadPreferences,
  saveParcelsSafely,
  savePreferences,
  type UserPreferences,
} from './engine/localStore';
import {
  formatArea,
  validateAndAnalyzeRevision,
} from './engine/surveyEngine';
import type {
  AreaUnit,
  LengthUnit,
  LocalParcelRecord,
  ParcelMethod,
  ParcelRevision,
} from './types/parcel';

type NavRoute =
  | 'dashboard'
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

interface NavGroup {
  group: string;
  items: {
    id: NavRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

const SIDEBAR_GROUPS: NavGroup[] = [
  {
    group: 'Overview',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    group: 'Survey & GIS',
    items: [
      { id: 'plots', label: 'Plots & Satellite GIS', icon: MapPin },
      { id: 'field', label: 'Field Capture & GNSS', icon: Compass },
      { id: 'subdivision', label: 'Subdivision & Roads', icon: Route },
    ],
  },
  {
    group: 'Practice Operations',
    items: [
      { id: 'ops-jobs', label: 'Job Cards & Planning', icon: ClipboardList },
      { id: 'ops-invoicing', label: 'Pricing & Invoicing', icon: Receipt },
      { id: 'ops-billing', label: 'Billing & Plans', icon: CreditCard },
    ],
  },
  {
    group: 'API & GIS Hub',
    items: [
      { id: 'gis-vitalarchitect', label: 'VitalArchitect Bridge', icon: Building2 },
      { id: 'gis-shapefiles', label: 'Shapefile Manager', icon: FileArchive },
      { id: 'gis-api', label: 'Markstone API & Keys', icon: Code2 },
    ],
  },
  {
    group: 'Quality & Records',
    items: [{ id: 'review', label: 'Print Plans & QA Suite', icon: Printer }],
  },
];

const ROUTE_BREADCRUMBS: Record<NavRoute, { section: string; label: string }> = {
  dashboard: { section: 'Overview', label: 'Practice Dashboard' },
  plots: { section: 'Survey & GIS', label: 'Plots & Satellite GIS' },
  field: { section: 'Survey & GIS', label: 'Field Capture & GNSS' },
  subdivision: { section: 'Survey & GIS', label: 'Subdivision & Universal Roads' },
  'ops-jobs': { section: 'Practice Operations', label: 'Job Cards & Survey Planning' },
  'ops-invoicing': { section: 'Practice Operations', label: 'Pricing, Quotes & Invoicing' },
  'ops-billing': { section: 'Practice Operations', label: 'Billing & Subscriptions' },
  'gis-vitalarchitect': { section: 'API & GIS Hub', label: 'VitalArchitect Boundary Bridge' },
  'gis-shapefiles': { section: 'API & GIS Hub', label: 'ESRI Shapefile Studio' },
  'gis-api': { section: 'API & GIS Hub', label: 'Markstone API & Keys' },
  review: { section: 'Quality & Records', label: 'Print Plans, QA & Backup' },
};

export function App() {
  const initialLoad = useMemo(() => loadParcelsSafely(SYNTHETIC_PARCELS), []);
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [plotsMapView, setPlotsMapView] = useState<'satellite' | 'vector'>('satellite');
  const [reviewInitialTab, setReviewInitialTab] = useState<
    'print' | 'validation' | 'specs' | 'settings'
  >('print');
  const [parcels, setParcels] = useState<LocalParcelRecord[]>(initialLoad.parcels);
  const [selectedParcelId, setSelectedParcelId] = useState<string>(
    () => initialLoad.parcels[0]?.id ?? ''
  );
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [compareRevisionId, setCompareRevisionId] = useState<string | null>(null);
  const [editingParcel, setEditingParcel] = useState<LocalParcelRecord | null>(null);

  const [preferences, setPreferences] = useState<UserPreferences>(loadPreferences);
  const [areaUnit, setAreaUnit] = useState<AreaUnit>(() => loadPreferences().areaUnit);
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>(() => loadPreferences().lengthUnit);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [focusPartIndex, setFocusPartIndex] = useState<number | null>(null);

  // SaaS usage metrics for billing quota rollups
  const [shapefileExportCount, setShapefileExportCount] = useState(0);
  const [apiCallCount, setApiCallCount] = useState(0);

  // Google Maps Platform Demo Key Quota Banner state (Case A)
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Plots search & filter state (UX06)
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | ParcelMethod>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [mobilePlotsPane, setMobilePlotsPane] = useState<'list' | 'map' | 'inspector'>('map');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [stagedImport, setStagedImport] = useState<StagedImportResult | null>(null);
  const [importNotice, setImportNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    () =>
      initialLoad.recoveredFromCorruption
        ? {
            kind: 'error',
            text: 'Recovered from incomplete local storage records; valid parcels and synthetic fixtures remain available.',
          }
        : null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const persistParcels = (next: LocalParcelRecord[]): boolean => {
    const res = saveParcelsSafely(next);
    if (!res.ok) {
      setImportNotice({ kind: 'error', text: res.error });
      return false;
    }
    return true;
  };

  useEffect(() => {
    persistParcels(parcels);
  }, [parcels]);

  const handleUpdatePreferences = (next: UserPreferences) => {
    setPreferences(next);
    setAreaUnit(next.areaUnit);
    setLengthUnit(next.lengthUnit);
    const res = savePreferences(next);
    if (!res.ok) {
      setImportNotice({ kind: 'error', text: res.error });
    }
  };

  const navigateTo = (nextRoute: NavRoute) => {
    if (nextRoute === 'field' && route !== 'field') {
      setEditingParcel(null);
    }
    setRoute(nextRoute);
    setSidebarOpen(false);
  };

  const filteredParcels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return parcels.filter((p) => {
      const archived = Boolean(p.metadata?.archived);
      if (archived !== showArchived) return false;
      if (methodFilter !== 'all' && !p.revision.methods.includes(methodFilter)) return false;
      if (!q) return true;
      return (
        p.revision.alias.toLowerCase().includes(q) ||
        (p.metadata?.reference ?? '').toLowerCase().includes(q) ||
        (p.metadata?.location ?? '').toLowerCase().includes(q) ||
        p.revision.parcelId.toLowerCase().includes(q)
      );
    });
  }, [parcels, searchQuery, methodFilter, showArchived]);

  const selectedParcel = useMemo(
    () =>
      parcels.find((p) => p.id === selectedParcelId) ??
      filteredParcels[0] ??
      parcels[0] ??
      null,
    [parcels, filteredParcels, selectedParcelId]
  );

  const activeRevision = useMemo(() => {
    if (!selectedParcel) return null;
    if (selectedRevisionId) {
      const found = selectedParcel.history.find((h) => h.revisionId === selectedRevisionId);
      if (found) return found;
    }
    return selectedParcel.revision;
  }, [selectedParcel, selectedRevisionId]);

  const compareRevision = useMemo(() => {
    if (!selectedParcel || !compareRevisionId) return null;
    if (activeRevision && compareRevisionId === activeRevision.revisionId) return null;
    return selectedParcel.history.find((h) => h.revisionId === compareRevisionId) ?? null;
  }, [selectedParcel, compareRevisionId, activeRevision]);

  const selectedAnalysis = useMemo(() => {
    if (!activeRevision) return null;
    return validateAndAnalyzeRevision(activeRevision);
  }, [activeRevision]);

  const sumRecordedAreasM2 = useMemo(
    () => filteredParcels.reduce((sum, p) => sum + p.revision.metrics.netM2, 0),
    [filteredParcels]
  );

  const handleSelectParcel = (id: string) => {
    setSelectedParcelId(id);
    setSelectedRevisionId(null);
    setCompareRevisionId(null);
    setSelectedEdgeId(null);
    setFocusPartIndex(null);
  };

  const handleSaveFromField = (record: LocalParcelRecord, isUpdate: boolean) => {
    const nextParcels = isUpdate
      ? parcels.map((p) => (p.id === record.id ? record : p))
      : [record, ...parcels];
    const persisted = persistParcels(nextParcels);
    setParcels(nextParcels);
    setEditingParcel(null);
    setSelectedParcelId(record.id);
    setSelectedRevisionId(record.revision.revisionId);
    setCompareRevisionId(null);
    setRoute('plots');
    if (persisted) {
      setImportNotice({
        kind: 'ok',
        text: isUpdate
          ? `Saved revision #${record.history.length} for "${record.revision.alias}" locally.`
          : `Saved "${record.revision.alias}" locally on device.`,
      });
    }
  };

  const handleCommitLotsToPortfolio = (records: LocalParcelRecord[], summary: string) => {
    const nextParcels = [...records, ...parcels];
    const savedOk = persistParcels(nextParcels);
    setParcels(nextParcels);
    if (records[0]) {
      handleSelectParcel(records[0].id);
    }
    setRoute('plots');
    if (savedOk) {
      setImportNotice({ kind: 'ok', text: summary });
    }
  };

  const handleImportRevisionsBatch = (revisions: ParcelRevision[], sourceLabel: string) => {
    if (revisions.length === 0) return;
    const newRecords: LocalParcelRecord[] = revisions.map((rev) => ({
      id: rev.parcelId,
      origin: 'local-import',
      sourceLabel,
      revision: rev,
      history: [rev],
    }));
    const nextParcels = [...newRecords, ...parcels];
    const savedOk = persistParcels(nextParcels);
    setParcels(nextParcels);
    handleSelectParcel(newRecords[0].id);
    if (savedOk) {
      setImportNotice({
        kind: 'ok',
        text: `Imported ${newRecords.length} parcel${newRecords.length === 1 ? '' : 's'} from ${sourceLabel}.`,
      });
    }
  };

  const handleDuplicateParcel = (parcel: LocalParcelRecord) => {
    const newParcelId = crypto.randomUUID();
    const newRevId = crypto.randomUUID();
    const revCopy = {
      ...parcel.revision,
      parcelId: newParcelId,
      revisionId: newRevId,
      baseRevisionId: null,
      alias: `${parcel.revision.alias} (Copy)`,
      savedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    const copy: LocalParcelRecord = {
      id: newParcelId,
      origin: 'local-draft',
      sourceLabel: `Duplicated from ${parcel.revision.alias}`,
      revision: revCopy,
      history: [revCopy],
      metadata: { ...parcel.metadata, archived: false },
    };
    setParcels((prev) => [copy, ...prev]);
    handleSelectParcel(newParcelId);
  };

  const handleToggleArchive = (id: string) => {
    setParcels((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, metadata: { ...p.metadata, archived: !p.metadata?.archived } }
          : p
      )
    );
  };

  const handleDeleteConfirmed = (id: string) => {
    setParcels((prev) => prev.filter((p) => p.id !== id));
    setConfirmDeleteId(null);
  };

  // Staged local file importer supporting Markstone v1 JSON, GeoJSON, KML, CSV, and ESRI Shapefile .zip
  const handleFileUpload: React.ChangeEventHandler<HTMLInputElement> = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.zip')) {
        const bytes = await file.arrayBuffer();
        const result = await stageShapefileZipImport({
          fileName: file.name,
          fileSizeBytes: file.size,
          bytes,
        });
        if (!result.ok) {
          setImportNotice({ kind: 'error', text: result.error });
          return;
        }
        setStagedImport(result.staged);
        return;
      }

      const text = await file.text();
      const result = stageLocalFileImport({
        fileName: file.name,
        fileSizeBytes: file.size,
        text,
      });
      if (!result.ok) {
        setImportNotice({ kind: 'error', text: result.error });
        return;
      }
      setStagedImport(result.staged);
    } catch {
      setImportNotice({
        kind: 'error',
        text: `Could not read "${file.name}".`,
      });
    }
  };

  const handleConfirmStagedImport = (customAlias: string) => {
    if (!stagedImport) return;
    const rev = { ...stagedImport.revision, alias: customAlias };
    const existing = parcels.find((p) => p.id === rev.parcelId);
    const extraRecords: LocalParcelRecord[] = (stagedImport.additionalRevisions ?? []).map((r) => ({
      id: r.parcelId,
      origin: 'local-import' as const,
      sourceLabel: `Local ${stagedImport.detectedFormat}: ${stagedImport.fileName}`,
      revision: r,
      history: [r],
    }));

    const nextParcels = existing
      ? [
          ...extraRecords,
          ...parcels.map((p) =>
            p.id === rev.parcelId
              ? {
                  ...p,
                  revision: rev,
                  history: [...p.history, rev],
                }
              : p
          ),
        ]
      : [
          {
            id: rev.parcelId,
            origin: 'local-import' as const,
            sourceLabel: `Local ${stagedImport.detectedFormat}: ${stagedImport.fileName}`,
            revision: rev,
            history: [rev],
          },
          ...extraRecords,
          ...parcels,
        ];

    const savedOk = persistParcels(nextParcels);
    setParcels(nextParcels);
    handleSelectParcel(rev.parcelId);
    setRoute('plots');
    setStagedImport(null);
    if (savedOk) {
      const totalImported = 1 + extraRecords.length;
      setImportNotice({
        kind: 'ok',
        text:
          totalImported > 1
            ? `Imported ${totalImported} parcels from ${stagedImport.detectedFormat} (${stagedImport.fileName}).`
            : `Imported "${rev.alias}" from local ${stagedImport.detectedFormat} (${stagedImport.fileName}).`,
      });
    }
  };

  const handleRestoreBackup = (restored: LocalParcelRecord[], summary: string) => {
    setParcels((prev) => {
      const byId = new Map(prev.map((p) => [p.id, p]));
      for (const item of restored) {
        byId.set(item.id, item);
      }
      return Array.from(byId.values());
    });
    setImportNotice({ kind: 'ok', text: summary });
  };

  const plotsForCanvas = useMemo(
    () =>
      (filteredParcels.length > 0 ? filteredParcels : parcels).map((p) =>
        selectedParcel && activeRevision && p.id === selectedParcel.id
          ? { ...p, revision: activeRevision }
          : p
      ),
    [filteredParcels, parcels, selectedParcel, activeRevision]
  );

  const activeCrumb = ROUTE_BREADCRUMBS[route];

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F5F0] text-[#122E26]">
      {/* Case A: Google Maps Platform Demo Key Quota Banner */}
      {mapsQuotaExceeded && (
        <div className="no-print sticky top-0 z-50 w-full bg-amber-50 border-b border-amber-300 px-6 py-2.5 text-xs text-amber-950 flex items-center justify-between gap-4">
          <span>
            Google Maps demo key quota reached. To continue using satellite map views, set up your
            own Google Cloud API key:{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline text-amber-900"
            >
              Quota Exceeded Setup Guide
            </a>
            . Offline Vector Plan remains fully operational.
          </span>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="font-medium underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Mobile Sidebar Backdrop */}
        {sidebarOpen && (
          <div
            className="no-print fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Enterprise Surveying SaaS Sidebar (252px Rail) */}
        <aside
          aria-label="Workspace navigation"
          className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen w-[252px] shrink-0 bg-[#122E26] text-white flex flex-col border-r border-[#0C211B] transition-transform duration-150 lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* Brand Header */}
          <div className="h-14 px-5 flex items-center justify-between border-b border-white/10">
            <a
              href="#dashboard"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('dashboard');
              }}
              className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
            >
              Markstone
            </a>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden p-1 text-emerald-100/80 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Grouped Surveying Navigation */}
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            {SIDEBAR_GROUPS.map((grp) => (
              <div key={grp.group} className="space-y-1">
                <div className="px-2.5 text-[11px] font-medium text-emerald-200/65">
                  {grp.group}
                </div>
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#00634F] text-white'
                          : 'text-emerald-50/80 hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Global Surveying Units & Datum Controls */}
          <div className="p-3.5 border-t border-white/10 space-y-2.5 bg-[#0E251F]">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block text-[10px] text-emerald-200/70">Area Unit</span>
                <select
                  aria-label="Global area display unit"
                  value={areaUnit}
                  onChange={(e) => {
                    const next = e.target.value as AreaUnit;
                    setAreaUnit(next);
                    handleUpdatePreferences({ ...preferences, areaUnit: next });
                  }}
                  className="w-full px-2 py-1 text-[11px] rounded bg-[#16382F] border border-white/15 text-white focus:outline-none focus:ring-1 focus:ring-emerald-400"
                >
                  <option value="ha">Hectares (ha)</option>
                  <option value="acres">Acres (ac)</option>
                  <option value="m2">Sq Metres (m²)</option>
                  <option value="decimals">Decimals</option>
                  <option value="ft2">Sq Feet (ft²)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] text-emerald-200/70">Length Unit</span>
                <select
                  aria-label="Global length display unit"
                  value={lengthUnit}
                  onChange={(e) => {
                    const next = e.target.value as LengthUnit;
                    setLengthUnit(next);
                    handleUpdatePreferences({ ...preferences, lengthUnit: next });
                  }}
                  className="w-full px-2 py-1 text-[11px] rounded bg-[#16382F] border border-white/15 text-white focus:outline-none focus:ring-1 focus:ring-emerald-400"
                >
                  <option value="m">Metres (m)</option>
                  <option value="ft">Feet (ft)</option>
                  <option value="yd">Yards (yd)</option>
                  <option value="km">Km</option>
                </select>
              </label>
            </div>
            <div className="text-[11px] text-emerald-100/70 flex items-center justify-between">
              <span>WGS84 Ellipsoidal</span>
              <button
                type="button"
                onClick={() => navigateTo('ops-billing')}
                className="text-emerald-200 hover:text-white underline"
              >
                Practice Pro
              </button>
            </div>
          </div>
        </aside>

        {/* Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Contextual SaaS Breadcrumb Top Bar */}
          <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                <Menu className="w-4 h-4" />
              </button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
                <span className="hidden sm:inline font-medium text-slate-700">Markstone</span>
                <span className="hidden sm:inline" aria-hidden="true">/</span>
                <span className="hidden md:inline">{activeCrumb.section}</span>
                <span className="hidden md:inline" aria-hidden="true">/</span>
                <span className="font-semibold text-[#122E26] truncate">{activeCrumb.label}</span>
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEditingParcel(null);
                  navigateTo('field');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-[#122E26] hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Survey
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.geojson,.kml,.csv,.zip"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#00634F] text-white hover:bg-[#004D3D] transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Import File
              </button>
            </div>
          </header>

          {/* Dismissible Local Import / Save Notification */}
          {importNotice && (
            <div
              className={`no-print px-6 py-2 text-xs border-b flex items-center justify-between gap-4 ${
                importNotice.kind === 'ok'
                  ? 'bg-[#E6F4EE] border-[#00634F]/25 text-[#122E26]'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span>{importNotice.text}</span>
              <button
                type="button"
                onClick={() => setImportNotice(null)}
                className="font-medium underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Main Content Viewport */}
          <main className="flex-1 p-4 lg:p-5 max-w-[1600px] w-full mx-auto flex flex-col">
            {/* ROUTE 0: EXECUTIVE SURVEYING SAAS DASHBOARD */}
            {route === 'dashboard' && (
              <SurveyDashboardWorkspace
                parcels={parcels}
                areaUnit={areaUnit}
                shapefileExportCount={shapefileExportCount}
                apiCallCount={apiCallCount}
                onNavigate={(target: DashboardRouteTarget) => navigateTo(target)}
                onOpenParcel={(parcelId) => {
                  handleSelectParcel(parcelId);
                  navigateTo('plots');
                }}
                onOpenSubdivision={(parcelId) => {
                  handleSelectParcel(parcelId);
                  navigateTo('subdivision');
                }}
                onOpenPrintPlan={(parcelId) => {
                  handleSelectParcel(parcelId);
                  setReviewInitialTab('print');
                  navigateTo('review');
                }}
              />
            )}

            {/* ROUTE 1: PLOTS PORTFOLIO, SATELLITE GIS & SPATIAL INSPECTOR */}
            {route === 'plots' && (
              <div className="flex flex-col flex-1 gap-3">
                {/* Compact Mobile/Tablet Pane Switcher (zero map-only actions — WEB-03) */}
                <div className="flex lg:hidden items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                  {(
                    [
                      { id: 'list', label: `Portfolio (${filteredParcels.length})` },
                      {
                        id: 'map',
                        label: plotsMapView === 'satellite' ? 'Satellite GIS' : 'Vector Plan',
                      },
                      { id: 'inspector', label: 'Inspector' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMobilePlotsPane(tab.id)}
                      className={`flex-1 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                        mobilePlotsPane === tab.id
                          ? 'bg-[#00634F] text-white'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)_370px] gap-4 flex-1 min-h-[640px]">
                  {/* Column 1: Searchable Local Portfolio */}
                  <section
                    aria-label="Parcel portfolio"
                    className={`${
                      mobilePlotsPane === 'list' ? 'flex' : 'hidden lg:flex'
                    } flex-col bg-white border border-slate-200 rounded-lg overflow-hidden`}
                  >
                    <div className="p-3.5 border-b border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h1 className="text-sm font-semibold text-[#122E26]">Local Portfolio</h1>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingParcel(null);
                            navigateTo('field');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[#00634F] text-white hover:bg-[#004D3D] whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          New Plot
                        </button>
                      </div>

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search alias, ref, or location…"
                          className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00634F]"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <select
                          aria-label="Filter by capture method"
                          value={methodFilter}
                          onChange={(e) => setMethodFilter(e.target.value as 'all' | ParcelMethod)}
                          className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-700"
                        >
                          <option value="all">All methods</option>
                          <option value="manual">Manual</option>
                          <option value="gps">GPS</option>
                          <option value="map">Map draw</option>
                          <option value="traverse">Traverse</option>
                          <option value="import">Imported</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setShowArchived((a) => !a)}
                          className="text-slate-600 hover:text-[#122E26] underline"
                        >
                          {showArchived ? 'Show active' : 'Show archived'}
                        </button>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
                        <span>
                          {filteredParcels.length} parcel{filteredParcels.length === 1 ? '' : 's'}
                        </span>
                        <span
                          className="font-mono tabular-nums font-medium text-[#122E26]"
                          title="Sum of recorded net areas (may double-count overlapping parcels)"
                        >
                          Sum: {formatArea(sumRecordedAreasM2, areaUnit)}
                        </span>
                      </div>
                    </div>

                    {/* Portfolio List */}
                    <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                      {filteredParcels.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                          <FolderOpen className="w-5 h-5 mx-auto text-slate-400" />
                          <div>
                            {showArchived
                              ? 'No archived parcels.'
                              : 'No parcels match the active filter.'}
                          </div>
                        </div>
                      ) : (
                        filteredParcels.map((p) => {
                          const isSel = selectedParcel?.id === p.id;
                          const partsCount =
                            p.revision.geometry.type === 'MultiPolygon'
                              ? p.revision.geometry.coordinates.length
                              : 1;
                          return (
                            <div
                              key={p.id}
                              className={`p-3 transition-colors ${
                                isSel ? 'bg-[#E6F4EE]' : 'hover:bg-slate-50'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  handleSelectParcel(p.id);
                                  setMobilePlotsPane('map');
                                }}
                                className="w-full text-left space-y-1 focus:outline-none"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#122E26] truncate">
                                    {p.revision.alias}
                                  </span>
                                  <span className="text-xs font-mono font-medium tabular-nums text-[#00634F] shrink-0">
                                    {formatArea(p.revision.metrics.netM2, areaUnit)}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {p.revision.methods.join(', ')} · {partsCount} part
                                  {partsCount === 1 ? '' : 's'}
                                  {p.revision.metrics.excludedM2 > 0 ? ' · excl. hole' : ''} · Rev{' '}
                                  {p.history.length}
                                </div>
                              </button>

                              {/* Contextual actions */}
                              <div className="mt-2 pt-1.5 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
                                <span className="truncate">
                                  {p.metadata?.reference || p.sourceLabel}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingParcel(p);
                                      setRoute('field');
                                    }}
                                    title="Edit in Field"
                                    className="p-1 hover:text-[#00634F]"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateParcel(p)}
                                    title="Duplicate as new parcel"
                                    className="p-1 hover:text-[#00634F]"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleArchive(p.id)}
                                    title={showArchived ? 'Restore parcel' : 'Archive parcel'}
                                    className="p-1 hover:text-amber-700"
                                  >
                                    {showArchived ? (
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    ) : (
                                      <Archive className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  {p.origin !== 'synthetic-fixture' && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(p.id)}
                                      title="Delete local parcel"
                                      className="p-1 hover:text-red-700"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {confirmDeleteId === p.id && (
                                <div className="mt-2 p-2 rounded bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-[11px] text-red-900">
                                  <span>Delete permanently?</span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-0.5 rounded border border-red-200 bg-white text-slate-700"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteConfirmed(p.id)}
                                      className="px-2 py-0.5 rounded bg-red-700 text-white font-medium"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Offline local storage note */}
                    <div className="px-3.5 py-2.5 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                      Stored locally on device · No login required.
                    </div>
                  </section>

                  {/* Column 2: Interactive Satellite GIS Map / Offline Vector Plan */}
                  <section
                    aria-label="Spatial boundary viewport"
                    className={`${
                      mobilePlotsPane === 'map' ? 'flex' : 'hidden lg:flex'
                    } flex-col min-w-0 gap-2`}
                  >
                    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                        <button
                          type="button"
                          onClick={() => setPlotsMapView('satellite')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                            plotsMapView === 'satellite'
                              ? 'bg-white text-[#122E26] shadow-xs'
                              : 'text-slate-600 hover:text-[#122E26]'
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5 text-[#00634F]" />
                          Satellite GIS &amp; GPS
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlotsMapView('vector')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                            plotsMapView === 'vector'
                              ? 'bg-white text-[#122E26] shadow-xs'
                              : 'text-slate-600 hover:text-[#122E26]'
                          }`}
                        >
                          <Compass className="w-3.5 h-3.5 text-[#00634F]" />
                          Offline Vector Plan
                        </button>
                      </div>

                      <div className="text-[11px] text-slate-500 hidden sm:block truncate">
                        {plotsMapView === 'satellite'
                          ? 'WGS84 Geodesic Overlay · Live GPS / RTK NMEA · Setbacks'
                          : 'Local Offline CAD Projection · Edge Bearings & Diff'}
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col min-h-[560px]">
                      {plotsMapView === 'satellite' ? (
                        <SatelliteGisMap
                          parcels={plotsForCanvas}
                          selectedParcelId={selectedParcel?.id ?? ''}
                          selectedAnalysis={selectedAnalysis}
                          compareRevision={compareRevision}
                          areaUnit={areaUnit}
                          lengthUnit={lengthUnit}
                          onSelectParcel={handleSelectParcel}
                        />
                      ) : (
                        <ParcelVectorCanvas
                          parcels={plotsForCanvas}
                          selectedParcelId={selectedParcel?.id ?? ''}
                          selectedAnalysis={selectedAnalysis}
                          compareRevision={compareRevision}
                          selectedEdgeId={selectedEdgeId}
                          focusPartIndex={focusPartIndex}
                          lengthUnit={lengthUnit}
                          onSelectParcel={handleSelectParcel}
                          onSelectEdge={setSelectedEdgeId}
                          onClearFocusPart={() => setFocusPartIndex(null)}
                        />
                      )}
                    </div>
                  </section>

                  {/* Column 3: Inspector */}
                  <section
                    aria-label="Selected parcel details"
                    className={`${
                      mobilePlotsPane === 'inspector' ? 'flex' : 'hidden lg:flex'
                    } flex-col min-w-0`}
                  >
                    {selectedParcel && activeRevision && selectedAnalysis ? (
                      <ParcelInspector
                        parcel={selectedParcel}
                        activeRevision={activeRevision}
                        compareRevisionId={compareRevisionId}
                        analysis={selectedAnalysis}
                        areaUnit={areaUnit}
                        lengthUnit={lengthUnit}
                        defaultCoordFormat={preferences.coordFormat}
                        selectedEdgeId={selectedEdgeId}
                        focusPartIndex={focusPartIndex}
                        onAreaUnitChange={setAreaUnit}
                        onLengthUnitChange={setLengthUnit}
                        onSelectEdge={setSelectedEdgeId}
                        onFocusPart={setFocusPartIndex}
                        onSelectRevision={(revId) => {
                          setSelectedRevisionId(revId);
                          if (compareRevisionId === revId) setCompareRevisionId(null);
                        }}
                        onToggleCompareRevision={setCompareRevisionId}
                        onEditInField={(p) => {
                          setEditingParcel(p);
                          setRoute('field');
                        }}
                        onOpenPrintPlan={(p) => {
                          handleSelectParcel(p.id);
                          setReviewInitialTab('print');
                          setRoute('review');
                        }}
                        onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                      />
                    ) : (
                      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
                        Select a parcel to inspect its measurements and corner register.
                      </div>
                    )}
                  </section>
                </div>
              </div>
            )}

            {/* ROUTE 2: FIELD CAPTURE & GNSS EDITOR */}
            {route === 'field' && (
              <FieldCaptureWorkspace
                editingParcel={editingParcel}
                areaUnit={areaUnit}
                lengthUnit={lengthUnit}
                defaultGnssGateM={preferences.gnssGateM}
                onSaveParcel={handleSaveFromField}
                onCancelEdit={() => {
                  setEditingParcel(null);
                  setRoute('plots');
                }}
              />
            )}

            {/* ROUTE 3: SUBDIVISION & UNIVERSAL ROAD-ACCESS PLANNER */}
            {route === 'subdivision' && (
              <SubdivisionWorkspace
                parcels={parcels.filter((p) => !p.metadata?.archived)}
                selectedParcelId={selectedParcel?.id ?? ''}
                areaUnit={areaUnit}
                lengthUnit={lengthUnit}
                onSelectParcel={handleSelectParcel}
                onCommitLotsToPortfolio={handleCommitLotsToPortfolio}
                onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
              />
            )}

            {/* ROUTES 4–6: SAAS PRACTICE OPERATIONS (JOB CARDS, INVOICING, BILLING) */}
            {(route === 'ops-jobs' || route === 'ops-invoicing' || route === 'ops-billing') && (
              <SaasOperationsWorkspace
                parcels={parcels.filter((p) => !p.metadata?.archived)}
                areaUnit={areaUnit}
                shapefileExportCount={shapefileExportCount}
                apiCallCount={apiCallCount}
                initialTab={
                  route === 'ops-invoicing'
                    ? 'invoicing'
                    : route === 'ops-billing'
                      ? 'billing'
                      : 'jobs'
                }
                onOpenParcel={(parcelId) => {
                  handleSelectParcel(parcelId);
                  setRoute('plots');
                }}
                onOpenSubdivision={(parcelId) => {
                  handleSelectParcel(parcelId);
                  setRoute('subdivision');
                }}
              />
            )}

            {/* ROUTES 7–9: API & GIS HUB (VITALARCHITECT, SHAPEFILES, MARKSTONE API & KEYS) */}
            {(route === 'gis-vitalarchitect' ||
              route === 'gis-shapefiles' ||
              route === 'gis-api') && (
              <ApiGisHubWorkspace
                parcels={parcels.filter((p) => !p.metadata?.archived)}
                selectedParcelId={selectedParcel?.id ?? ''}
                areaUnit={areaUnit}
                initialTab={
                  route === 'gis-shapefiles'
                    ? 'shapefiles'
                    : route === 'gis-api'
                      ? 'api'
                      : 'vitalarchitect'
                }
                onImportRevisions={handleImportRevisionsBatch}
                onApiActivity={() => setApiCallCount((c) => c + 1)}
                onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                onOpenReviewWorkspace={(tab = 'print') => {
                  setReviewInitialTab(tab);
                  setRoute('review');
                }}
              />
            )}

            {/* ROUTE 10: PRINT PLANS, CONTRACT VALIDATION SUITE, SPECS & BACKUP */}
            {route === 'review' && selectedParcel && selectedAnalysis && (
              <ReviewWorkspace
                parcel={selectedParcel}
                allParcels={parcels}
                analysis={selectedAnalysis}
                areaUnit={areaUnit}
                lengthUnit={lengthUnit}
                preferences={preferences}
                onUpdatePreferences={handleUpdatePreferences}
                onRestoreBackup={handleRestoreBackup}
                initialTab={reviewInitialTab}
              />
            )}
          </main>
        </div>
      </div>

      {/* Staged Local File Import Preview Modal (CAP06) */}
      {stagedImport && (
        <ImportPreviewModal
          staged={stagedImport}
          isDuplicateId={parcels.some((p) => p.id === stagedImport.revision.parcelId)}
          areaUnit={areaUnit}
          lengthUnit={lengthUnit}
          onConfirm={handleConfirmStagedImport}
          onCancel={() => setStagedImport(null)}
        />
      )}
    </div>
  );
}

export default App;
