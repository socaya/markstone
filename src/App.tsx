import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  Bell,
  Briefcase,
  Building,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  Code2,
  Compass,
  Copy,
  Crosshair,
  Database,
  Edit3,
  FileArchive,
  FileText,
  FolderOpen,
  Globe,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Lock,
  MapPin,
  Menu,
  Moon,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Plus,
  Printer,
  RotateCcw,
  Route,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { ApiGisHubWorkspace } from './components/ApiGisHubWorkspace';
import { AuthAccountModal } from './components/AuthAccountModal';
import { CogoToolsWorkspace } from './components/CogoToolsWorkspace';
import { DocumentsLibraryWorkspace } from './components/DocumentsLibraryWorkspace';
import { FieldCaptureWorkspace } from './components/FieldCaptureWorkspace';
import { ImportPreviewModal } from './components/ImportPreviewModal';
import { MapLayersWorkspace } from './components/MapLayersWorkspace';
import {
  KeyboardShortcutsModal,
  NotificationsDrawer,
  QuickCommandModal,
  UnsavedChangesModal,
  WorkspaceContextModal,
} from './components/NavigationOverlays';
import { ParcelInspector } from './components/ParcelInspector';
import { ParcelVectorCanvas } from './components/ParcelVectorCanvas';
import { ProjectsClientsWorkspace } from './components/ProjectsClientsWorkspace';
import { PropertiesWorkspace } from './components/PropertiesWorkspace';
import { PublicLandingSurface } from './components/PublicLandingSurface';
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
import { SurveyPointsWorkspace } from './components/SurveyPointsWorkspace';
import { TeamSettingsWorkspace } from './components/TeamSettingsWorkspace';
import {
  Button,
  EmptyState,
  MarkstoneLogo,
  NoticeBanner,
  StatusIndicator,
} from './components/ui/DesignSystem';
import { SYNTHETIC_PARCELS } from './data/fixtures';
import { pullWorkspaceSnapshot, pushWorkspaceSnapshot } from './engine/cloudSyncClient';
import { detectPortfolioOverlaps } from './engine/geodesyTools';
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
  type PlatformState,
} from './engine/platformStore';
import { loadJobs } from './engine/saasStore';
import {
  buildRevisionFromParts,
  formatArea,
  validateAndAnalyzeRevision,
} from './engine/surveyEngine';
import { optionalAuthFetch, subscribeAuth } from './lib/firebase';
import type {
  AppNotificationItem,
  AreaUnit,
  AuditEventRecord,
  ClientShareComment,
  LengthUnit,
  LocalParcelRecord,
  ParcelMethod,
  ParcelRevision,
  Position,
  SaasTierId,
  WorkspaceRole,
  WorkspaceTenant,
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
      { id: 'points', moduleKey: 'points-beacons', label: 'Points & Beacons', icon: Crosshair },
      { id: 'cogo', moduleKey: 'cogo-tools', label: 'COGO & Geodesy', icon: Calculator },
      { id: 'layers', moduleKey: 'map-layers', label: 'Map Layers & Offline', icon: Layers },
      { id: 'subdivision', moduleKey: 'subdivision-roads', label: 'Subdivision & Roads', icon: Route },
      { id: 'quality', moduleKey: 'quality-approvals', label: 'Quality & Approvals', icon: ClipboardCheck },
    ],
  },
  {
    group: 'Land & Practice',
    items: [
      { id: 'properties', moduleKey: 'properties-tenure', label: 'Properties & Titles', icon: Building },
      { id: 'documents', moduleKey: 'documents-vault', label: 'Documents & Evidence', icon: FileText },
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
      { id: 'gis-shapefiles', moduleKey: 'shapefile-studio', label: 'Shapefiles & CAD DXF', icon: FileArchive },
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
  {
    group: 'Administration',
    items: [
      { id: 'team', moduleKey: 'team-staff', label: 'Team & Staff', icon: Users },
      { id: 'settings', moduleKey: 'workspace-settings', label: 'Workspace Settings', icon: Settings },
      { id: 'sync-audit', moduleKey: 'sync-audit', label: 'Sync, Conflicts & Audit', icon: Database },
    ],
  },
];

export function App() {
  const initialLoad = useMemo(() => loadParcelsSafely(SYNTHETIC_PARCELS), []);
  const initialHashNav = useMemo(
    () => parseNavigationHash(typeof window !== 'undefined' ? window.location.hash : ''),
    []
  );
  const initialPlatform = useMemo(() => loadPlatformState(), []);

  // Multi-Workspace, RBAC & Platform Domain State (single source of truth)
  const [platformState, setPlatformState] = useState<PlatformState>(initialPlatform);
  const activeWorkspaceId =
    platformState.activeWorkspaceId || platformState.workspaces[0]?.id || 'ws-meridian';
  const currentRole: WorkspaceRole = platformState.activeRole || 'org_owner';

  const activeWorkspace = useMemo(
    () =>
      platformState.workspaces.find((w) => w.id === activeWorkspaceId) ??
      platformState.workspaces[0],
    [platformState.workspaces, activeWorkspaceId]
  );

  const setActiveWorkspaceId = useCallback((wsId: string) => {
    setPlatformState((prev) => ({ ...prev, activeWorkspaceId: wsId }));
  }, []);

  const setCurrentRole = useCallback((role: WorkspaceRole) => {
    setPlatformState((prev) => ({ ...prev, activeRole: role }));
  }, []);

  // Persist platform state locally
  useEffect(() => {
    savePlatformState(platformState);
  }, [platformState]);

  // Navigation & Surface State
  const [surface, setSurface] = useState<AppSurface>(initialHashNav.surface);
  const [route, setRoute] = useState<NavRoute>(initialHashNav.route);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>(
    () => initialHashNav.propertyId ?? initialPlatform.properties[0]?.id ?? ''
  );
  const [portalClientId, setPortalClientId] = useState<string>(
    () => initialPlatform.clients[0]?.id ?? 'cli-kira'
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('markstone_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [darkTheme, setDarkTheme] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('markstone_theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Modals & Drawers
  const [commandOpen, setCommandOpen] = useState(false);
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingNavAction, setPendingNavAction] = useState<{
    label: string;
    run: () => void;
  } | null>(null);
  const [showPortfolioDrawer, setShowPortfolioDrawer] = useState(true);
  const [showInspectorDrawer, setShowInspectorDrawer] = useState(true);

  // Firebase Auth (optional — offline capture always works with zero login)
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  useEffect(() => {
    const unsub = subscribeAuth((user) => {
      setAuthUser(user);
      if (user) {
        void optionalAuthFetch('/api/v1/auth/me').catch(() => {});
      }
    });
    return unsub;
  }, []);

  // Apply dark/light theme attribute
  useEffect(() => {
    if (typeof document !== 'undefined') {
      if (darkTheme) {
        document.documentElement.dataset.theme = 'dark';
      } else {
        delete document.documentElement.dataset.theme;
      }
    }
    try {
      window.localStorage.setItem('markstone_theme', darkTheme ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkTheme]);

  useEffect(() => {
    try {
      window.localStorage.setItem('markstone_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
  }, [sidebarCollapsed]);

  // Enforce strict operator surface isolation when switching role away from platform_superadmin
  useEffect(() => {
    if (surface === 'platform-operator' && !isPlatformOperator(currentRole)) {
      setSurface('workspace');
    }
  }, [currentRole, surface]);

  const actorDisplayName = authUser?.displayName || authUser?.email || ROLE_LABELS[currentRole];

  const appendAudit = useCallback(
    (action: string, targetType: string, targetId: string, summary: string) => {
      const entry: AuditEventRecord = {
        id: `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        workspaceId: activeWorkspace.id,
        actorName: actorDisplayName,
        actorRole: currentRole,
        action,
        targetType,
        targetId,
        summary,
        timestampUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      };
      setPlatformState((prev) => ({
        ...prev,
        auditEvents: [entry, ...prev.auditEvents].slice(0, 250),
      }));
    },
    [activeWorkspace.id, actorDisplayName, currentRole]
  );

  // Parcels & Preferences
  const [plotsMapView, setPlotsMapView] = useState<'satellite' | 'vector'>(() =>
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? 'satellite' : 'vector'
  );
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

  // SaaS usage metrics & dashboard live revision key
  const [shapefileExportCount, setShapefileExportCount] = useState(0);
  const [apiCallCount, setApiCallCount] = useState(0);
  const [dataRevisionKey, setDataRevisionKey] = useState(0);

  // Google Maps Platform Demo Key Quota Banner state
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Plots search & filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | ParcelMethod>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [mobilePlotsPane, setMobilePlotsPane] = useState<'list' | 'map' | 'inspector'>('map');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [stagedImport, setStagedImport] = useState<StagedImportResult | null>(null);
  const [notice, setNotice] = useState<{
    tone: 'info' | 'warning' | 'error' | 'success';
    text: string;
  } | null>(() =>
    initialLoad.recoveredFromCorruption
      ? {
          tone: 'warning',
          text: 'Recovered local portfolio from corrupt browser storage and restored synthetic verification fixtures.',
        }
      : null
  );

  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Workspace-Isolated Slices
  const workspaceParcels = useMemo(
    () =>
      parcels.filter(
        (p) =>
          !p.deletedAtUtc &&
          (!p.workspaceId || p.workspaceId === activeWorkspace.id || p.origin === 'synthetic-fixture')
      ),
    [parcels, activeWorkspace.id]
  );

  const deletedParcels = useMemo(
    () =>
      parcels.filter(
        (p) =>
          Boolean(p.deletedAtUtc) && (!p.workspaceId || p.workspaceId === activeWorkspace.id)
      ),
    [parcels, activeWorkspace.id]
  );

  const wsProperties = useMemo(
    () => platformState.properties.filter((p) => p.workspaceId === activeWorkspace.id),
    [platformState.properties, activeWorkspace.id]
  );
  const wsProjects = useMemo(
    () => platformState.projects.filter((p) => p.workspaceId === activeWorkspace.id),
    [platformState.projects, activeWorkspace.id]
  );
  const wsClients = useMemo(
    () => platformState.clients.filter((c) => c.workspaceId === activeWorkspace.id),
    [platformState.clients, activeWorkspace.id]
  );
  const wsShareGrants = useMemo(
    () => platformState.shareGrants.filter((g) => g.workspaceId === activeWorkspace.id),
    [platformState.shareGrants, activeWorkspace.id]
  );
  const wsQualityReviews = useMemo(
    () => platformState.qualityReviews.filter((r) => r.workspaceId === activeWorkspace.id),
    [platformState.qualityReviews, activeWorkspace.id]
  );
  const wsAuditEvents = useMemo(
    () => platformState.auditEvents.filter((a) => a.workspaceId === activeWorkspace.id),
    [platformState.auditEvents, activeWorkspace.id]
  );
  const wsSurveyPoints = useMemo(
    () => platformState.surveyPoints.filter((pt) => pt.workspaceId === activeWorkspace.id),
    [platformState.surveyPoints, activeWorkspace.id]
  );
  const wsMapLayers = useMemo(
    () => platformState.mapLayers.filter((l) => l.workspaceId === activeWorkspace.id),
    [platformState.mapLayers, activeWorkspace.id]
  );
  const wsSyncConflicts = useMemo(
    () => platformState.syncConflicts.filter((c) => c.workspaceId === activeWorkspace.id),
    [platformState.syncConflicts, activeWorkspace.id]
  );

  // Sync unit changes into preferences
  useEffect(() => {
    const nextPrefs: UserPreferences = { ...preferences, areaUnit, lengthUnit };
    savePreferences(nextPrefs);
  }, [areaUnit, lengthUnit, preferences]);

  // Persist parcels safely
  useEffect(() => {
    const res = saveParcelsSafely(parcels);
    if (!res.ok && res.error) {
      setNotice({ tone: 'error', text: res.error });
    }
  }, [parcels]);

  // Detect Google Maps quota failure
  useEffect(() => {
    const handleAuthFailure = () => setMapsQuotaExceeded(true);
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = handleAuthFailure;
    return () => {
      delete (window as unknown as { gm_authFailure?: () => void }).gm_authFailure;
    };
  }, []);

  // Hash URL sync & browser back/forward support
  useEffect(() => {
    const nextHash = buildNavigationHash({
      surface,
      route,
      parcelId: selectedParcelId || undefined,
      propertyId: selectedPropertyId || undefined,
    });
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
  }, [surface, route, selectedParcelId, selectedPropertyId]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseNavigationHash(window.location.hash);
      setSurface(parsed.surface);
      setRoute(parsed.route);
      if (parsed.parcelId) setSelectedParcelId(parsed.parcelId);
      if (parsed.propertyId) setSelectedPropertyId(parsed.propertyId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Global Keyboard Shortcuts (Ctrl/Cmd+K & ?)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      if (
        e.key === '?' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(document.activeElement instanceof HTMLInputElement) &&
        !(document.activeElement instanceof HTMLTextAreaElement) &&
        !(document.activeElement instanceof HTMLSelectElement)
      ) {
        e.preventDefault();
        setHelpOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Guarded navigation when unsaved form edits exist
  const runGuardedNav = (contextLabel: string, action: () => void) => {
    if (hasUnsavedChanges) {
      setPendingNavAction({ label: contextLabel, run: action });
      return;
    }
    action();
  };

  const navigateRoute = (nextRoute: NavRoute) => {
    const label = ROUTE_BREADCRUMBS[route]?.label ?? 'Active Editor';
    runGuardedNav(label, () => {
      setSurface('workspace');
      setRoute(nextRoute);
      setSidebarOpen(false);
    });
  };

  const switchSurface = (nextSurface: AppSurface) => {
    if (nextSurface === 'platform-operator' && !isPlatformOperator(currentRole)) {
      setNotice({
        tone: 'error',
        text: 'Operator Console requires the Platform Super Admin role.',
      });
      return;
    }
    const label = ROUTE_BREADCRUMBS[route]?.label ?? 'Active Editor';
    runGuardedNav(label, () => {
      setSurface(nextSurface);
      setSidebarOpen(false);
    });
  };

  // PostgreSQL Cloud Sync Push & Pull
  const handlePushCloudSync = useCallback(
    async (forceOverwriteParcelIds?: string[]): Promise<string> => {
      setSyncBusy(true);
      try {
        const outcome = await pushWorkspaceSnapshot({
          workspace: activeWorkspace,
          platform: platformState,
          parcels,
          forceOverwriteParcelIds,
        });
        setPlatformState((prev) => {
          const existingIds = new Set(prev.syncConflicts.map((c) => c.id));
          const mergedConflicts = [
            ...outcome.conflicts.filter((c) => !existingIds.has(c.id)),
            ...prev.syncConflicts,
          ];
          return {
            ...prev,
            lastCloudSyncUtc: outcome.syncedAtUtc,
            syncConflicts: mergedConflicts,
          };
        });
        appendAudit('sync.push', 'workspace', activeWorkspace.id, outcome.message);
        setNotice({
          tone: outcome.conflicts.length > 0 ? 'warning' : 'success',
          text: outcome.message,
        });
        return outcome.message;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Cloud sync push failed.';
        setNotice({ tone: 'error', text: msg });
        return msg;
      } finally {
        setSyncBusy(false);
      }
    },
    [activeWorkspace, platformState, parcels, appendAudit]
  );

  const handlePullCloudSync = useCallback(async (): Promise<string> => {
    setSyncBusy(true);
    try {
      const outcome = await pullWorkspaceSnapshot(activeWorkspace.id, platformState, parcels);
      if (outcome.persisted && outcome.platformPatch) {
        setParcels(outcome.pulledParcels);
        setPlatformState((prev) => ({ ...prev, ...outcome.platformPatch }));
        setDataRevisionKey((k) => k + 1);
      }
      appendAudit('sync.pull', 'workspace', activeWorkspace.id, outcome.message);
      setNotice({
        tone: outcome.persisted ? 'success' : 'info',
        text: outcome.message,
      });
      return outcome.message;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Cloud sync pull failed.';
      setNotice({ tone: 'error', text: msg });
      return msg;
    } finally {
      setSyncBusy(false);
    }
  }, [activeWorkspace.id, platformState, parcels, appendAudit]);

  const handleResolveConflict = (
    conflictId: string,
    resolution: 'keep_local' | 'keep_server' | 'fork'
  ) => {
    const conflict = platformState.syncConflicts.find((c) => c.id === conflictId);
    if (!conflict) return;

    if (resolution === 'keep_server') {
      setParcels((prev) =>
        prev.map((p) =>
          p.id === conflict.parcelId
            ? {
                ...p,
                revision: conflict.serverRevision,
                history: [conflict.serverRevision, ...(p.history ?? [])],
              }
            : p
        )
      );
      setNotice({
        tone: 'info',
        text: `Accepted PostgreSQL revision for "${conflict.parcelAlias}".`,
      });
    } else if (resolution === 'fork') {
      const forkedId = `fork-${Date.now().toString(36)}`;
      const forkedRev: ParcelRevision = {
        ...conflict.localRevision,
        parcelId: forkedId,
        revisionId: `${conflict.localRevision.revisionId}-fork`,
        alias: `${conflict.parcelAlias} (Local Fork)`,
      };
      setParcels((prev) => [
        {
          id: forkedId,
          workspaceId: activeWorkspace.id,
          origin: 'local-draft',
          sourceLabel: 'Conflict Fork',
          revision: forkedRev,
          history: [forkedRev],
        },
        ...prev.map((p) =>
          p.id === conflict.parcelId
            ? {
                ...p,
                revision: conflict.serverRevision,
                history: [conflict.serverRevision, ...(p.history ?? [])],
              }
            : p
        ),
      ]);
      setNotice({
        tone: 'success',
        text: `Forked local copy "${forkedRev.alias}" and accepted server revision on original parcel.`,
      });
    } else {
      // keep_local -> push with forceOverwriteParcelIds
      void handlePushCloudSync([conflict.parcelId]);
    }

    const nextStatus =
      resolution === 'keep_local'
        ? 'resolved_local'
        : resolution === 'keep_server'
          ? 'resolved_server'
          : 'forked';
    setPlatformState((prev) => ({
      ...prev,
      syncConflicts: prev.syncConflicts.map((c) =>
        c.id === conflictId ? { ...c, status: nextStatus } : c
      ),
    }));
    appendAudit(
      'sync.conflict_resolved',
      'parcel',
      conflict.parcelId,
      `Resolved sync conflict on "${conflict.parcelAlias}" using "${resolution}".`
    );
  };

  // Selected Parcel & Revision Calculations
  const selectedParcel = useMemo(
    () =>
      workspaceParcels.find((p) => p.id === selectedParcelId) ??
      workspaceParcels[0] ??
      null,
    [workspaceParcels, selectedParcelId]
  );

  const activeRevision = useMemo<ParcelRevision | null>(() => {
    if (!selectedParcel) return null;
    if (selectedRevisionId && selectedParcel.history) {
      const found = selectedParcel.history.find((r) => r.revisionId === selectedRevisionId);
      if (found) return found;
    }
    return selectedParcel.revision;
  }, [selectedParcel, selectedRevisionId]);

  const compareRevision = useMemo<ParcelRevision | null>(() => {
    if (!selectedParcel || !compareRevisionId || !selectedParcel.history) return null;
    return selectedParcel.history.find((r) => r.revisionId === compareRevisionId) ?? null;
  }, [selectedParcel, compareRevisionId]);

  const selectedAnalysis = useMemo(
    () => (activeRevision ? validateAndAnalyzeRevision(activeRevision) : null),
    [activeRevision]
  );

  const linkedPropertyForSelected = useMemo(() => {
    if (!selectedParcel) return null;
    return (
      wsProperties.find((prop) => prop.linkedParcelIds.includes(selectedParcel.id)) ?? null
    );
  }, [selectedParcel, wsProperties]);

  // Filtered plots list
  const filteredParcels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspaceParcels.filter((p) => {
      if (!showArchived && p.metadata?.archived) return false;
      if (methodFilter !== 'all' && !p.revision.methods.includes(methodFilter)) return false;
      if (!q) return true;
      return (
        p.revision.alias.toLowerCase().includes(q) ||
        (p.metadata?.reference ?? '').toLowerCase().includes(q) ||
        (p.metadata?.location ?? '').toLowerCase().includes(q) ||
        p.sourceLabel.toLowerCase().includes(q)
      );
    });
  }, [workspaceParcels, searchQuery, methodFilter, showArchived]);

  // Real-Time Workspace Notifications
  const workspaceNotifications = useMemo<AppNotificationItem[]>(() => {
    const items: AppNotificationItem[] = [];
    const nowIso = new Date().toISOString();

    for (const conf of wsSyncConflicts.filter((c) => c.status === 'open')) {
      items.push({
        id: `notif-conf-${conf.id}`,
        title: `Sync conflict: ${conf.parcelAlias}`,
        detail: `Local revision differs from PostgreSQL revision ${conf.serverRevisionId.slice(0, 8)}.`,
        tone: 'error',
        route: 'sync-audit',
        timestampUtc: conf.detectedAtUtc,
        read: false,
      });
    }

    const overlaps = detectPortfolioOverlaps(workspaceParcels);
    for (const ov of overlaps.slice(0, 3)) {
      items.push({
        id: `notif-ov-${ov.parcelAId}-${ov.parcelBId}`,
        title: 'Boundary overlap detected',
        detail: ov.detail,
        tone: 'warning',
        route: 'plots',
        timestampUtc: nowIso,
        read: false,
      });
    }

    const reviewedIds = new Set(wsQualityReviews.map((r) => r.parcelId));
    for (const p of workspaceParcels.filter((x) => !reviewedIds.has(x.id)).slice(0, 3)) {
      items.push({
        id: `notif-qa-${p.id}`,
        title: `QA review pending: ${p.revision.alias}`,
        detail: 'Parcel has not yet received a formal quality review decision.',
        tone: 'info',
        route: 'quality',
        timestampUtc: p.revision.savedAt,
        read: false,
      });
    }

    const soonMs = Date.now() + 7 * 86400_000;
    for (const g of wsShareGrants.filter(
      (x) => x.status === 'active' && new Date(x.expiresAtUtc).getTime() <= soonMs
    )) {
      items.push({
        id: `notif-share-${g.id}`,
        title: `Client share expiring: ${g.parcelAlias}`,
        detail: `Grant to ${g.clientName} expires on ${g.expiresAtUtc.slice(0, 10)}.`,
        tone: 'warning',
        route: 'projects',
        timestampUtc: g.grantedAtUtc,
        read: false,
      });
    }

    return items;
  }, [wsSyncConflicts, workspaceParcels, wsQualityReviews, wsShareGrants]);

  // Parcel Handlers
  const handleSelectParcel = (id: string) => {
    setSelectedParcelId(id);
    setSelectedRevisionId(null);
    setCompareRevisionId(null);
    setSelectedEdgeId(null);
    setFocusPartIndex(null);
  };

  const handleSaveFieldParcel = (record: LocalParcelRecord, isUpdate: boolean) => {
    const tagged: LocalParcelRecord = {
      ...record,
      workspaceId: record.workspaceId ?? activeWorkspace.id,
    };
    setParcels((prev) => {
      if (isUpdate) {
        return prev.map((p) => (p.id === tagged.id ? tagged : p));
      }
      return [tagged, ...prev];
    });
    setSelectedParcelId(tagged.id);
    setSelectedRevisionId(null);
    setCompareRevisionId(null);
    setEditingParcel(null);
    setHasUnsavedChanges(false);
    setRoute('plots');
    appendAudit(
      isUpdate ? 'parcel.updated' : 'parcel.created',
      'parcel',
      tagged.id,
      `${isUpdate ? 'Saved new revision for' : 'Created'} parcel "${tagged.revision.alias}".`
    );
    setNotice({
      tone: 'success',
      text: `${isUpdate ? 'Updated' : 'Saved'} "${tagged.revision.alias}" locally (WGS84 ${formatArea(tagged.revision.metrics.netM2, areaUnit)}).`,
    });
  };

  const handleCreateDrawnParcel = (ring: Position[]) => {
    if (ring.length < 3) return;
    const id = `map-draw-${Date.now().toString(36)}`;
    const alias = `Map Parcel ${workspaceParcels.length + 1}`;
    const { revision } = buildRevisionFromParts({
      parcelId: id,
      alias,
      parts: [[ring]],
      methods: ['map'],
    });
    const record: LocalParcelRecord = {
      id,
      workspaceId: activeWorkspace.id,
      origin: 'local-draft',
      sourceLabel: 'Satellite Map Draw',
      revision,
      history: [revision],
      metadata: {
        location: activeWorkspace.country,
        notes: 'Digitized directly on interactive satellite map.',
      },
    };
    setParcels((prev) => [record, ...prev]);
    handleSelectParcel(id);
    appendAudit('parcel.map_drawn', 'parcel', id, `Digitized "${alias}" directly on Satellite GIS map.`);
    setNotice({
      tone: 'success',
      text: `Created "${alias}" directly on the map (${formatArea(revision.metrics.netM2, areaUnit)}).`,
    });
  };

  const handleCommitCogoRevision = (revision: ParcelRevision, sourceLabel: string) => {
    const record: LocalParcelRecord = {
      id: revision.parcelId,
      workspaceId: activeWorkspace.id,
      origin: 'local-draft',
      sourceLabel,
      revision,
      history: [revision],
      metadata: {
        location: activeWorkspace.country,
        notes: `Generated via ${sourceLabel}`,
      },
    };
    setParcels((prev) => [record, ...prev]);
    handleSelectParcel(record.id);
    appendAudit('cogo.parcel_committed', 'parcel', record.id, `Committed "${revision.alias}" from ${sourceLabel}.`);
    setNotice({
      tone: 'success',
      text: `Saved "${revision.alias}" (${formatArea(revision.metrics.netM2, areaUnit)}) to portfolio.`,
    });
  };

  const handleCommitLotsToPortfolio = (
    records: LocalParcelRecord[],
    summary: string,
    parentPropertyId?: string
  ) => {
    const tagged = records.map((r) => ({ ...r, workspaceId: activeWorkspace.id }));
    setParcels((prev) => [...tagged, ...prev]);
    if (tagged[0]) handleSelectParcel(tagged[0].id);

    if (parentPropertyId && tagged.length > 0) {
      const newIds = tagged.map((r) => r.id);
      setPlatformState((prev) => ({
        ...prev,
        properties: prev.properties.map((prop) =>
          prop.id === parentPropertyId
            ? {
                ...prop,
                linkedParcelIds: Array.from(new Set([...prop.linkedParcelIds, ...newIds])),
                updatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
              }
            : prop
        ),
      }));
    }

    appendAudit('subdivision.committed', 'parcel', tagged[0]?.id ?? 'batch', summary);
    setNotice({ tone: 'success', text: summary });
  };

  const handleImportRevisions = (revisions: ParcelRevision[], sourceLabel: string) => {
    const newRecords: LocalParcelRecord[] = revisions.map((rev) => ({
      id: rev.parcelId,
      workspaceId: activeWorkspace.id,
      origin: 'local-import',
      sourceLabel,
      revision: rev,
      history: [rev],
    }));
    setParcels((prev) => {
      const map = new Map(prev.map((p) => [p.id, p]));
      for (const rec of newRecords) {
        const existing = map.get(rec.id);
        if (existing) {
          map.set(rec.id, {
            ...existing,
            deletedAtUtc: undefined,
            revision: rec.revision,
            history: [rec.revision, ...(existing.history ?? [existing.revision])],
          });
        } else {
          map.set(rec.id, rec);
        }
      }
      return Array.from(map.values());
    });
    if (newRecords[0]) handleSelectParcel(newRecords[0].id);
    appendAudit(
      'parcel.imported',
      'parcel',
      newRecords[0]?.id ?? 'batch',
      `Imported ${newRecords.length} parcel revision(s) from ${sourceLabel}.`
    );
    setNotice({
      tone: 'success',
      text: `Imported ${newRecords.length} validated parcel(s) from ${sourceLabel}.`,
    });
  };

  const handleLocalFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      const outcome = lower.endsWith('.zip')
        ? await stageShapefileZipImport({
            fileName: file.name,
            fileSizeBytes: file.size,
            bytes: await file.arrayBuffer(),
          })
        : stageLocalFileImport({
            fileName: file.name,
            fileSizeBytes: file.size,
            text: await file.text(),
          });
      if (!outcome.ok) {
        setNotice({ tone: 'error', text: outcome.error });
        return;
      }
      setStagedImport(outcome.staged);
    } catch (err: unknown) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to parse selected file.',
      });
    }
  };

  const handleConfirmStagedImport = (customAlias: string) => {
    if (!stagedImport) return;
    const rev: ParcelRevision = { ...stagedImport.revision, alias: customAlias };
    handleImportRevisions([rev], `${stagedImport.detectedFormat} · ${stagedImport.fileName}`);
    setStagedImport(null);
  };

  const handleDuplicateParcel = (parcel: LocalParcelRecord) => {
    const copyId = `copy-${Date.now().toString(36)}`;
    const copyRev: ParcelRevision = {
      ...parcel.revision,
      parcelId: copyId,
      revisionId: `rev-${Date.now().toString(36)}`,
      baseRevisionId: parcel.revision.revisionId,
      alias: `${parcel.revision.alias} (Copy)`,
      savedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    const rec: LocalParcelRecord = {
      ...parcel,
      id: copyId,
      workspaceId: activeWorkspace.id,
      origin: 'local-draft',
      sourceLabel: 'Duplicated Parcel',
      revision: copyRev,
      history: [copyRev],
    };
    setParcels((prev) => [rec, ...prev]);
    handleSelectParcel(copyId);
    appendAudit('parcel.duplicated', 'parcel', copyId, `Duplicated "${parcel.revision.alias}".`);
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

  // Soft-delete tombstone (recoverable from Sync, Conflicts & Audit)
  const handleDeleteConfirmed = (id: string) => {
    const target = parcels.find((p) => p.id === id);
    const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    setParcels((prev) => prev.map((p) => (p.id === id ? { ...p, deletedAtUtc: ts } : p)));
    setConfirmDeleteId(null);
    if (selectedParcelId === id) {
      const next = workspaceParcels.find((p) => p.id !== id);
      setSelectedParcelId(next?.id ?? '');
    }
    if (target) {
      appendAudit(
        'parcel.deleted_tombstone',
        'parcel',
        id,
        `Moved "${target.revision.alias}" to recovery tombstone.`
      );
      setNotice({
        tone: 'warning',
        text: `Moved "${target.revision.alias}" to recovery tombstones. You can restore it anytime under Sync, Conflicts & Audit.`,
      });
    }
  };

  const handleRestoreDeletedParcel = (id: string) => {
    const target = parcels.find((p) => p.id === id);
    setParcels((prev) =>
      prev.map((p) => (p.id === id ? { ...p, deletedAtUtc: undefined } : p))
    );
    handleSelectParcel(id);
    if (target) {
      appendAudit('parcel.restored', 'parcel', id, `Restored "${target.revision.alias}" from tombstone.`);
      setNotice({ tone: 'success', text: `Restored "${target.revision.alias}" to active portfolio.` });
    }
  };

  // Client Share Comments
  const handleAddShareComment = (grantId: string, comment: ClientShareComment) => {
    setPlatformState((prev) => ({
      ...prev,
      shareGrants: prev.shareGrants.map((g) =>
        g.id === grantId
          ? { ...g, clientComments: [comment, ...(g.clientComments ?? [])] }
          : g
      ),
    }));
    appendAudit('portal.comment_added', 'share_grant', grantId, `Client comment posted by ${comment.authorName}.`);
  };

  // Command palette modules list
  const commandModules = useMemo(
    () =>
      ALL_NAV_ROUTES.map((id) => ({
        id,
        label: ROUTE_BREADCRUMBS[id].label,
        section: ROUTE_BREADCRUMBS[id].section,
      })),
    []
  );

  const wsJobsForSearch = useMemo(
    () => loadJobs(activeWorkspace.id),
    [activeWorkspace.id, dataRevisionKey]
  );

  // Full-bleed Public Overview Surface
  if (surface === 'public') {
    return (
      <PublicLandingSurface
        user={authUser}
        onEnterWorkspace={() => switchSurface('workspace')}
        onOpenPortal={() => switchSurface('client-portal')}
      />
    );
  }

  // Full-screen Client Portal Surface
  if (surface === 'client-portal') {
    return (
      <div className="min-h-screen bg-ms-canvas text-ms-ink">
        <ClientPortalSurface
          workspaceId={activeWorkspace.id}
          clients={wsClients}
          selectedClientId={portalClientId}
          onSelectClientId={setPortalClientId}
          shareGrants={wsShareGrants}
          parcels={workspaceParcels}
          projects={wsProjects}
          areaUnit={areaUnit}
          onAddShareComment={handleAddShareComment}
          onReturnToWorkspace={() => switchSurface('workspace')}
        />
      </div>
    );
  }

  // Full-screen Platform Operator Console Surface
  if (surface === 'platform-operator') {
    return (
      <div className="min-h-screen bg-ms-canvas text-ms-ink p-3 md:p-5">
        <PlatformOperatorSurface
          currentRole={currentRole}
          workspaces={platformState.workspaces}
          modules={platformState.modules}
          members={platformState.members}
          auditEvents={platformState.auditEvents}
          onToggleModule={(moduleKey) => {
            setPlatformState((prev) => ({
              ...prev,
              modules: prev.modules.map((m) =>
                m.key === moduleKey ? { ...m, enabled: !m.enabled } : m
              ),
            }));
          }}
          onUpdateModuleTier={(moduleKey, tier: SaasTierId) => {
            setPlatformState((prev) => ({
              ...prev,
              modules: prev.modules.map((m) =>
                m.key === moduleKey ? { ...m, minTier: tier } : m
              ),
            }));
          }}
          onUpdateWorkspaceTier={(wsId, tier: SaasTierId) => {
            setPlatformState((prev) => ({
              ...prev,
              workspaces: prev.workspaces.map((w) => (w.id === wsId ? { ...w, tier } : w)),
            }));
          }}
          onCreateWorkspace={(workspace: WorkspaceTenant) => {
            setPlatformState((prev) => ({
              ...prev,
              workspaces: [...prev.workspaces, workspace],
            }));
            appendAudit('operator.workspace_created', 'workspace', workspace.id, `Created tenant "${workspace.name}".`);
          }}
          onToggleWorkspaceStatus={(wsId: string) => {
            setPlatformState((prev) => ({
              ...prev,
              workspaces: prev.workspaces.map((w) =>
                w.id === wsId
                  ? { ...w, status: w.status === 'active' ? 'suspended' : 'active' }
                  : w
              ),
            }));
          }}
          onReturnToWorkspace={() => switchSurface('workspace')}
        />
      </div>
    );
  }

  // Access check & entitlement for active route
  const routeBreadcrumb = ROUTE_BREADCRUMBS[route];
  const roleCheck = checkRouteRoleAccess(currentRole, route);
  const currentModuleRecord = platformState.modules.find(
    (m) => m.key === routeBreadcrumb.moduleKey
  );
  const moduleEntitled = currentModuleRecord
    ? isModuleEntitled(currentModuleRecord, activeWorkspace.tier).entitled
    : true;

  const canEditSurvey = hasPermission(currentRole, 'survey.edit');
  const canManageProjects = hasPermission(currentRole, 'projects.manage');
  const canManageSharing = hasPermission(currentRole, 'sharing.manage');
  const canApproveQuality = hasPermission(currentRole, 'survey.approve');
  const canReadAudit = hasPermission(currentRole, 'audit.read');
  const canManageApiKeys = hasPermission(currentRole, 'api_keys.manage');

  return (
    <div className="min-h-screen flex bg-ms-canvas text-ms-ink">
      {/* Hidden local file import input */}
      <input
        ref={importInputRef}
        type="file"
        accept=".geojson,.json,.kml,.csv,.zip"
        className="hidden"
        onChange={handleLocalFileSelected}
      />

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Persistent Left Navigation Rail */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen bg-ms-rail-bg text-ms-rail-text flex flex-col shrink-0 transition-all duration-150 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${sidebarCollapsed ? 'w-14' : 'w-56'}`}
      >
        {/* Rail Header */}
        <div className="h-11 px-2.5 flex items-center justify-between bg-[#131922] shrink-0">
          <button
            type="button"
            onClick={() => navigateRoute('dashboard')}
            className="flex items-center gap-2 min-w-0 text-left"
          >
            <MarkstoneLogo size="sm" compact={sidebarCollapsed} />
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1 text-ms-rail-muted hover:text-ms-rail-text hover:bg-ms-rail-hover"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftClose className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-ms-rail-muted hover:text-ms-rail-text"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto py-2 px-1.5 space-y-2.5">
          {SIDEBAR_GROUPS.map((grp) => (
            <div key={grp.group} className="space-y-0.5">
              {!sidebarCollapsed && (
                <div className="px-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-ms-rail-muted">
                  {grp.group}
                </div>
              )}
              {grp.items.map((item) => {
                const Icon = item.icon;
                const active = item.matchRoutes
                  ? item.matchRoutes.includes(route)
                  : route === item.id;
                const modRecord = platformState.modules.find((m) => m.key === item.moduleKey);
                const entitled = modRecord
                  ? isModuleEntitled(modRecord, activeWorkspace.tier).entitled
                  : true;
                const access = checkRouteRoleAccess(currentRole, item.id);
                const locked = !entitled || !access.allowed;

                return (
                  <button
                    key={item.id}
                    type="button"
                    title={sidebarCollapsed ? item.label : undefined}
                    onClick={() => navigateRoute(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 text-[12px] transition-colors ${
                      active
                        ? 'bg-ms-rail-active text-white font-medium'
                        : 'text-ms-rail-text/85 hover:bg-ms-rail-hover hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-white' : 'text-ms-rail-muted'
                        }`}
                      />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!sidebarCollapsed && locked && (
                      <Lock className="w-3 h-3 text-ms-rail-muted shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Rail Footer: Surface & Context Quick Switch */}
        <div className="p-2 bg-[#131922] space-y-1 shrink-0">
          {!sidebarCollapsed ? (
            <>
              <button
                type="button"
                onClick={() => setWorkspaceModalOpen(true)}
                className="w-full text-left px-2 py-1.5 bg-ms-rail-hover hover:bg-white/10 transition-colors"
              >
                <div className="text-[11px] font-semibold text-ms-rail-text truncate">
                  {activeWorkspace.name}
                </div>
                <div className="text-[10px] font-mono text-ms-rail-muted truncate">
                  {ROLE_LABELS[currentRole]} · {activeWorkspace.tier}
                </div>
              </button>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => switchSurface('client-portal')}
                  className="px-2 py-1 text-[10.5px] text-ms-rail-muted hover:text-white hover:bg-ms-rail-hover flex items-center justify-center gap-1"
                >
                  <Users className="w-3 h-3" />
                  Portal
                </button>
                <button
                  type="button"
                  onClick={() => switchSurface('public')}
                  className="px-2 py-1 text-[10.5px] text-ms-rail-muted hover:text-white hover:bg-ms-rail-hover flex items-center justify-center gap-1"
                >
                  <Globe className="w-3 h-3" />
                  Public
                </button>
              </div>
              {isPlatformOperator(currentRole) && (
                <button
                  type="button"
                  onClick={() => switchSurface('platform-operator')}
                  className="w-full px-2 py-1 text-[10.5px] bg-ms-brand/25 text-ms-rail-text hover:bg-ms-brand/40 flex items-center justify-center gap-1"
                >
                  <Shield className="w-3 h-3" />
                  Platform Operator Console
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setWorkspaceModalOpen(true)}
              title="Workspace & Role Settings"
              className="w-full p-1.5 flex justify-center text-ms-rail-muted hover:text-white hover:bg-ms-rail-hover"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Compact Topbar */}
        <header className="no-print sticky top-0 z-30 h-11 bg-ms-surface px-3 flex items-center justify-between gap-2 shadow-[0_1px_2px_rgba(20,28,39,0.05)]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-ms-secondary hover:bg-ms-surface-hover"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-[12px] min-w-0">
              <button
                type="button"
                onClick={() => navigateRoute(routeBreadcrumb.sectionRoute)}
                className="text-ms-muted hover:text-ms-ink hidden sm:inline truncate"
              >
                {routeBreadcrumb.section}
              </button>
              <span className="text-ms-muted hidden sm:inline">/</span>
              <span className="font-semibold text-ms-ink truncate">{routeBreadcrumb.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="h-7 px-2 bg-ms-surface-secondary hover:bg-ms-surface-hover text-[11.5px] text-ms-secondary flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Search…</span>
              <kbd className="hidden sm:inline font-mono text-[10px] text-ms-muted">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={() => setWorkspaceModalOpen(true)}
              title="Workspace, Role & Units"
              className="h-7 px-2 bg-ms-surface-secondary hover:bg-ms-surface-hover text-[11.5px] text-ms-ink hidden sm:flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-ms-brand" />
              <span className="max-w-[120px] truncate">{activeWorkspace.name}</span>
              <span className="font-mono text-[10px] text-ms-muted uppercase">{areaUnit}</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkTheme((d) => !d)}
              title={darkTheme ? 'Switch to Light Concrete' : 'Switch to High-Contrast Field Dark'}
              aria-label="Toggle theme"
              className="h-7 w-7 flex items-center justify-center bg-ms-surface-secondary hover:bg-ms-surface-hover text-ms-secondary hover:text-ms-ink"
            >
              {darkTheme ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              title="Workspace Alerts"
              aria-label="Open notifications"
              className="relative h-7 w-7 flex items-center justify-center bg-ms-surface-secondary hover:bg-ms-surface-hover text-ms-secondary hover:text-ms-ink"
            >
              <Bell className="w-3.5 h-3.5" />
              {workspaceNotifications.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-3.5 px-1 bg-ms-error text-white text-[9px] font-bold flex items-center justify-center">
                  {workspaceNotifications.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              title="Keyboard Shortcuts & Field Guide (?)"
              aria-label="Open help"
              className="h-7 w-7 flex items-center justify-center bg-ms-surface-secondary hover:bg-ms-surface-hover text-ms-secondary hover:text-ms-ink"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              title="Account & PostgreSQL Cloud Sync"
              className="h-7 px-2 bg-ms-surface-secondary hover:bg-ms-surface-hover text-[11.5px] text-ms-ink flex items-center gap-1.5"
            >
              <UserIcon className="w-3.5 h-3.5 text-ms-brand" />
              <span className="hidden md:inline max-w-[110px] truncate">
                {authUser?.displayName || authUser?.email || 'Account'}
              </span>
            </button>
          </div>
        </header>

        {/* Global Notices */}
        {mapsQuotaExceeded && (
          <div className="no-print px-3 pt-2">
            <NoticeBanner tone="warning">
              Satellite imagery quota reached for the demo key. Switched map geometry tools to local
              WGS84 vector precision mode.
            </NoticeBanner>
          </div>
        )}
        {notice && (
          <div className="no-print px-3 pt-2 flex items-center justify-between gap-2">
            <NoticeBanner tone={notice.tone} className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <span>{notice.text}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="text-ms-muted hover:text-ms-ink p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </NoticeBanner>
          </div>
        )}

        {/* Active Module Workspace Area */}
        <main className="flex-1 p-2.5 md:p-3 min-w-0">
          {!roleCheck.allowed ? (
            <div className="bg-ms-surface p-8 text-center space-y-2.5 max-w-lg mx-auto my-6">
              <Lock className="w-6 h-6 text-ms-error mx-auto" />
              <h2 className="text-[15px] font-bold text-ms-ink">Role Access Restricted</h2>
              <p className="text-[12.5px] text-ms-secondary">
                Current role <strong className="text-ms-ink">{ROLE_LABELS[currentRole]}</strong>{' '}
                lacks the <code className="font-mono">{roleCheck.requiredPermission}</code>{' '}
                permission required for {routeBreadcrumb.label}.
              </p>
              <div className="flex justify-center gap-2 pt-1">
                <Button size="sm" variant="primary" onClick={() => setWorkspaceModalOpen(true)}>
                  Switch Role / Context
                </Button>
                <Button size="sm" variant="secondary" onClick={() => navigateRoute('dashboard')}>
                  Return to Dashboard
                </Button>
              </div>
            </div>
          ) : !moduleEntitled && currentModuleRecord ? (
            <div className="bg-ms-surface p-8 text-center space-y-2.5 max-w-lg mx-auto my-6">
              <Lock className="w-6 h-6 text-ms-warning mx-auto" />
              <h2 className="text-[15px] font-bold text-ms-ink">
                Upgrade Required for {currentModuleRecord.name}
              </h2>
              <p className="text-[12.5px] text-ms-secondary">
                Workspace <strong className="text-ms-ink">{activeWorkspace.name}</strong> is on the{' '}
                <strong className="text-ms-ink">{activeWorkspace.tier}</strong> plan. This module
                requires <strong className="text-ms-ink">{currentModuleRecord.minTier}</strong> or
                higher.
              </p>
              <div className="flex justify-center gap-2 pt-1">
                <Button size="sm" variant="primary" onClick={() => navigateRoute('ops-billing')}>
                  View Subscription Plans
                </Button>
                <Button size="sm" variant="secondary" onClick={() => navigateRoute('dashboard')}>
                  Back to Dashboard
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* 1. DASHBOARD */}
              {route === 'dashboard' && (
                <SurveyDashboardWorkspace
                  workspaceId={activeWorkspace.id}
                  parcels={workspaceParcels}
                  qualityReviews={wsQualityReviews}
                  auditEvents={wsAuditEvents}
                  syncConflicts={wsSyncConflicts}
                  lastCloudSyncUtc={platformState.lastCloudSyncUtc}
                  onSyncNow={async () => {
                    await handlePushCloudSync();
                  }}
                  syncBusy={syncBusy}
                  workspaceName={activeWorkspace.name}
                  workspaceTier={activeWorkspace.tier}
                  areaUnit={areaUnit}
                  shapefileExportCount={shapefileExportCount}
                  apiCallCount={apiCallCount}
                  dataRevisionKey={dataRevisionKey}
                  onNavigate={(target: DashboardRouteTarget) => navigateRoute(target)}
                  onOpenParcel={(id) => {
                    handleSelectParcel(id);
                    navigateRoute('plots');
                  }}
                  onOpenSubdivision={(id) => {
                    handleSelectParcel(id);
                    navigateRoute('subdivision');
                  }}
                  onOpenPrintPlan={(id) => {
                    handleSelectParcel(id);
                    setReviewInitialTab('print');
                    navigateRoute('review');
                  }}
                />
              )}

              {/* 2. PLOTS & SATELLITE GIS */}
              {route === 'plots' && (
                <div className="space-y-2">
                  {/* Mobile Pane Switcher */}
                  <div className="flex lg:hidden bg-ms-surface p-1 gap-1">
                    {(['list', 'map', 'inspector'] as const).map((pane) => (
                      <button
                        key={pane}
                        type="button"
                        onClick={() => setMobilePlotsPane(pane)}
                        className={`flex-1 py-1 text-[11.5px] font-medium capitalize ${
                          mobilePlotsPane === pane
                            ? 'bg-ms-brand text-white'
                            : 'bg-ms-surface-secondary text-ms-secondary'
                        }`}
                      >
                        {pane === 'list' ? `Parcels (${filteredParcels.length})` : pane}
                      </button>
                    ))}
                  </div>

                  {/* Desktop Workspace Bar */}
                  <div className="bg-ms-surface px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowPortfolioDrawer((v) => !v)}
                        className={`hidden lg:inline-flex items-center gap-1 px-2 py-1 text-[11.5px] ${
                          showPortfolioDrawer
                            ? 'bg-ms-surface-secondary text-ms-ink font-medium'
                            : 'text-ms-secondary hover:bg-ms-surface-hover'
                        }`}
                      >
                        <PanelLeft className="w-3.5 h-3.5" />
                        Portfolio ({filteredParcels.length})
                      </button>
                      <div className="flex bg-ms-surface-secondary p-0.5">
                        <button
                          type="button"
                          onClick={() => setPlotsMapView('satellite')}
                          className={`px-2 py-0.5 text-[11.5px] font-medium ${
                            plotsMapView === 'satellite'
                              ? 'bg-ms-brand text-white'
                              : 'text-ms-secondary hover:text-ms-ink'
                          }`}
                        >
                          Satellite GIS
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlotsMapView('vector')}
                          className={`px-2 py-0.5 text-[11.5px] font-medium ${
                            plotsMapView === 'vector'
                              ? 'bg-ms-brand text-white'
                              : 'text-ms-secondary hover:text-ms-ink'
                          }`}
                        >
                          CAD Vector
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {canEditSurvey && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            setEditingParcel(null);
                            navigateRoute('field');
                          }}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          New Capture
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => importInputRef.current?.click()}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Import File
                      </Button>
                      <button
                        type="button"
                        onClick={() => setShowInspectorDrawer((v) => !v)}
                        className={`hidden lg:inline-flex items-center gap-1 px-2 py-1 text-[11.5px] ${
                          showInspectorDrawer
                            ? 'bg-ms-surface-secondary text-ms-ink font-medium'
                            : 'text-ms-secondary hover:bg-ms-surface-hover'
                        }`}
                      >
                        <PanelRight className="w-3.5 h-3.5" />
                        Inspector
                      </button>
                    </div>
                  </div>

                  {/* Three-Pane GIS Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
                    {/* Left: Parcel Portfolio List */}
                    <section
                      className={`${
                        mobilePlotsPane === 'list' ? 'block' : 'hidden'
                      } ${showPortfolioDrawer ? 'lg:block lg:col-span-3' : 'lg:hidden'} bg-ms-surface p-2.5 space-y-2`}
                    >
                      <div className="space-y-1.5">
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Filter alias, location, ref…"
                          className="w-full h-7 px-2 text-[12px] text-ms-ink"
                        />
                        <div className="flex items-center gap-1.5">
                          <select
                            value={methodFilter}
                            onChange={(e) => setMethodFilter(e.target.value as 'all' | ParcelMethod)}
                            className="flex-1 h-7 px-1.5 text-[11px] text-ms-ink"
                          >
                            <option value="all">All Methods</option>
                            <option value="walk">GNSS Walk</option>
                            <option value="gps">GNSS Point</option>
                            <option value="external">External RTK</option>
                            <option value="map">Map Drawn</option>
                            <option value="manual">Manual Coords</option>
                            <option value="traverse">Traverse</option>
                            <option value="import">Imported File</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => setShowArchived((a) => !a)}
                            className={`h-7 px-2 text-[11px] flex items-center gap-1 ${
                              showArchived
                                ? 'bg-ms-brand text-white'
                                : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
                            }`}
                          >
                            <Archive className="w-3 h-3" />
                            Arch
                          </button>
                        </div>
                      </div>

                      <div className="max-h-[68vh] overflow-y-auto space-y-1">
                        {filteredParcels.length === 0 ? (
                          <div className="p-4 text-center text-[11.5px] text-ms-muted bg-ms-surface-secondary">
                            No parcels match current filters.
                          </div>
                        ) : (
                          filteredParcels.map((p) => {
                            const isSel = selectedParcel?.id === p.id;
                            return (
                              <div
                                key={p.id}
                                className={`p-2 transition-colors ${
                                  isSel
                                    ? 'bg-ms-brand-subtle'
                                    : 'bg-ms-surface-secondary hover:bg-ms-surface-hover'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSelectParcel(p.id);
                                    setMobilePlotsPane('map');
                                  }}
                                  className="w-full text-left space-y-0.5"
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="text-[12px] font-semibold text-ms-ink truncate">
                                      {p.revision.alias}
                                    </span>
                                    <span className="font-mono text-[10.5px] font-semibold text-ms-brand shrink-0">
                                      {formatArea(p.revision.metrics.netM2, areaUnit)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1 text-[10.5px] text-ms-muted">
                                    <span className="truncate">
                                      {p.metadata?.location || p.sourceLabel}
                                    </span>
                                    <StatusIndicator
                                      status={p.metadata?.archived ? 'archived' : 'active'}
                                      label={p.metadata?.archived ? 'Archived' : 'Active'}
                                    />
                                  </div>
                                </button>
                                <div className="flex items-center justify-end gap-1 pt-1 mt-1 border-t border-black/5">
                                  {canEditSurvey && (
                                    <button
                                      type="button"
                                      title="Edit in Field Capture"
                                      onClick={() => {
                                        setEditingParcel(p);
                                        navigateRoute('field');
                                      }}
                                      className="p-1 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    title="Duplicate parcel"
                                    onClick={() => handleDuplicateParcel(p)}
                                    className="p-1 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title={p.metadata?.archived ? 'Unarchive' : 'Archive'}
                                    onClick={() => handleToggleArchive(p.id)}
                                    className="p-1 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface"
                                  >
                                    {p.metadata?.archived ? (
                                      <RotateCcw className="w-3 h-3" />
                                    ) : (
                                      <Archive className="w-3 h-3" />
                                    )}
                                  </button>
                                  {p.origin !== 'synthetic-fixture' && canEditSurvey && (
                                    <button
                                      type="button"
                                      title="Delete parcel"
                                      onClick={() => setConfirmDeleteId(p.id)}
                                      className="p-1 text-ms-error hover:bg-ms-surface"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </section>

                    {/* Center: Map or Vector Canvas */}
                    <section
                      className={`${
                        mobilePlotsPane === 'map' ? 'block' : 'hidden lg:block'
                      } ${
                        showPortfolioDrawer && showInspectorDrawer
                          ? 'lg:col-span-5'
                          : showPortfolioDrawer || showInspectorDrawer
                            ? 'lg:col-span-8'
                            : 'lg:col-span-12'
                      }`}
                    >
                      {plotsMapView === 'satellite' && !mapsQuotaExceeded ? (
                        <SatelliteGisMap
                          parcels={workspaceParcels}
                          selectedParcelId={selectedParcel?.id ?? ''}
                          selectedAnalysis={selectedAnalysis}
                          compareRevision={compareRevision}
                          mapLayers={wsMapLayers}
                          surveyPoints={wsSurveyPoints}
                          areaUnit={areaUnit}
                          lengthUnit={lengthUnit}
                          onSelectParcel={handleSelectParcel}
                          onCreateDrawnParcel={canEditSurvey ? handleCreateDrawnParcel : undefined}
                        />
                      ) : (
                        <ParcelVectorCanvas
                          parcels={workspaceParcels}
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
                    </section>

                    {/* Right: Parcel Inspector */}
                    <section
                      className={`${
                        mobilePlotsPane === 'inspector' ? 'block' : 'hidden'
                      } ${showInspectorDrawer ? 'lg:block lg:col-span-4' : 'lg:hidden'}`}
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
                          linkedProperty={linkedPropertyForSelected}
                          onAreaUnitChange={setAreaUnit}
                          onLengthUnitChange={setLengthUnit}
                          onSelectEdge={setSelectedEdgeId}
                          onFocusPart={setFocusPartIndex}
                          onSelectRevision={setSelectedRevisionId}
                          onToggleCompareRevision={setCompareRevisionId}
                          onEditInField={(p) => {
                            setEditingParcel(p);
                            navigateRoute('field');
                          }}
                          onOpenPrintPlan={(p) => {
                            handleSelectParcel(p.id);
                            setReviewInitialTab('print');
                            navigateRoute('review');
                          }}
                          onOpenProperty={(propId) => {
                            setSelectedPropertyId(propId);
                            navigateRoute('properties');
                          }}
                          onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                          onDxfExported={() =>
                            appendAudit(
                              'export.dxf',
                              'parcel',
                              selectedParcel.id,
                              `Exported AutoCAD DXF for "${selectedParcel.revision.alias}".`
                            )
                          }
                        />
                      ) : (
                        <EmptyState
                          icon={<FolderOpen className="w-5 h-5" />}
                          title="No parcel selected"
                          description="Select a parcel from the portfolio or capture a new boundary."
                        />
                      )}
                    </section>
                  </div>
                </div>
              )}

              {/* 3. FIELD CAPTURE & GNSS */}
              {route === 'field' && (
                <FieldCaptureWorkspace
                  editingParcel={editingParcel}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  defaultGnssGateM={preferences.gnssGateM}
                  onSaveParcel={handleSaveFieldParcel}
                  onCancelEdit={() => {
                    setEditingParcel(null);
                    setHasUnsavedChanges(false);
                    navigateRoute('plots');
                  }}
                  onDirtyChange={setHasUnsavedChanges}
                />
              )}

              {/* 4. POINTS & BEACONS REGISTRY */}
              {route === 'points' && (
                <SurveyPointsWorkspace
                  platform={platformState}
                  parcels={workspaceParcels}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  onUpdatePlatform={setPlatformState}
                />
              )}

              {/* 5. COGO & GEODESY HUB */}
              {route === 'cogo' && (
                <CogoToolsWorkspace
                  parcels={workspaceParcels}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  onCommitParcelRevision={handleCommitCogoRevision}
                />
              )}

              {/* 6. MAP LAYERS & OFFLINE PACKS */}
              {route === 'layers' && (
                <MapLayersWorkspace
                  platform={platformState}
                  parcels={workspaceParcels}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  onUpdatePlatform={setPlatformState}
                />
              )}

              {/* 7. SUBDIVISION & ROAD ACCESS */}
              {route === 'subdivision' && (
                <SubdivisionWorkspace
                  parcels={workspaceParcels}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  properties={wsProperties}
                  onSelectParcel={handleSelectParcel}
                  onCommitLotsToPortfolio={handleCommitLotsToPortfolio}
                  onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                />
              )}

              {/* 8. QUALITY & SYNC / CONFLICTS / AUDIT */}
              {(route === 'quality' || route === 'sync-audit') && (
                <QualitySyncWorkspace
                  workspaceId={activeWorkspace.id}
                  initialTab={route === 'sync-audit' ? 'sync-audit' : 'quality'}
                  onTabChange={(tab) => navigateRoute(tab === 'sync-audit' ? 'sync-audit' : 'quality')}
                  parcels={workspaceParcels}
                  deletedParcels={deletedParcels}
                  areaUnit={areaUnit}
                  reviews={wsQualityReviews}
                  auditEvents={wsAuditEvents}
                  syncConflicts={wsSyncConflicts}
                  workspaceSettings={activeWorkspace.settings}
                  currentRole={currentRole}
                  actorName={actorDisplayName}
                  canApprove={canApproveQuality}
                  canReadAudit={canReadAudit}
                  isSignedIn={Boolean(authUser)}
                  lastCloudSyncUtc={platformState.lastCloudSyncUtc}
                  syncBusy={syncBusy}
                  onRecordReview={(rev) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      qualityReviews: [rev, ...prev.qualityReviews],
                    }));
                    appendAudit(
                      `quality.${rev.status}`,
                      'parcel',
                      rev.parcelId,
                      `Recorded QA status "${rev.status}" for "${rev.parcelAlias}".`
                    );
                  }}
                  onPushCloudSync={() => handlePushCloudSync()}
                  onPullCloudSync={handlePullCloudSync}
                  onResolveConflict={handleResolveConflict}
                  onRestoreDeletedParcel={handleRestoreDeletedParcel}
                  onOpenBackupSettings={() => {
                    setReviewInitialTab('settings');
                    navigateRoute('review');
                  }}
                />
              )}

              {/* 9. PROPERTIES & TITLES */}
              {route === 'properties' && (
                <PropertiesWorkspace
                  workspaceId={activeWorkspace.id}
                  properties={wsProperties}
                  parcels={workspaceParcels}
                  areaUnit={areaUnit}
                  actorName={actorDisplayName}
                  canManage={canManageProjects}
                  selectedPropertyId={selectedPropertyId}
                  onSelectProperty={setSelectedPropertyId}
                  onDirtyChange={setHasUnsavedChanges}
                  onAddProperty={(prop) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      properties: [prop, ...prev.properties],
                    }));
                    setSelectedPropertyId(prop.id);
                    appendAudit('property.created', 'property', prop.id, `Created property dossier "${prop.title}".`);
                  }}
                  onUpdateProperty={(prop) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      properties: prev.properties.map((x) => (x.id === prop.id ? prop : x)),
                    }));
                    appendAudit('property.updated', 'property', prop.id, `Updated property dossier "${prop.title}".`);
                  }}
                  onDeleteProperty={(id) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      properties: prev.properties.filter((x) => x.id !== id),
                    }));
                    appendAudit('property.deleted', 'property', id, `Removed property dossier ${id}.`);
                  }}
                  onOpenParcel={(parcelId) => {
                    handleSelectParcel(parcelId);
                    navigateRoute('plots');
                  }}
                />
              )}

              {/* 10. DOCUMENTS & EVIDENCE LIBRARY */}
              {route === 'documents' && (
                <DocumentsLibraryWorkspace
                  platform={platformState}
                  onUpdatePlatform={setPlatformState}
                />
              )}

              {/* 11. PROJECTS, CLIENTS & SHARING */}
              {route === 'projects' && (
                <ProjectsClientsWorkspace
                  workspaceId={activeWorkspace.id}
                  projects={wsProjects}
                  clients={wsClients}
                  properties={wsProperties}
                  parcels={workspaceParcels}
                  shareGrants={wsShareGrants}
                  actorName={actorDisplayName}
                  canManageProjects={canManageProjects}
                  canManageSharing={canManageSharing}
                  onDirtyChange={setHasUnsavedChanges}
                  onAddProject={(proj) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      projects: [proj, ...prev.projects],
                    }));
                    appendAudit('project.created', 'project', proj.id, `Created project "${proj.title}".`);
                  }}
                  onUpdateProject={(proj) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      projects: prev.projects.map((p) => (p.id === proj.id ? proj : p)),
                    }));
                  }}
                  onDeleteProject={(id) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      projects: prev.projects.filter((p) => p.id !== id),
                    }));
                    appendAudit('project.deleted', 'project', id, `Deleted project ${id}.`);
                  }}
                  onAddClient={(cli) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      clients: [cli, ...prev.clients],
                    }));
                    appendAudit('client.created', 'client', cli.id, `Added client "${cli.name}".`);
                  }}
                  onUpdateClient={(cli) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      clients: prev.clients.map((c) => (c.id === cli.id ? cli : c)),
                    }));
                  }}
                  onDeleteClient={(id) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      clients: prev.clients.filter((c) => c.id !== id),
                    }));
                    appendAudit('client.deleted', 'client', id, `Removed client ${id}.`);
                  }}
                  onGrantShare={(grant) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      shareGrants: [grant, ...prev.shareGrants],
                    }));
                    appendAudit(
                      'share.granted',
                      'share_grant',
                      grant.id,
                      `Shared "${grant.parcelAlias}" with ${grant.clientName}.`
                    );
                  }}
                  onRevokeShare={(grantId) => {
                    const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
                    setPlatformState((prev) => ({
                      ...prev,
                      shareGrants: prev.shareGrants.map((g) =>
                        g.id === grantId ? { ...g, status: 'revoked', revokedAt: ts } : g
                      ),
                    }));
                    appendAudit('share.revoked', 'share_grant', grantId, `Revoked share grant ${grantId}.`);
                  }}
                  onOpenClientPortal={(clientId) => {
                    setPortalClientId(clientId);
                    switchSurface('client-portal');
                  }}
                />
              )}

              {/* 12. JOBS, INVOICING & BILLING */}
              {(route === 'ops-jobs' || route === 'ops-invoicing' || route === 'ops-billing') && (
                <SaasOperationsWorkspace
                  workspaceId={activeWorkspace.id}
                  workspaceSettings={activeWorkspace.settings}
                  parcels={workspaceParcels}
                  clients={wsClients}
                  projects={wsProjects}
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
                  onTabChange={(tab) =>
                    navigateRoute(
                      tab === 'invoicing'
                        ? 'ops-invoicing'
                        : tab === 'billing'
                          ? 'ops-billing'
                          : 'ops-jobs'
                    )
                  }
                  onOperationsChange={() => setDataRevisionKey((k) => k + 1)}
                  onOpenParcel={(parcelId) => {
                    handleSelectParcel(parcelId);
                    navigateRoute('plots');
                  }}
                  onOpenSubdivision={(parcelId) => {
                    handleSelectParcel(parcelId);
                    navigateRoute('subdivision');
                  }}
                />
              )}

              {/* 13. API, WEBHOOKS & SHAPEFILE / DXF STUDIO */}
              {(route === 'gis-shapefiles' || route === 'gis-api' || route === 'gis-webhooks') && (
                <ApiGisHubWorkspace
                  workspaceId={activeWorkspace.id}
                  parcels={workspaceParcels}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  areaUnit={areaUnit}
                  initialTab={
                    route === 'gis-shapefiles'
                      ? 'shapefiles'
                      : route === 'gis-webhooks'
                        ? 'webhooks'
                        : 'api'
                  }
                  onTabChange={(tab) =>
                    navigateRoute(
                      tab === 'shapefiles'
                        ? 'gis-shapefiles'
                        : tab === 'webhooks'
                          ? 'gis-webhooks'
                          : 'gis-api'
                    )
                  }
                  canManageApiKeys={canManageApiKeys}
                  onImportRevisions={handleImportRevisions}
                  onApiActivity={() => setApiCallCount((c) => c + 1)}
                  onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                  onAuditRecord={appendAudit}
                  onOpenReviewWorkspace={(tab) => {
                    if (tab) setReviewInitialTab(tab);
                    navigateRoute('review');
                  }}
                />
              )}

              {/* 14. REPORTS, DEED PLAN PRINTING & VALIDATION */}
              {route === 'review' && selectedParcel && selectedAnalysis && (
                <ReviewWorkspace
                  parcel={selectedParcel}
                  allParcels={workspaceParcels}
                  analysis={selectedAnalysis}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  preferences={preferences}
                  workspaceSettings={activeWorkspace.settings}
                  onUpdatePreferences={(next) => {
                    setPreferences(next);
                    setAreaUnit(next.areaUnit);
                    setLengthUnit(next.lengthUnit);
                    savePreferences(next);
                  }}
                  onRestoreBackup={(restored, summary) => {
                    setParcels(restored);
                    if (restored[0]) handleSelectParcel(restored[0].id);
                    appendAudit('backup.restored', 'workspace', activeWorkspace.id, summary);
                    setNotice({ tone: 'success', text: summary });
                  }}
                  initialTab={reviewInitialTab}
                />
              )}

              {/* 15. TEAM & STAFF / WORKSPACE SETTINGS */}
              {(route === 'team' || route === 'settings') && (
                <TeamSettingsWorkspace
                  mode={route === 'team' ? 'team' : 'settings'}
                  platform={platformState}
                  onUpdatePlatform={setPlatformState}
                  onSyncPush={async () => {
                    await handlePushCloudSync();
                  }}
                  onSyncPull={async () => {
                    await handlePullCloudSync();
                  }}
                  syncBusy={syncBusy}
                  userEmail={authUser?.email ?? null}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals & Overlays */}
      <QuickCommandModal
        open={commandOpen}
        parcels={workspaceParcels}
        properties={wsProperties}
        projects={wsProjects}
        clients={wsClients}
        jobs={wsJobsForSearch}
        modules={commandModules}
        areaUnit={areaUnit}
        onClose={() => setCommandOpen(false)}
        onSelectParcel={(id) => {
          handleSelectParcel(id);
          navigateRoute('plots');
        }}
        onSelectProperty={(id) => {
          setSelectedPropertyId(id);
          navigateRoute('properties');
        }}
        onNavigateRoute={navigateRoute}
      />

      <WorkspaceContextModal
        open={workspaceModalOpen}
        workspaces={platformState.workspaces}
        activeWorkspaceId={activeWorkspace.id}
        currentRole={currentRole}
        surface={surface}
        areaUnit={areaUnit}
        lengthUnit={lengthUnit}
        onSelectWorkspace={setActiveWorkspaceId}
        onSelectRole={setCurrentRole}
        onSelectSurface={switchSurface}
        onChangeAreaUnit={setAreaUnit}
        onChangeLengthUnit={setLengthUnit}
        onClose={() => setWorkspaceModalOpen(false)}
      />

      <NotificationsDrawer
        open={notificationsOpen}
        notifications={workspaceNotifications}
        onClose={() => setNotificationsOpen(false)}
        onNavigateRoute={navigateRoute}
      />

      <KeyboardShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      <AuthAccountModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        user={authUser}
        activeRole={currentRole}
        workspaceName={activeWorkspace.name}
        lastCloudSyncUtc={platformState.lastCloudSyncUtc}
        syncBusy={syncBusy}
        onSyncPush={async () => {
          await handlePushCloudSync();
        }}
        onSyncPull={async () => {
          await handlePullCloudSync();
        }}
      />

      <UnsavedChangesModal
        open={Boolean(pendingNavAction)}
        contextLabel={pendingNavAction?.label ?? 'Active Form'}
        onStay={() => setPendingNavAction(null)}
        onDiscard={() => {
          const run = pendingNavAction?.run;
          setHasUnsavedChanges(false);
          setPendingNavAction(null);
          run?.();
        }}
      />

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

      {confirmDeleteId && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            className="bg-ms-surface max-w-sm w-full p-4 space-y-3 shadow-[0_12px_32px_rgba(20,28,39,0.16)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-[14px] font-bold text-ms-ink">Move parcel to tombstones?</h2>
            <p className="text-[12px] text-ms-secondary">
              This removes the parcel from active views while preserving a recoverable tombstone
              under Sync, Conflicts &amp; Audit.
            </p>
            <div className="flex justify-end gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setConfirmDeleteId(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => handleDeleteConfirmed(confirmDeleteId)}
              >
                Move to Tombstone
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
