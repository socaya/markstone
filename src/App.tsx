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
  Edit3,
  FileArchive,
  FolderOpen,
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
  RotateCcw,
  Route,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ApiGisHubWorkspace } from './components/ApiGisHubWorkspace';
import { FieldCaptureWorkspace } from './components/FieldCaptureWorkspace';
import { ImportPreviewModal } from './components/ImportPreviewModal';
import {
  QuickCommandModal,
  UnsavedChangesModal,
  WorkspaceContextModal,
} from './components/NavigationOverlays';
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
  EmptyState,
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
  ALL_NAV_ROUTES,
  buildNavigationHash,
  checkRouteRoleAccess,
  parseNavigationHash,
  ROUTE_BREADCRUMBS,
  type AppSurface,
  type NavRoute,
} from './engine/navigationRouter';
import {
  hasPermission,
  isModuleEntitled,
  isPlatformOperator,
  loadPlatformState,
  ROLE_LABELS,
  savePlatformState,
  type PlatformPersistedState,
} from './engine/platformStore';
import { loadSaasJobs } from './engine/saasStore';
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

interface NavGroup {
  group: string;
  items: {
    id: NavRoute;
    matchRoutes?: NavRoute[];
    moduleKey: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

const SIDEBAR_GROUPS: NavGroup[] = [
  {
    group: 'Overview',
    items: [
      { id: 'dashboard', moduleKey: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ],
  },
  {
    group: 'Surveying & GIS',
    items: [
      { id: 'plots', moduleKey: 'plots-gis', label: 'Plots & Satellite GIS', icon: MapPin },
      { id: 'field', moduleKey: 'field-capture', label: 'Field Capture & GNSS', icon: Compass },
      { id: 'subdivision', moduleKey: 'subdivision-roads', label: 'Subdivision & Roads', icon: Route },
      {
        id: 'quality',
        matchRoutes: ['quality', 'sync-audit'],
        moduleKey: 'quality-approvals',
        label: 'Quality & Audit',
        icon: ClipboardCheck,
      },
    ],
  },
  {
    group: 'Land & Practice',
    items: [
      { id: 'properties', moduleKey: 'properties-tenure', label: 'Properties & Titles', icon: Building },
      { id: 'projects', moduleKey: 'projects-clients', label: 'Projects & Clients', icon: Briefcase },
      {
        id: 'ops-jobs',
        matchRoutes: ['ops-jobs', 'ops-invoicing', 'ops-billing'],
        moduleKey: 'job-cards',
        label: 'Jobs, Invoicing & Plans',
        icon: ClipboardList,
      },
    ],
  },
  {
    group: 'Integrations & Output',
    items: [
      { id: 'gis-shapefiles', moduleKey: 'shapefile-studio', label: 'ESRI Shapefile Studio', icon: FileArchive },
      {
        id: 'gis-api',
        matchRoutes: ['gis-api', 'gis-webhooks'],
        moduleKey: 'rest-api-webhooks',
        label: 'API Keys & Webhooks',
        icon: Code2,
      },
      { id: 'review', moduleKey: 'print-reports', label: 'Reports & Print Plans', icon: Printer },
    ],
  },
];

export function App() {
  const initialLoad = useMemo(() => loadParcelsSafely(SYNTHETIC_PARCELS), []);
  const initialHashNav = useMemo(
    () => parseNavigationHash(typeof window !== 'undefined' ? window.location.hash : ''),
    []
  );
  const [surface, setSurface] = useState<AppSurface>(initialHashNav.surface);
  const [route, setRoute] = useState<NavRoute>(initialHashNav.route);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>(
    () => initialHashNav.propertyId ?? loadPlatformState().properties[0]?.id ?? ''
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('markstone_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [commandOpen, setCommandOpen] = useState(false);
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingNavAction, setPendingNavAction] = useState<{
    label: string;
    run: () => void;
  } | null>(null);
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
    () =>
      (initialHashNav.parcelId &&
      initialLoad.parcels.some((p) => p.id === initialHashNav.parcelId)
        ? initialHashNav.parcelId
        : initialLoad.parcels[0]?.id) ?? ''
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

  // Sync navigation state to URL hash for refresh & Back/Forward browser history
  useEffect(() => {
    const nextHash = buildNavigationHash({
      surface,
      route,
      parcelId: selectedParcelId || undefined,
      propertyId: selectedPropertyId || undefined,
    });
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, [surface, route, selectedParcelId, selectedPropertyId]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseNavigationHash(window.location.hash);
      setSurface(
        parsed.surface === 'platform-operator' && !isPlatformOperator(currentRole)
          ? 'workspace'
          : parsed.surface
      );
      setRoute(parsed.route);
      if (parsed.parcelId) setSelectedParcelId(parsed.parcelId);
      if (parsed.propertyId) setSelectedPropertyId(parsed.propertyId);
      setSidebarOpen(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [currentRole]);

  // Global keyboard shortcuts: Ctrl/Cmd+K for search, Escape to close drawers/modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (surface === 'workspace') {
          e.preventDefault();
          setCommandOpen((v) => !v);
        }
      } else if (e.key === 'Escape') {
        if (pendingNavAction) {
          setPendingNavAction(null);
        } else if (commandOpen) {
          setCommandOpen(false);
        } else if (workspaceModalOpen) {
          setWorkspaceModalOpen(false);
        } else if (sidebarOpen) {
          setSidebarOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [surface, pendingNavAction, commandOpen, workspaceModalOpen, sidebarOpen]);

  const unsavedContextLabel =
    route === 'field'
      ? 'Field Capture & GNSS'
      : route === 'properties'
        ? 'Properties & Titles'
        : ROUTE_BREADCRUMBS[route]?.label ?? 'Current View';

  const guardNavigation = (run: () => void, bypass = false) => {
    if (!bypass && hasUnsavedChanges) {
      setPendingNavAction({ label: unsavedContextLabel, run });
      return;
    }
    setHasUnsavedChanges(false);
    run();
  };

  const navigateTo = (nextRoute: NavRoute, options?: { bypassDirty?: boolean; keepEditingParcel?: boolean }) => {
    if (surface === 'workspace' && route === nextRoute) {
      setSidebarOpen(false);
      return;
    }
    guardNavigation(() => {
      setSurface('workspace');
      if (nextRoute === 'field' && !options?.keepEditingParcel) {
        setEditingParcel(null);
      }
      setRoute(nextRoute);
      setSidebarOpen(false);
    }, options?.bypassDirty);
  };

  const switchSurface = (nextSurface: AppSurface) => {
    if (nextSurface === surface) {
      setSidebarOpen(false);
      return;
    }
    guardNavigation(() => {
      setSurface(nextSurface);
      setSidebarOpen(false);
    });
  };

  const activeModuleMeta = useMemo(() => {
    const modKey = ROUTE_BREADCRUMBS[route]?.moduleKey;
    return platformState.modules.find((m) => m.key === modKey) ?? null;
  }, [route, platformState.modules]);

  const activeModuleEntitlement = useMemo(() => {
    if (!activeModuleMeta || !activeWorkspace) return { entitled: true };
    return isModuleEntitled(activeModuleMeta, activeWorkspace.tier);
  }, [activeModuleMeta, activeWorkspace]);

  const activeRouteRoleAccess = useMemo(
    () => checkRouteRoleAccess(currentRole, route),
    [currentRole, route]
  );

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

  const activeProperty = useMemo(
    () =>
      platformState.properties.find((p) => p.id === selectedPropertyId) ??
      platformState.properties[0] ??
      null,
    [platformState.properties, selectedPropertyId]
  );

  const activeBreadcrumbEntity = useMemo(() => {
    if (surface !== 'workspace') return null;
    if (route === 'properties' && activeProperty) return activeProperty.title;
    if ((route === 'plots' || route === 'subdivision' || route === 'review') && selectedParcel) {
      return selectedParcel.revision.alias;
    }
    return null;
  }, [surface, route, activeProperty, selectedParcel]);

  const allCommandModules = useMemo(
    () =>
      ALL_NAV_ROUTES.map((r) => ({
        id: r,
        label: ROUTE_BREADCRUMBS[r].label,
        section: ROUTE_BREADCRUMBS[r].section,
      })),
    []
  );

  const commandJobs = useMemo(() => (commandOpen ? loadSaasJobs() : []), [commandOpen]);

  const canRenderWorkspaceRoute =
    surface === 'workspace' && activeModuleEntitlement.entitled && activeRouteRoleAccess.allowed;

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

        {/* Professional Surveying Instrument Navigation Rail (244px Expanded / 60px Collapsed) */}
        <aside
          aria-label="Workspace navigation"
          className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen shrink-0 bg-ms-rail-bg text-ms-rail-text flex flex-col border-r border-ms-rail-border transition-[transform,width] duration-150 lg:translate-x-0 ${
            sidebarCollapsed ? 'lg:w-[60px] w-[244px]' : 'w-[244px]'
          } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          {/* Brand Header */}
          <div
            className={`h-14 flex items-center border-b border-ms-rail-border shrink-0 ${
              sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
            }`}
          >
            <a
              href="#/workspace/dashboard"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('dashboard');
              }}
              title="Markstone Operations Overview"
              className="inline-flex items-center min-w-0"
            >
              <MarkstoneLogo collapsed={sidebarCollapsed} inverted />
            </a>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="hidden lg:inline-flex p-1.5 rounded-[6px] text-ms-rail-muted hover:bg-ms-rail-hover hover:text-ms-rail-text"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden p-2 rounded-[6px] text-ms-rail-muted hover:bg-ms-rail-hover hover:text-ms-rail-text"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {sidebarCollapsed && (
            <div className="hidden lg:flex flex-col items-center gap-1.5 py-2 border-b border-ms-rail-border">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="p-2 rounded-[6px] text-ms-rail-muted hover:bg-ms-rail-hover hover:text-ms-rail-text"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceModalOpen(true)}
                aria-label="Switch workspace, role, surface, or units"
                title={`Workspace: ${activeWorkspace.name} · Role: ${ROLE_LABELS[currentRole].label}`}
                className="p-2 rounded-[6px] text-ms-rail-muted hover:bg-ms-rail-hover hover:text-ms-rail-text"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Workspace, Role & Surface Switcher (Expanded Mode) */}
          {!sidebarCollapsed && (
            <div className="px-3 py-3 border-b border-ms-rail-border space-y-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-rail-muted">Workspace</span>
                <select
                  aria-label="Active workspace"
                  value={activeWorkspace.id}
                  onChange={(e) => {
                    const nextWs = e.target.value;
                    guardNavigation(() => {
                      setActiveWorkspaceId(nextWs);
                      setSurface('workspace');
                    });
                  }}
                  className="w-full h-9 lg:h-8 px-2 text-xs rounded-[6px] bg-ms-rail-surface border border-ms-rail-border text-ms-rail-text hover:border-ms-brand-border/50"
                >
                  {platformState.workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id} className="bg-ms-rail-bg text-ms-rail-text">
                      {ws.name} ({ws.tier})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-rail-muted">Role</span>
                <select
                  aria-label="Active RBAC role"
                  value={currentRole}
                  onChange={(e) => setCurrentRole(e.target.value as WorkspaceRole)}
                  className="w-full h-9 lg:h-8 px-2 text-xs rounded-[6px] bg-ms-rail-surface border border-ms-rail-border text-ms-rail-text hover:border-ms-brand-border/50"
                >
                  {(Object.keys(ROLE_LABELS) as WorkspaceRole[]).map((roleKey) => (
                    <option key={roleKey} value={roleKey} className="bg-ms-rail-bg text-ms-rail-text">
                      {ROLE_LABELS[roleKey].label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Surface Switcher — Operator Console strictly hidden for non-operators */}
              <div className="flex flex-wrap items-center gap-1 p-0.5 bg-ms-rail-surface rounded-[6px] border border-ms-rail-border">
                <button
                  type="button"
                  onClick={() => switchSurface('workspace')}
                  className={`flex-1 h-9 lg:h-7 px-2 text-[11px] font-medium rounded-[4px] transition-colors ${
                    surface === 'workspace'
                      ? 'bg-ms-rail-active text-white'
                      : 'text-ms-rail-muted hover:text-ms-rail-text'
                  }`}
                >
                  Workspace
                </button>
                <button
                  type="button"
                  onClick={() => switchSurface('client-portal')}
                  className={`flex-1 h-9 lg:h-7 inline-flex items-center justify-center gap-1 px-2 text-[11px] font-medium rounded-[4px] transition-colors ${
                    surface === 'client-portal'
                      ? 'bg-ms-rail-active text-white'
                      : 'text-ms-rail-muted hover:text-ms-rail-text'
                  }`}
                >
                  <Users className="w-3 h-3" />
                  Portal
                </button>
                {isPlatformOperator(currentRole) && (
                  <button
                    type="button"
                    onClick={() => switchSurface('platform-operator')}
                    className={`w-full h-9 lg:h-7 inline-flex items-center justify-center gap-1 px-2 text-[11px] font-medium rounded-[4px] transition-colors ${
                      surface === 'platform-operator'
                        ? 'bg-ms-rail-active text-white'
                        : 'text-ms-rail-text/80 hover:bg-ms-rail-hover hover:text-white'
                    }`}
                  >
                    <Shield className="w-3 h-3" />
                    Platform Console
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Surface-Scoped Navigation Rail */}
          {surface === 'client-portal' ? (
            <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3" aria-label="Client portal navigation">
              {!sidebarCollapsed && (
                <div className="px-2.5 text-[11px] font-medium text-ms-rail-muted">
                  Client Portal Surface
                </div>
              )}
              <button
                type="button"
                title="Shared Survey Deliverables"
                onClick={() => setSidebarOpen(false)}
                className={`w-full h-11 lg:h-9 flex items-center rounded-[6px] text-[13px] bg-ms-rail-active text-white font-medium whitespace-nowrap ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                }`}
              >
                <Users className="w-[17px] h-[17px] shrink-0 text-white" />
                {!sidebarCollapsed && <span className="truncate">Shared Deliverables</span>}
              </button>
              {!sidebarCollapsed && (
                <p className="px-2.5 text-[11px] text-ms-rail-muted leading-relaxed">
                  Isolated read-only client surface. Subscriber practice routes and tools are hidden while viewing client deliverables.
                </p>
              )}
              <button
                type="button"
                title="Return to Subscriber Workspace"
                onClick={() => switchSurface('workspace')}
                className={`w-full h-11 lg:h-9 flex items-center rounded-[6px] text-[13px] text-ms-rail-text/85 hover:bg-ms-rail-hover hover:text-white transition-colors whitespace-nowrap ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                }`}
              >
                <LayoutDashboard className="w-[17px] h-[17px] shrink-0 text-ms-rail-muted" />
                {!sidebarCollapsed && <span className="truncate">Return to Workspace</span>}
              </button>
            </nav>
          ) : surface === 'platform-operator' ? (
            <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3" aria-label="Platform operator navigation">
              {!sidebarCollapsed && (
                <div className="px-2.5 text-[11px] font-medium text-ms-rail-muted">
                  Platform Administration
                </div>
              )}
              <button
                type="button"
                title="Tenants & Module Registry"
                onClick={() => setSidebarOpen(false)}
                className={`w-full h-11 lg:h-9 flex items-center rounded-[6px] text-[13px] bg-ms-rail-active text-white font-medium whitespace-nowrap ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                }`}
              >
                <Shield className="w-[17px] h-[17px] shrink-0 text-white" />
                {!sidebarCollapsed && <span className="truncate">Tenants &amp; Modules</span>}
              </button>
              {!sidebarCollapsed && (
                <p className="px-2.5 text-[11px] text-ms-rail-muted leading-relaxed">
                  Operator console isolated from subscriber parcel tools. Return to workspace to access surveying views.
                </p>
              )}
              <button
                type="button"
                title="Return to Subscriber Workspace"
                onClick={() => switchSurface('workspace')}
                className={`w-full h-11 lg:h-9 flex items-center rounded-[6px] text-[13px] text-ms-rail-text/85 hover:bg-ms-rail-hover hover:text-white transition-colors whitespace-nowrap ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                }`}
              >
                <LayoutDashboard className="w-[17px] h-[17px] shrink-0 text-ms-rail-muted" />
                {!sidebarCollapsed && <span className="truncate">Exit Operator Console</span>}
              </button>
            </nav>
          ) : (
            <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3.5" aria-label="Surveying modules">
              {SIDEBAR_GROUPS.map((grp) => (
                <div key={grp.group} className="space-y-0.5">
                  {!sidebarCollapsed && (
                    <div className="px-2.5 pb-1 text-[11px] font-medium text-ms-rail-muted">
                      {grp.group}
                    </div>
                  )}
                  {grp.items.map((item) => {
                    const Icon = item.icon;
                    const active = item.matchRoutes
                      ? item.matchRoutes.includes(route)
                      : route === item.id;
                    const mod = platformState.modules.find((m) => m.key === item.moduleKey);
                    const entitlement = mod
                      ? isModuleEntitled(mod, activeWorkspace.tier)
                      : { entitled: true };
                    const roleCheck = checkRouteRoleAccess(currentRole, item.id);
                    const locked = !entitlement.entitled || !roleCheck.allowed;
                    const lockHint = !entitlement.entitled
                      ? `${item.label} — Locked on ${activeWorkspace.tier} plan`
                      : !roleCheck.allowed
                        ? `${item.label} — Restricted for ${ROLE_LABELS[currentRole].label} role`
                        : item.label;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={lockHint}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => navigateTo(item.id)}
                        className={`relative w-full h-11 lg:h-8 flex items-center rounded-[6px] text-[13px] transition-colors whitespace-nowrap ${
                          sidebarCollapsed ? 'justify-center px-0' : 'justify-between gap-2 px-2.5'
                        } ${
                          active
                            ? 'bg-ms-rail-active text-white font-medium'
                            : !locked
                              ? 'text-ms-rail-text/85 hover:bg-ms-rail-hover hover:text-white font-normal'
                              : 'text-ms-rail-muted/70 hover:bg-ms-rail-hover font-normal'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-[17px] h-[17px] shrink-0 ${
                              active ? 'text-white' : 'text-ms-rail-muted'
                            }`}
                          />
                          {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                        </span>
                        {!sidebarCollapsed && locked && (
                          <Lock className="w-3 h-3 shrink-0 text-ms-rail-muted" aria-hidden="true" />
                        )}
                        {sidebarCollapsed && locked && (
                          <span
                            className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-ms-rail-muted"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          )}

          {/* Compact Measurement Units Footer (Expanded Mode) */}
          {!sidebarCollapsed && (
            <div className="p-3 border-t border-ms-rail-border space-y-2 bg-ms-rail-surface/50">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] text-ms-rail-muted">Area</span>
                  <select
                    aria-label="Global area display unit"
                    value={areaUnit}
                    onChange={(e) => {
                      const next = e.target.value as AreaUnit;
                      setAreaUnit(next);
                      handleUpdatePreferences({ ...preferences, areaUnit: next });
                    }}
                    className="w-full h-8 lg:h-7 px-1.5 text-xs rounded-[4px] bg-ms-rail-surface border border-ms-rail-border text-ms-rail-text"
                  >
                    <option value="ha">ha</option>
                    <option value="acres">ac</option>
                    <option value="m2">m²</option>
                    <option value="decimals">dec</option>
                    <option value="ft2">ft²</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-ms-rail-muted">Length</span>
                  <select
                    aria-label="Global length display unit"
                    value={lengthUnit}
                    onChange={(e) => {
                      const next = e.target.value as LengthUnit;
                      setLengthUnit(next);
                      handleUpdatePreferences({ ...preferences, lengthUnit: next });
                    }}
                    className="w-full h-8 lg:h-7 px-1.5 text-xs rounded-[4px] bg-ms-rail-surface border border-ms-rail-border text-ms-rail-text"
                  >
                    <option value="m">m</option>
                    <option value="ft">ft</option>
                    <option value="yd">yd</option>
                    <option value="km">km</option>
                  </select>
                </label>
              </div>
              <div className="text-[11px] text-ms-rail-muted flex items-center justify-between pt-0.5 font-mono">
                <span>WGS84 · EPSG:4326</span>
                <button
                  type="button"
                  onClick={() => navigateTo('ops-billing')}
                  className="text-[#93C5FD] hover:underline capitalize font-sans font-medium"
                >
                  {activeWorkspace.tier} Plan
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Compact 56px Engineering Top Bar */}
          <header className="no-print sticky top-0 z-30 h-14 bg-ms-topbar border-b border-ms-border px-4 lg:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-[6px] border border-ms-border text-ms-secondary hover:bg-ms-surface-secondary"
              >
                <Menu className="w-4 h-4" />
              </button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] text-ms-secondary min-w-0">
                {surface === 'client-portal' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => switchSurface('workspace')}
                      className="hidden md:inline hover:text-ms-ink hover:underline whitespace-nowrap"
                    >
                      Markstone
                    </button>
                    <span className="hidden md:inline text-ms-muted" aria-hidden="true">/</span>
                    <span className="font-medium text-ms-ink truncate">
                      Client Portal · Shared Deliverables
                    </span>
                  </>
                ) : surface === 'platform-operator' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => switchSurface('workspace')}
                      className="hidden md:inline hover:text-ms-ink hover:underline whitespace-nowrap"
                    >
                      Markstone
                    </button>
                    <span className="hidden md:inline text-ms-muted" aria-hidden="true">/</span>
                    <span className="font-medium text-ms-ink truncate">
                      Platform Operator Console
                    </span>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => navigateTo(activeCrumb.sectionRoute)}
                      className="hidden md:inline hover:text-ms-ink hover:underline whitespace-nowrap shrink-0"
                    >
                      {activeCrumb.section}
                    </button>
                    <span className="hidden md:inline text-ms-muted shrink-0" aria-hidden="true">/</span>
                    <button
                      type="button"
                      onClick={() => navigateTo(route)}
                      className={`truncate whitespace-nowrap ${
                        activeBreadcrumbEntity
                          ? 'text-ms-secondary hover:text-ms-ink hover:underline'
                          : 'font-medium text-ms-ink'
                      }`}
                    >
                      {activeCrumb.label}
                    </button>
                    {activeBreadcrumbEntity && (
                      <>
                        <span className="hidden sm:inline text-ms-muted shrink-0" aria-hidden="true">/</span>
                        <span className="hidden sm:inline font-medium text-ms-ink truncate max-w-[240px]">
                          {activeBreadcrumbEntity}
                        </span>
                      </>
                    )}
                  </>
                )}
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Collapsed-rail fallback button to access Workspace / Role / Surface / Units */}
              {sidebarCollapsed && (
                <button
                  type="button"
                  onClick={() => setWorkspaceModalOpen(true)}
                  className="hidden lg:inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-[6px] border border-ms-border bg-ms-surface text-ms-ink hover:bg-ms-surface-secondary whitespace-nowrap"
                  title="Switch workspace, role, surface, or units"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-ms-secondary" />
                  <span className="max-w-[140px] truncate">{activeWorkspace.name}</span>
                </button>
              )}

              {/* Subscriber-only controls hidden in isolated Client Portal & Operator Console */}
              {surface === 'workspace' ? (
                <>
                  {/* Global Cmd+K Search Trigger (Desktop) */}
                  <button
                    type="button"
                    onClick={() => setCommandOpen(true)}
                    aria-label="Open global workspace search (Ctrl+K)"
                    className="hidden md:inline-flex items-center justify-between gap-3 h-8 w-56 lg:w-64 px-2.5 text-xs bg-ms-surface border border-ms-border rounded-[6px] text-ms-muted hover:border-ms-border-strong hover:text-ms-ink transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Search className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Search parcels, titles, jobs…</span>
                    </span>
                    <kbd className="font-mono text-[10px] text-ms-secondary px-1 py-0.5 bg-ms-surface-secondary border border-ms-border rounded">
                      ⌘K
                    </kbd>
                  </button>

                  {/* Mobile Search Button */}
                  <button
                    type="button"
                    onClick={() => setCommandOpen(true)}
                    aria-label="Search workspace"
                    className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-[6px] border border-ms-border bg-ms-surface text-ms-secondary hover:text-ms-ink"
                  >
                    <Search className="w-4 h-4" />
                  </button>

                  <div className="hidden xl:flex items-center pr-1.5 border-r border-ms-border">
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
                    className="hidden sm:inline-flex"
                  >
                    <Upload className="w-3.5 h-3.5 text-ms-secondary" />
                    Import
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => navigateTo('field')}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">New Survey</span>
                    <span className="sm:hidden">New</span>
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => switchSurface('workspace')}
                >
                  Return to Workspace
                </Button>
              )}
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

          {/* Main Content Viewport (extra bottom padding on mobile for bottom nav bar) */}
          <main className="flex-1 p-4 pb-20 lg:p-5 lg:pb-5 max-w-[1600px] w-full mx-auto flex flex-col">
            {/* EXPLICIT SURFACE A: CLIENT PORTAL */}
            {surface === 'client-portal' && (
              <ClientPortalSurface
                clients={platformState.clients}
                selectedClientId={portalClientId}
                onSelectClientId={setPortalClientId}
                shareGrants={platformState.shareGrants}
                parcels={parcels}
                areaUnit={areaUnit}
                onReturnToWorkspace={() => switchSurface('workspace')}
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
                onReturnToWorkspace={() => switchSurface('workspace')}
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

            {/* RBAC ROLE PERMISSION GATE FOR SUBSCRIBER WORKSPACE */}
            {surface === 'workspace' &&
              activeModuleEntitlement.entitled &&
              !activeRouteRoleAccess.allowed && (
                <div className="bg-ms-surface border border-ms-border rounded-[8px] p-8 text-center space-y-3 max-w-lg mx-auto my-8">
                  <Shield className="w-6 h-6 text-ms-warning mx-auto" />
                  <h2 className="text-base font-semibold text-ms-ink">
                    Restricted for Active Role ({ROLE_LABELS[currentRole].label})
                  </h2>
                  <p className="text-[13px] text-ms-secondary">
                    <strong className="text-ms-ink">{activeCrumb.label}</strong> requires the{' '}
                    <code className="font-mono text-ms-ink">
                      {activeRouteRoleAccess.requiredPermission}
                    </code>{' '}
                    permission. Switch to an authorised workspace role or return to the dashboard.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <Button variant="primary" onClick={() => setWorkspaceModalOpen(true)}>
                      Switch Role
                    </Button>
                    <Button variant="outline" onClick={() => navigateTo('dashboard')}>
                      Back to Dashboard
                    </Button>
                  </div>
                </div>
              )}

            {/* ROUTE 0: EXECUTIVE SURVEYING SAAS DASHBOARD */}
            {canRenderWorkspaceRoute && route === 'dashboard' && (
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
            {canRenderWorkspaceRoute && route === 'plots' && (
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
                          navigateTo('field', { keepEditingParcel: true });
                        }}
                        onOpenPrintPlan={(p) => {
                          handleSelectParcel(p.id);
                          setReviewInitialTab('print');
                          navigateTo('review');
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
            {canRenderWorkspaceRoute && route === 'field' && (
              <FieldCaptureWorkspace
                editingParcel={editingParcel}
                areaUnit={areaUnit}
                lengthUnit={lengthUnit}
                defaultGnssGateM={preferences.gnssGateM}
                onSaveParcel={(record, isUpdate) => {
                  setHasUnsavedChanges(false);
                  handleSaveFromField(record, isUpdate);
                }}
                onCancelEdit={() => {
                  setHasUnsavedChanges(false);
                  setEditingParcel(null);
                  navigateTo('plots', { bypassDirty: true });
                }}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}

            {/* ROUTE 3: SUBDIVISION & UNIVERSAL ROAD-ACCESS PLANNER */}
            {canRenderWorkspaceRoute && route === 'subdivision' && (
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
            {canRenderWorkspaceRoute && route === 'properties' && (
              <PropertiesWorkspace
                workspaceId={activeWorkspace.id}
                properties={platformState.properties}
                parcels={parcels.filter((p) => !p.metadata?.archived)}
                areaUnit={areaUnit}
                actorName={ROLE_LABELS[currentRole].label}
                canManage={hasPermission(currentRole, 'properties.manage')}
                selectedPropertyId={selectedPropertyId}
                onSelectProperty={setSelectedPropertyId}
                onDirtyChange={setHasUnsavedChanges}
                onAddProperty={(prop) => {
                  setPlatformState((prev) => ({
                    ...prev,
                    properties: [prop, ...prev.properties],
                  }));
                  setSelectedPropertyId(prop.id);
                  appendAudit(
                    'property.create',
                    'property',
                    prop.id,
                    `Registered property dossier "${prop.title}" (${prop.district}, ${prop.tenureType}, ${prop.volumeNumber || prop.registryReference})`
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
                    `Updated property dossier "${prop.title}" (${prop.documents?.length ?? 0} ownership docs, ${prop.linkedParcelIds.length} linked parcels)`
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
            {canRenderWorkspaceRoute && route === 'projects' && (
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
                  switchSurface('client-portal');
                }}
              />
            )}

            {/* ROUTES 6–7: QUALITY APPROVALS & SYNC/AUDIT LEDGER */}
            {canRenderWorkspaceRoute && (route === 'quality' || route === 'sync-audit') && (
              <QualitySyncWorkspace
                initialTab={route === 'sync-audit' ? 'sync-audit' : 'quality'}
                onTabChange={(nextTab) => navigateTo(nextTab === 'sync-audit' ? 'sync-audit' : 'quality')}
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
            {canRenderWorkspaceRoute &&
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
                  onTabChange={(nextTab) =>
                    navigateTo(
                      nextTab === 'invoicing'
                        ? 'ops-invoicing'
                        : nextTab === 'billing'
                          ? 'ops-billing'
                          : 'ops-jobs'
                    )
                  }
                  onOpenParcel={(parcelId) => {
                    handleSelectParcel(parcelId);
                    navigateTo('plots');
                  }}
                  onOpenSubdivision={(parcelId) => {
                    handleSelectParcel(parcelId);
                    navigateTo('subdivision');
                  }}
                />
              )}

            {/* ROUTES 11–13: MARKSTONE REST API, BOUNDARY WEBHOOKS & ESRI SHAPEFILES */}
            {canRenderWorkspaceRoute &&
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
                  onTabChange={(nextTab) =>
                    navigateTo(
                      nextTab === 'shapefiles'
                        ? 'gis-shapefiles'
                        : nextTab === 'webhooks'
                          ? 'gis-webhooks'
                          : 'gis-api'
                    )
                  }
                  onImportRevisions={handleImportRevisionsBatch}
                  onApiActivity={() => setApiCallCount((c) => c + 1)}
                  onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                  onAuditRecord={appendAudit}
                  onOpenReviewWorkspace={(tab = 'print') => {
                    setReviewInitialTab(tab);
                    navigateTo('review');
                  }}
                />
              )}

            {/* ROUTE 14: PRINT PLANS, CONTRACT VALIDATION SUITE, SPECS & BACKUP */}
            {canRenderWorkspaceRoute &&
              route === 'review' &&
              (selectedParcel && selectedAnalysis ? (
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
              ) : (
                <div className="bg-ms-surface border border-ms-border rounded-[8px] my-6">
                  <EmptyState
                    title="No active parcel selected for Reports & Print Plans"
                    description="Capture a new boundary or restore an archived parcel in Plots & Satellite GIS to generate vector A4/A3 print plans and contract verification reports."
                    action={
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <Button variant="primary" onClick={() => navigateTo('field')}>
                          Start Field Capture
                        </Button>
                        <Button variant="outline" onClick={() => navigateTo('plots')}>
                          Open Plots &amp; GIS
                        </Button>
                      </div>
                    }
                  />
                </div>
              ))}
          </main>

          {/* Compact Mobile Bottom Navigation Bar (Subscriber Workspace only) */}
          {surface === 'workspace' && (
            <nav
              aria-label="Mobile quick navigation"
              className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-ms-surface border-t border-ms-border grid grid-cols-5"
            >
              {(
                [
                  { id: 'dashboard' as NavRoute, label: 'Overview', icon: LayoutDashboard },
                  { id: 'plots' as NavRoute, label: 'Plots GIS', icon: MapPin },
                  { id: 'properties' as NavRoute, label: 'Properties', icon: Building },
                  { id: 'field' as NavRoute, label: 'Capture', icon: Compass },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                      active ? 'text-ms-brand' : 'text-ms-secondary hover:text-ms-ink'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-ms-secondary hover:text-ms-ink"
              >
                <Menu className="w-4 h-4" />
                <span>More</span>
              </button>
            </nav>
          )}
        </div>
      </div>

      {/* Global Command Search Modal (Ctrl/Cmd+K) */}
      <QuickCommandModal
        open={commandOpen}
        parcels={parcels}
        properties={platformState.properties}
        projects={platformState.projects}
        clients={platformState.clients}
        jobs={commandJobs}
        modules={allCommandModules}
        areaUnit={areaUnit}
        onClose={() => setCommandOpen(false)}
        onSelectParcel={(parcelId) => {
          handleSelectParcel(parcelId);
          navigateTo('plots');
        }}
        onSelectProperty={(propertyId) => {
          setSelectedPropertyId(propertyId);
          navigateTo('properties');
        }}
        onNavigateRoute={(targetRoute) => navigateTo(targetRoute)}
      />

      {/* Unsaved Changes Navigation Guard Modal */}
      <UnsavedChangesModal
        open={Boolean(pendingNavAction)}
        contextLabel={pendingNavAction?.label ?? unsavedContextLabel}
        onStay={() => setPendingNavAction(null)}
        onDiscard={() => {
          const action = pendingNavAction;
          setPendingNavAction(null);
          setHasUnsavedChanges(false);
          action?.run();
        }}
      />

      {/* Workspace, Role, Surface & Units Modal (Accessible even when Sidebar Collapsed) */}
      <WorkspaceContextModal
        open={workspaceModalOpen}
        workspaces={platformState.workspaces}
        activeWorkspaceId={activeWorkspace.id}
        currentRole={currentRole}
        surface={surface}
        areaUnit={areaUnit}
        lengthUnit={lengthUnit}
        onSelectWorkspace={(wsId) => {
          guardNavigation(() => {
            setActiveWorkspaceId(wsId);
            setSurface('workspace');
          });
        }}
        onSelectRole={(role) => setCurrentRole(role)}
        onSelectSurface={(nextSurface) => switchSurface(nextSurface)}
        onChangeAreaUnit={(next) => {
          setAreaUnit(next);
          handleUpdatePreferences({ ...preferences, areaUnit: next });
        }}
        onChangeLengthUnit={(next) => {
          setLengthUnit(next);
          handleUpdatePreferences({ ...preferences, lengthUnit: next });
        }}
        onClose={() => setWorkspaceModalOpen(false)}
      />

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
