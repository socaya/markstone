import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Briefcase,
  Building,
  ClipboardCheck,
  ClipboardList,
  Code2,
  Compass,
  Copy,
  CreditCard,
  Edit3,
  FileArchive,
  FolderOpen,
  History,
  Layers,
  LayoutDashboard,
  Lock,
  MapPin,
  Menu,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Route,
  Search,
  Shield,
  Trash2,
  Upload,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { ApiGisHubWorkspace } from './components/ApiGisHubWorkspace';
import { FieldCaptureWorkspace } from './components/FieldCaptureWorkspace';
import { ImportPreviewModal } from './components/ImportPreviewModal';
import { ParcelInspector } from './components/ParcelInspector';
import { ParcelVectorCanvas } from './components/ParcelVectorCanvas';
import { ProjectsClientsWorkspace } from './components/ProjectsClientsWorkspace';
import { PropertiesWorkspace } from './components/PropertiesWorkspace';
import { QualitySyncWorkspace } from './components/QualitySyncWorkspace';
import { ReviewWorkspace } from './components/ReviewWorkspace';
import { SaasOperationsWorkspace } from './components/SaasOperationsWorkspace';
import { SatelliteGisMap } from './components/SatelliteGisMap';
import { SubdivisionWorkspace } from './components/SubdivisionWorkspace';
import {
  ClientPortalSurface,
  PlatformOperatorSurface,
} from './components/SurfacesWorkspace';
import {
  SurveyDashboardWorkspace,
  type DashboardRouteTarget,
} from './components/SurveyDashboardWorkspace';
import {
  Button,
  MarkstoneLogo,
  NoticeBanner,
  StatusIndicator,
} from './components/ui/DesignSystem';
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
  hasPermission,
  isModuleEntitled,
  isPlatformOperator,
  loadPlatformState,
  ROLE_LABELS,
  savePlatformState,
  type PlatformPersistedState,
} from './engine/platformStore';
import {
  formatArea,
  validateAndAnalyzeRevision,
} from './engine/surveyEngine';
import type {
  AreaUnit,
  AuditEventRecord,
  LengthUnit,
  LocalParcelRecord,
  ParcelMethod,
  ParcelRevision,
  SaasTierId,
  WorkspaceRole,
} from './types/parcel';

type NavRoute =
  | 'dashboard'
  | 'field'
  | 'subdivision'
  | 'quality'
  | 'plots'
  | 'properties'
  | 'gis-shapefiles'
  | 'projects'
  | 'ops-jobs'
  | 'ops-invoicing'
  | 'gis-api'
  | 'gis-webhooks'
  | 'sync-audit'
  | 'review'
  | 'ops-billing';

type AppSurface = 'workspace' | 'client-portal' | 'platform-operator';

interface NavGroup {
  group: string;
  items: {
    id: NavRoute;
    moduleKey: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

const SIDEBAR_GROUPS: NavGroup[] = [
  {
    group: 'Overview',
    items: [{ id: 'dashboard', moduleKey: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    group: 'Surveying',
    items: [
      { id: 'field', moduleKey: 'field-capture', label: 'Field Capture & GNSS', icon: Compass },
      { id: 'subdivision', moduleKey: 'subdivision-roads', label: 'Subdivision & Roads', icon: Route },
      { id: 'quality', moduleKey: 'quality-approvals', label: 'Quality & Approvals', icon: ClipboardCheck },
    ],
  },
  {
    group: 'Land & Maps',
    items: [
      { id: 'plots', moduleKey: 'plots-gis', label: 'Plots & Satellite GIS', icon: MapPin },
      { id: 'properties', moduleKey: 'properties-tenure', label: 'Properties & Tenure', icon: Building },
      { id: 'gis-shapefiles', moduleKey: 'shapefile-studio', label: 'ESRI Shapefile Studio', icon: FileArchive },
    ],
  },
  {
    group: 'Operations',
    items: [
      { id: 'projects', moduleKey: 'projects-clients', label: 'Projects & Clients', icon: Briefcase },
      { id: 'ops-jobs', moduleKey: 'job-cards', label: 'Job Cards & Planning', icon: ClipboardList },
      { id: 'ops-invoicing', moduleKey: 'pricing-invoicing', label: 'Pricing & Invoicing', icon: Receipt },
    ],
  },
  {
    group: 'Administration',
    items: [
      { id: 'gis-api', moduleKey: 'rest-api-webhooks', label: 'Markstone API & Keys', icon: Code2 },
      { id: 'gis-webhooks', moduleKey: 'rest-api-webhooks', label: 'Boundary Webhooks', icon: Webhook },
      { id: 'sync-audit', moduleKey: 'sync-audit', label: 'Sync, Conflicts & Audit', icon: History },
      { id: 'review', moduleKey: 'print-reports', label: 'Reports & Print Plans', icon: Printer },
      { id: 'ops-billing', moduleKey: 'billing-settings', label: 'Billing & Plans', icon: CreditCard },
    ],
  },
];

const ROUTE_BREADCRUMBS: Record<NavRoute, { section: string; label: string; moduleKey: string }> = {
  dashboard: { section: 'Overview', label: 'Practice Dashboard', moduleKey: 'dashboard' },
  field: { section: 'Surveying', label: 'Field Capture & GNSS', moduleKey: 'field-capture' },
  subdivision: { section: 'Surveying', label: 'Subdivision & Universal Roads', moduleKey: 'subdivision-roads' },
  quality: { section: 'Surveying', label: 'Quality & Approvals', moduleKey: 'quality-approvals' },
  plots: { section: 'Land & Maps', label: 'Plots & Satellite GIS', moduleKey: 'plots-gis' },
  properties: { section: 'Land & Maps', label: 'Properties & Tenure', moduleKey: 'properties-tenure' },
  'gis-shapefiles': { section: 'Land & Maps', label: 'ESRI Shapefile Studio', moduleKey: 'shapefile-studio' },
  projects: { section: 'Operations', label: 'Projects, Clients & Sharing', moduleKey: 'projects-clients' },
  'ops-jobs': { section: 'Operations', label: 'Job Cards & Survey Planning', moduleKey: 'job-cards' },
  'ops-invoicing': { section: 'Operations', label: 'Pricing, Quotes & Invoicing', moduleKey: 'pricing-invoicing' },
  'gis-api': { section: 'Administration', label: 'Markstone API & Keys', moduleKey: 'rest-api-webhooks' },
  'gis-webhooks': { section: 'Administration', label: 'Boundary Packages & Webhooks', moduleKey: 'rest-api-webhooks' },
  'sync-audit': { section: 'Administration', label: 'Sync, Conflicts & Audit', moduleKey: 'sync-audit' },
  review: { section: 'Administration', label: 'Print Plans, QA & Backup', moduleKey: 'print-reports' },
  'ops-billing': { section: 'Administration', label: 'Billing & Subscriptions', moduleKey: 'billing-settings' },
};

export function App() {
  const initialLoad = useMemo(() => loadParcelsSafely(SYNTHETIC_PARCELS), []);
  const [surface, setSurface] = useState<AppSurface>('workspace');
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('markstone_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [quickSearch, setQuickSearch] = useState('');
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [showPortfolioDrawer, setShowPortfolioDrawer] = useState(true);
  const [showInspectorDrawer, setShowInspectorDrawer] = useState(true);

  useEffect(() => {
    try {
      window.localStorage.setItem('markstone_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
  }, [sidebarCollapsed]);

  // Master Plan Multi-Workspace, RBAC & Platform Domain State
  const [platformState, setPlatformState] = useState<PlatformPersistedState>(loadPlatformState);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(
    () => loadPlatformState().workspaces[0]?.id ?? 'ws-meridian'
  );
  const [currentRole, setCurrentRole] = useState<WorkspaceRole>('org_owner');
  const [portalClientId, setPortalClientId] = useState<string>(
    () => loadPlatformState().clients[0]?.id ?? 'cli-kira'
  );

  const activeWorkspace = useMemo(
    () =>
      platformState.workspaces.find((w) => w.id === activeWorkspaceId) ??
      platformState.workspaces[0],
    [platformState.workspaces, activeWorkspaceId]
  );

  useEffect(() => {
    savePlatformState(platformState);
  }, [platformState]);

  // Enforce strict operator surface isolation when switching role away from platform_superadmin
  useEffect(() => {
    if (surface === 'platform-operator' && !isPlatformOperator(currentRole)) {
      setSurface('workspace');
    }
  }, [currentRole, surface]);

  const appendAudit = (
    action: string,
    targetType: string,
    targetId: string,
    summary: string
  ) => {
    const entry: AuditEventRecord = {
      id: `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceId: activeWorkspace.id,
      actorName: ROLE_LABELS[currentRole].label,
      actorRole: currentRole,
      action,
      targetType,
      targetId,
      summary,
      timestampUtc: new Date().toISOString(),
    };
    setPlatformState((prev) => ({
      ...prev,
      auditEvents: [entry, ...prev.auditEvents].slice(0, 200),
    }));
  };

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
    setSurface('workspace');
    if (nextRoute === 'field' && route !== 'field') {
      setEditingParcel(null);
    }
    setRoute(nextRoute);
    setSidebarOpen(false);
  };

  const activeModuleMeta = useMemo(() => {
    const modKey = ROUTE_BREADCRUMBS[route]?.moduleKey;
    return platformState.modules.find((m) => m.key === modKey) ?? null;
  }, [route, platformState.modules]);

  const activeModuleEntitlement = useMemo(() => {
    if (!activeModuleMeta || !activeWorkspace) return { entitled: true };
    return isModuleEntitled(activeModuleMeta, activeWorkspace.tier);
  }, [activeModuleMeta, activeWorkspace]);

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

  const quickResults = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return { modules: [], matchedParcels: [] };
    const modules = SIDEBAR_GROUPS.flatMap((g) => g.items)
      .filter((item) => item.label.toLowerCase().includes(q))
      .slice(0, 4);
    const matchedParcels = parcels
      .filter(
        (p) =>
          !p.metadata?.archived &&
          (p.revision.alias.toLowerCase().includes(q) ||
            (p.metadata?.reference ?? '').toLowerCase().includes(q))
      )
      .slice(0, 4);
    return { modules, matchedParcels };
  }, [quickSearch, parcels]);

  return (
    <div className="min-h-screen flex flex-col bg-ms-canvas text-ms-ink">
      {/* Case A: Google Maps Platform Demo Key Quota Banner */}
      {mapsQuotaExceeded && (
        <div className="no-print sticky top-0 z-50 w-full bg-ms-warning-subtle border-b border-ms-warning/30 px-6 py-2 text-xs text-ms-ink flex items-center justify-between gap-4">
          <span>
            Google Maps demo key quota reached. To continue using satellite map views, set up your
            own Google Cloud API key:{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline text-ms-warning"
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
            className="no-print fixed inset-0 z-40 bg-black/30 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Neutral, Collapsible Enterprise Sidebar (240px Expanded / 60px Collapsed) */}
        <aside
          aria-label="Workspace navigation"
          className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen shrink-0 bg-ms-surface text-ms-ink flex flex-col border-r border-ms-border transition-[transform,width] duration-150 lg:translate-x-0 ${
            sidebarCollapsed ? 'lg:w-[60px] w-[240px]' : 'w-[240px]'
          } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          {/* Brand Header */}
          <div
            className={`h-14 flex items-center border-b border-ms-border shrink-0 ${
              sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
            }`}
          >
            <a
              href="#dashboard"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('dashboard');
              }}
              title="Markstone Operations Overview"
              className="inline-flex items-center min-w-0"
            >
              <MarkstoneLogo collapsed={sidebarCollapsed} />
            </a>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="hidden lg:inline-flex p-1.5 rounded-[6px] text-ms-secondary hover:bg-ms-surface-secondary hover:text-ms-ink"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden p-1.5 rounded-[6px] text-ms-secondary hover:bg-ms-surface-secondary hover:text-ms-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {sidebarCollapsed && (
            <div className="hidden lg:flex justify-center py-2 border-b border-ms-border">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="p-1.5 rounded-[6px] text-ms-secondary hover:bg-ms-surface-secondary hover:text-ms-ink"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Workspace, Role & Surface Switcher (Expanded Mode) */}
          {!sidebarCollapsed && (
            <div className="px-3 py-3 border-b border-ms-border space-y-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Workspace</span>
                <select
                  aria-label="Active workspace"
                  value={activeWorkspace.id}
                  onChange={(e) => {
                    setActiveWorkspaceId(e.target.value);
                    setSurface('workspace');
                  }}
                  className="w-full h-8 px-2 text-xs rounded-[6px] bg-ms-surface border border-ms-border text-ms-ink hover:border-ms-border-strong"
                >
                  {platformState.workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name} ({ws.tier})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Role</span>
                <select
                  aria-label="Active RBAC role"
                  value={currentRole}
                  onChange={(e) => setCurrentRole(e.target.value as WorkspaceRole)}
                  className="w-full h-8 px-2 text-xs rounded-[6px] bg-ms-surface border border-ms-border text-ms-ink hover:border-ms-border-strong"
                >
                  {(Object.keys(ROLE_LABELS) as WorkspaceRole[]).map((roleKey) => (
                    <option key={roleKey} value={roleKey}>
                      {ROLE_LABELS[roleKey].label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Surface Switcher — Operator Console strictly hidden for non-operators */}
              <div className="flex flex-wrap items-center gap-1 p-0.5 bg-ms-surface-secondary rounded-[6px] border border-ms-border">
                <button
                  type="button"
                  onClick={() => setSurface('workspace')}
                  className={`flex-1 h-7 px-2 text-[11px] font-medium rounded-[4px] transition-colors ${
                    surface === 'workspace'
                      ? 'bg-ms-surface text-ms-ink border border-ms-border'
                      : 'text-ms-secondary hover:text-ms-ink'
                  }`}
                >
                  Workspace
                </button>
                <button
                  type="button"
                  onClick={() => setSurface('client-portal')}
                  className={`flex-1 h-7 inline-flex items-center justify-center gap-1 px-2 text-[11px] font-medium rounded-[4px] transition-colors ${
                    surface === 'client-portal'
                      ? 'bg-ms-surface text-ms-ink border border-ms-border'
                      : 'text-ms-secondary hover:text-ms-ink'
                  }`}
                >
                  <Users className="w-3 h-3" />
                  Portal
                </button>
                {isPlatformOperator(currentRole) && (
                  <button
                    type="button"
                    onClick={() => setSurface('platform-operator')}
                    className={`w-full h-7 inline-flex items-center justify-center gap-1 px-2 text-[11px] font-medium rounded-[4px] transition-colors ${
                      surface === 'platform-operator'
                        ? 'bg-ms-brand text-white'
                        : 'text-ms-brand hover:bg-ms-brand-subtle'
                    }`}
                  >
                    <Shield className="w-3 h-3" />
                    Platform Console
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Grouped Surveying Navigation */}
          <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
            {SIDEBAR_GROUPS.map((grp) => (
              <div key={grp.group} className="space-y-0.5">
                {!sidebarCollapsed && (
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-ms-muted">
                    {grp.group}
                  </div>
                )}
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = surface === 'workspace' && route === item.id;
                  const mod = platformState.modules.find((m) => m.key === item.moduleKey);
                  const entitlement = mod
                    ? isModuleEntitled(mod, activeWorkspace.tier)
                    : { entitled: true };
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.label}
                      onClick={() => navigateTo(item.id)}
                      className={`w-full h-8 flex items-center rounded-[6px] text-[13px] transition-colors whitespace-nowrap ${
                        sidebarCollapsed ? 'justify-center px-0' : 'justify-between gap-2 px-2.5'
                      } ${
                        active
                          ? 'bg-ms-brand-subtle text-ms-brand font-medium'
                          : entitlement.entitled
                            ? 'text-ms-secondary hover:bg-ms-surface-secondary hover:text-ms-ink font-normal'
                            : 'text-ms-muted hover:bg-ms-surface-secondary font-normal'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-[17px] h-[17px] shrink-0 ${
                            active ? 'text-ms-brand' : 'text-ms-secondary'
                          }`}
                        />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && !entitlement.entitled && (
                        <Lock className="w-3 h-3 shrink-0 text-ms-muted" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Compact Measurement Units Footer (Expanded Mode) */}
          {!sidebarCollapsed && (
            <div className="p-3 border-t border-ms-border space-y-2 bg-ms-surface">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] text-ms-muted">Area</span>
                  <select
                    aria-label="Global area display unit"
                    value={areaUnit}
                    onChange={(e) => {
                      const next = e.target.value as AreaUnit;
                      setAreaUnit(next);
                      handleUpdatePreferences({ ...preferences, areaUnit: next });
                    }}
                    className="w-full h-7 px-1.5 text-xs rounded-[4px] bg-ms-surface border border-ms-border text-ms-ink"
                  >
                    <option value="ha">ha</option>
                    <option value="acres">ac</option>
                    <option value="m2">m²</option>
                    <option value="decimals">dec</option>
                    <option value="ft2">ft²</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-ms-muted">Length</span>
                  <select
                    aria-label="Global length display unit"
                    value={lengthUnit}
                    onChange={(e) => {
                      const next = e.target.value as LengthUnit;
                      setLengthUnit(next);
                      handleUpdatePreferences({ ...preferences, lengthUnit: next });
                    }}
                    className="w-full h-7 px-1.5 text-xs rounded-[4px] bg-ms-surface border border-ms-border text-ms-ink"
                  >
                    <option value="m">m</option>
                    <option value="ft">ft</option>
                    <option value="yd">yd</option>
                    <option value="km">km</option>
                  </select>
                </label>
              </div>
              <div className="text-[11px] text-ms-muted flex items-center justify-between pt-0.5">
                <span>WGS84 · EPSG:4326</span>
                <button
                  type="button"
                  onClick={() => navigateTo('ops-billing')}
                  className="text-ms-secondary hover:text-ms-ink capitalize font-medium"
                >
                  {activeWorkspace.tier}
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Compact 56px Top Navigation Bar */}
          <header className="no-print sticky top-0 z-30 h-14 bg-ms-surface border-b border-ms-border px-4 lg:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-1.5 rounded-[6px] border border-ms-border text-ms-secondary hover:bg-ms-surface-secondary"
              >
                <Menu className="w-4 h-4" />
              </button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px] text-ms-secondary min-w-0">
                <span className="hidden md:inline">
                  {surface === 'client-portal'
                    ? 'Client Portal'
                    : surface === 'platform-operator'
                      ? 'Platform Administration'
                      : activeCrumb.section}
                </span>
                <span className="hidden md:inline text-ms-muted" aria-hidden="true">/</span>
                <span className="font-medium text-ms-ink truncate">
                  {surface === 'client-portal'
                    ? 'Shared Survey Deliverables'
                    : surface === 'platform-operator'
                      ? 'Tenants & Module Registry'
                      : activeCrumb.label}
                </span>
              </nav>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Wired Contextual Quick-Jump Search */}
              <div className="relative hidden md:block">
                <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Search parcels or modules"
                  value={quickSearch}
                  onFocus={() => setQuickSearchOpen(true)}
                  onBlur={() => setTimeout(() => setQuickSearchOpen(false), 160)}
                  onChange={(e) => {
                    setQuickSearch(e.target.value);
                    setQuickSearchOpen(true);
                  }}
                  placeholder="Jump to parcel or module…"
                  className="h-8 w-52 lg:w-60 pl-8 pr-3 text-xs bg-ms-surface-secondary border border-ms-border rounded-[6px] text-ms-ink placeholder:text-ms-muted focus:bg-ms-surface"
                />
                {quickSearchOpen &&
                  quickSearch.trim().length > 0 &&
                  (quickResults.matchedParcels.length > 0 || quickResults.modules.length > 0) && (
                    <div className="absolute right-0 mt-1 w-72 bg-ms-surface border border-ms-border rounded-[6px] py-1.5 z-50 text-xs">
                      {quickResults.matchedParcels.length > 0 && (
                        <div className="px-2.5 py-1">
                          <div className="text-[11px] font-medium text-ms-muted pb-1">Parcels</div>
                          {quickResults.matchedParcels.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onMouseDown={() => {
                                handleSelectParcel(p.id);
                                navigateTo('plots');
                                setQuickSearch('');
                              }}
                              className="w-full text-left px-2 py-1.5 rounded-[4px] hover:bg-ms-surface-secondary flex items-center justify-between gap-2"
                            >
                              <span className="font-medium text-ms-ink truncate">{p.revision.alias}</span>
                              <span className="font-mono text-ms-secondary shrink-0">
                                {formatArea(p.revision.metrics.netM2, areaUnit)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      {quickResults.modules.length > 0 && (
                        <div className="px-2.5 py-1 border-t border-ms-border first:border-t-0">
                          <div className="text-[11px] font-medium text-ms-muted pb-1">Modules</div>
                          {quickResults.modules.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onMouseDown={() => {
                                navigateTo(m.id);
                                setQuickSearch('');
                              }}
                              className="w-full text-left px-2 py-1.5 rounded-[4px] hover:bg-ms-surface-secondary text-ms-ink"
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
              </div>

              <div className="hidden xl:flex items-center pr-1 border-r border-ms-border">
                <StatusIndicator status="active" label="Local synced" />
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.geojson,.kml,.csv,.zip"
                onChange={handleFileUpload}
                className="hidden"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5 text-ms-secondary" />
                Import
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditingParcel(null);
                  navigateTo('field');
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                New Survey
              </Button>
            </div>
          </header>

          {/* Dismissible Local Import / Save Notification */}
          {importNotice && (
            <div className="no-print px-4 lg:px-6 pt-3">
              <NoticeBanner
                tone={importNotice.kind === 'ok' ? 'success' : 'error'}
                onDismiss={() => setImportNotice(null)}
              >
                {importNotice.text}
              </NoticeBanner>
            </div>
          )}

          {/* Main Content Viewport */}
          <main className="flex-1 p-4 lg:p-5 max-w-[1600px] w-full mx-auto flex flex-col">
            {/* EXPLICIT SURFACE A: CLIENT PORTAL */}
            {surface === 'client-portal' && (
              <ClientPortalSurface
                clients={platformState.clients}
                selectedClientId={portalClientId}
                onSelectClientId={setPortalClientId}
                shareGrants={platformState.shareGrants}
                parcels={parcels}
                areaUnit={areaUnit}
                onReturnToWorkspace={() => setSurface('workspace')}
              />
            )}

            {/* EXPLICIT SURFACE B: PLATFORM OPERATOR CONSOLE */}
            {surface === 'platform-operator' && (
              <PlatformOperatorSurface
                currentRole={currentRole}
                workspaces={platformState.workspaces}
                modules={platformState.modules}
                auditEvents={platformState.auditEvents}
                onToggleModule={(moduleKey) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    modules: prev.modules.map((m) =>
                      m.key === moduleKey ? { ...m, enabled: !m.enabled } : m
                    ),
                  }));
                  appendAudit(
                    'module.toggle',
                    'module',
                    moduleKey,
                    `Toggled module "${moduleKey}" status in Platform Module Registry`
                  );
                }}
                onUpdateModuleTier={(moduleKey, tier: SaasTierId) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    modules: prev.modules.map((m) =>
                      m.key === moduleKey ? { ...m, minTier: tier } : m
                    ),
                  }));
                  appendAudit(
                    'module.tier_update',
                    'module',
                    moduleKey,
                    `Updated minimum plan tier for "${moduleKey}" to ${tier}`
                  );
                }}
                onUpdateWorkspaceTier={(wsId, tier: SaasTierId) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    workspaces: prev.workspaces.map((w) =>
                      w.id === wsId ? { ...w, tier } : w
                    ),
                  }));
                  appendAudit(
                    'workspace.tier_update',
                    'workspace',
                    wsId,
                    `Updated workspace ${wsId} entitlement tier to ${tier}`
                  );
                }}
                onReturnToWorkspace={() => setSurface('workspace')}
              />
            )}

            {/* ENTITLEMENT / MODULE REGISTRY GATE FOR SUBSCRIBER WORKSPACE */}
            {surface === 'workspace' && !activeModuleEntitlement.entitled && (
              <div className="bg-ms-surface border border-ms-border rounded-[8px] p-8 text-center space-y-3 max-w-lg mx-auto my-8">
                <Lock className="w-6 h-6 text-ms-brand mx-auto" />
                <h2 className="text-base font-semibold text-ms-ink">
                  Module Not Entitled on Current Workspace Plan
                </h2>
                <p className="text-[13px] text-ms-secondary">
                  <strong className="text-ms-ink">{activeModuleMeta?.name}</strong> is currently
                  unavailable for <strong className="text-ms-ink">{activeWorkspace.name}</strong> (
                  {activeWorkspace.tier} tier): {activeModuleEntitlement.reason}.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <Button variant="primary" onClick={() => navigateTo('ops-billing')}>
                    Review Plans &amp; Entitlements
                  </Button>
                  <Button variant="outline" onClick={() => navigateTo('dashboard')}>
                    Back to Dashboard
                  </Button>
                </div>
              </div>
            )}

            {/* ROUTE 0: EXECUTIVE SURVEYING SAAS DASHBOARD */}
            {surface === 'workspace' && activeModuleEntitlement.entitled && route === 'dashboard' && (
              <SurveyDashboardWorkspace
                parcels={parcels}
                qualityReviews={platformState.qualityReviews}
                workspaceName={activeWorkspace.name}
                workspaceTier={activeWorkspace.tier}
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

            {/* ROUTE 1: MAP-FIRST PLOTS PORTFOLIO, SATELLITE GIS & SPATIAL INSPECTOR */}
            {surface === 'workspace' && activeModuleEntitlement.entitled && route === 'plots' && (
              <div className="flex flex-col flex-1 gap-3">
                {/* Compact Mobile/Tablet Pane Switcher (zero map-only actions — WEB-03) */}
                <div className="flex lg:hidden items-center gap-1 p-1 bg-ms-surface border border-ms-border rounded-[6px]">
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
                      className={`flex-1 py-2 text-xs font-medium rounded-[4px] whitespace-nowrap ${
                        mobilePlotsPane === tab.id
                          ? 'bg-ms-brand text-white'
                          : 'text-ms-secondary hover:bg-ms-surface-secondary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div
                  className={`grid grid-cols-1 gap-3 flex-1 min-h-[calc(100vh-148px)] ${
                    showPortfolioDrawer && showInspectorDrawer
                      ? 'lg:grid-cols-[272px_minmax(0,1fr)_356px]'
                      : showPortfolioDrawer
                        ? 'lg:grid-cols-[272px_minmax(0,1fr)]'
                        : showInspectorDrawer
                          ? 'lg:grid-cols-[minmax(0,1fr)_356px]'
                          : 'lg:grid-cols-1'
                  }`}
                >
                  {/* Column 1: Collapsible Searchable Local Portfolio */}
                  <section
                    aria-label="Parcel portfolio"
                    className={`${
                      mobilePlotsPane === 'list'
                        ? 'flex'
                        : showPortfolioDrawer
                          ? 'hidden lg:flex'
                          : 'hidden'
                    } flex-col bg-ms-surface border border-ms-border rounded-[6px] overflow-hidden`}
                  >
                    <div className="p-3.5 border-b border-ms-border space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h1 className="text-sm font-semibold text-ms-ink">Local Portfolio</h1>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            setEditingParcel(null);
                            navigateTo('field');
                          }}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          New Plot
                        </Button>
                      </div>

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search alias, ref, or location…"
                          className="w-full h-8 pl-8 pr-3 text-xs border border-ms-border rounded-[6px] bg-ms-surface text-ms-ink placeholder:text-ms-muted"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <select
                          aria-label="Filter by capture method"
                          value={methodFilter}
                          onChange={(e) => setMethodFilter(e.target.value as 'all' | ParcelMethod)}
                          className="h-7 border border-ms-border rounded-[6px] px-2 bg-ms-surface text-xs text-ms-ink"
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
                          className="text-ms-secondary hover:text-ms-ink underline"
                        >
                          {showArchived ? 'Show active' : 'Show archived'}
                        </button>
                      </div>

                      <div className="pt-2 border-t border-ms-border flex items-center justify-between text-xs text-ms-secondary">
                        <span>
                          {filteredParcels.length} parcel{filteredParcels.length === 1 ? '' : 's'}
                        </span>
                        <span
                          className="font-mono tabular-nums font-medium text-ms-ink"
                          title="Sum of recorded net areas (may double-count overlapping parcels)"
                        >
                          Sum: {formatArea(sumRecordedAreasM2, areaUnit)}
                        </span>
                      </div>
                    </div>

                    {/* Portfolio List */}
                    <div className="flex-1 overflow-y-auto divide-y divide-ms-border">
                      {filteredParcels.length === 0 ? (
                        <div className="p-6 text-center text-xs text-ms-muted space-y-2">
                          <FolderOpen className="w-5 h-5 mx-auto text-ms-muted" />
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
                                isSel ? 'bg-ms-brand-subtle' : 'hover:bg-ms-surface-hover'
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
                                  <span className="text-[13px] font-semibold text-ms-ink truncate">
                                    {p.revision.alias}
                                  </span>
                                  <span className="text-xs font-mono font-semibold tabular-nums text-ms-brand shrink-0">
                                    {formatArea(p.revision.metrics.netM2, areaUnit)}
                                  </span>
                                </div>
                                <div className="text-xs text-ms-muted truncate">
                                  {p.revision.methods.join(', ')} · {partsCount} part
                                  {partsCount === 1 ? '' : 's'}
                                  {p.revision.metrics.excludedM2 > 0 ? ' · excl. hole' : ''} · Rev{' '}
                                  {p.history.length}
                                </div>
                              </button>

                              {/* Contextual actions */}
                              <div className="mt-2 pt-1.5 border-t border-ms-border/70 flex items-center justify-between text-xs text-ms-muted">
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
                                    aria-label={`Edit ${p.revision.alias} in Field`}
                                    className="p-1 hover:text-ms-brand rounded-[4px]"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateParcel(p)}
                                    title="Duplicate as new parcel"
                                    aria-label={`Duplicate ${p.revision.alias}`}
                                    className="p-1 hover:text-ms-brand rounded-[4px]"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleArchive(p.id)}
                                    title={showArchived ? 'Restore parcel' : 'Archive parcel'}
                                    aria-label={
                                      showArchived
                                        ? `Restore ${p.revision.alias}`
                                        : `Archive ${p.revision.alias}`
                                    }
                                    className="p-1 hover:text-ms-warning rounded-[4px]"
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

                  {/* Column 2: Map-First Satellite GIS / Offline Vector Plan */}
                  <section
                    aria-label="Spatial boundary viewport"
                    className={`${
                      mobilePlotsPane === 'map' ? 'flex' : 'hidden lg:flex'
                    } flex-col min-w-0 gap-2`}
                  >
                    <div className="bg-ms-surface border border-ms-border rounded-[6px] px-3 py-2 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowPortfolioDrawer((v) => !v)}
                          title={showPortfolioDrawer ? 'Hide portfolio drawer' : 'Show portfolio drawer'}
                          aria-label={showPortfolioDrawer ? 'Hide portfolio drawer' : 'Show portfolio drawer'}
                          className={`hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-[4px] border transition-colors ${
                            showPortfolioDrawer
                              ? 'bg-ms-brand-subtle border-ms-brand-border text-ms-brand'
                              : 'bg-ms-surface border-ms-border text-ms-secondary hover:bg-ms-surface-secondary'
                          }`}
                        >
                          <PanelLeft className="w-3.5 h-3.5" />
                        </button>

                        <div className="flex items-center gap-0.5 p-0.5 bg-ms-surface-secondary border border-ms-border rounded-[6px]">
                          <button
                            type="button"
                            onClick={() => setPlotsMapView('satellite')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[4px] whitespace-nowrap transition-colors ${
                              plotsMapView === 'satellite'
                                ? 'bg-ms-surface text-ms-ink border border-ms-border'
                                : 'text-ms-secondary hover:text-ms-ink'
                            }`}
                          >
                            <Layers className="w-3.5 h-3.5 text-ms-brand" />
                            Satellite GIS
                          </button>
                          <button
                            type="button"
                            onClick={() => setPlotsMapView('vector')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[4px] whitespace-nowrap transition-colors ${
                              plotsMapView === 'vector'
                                ? 'bg-ms-surface text-ms-ink border border-ms-border'
                                : 'text-ms-secondary hover:text-ms-ink'
                            }`}
                          >
                            <Compass className="w-3.5 h-3.5 text-ms-brand" />
                            Vector Plan
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs text-ms-muted hidden xl:block truncate">
                          {plotsMapView === 'satellite'
                            ? 'WGS84 · Geodesic Ruler · RTK NMEA · Setbacks'
                            : 'Offline CAD Projection · Edge Bearings · Revision Diff'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowInspectorDrawer((v) => !v)}
                          title={showInspectorDrawer ? 'Hide parcel inspector' : 'Show parcel inspector'}
                          aria-label={showInspectorDrawer ? 'Hide parcel inspector' : 'Show parcel inspector'}
                          className={`hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-[4px] border transition-colors ${
                            showInspectorDrawer
                              ? 'bg-ms-brand-subtle border-ms-brand-border text-ms-brand'
                              : 'bg-ms-surface border-ms-border text-ms-secondary hover:bg-ms-surface-secondary'
                          }`}
                        >
                          <PanelRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col min-h-[600px]">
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

                  {/* Column 3: Collapsible Parcel Inspector */}
                  <section
                    aria-label="Selected parcel details"
                    className={`${
                      mobilePlotsPane === 'inspector'
                        ? 'flex'
                        : showInspectorDrawer
                          ? 'hidden lg:flex'
                          : 'hidden'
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
            {surface === 'workspace' && activeModuleEntitlement.entitled && route === 'field' && (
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
            {surface === 'workspace' && activeModuleEntitlement.entitled && route === 'subdivision' && (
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

            {/* ROUTE 4: LAND PROPERTIES & TENURE REGISTER */}
            {surface === 'workspace' && activeModuleEntitlement.entitled && route === 'properties' && (
              <PropertiesWorkspace
                workspaceId={activeWorkspace.id}
                properties={platformState.properties}
                parcels={parcels.filter((p) => !p.metadata?.archived)}
                areaUnit={areaUnit}
                canManage={hasPermission(currentRole, 'properties.manage')}
                onAddProperty={(prop) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    properties: [prop, ...prev.properties],
                  }));
                  appendAudit(
                    'property.create',
                    'property',
                    prop.id,
                    `Registered land property "${prop.title}" (${prop.district}, ${prop.tenureType})`
                  );
                }}
                onUpdateProperty={(prop) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    properties: prev.properties.map((p) => (p.id === prop.id ? prop : p)),
                  }));
                  appendAudit(
                    'property.update',
                    'property',
                    prop.id,
                    `Updated linked parcels (${prop.linkedParcelIds.length}) for "${prop.title}"`
                  );
                }}
                onDeleteProperty={(id) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    properties: prev.properties.filter((p) => p.id !== id),
                  }));
                  appendAudit('property.delete', 'property', id, `Deleted property record ${id}`);
                }}
                onOpenParcel={(parcelId) => {
                  handleSelectParcel(parcelId);
                  navigateTo('plots');
                }}
              />
            )}

            {/* ROUTE 5: PROJECTS, CLIENT DIRECTORY & EXPLICIT REVISION SHARING */}
            {surface === 'workspace' && activeModuleEntitlement.entitled && route === 'projects' && (
              <ProjectsClientsWorkspace
                workspaceId={activeWorkspace.id}
                projects={platformState.projects}
                clients={platformState.clients}
                properties={platformState.properties}
                parcels={parcels.filter((p) => !p.metadata?.archived)}
                shareGrants={platformState.shareGrants}
                actorName={ROLE_LABELS[currentRole].label}
                canManageProjects={hasPermission(currentRole, 'projects.manage')}
                canManageSharing={hasPermission(currentRole, 'sharing.manage')}
                onAddProject={(project) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    projects: [project, ...prev.projects],
                  }));
                  appendAudit(
                    'project.create',
                    'project',
                    project.id,
                    `Created survey project ${project.code}: "${project.title}"`
                  );
                }}
                onUpdateProject={(project) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    projects: prev.projects.map((p) => (p.id === project.id ? project : p)),
                  }));
                }}
                onAddClient={(client) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    clients: [client, ...prev.clients],
                  }));
                  appendAudit(
                    'client.create',
                    'client',
                    client.id,
                    `Added client organisation "${client.name}"`
                  );
                }}
                onGrantShare={(grant) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    shareGrants: [grant, ...prev.shareGrants],
                  }));
                  appendAudit(
                    'share.grant',
                    'share_grant',
                    grant.id,
                    `Granted ${grant.scope} access for "${grant.parcelAlias}" to ${grant.clientName}`
                  );
                }}
                onRevokeShare={(grantId) => {
                  const target = platformState.shareGrants.find((g) => g.id === grantId);
                  setPlatformState((prev) => ({
                    ...prev,
                    shareGrants: prev.shareGrants.map((g) =>
                      g.id === grantId
                        ? { ...g, status: 'revoked', revokedAtUtc: new Date().toISOString() }
                        : g
                    ),
                  }));
                  appendAudit(
                    'share.revoke',
                    'share_grant',
                    grantId,
                    `Revoked Client Portal share for "${target?.parcelAlias ?? grantId}" (${target?.clientName ?? 'client'})`
                  );
                }}
                onOpenClientPortal={(clientId) => {
                  setPortalClientId(clientId);
                  setSurface('client-portal');
                }}
              />
            )}

            {/* ROUTES 6–7: QUALITY APPROVALS & SYNC/AUDIT LEDGER */}
            {surface === 'workspace' &&
              activeModuleEntitlement.entitled &&
              (route === 'quality' || route === 'sync-audit') && (
                <QualitySyncWorkspace
                  initialTab={route === 'sync-audit' ? 'sync-audit' : 'quality'}
                  parcels={parcels.filter((p) => !p.metadata?.archived)}
                  areaUnit={areaUnit}
                  reviews={platformState.qualityReviews}
                  auditEvents={platformState.auditEvents}
                  currentRole={currentRole}
                  actorName={ROLE_LABELS[currentRole].label}
                  canApprove={hasPermission(currentRole, 'survey.approve')}
                  canReadAudit={hasPermission(currentRole, 'audit.read')}
                  onRecordReview={(review) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      qualityReviews: [
                        review,
                        ...prev.qualityReviews.filter((r) => r.revisionId !== review.revisionId),
                      ],
                    }));
                    appendAudit(
                      `survey.${review.status}`,
                      'parcel_revision',
                      review.revisionId,
                      `QA decision "${review.status}" on "${review.parcelAlias}"${
                        review.overrideReason ? ` (Override: ${review.overrideReason})` : ''
                      }`
                    );
                  }}
                  onOpenBackupSettings={() => {
                    setReviewInitialTab('settings');
                    navigateTo('review');
                  }}
                />
              )}

            {/* ROUTES 8–10: SAAS PRACTICE OPERATIONS (JOB CARDS, INVOICING, BILLING) */}
            {surface === 'workspace' &&
              activeModuleEntitlement.entitled &&
              (route === 'ops-jobs' || route === 'ops-invoicing' || route === 'ops-billing') && (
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

            {/* ROUTES 11–13: MARKSTONE REST API, BOUNDARY WEBHOOKS & ESRI SHAPEFILES */}
            {surface === 'workspace' &&
              activeModuleEntitlement.entitled &&
              (route === 'gis-api' || route === 'gis-webhooks' || route === 'gis-shapefiles') && (
                <ApiGisHubWorkspace
                  parcels={parcels.filter((p) => !p.metadata?.archived)}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  areaUnit={areaUnit}
                  canManageApiKeys={hasPermission(currentRole, 'api_keys.manage')}
                  initialTab={
                    route === 'gis-shapefiles'
                      ? 'shapefiles'
                      : route === 'gis-webhooks'
                        ? 'webhooks'
                        : 'api'
                  }
                  onImportRevisions={handleImportRevisionsBatch}
                  onApiActivity={() => setApiCallCount((c) => c + 1)}
                  onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                  onAuditRecord={appendAudit}
                  onOpenReviewWorkspace={(tab = 'print') => {
                    setReviewInitialTab(tab);
                    setRoute('review');
                  }}
                />
              )}

            {/* ROUTE 14: PRINT PLANS, CONTRACT VALIDATION SUITE, SPECS & BACKUP */}
            {surface === 'workspace' &&
              activeModuleEntitlement.entitled &&
              route === 'review' &&
              selectedParcel &&
              selectedAnalysis && (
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
