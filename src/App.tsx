import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  Bell,
  Briefcase,
  Building,
  Calculator,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  Edit3,
  FileOutput,
  FolderOpen,
  Globe,
  HelpCircle,
  Landmark,
  LayoutDashboard,
  Lock,
  Map as MapIcon,
  Menu,
  Moon,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings,
  Share2,
  Sun,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { AuthAccountModal } from './components/AuthAccountModal';
import { ClientDetailWorkspace } from './components/ClientDetailWorkspace';
import { CogoToolsWorkspace } from './components/CogoToolsWorkspace';
import { DeveloperWorkspace } from './components/DeveloperWorkspace';
import { ImportPreviewModal } from './components/ImportPreviewModal';
import { LandRegisterWorkspace } from './components/LandRegisterWorkspace';
import { MapExplorerWorkspace } from './components/MapExplorerWorkspace';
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
import { ProjectDetailWorkspace } from './components/ProjectDetailWorkspace';
import { PublicLandingSurface } from './components/PublicLandingSurface';
import { ReportsHubWorkspace } from './components/ReportsHubWorkspace';
import { SatelliteGisMap, type RemotePlotMetadata } from './components/SatelliteGisMap';
import { SettingsHubWorkspace } from './components/SettingsHubWorkspace';
import { SubdivisionWorkspace } from './components/SubdivisionWorkspace';
import {
  ClientPortalSurface,
  PlatformOperatorSurface,
} from './components/SurfacesWorkspace';
import { SurveyDashboardWorkspace } from './components/SurveyDashboardWorkspace';
import { SurveyPointsWorkspace } from './components/SurveyPointsWorkspace';
import { SurveyRecordWorkspace } from './components/SurveyRecordWorkspace';
import {
  ContextMenuButton,
  useMarkstoneContextMenu,
  type ContextMenuItem,
} from './components/ui/ContextMenu';
import {
  Button,
  EmptyState,
  MarkstoneLogo,
  NoticeBanner,
  StatusIndicator,
} from './components/ui/DesignSystem';
import { SYNTHETIC_PARCELS } from './data/fixtures';
import type { PersistedVertexLockMeta } from './engine/boundaryEditor';
import {
  applyOperationAcknowledgements,
  computeEntityVersionMap,
  pullWorkspaceSnapshot,
  pushWorkspaceSnapshot,
} from './engine/cloudSyncClient';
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
  buildCanonicalHash,
  buildContextualBreadcrumbs,
  getActiveSidebarDestination,
  getSidebarDestinations,
  isNavV2Enabled,
  parseCanonicalHash,
  setNavV2Enabled,
  translateLegacyRouteToCanonical,
  validateScopedLocation,
  type AccessContext,
  type AppSurface,
  type CanonicalDestinationId,
  type CanonicalLocation,
  type NavRoute,
} from './engine/navigationRouter';
import {
  hasDeveloperWorkspaceAccess,
  hasPermission,
  isPlatformOperator,
  loadPlatformState,
  resolveActiveMember,
  ROLE_LABELS,
  savePlatformState,
  type PlatformState,
} from './engine/platformStore';
import {
  buildRevisionFromParts,
  formatArea,
  validateAndAnalyzeRevision,
} from './engine/surveyEngine';
import {
  createSurveyRecord,
  enqueueSyncOperation,
  migratePlatformStateIdempotent,
  resolveAssignedSurveyIds,
} from './engine/surveyWorkflow';
import { optionalAuthFetch, subscribeAuth } from './lib/firebase';
import type {
  AppNotificationItem,
  AreaUnit,
  AuditEventRecord,
  ClientShareComment,
  LengthUnit,
  LocalParcelRecord,
  MapLayerRecord,
  ParcelMethod,
  ParcelRevision,
  Position,
  PropertyMetadata,
  SaasTierId,
  SurveyProjectRecord,
  SurveyRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from './types/parcel';

function sidebarIconFor(id: CanonicalDestinationId): React.ComponentType<{ className?: string }> {
  switch (id) {
    case 'dashboard':
      return LayoutDashboard;
    case 'map':
      return MapIcon;
    case 'clients':
      return Users;
    case 'projects':
      return Briefcase;
    case 'land':
      return Building;
    case 'surveys':
      return Compass;
    case 'tools':
      return Calculator;
    case 'reports':
      return FileOutput;
    case 'settings':
    default:
      return Settings;
  }
}

export function App() {
  const initialBootstrap = useMemo(() => {
    const loadedParcels = loadParcelsSafely(SYNTHETIC_PARCELS);
    const loadedPlatform = loadPlatformState();
    const migrated = migratePlatformStateIdempotent(loadedPlatform, loadedParcels.parcels);
    const defaultWs =
      migrated.state.workspaces.find((w) => w.id === migrated.state.activeWorkspaceId) ??
      migrated.state.workspaces[0];
    const parsed = parseCanonicalHash(
      typeof window !== 'undefined' ? window.location.hash : '',
      defaultWs?.id ?? 'ws-meridian',
      defaultWs?.experience ?? 'professional'
    );
    const matchedWs =
      migrated.state.workspaces.find((w) => w.id === parsed.workspaceId) ?? defaultWs;

    return {
      parcels: loadedParcels.parcels,
      recoveredFromCorruption: loadedParcels.recoveredFromCorruption,
      platform: {
        ...migrated.state,
        activeWorkspaceId: matchedWs?.id ?? migrated.state.activeWorkspaceId,
      },
      initialLocation: {
        ...parsed,
        workspaceId: matchedWs?.id ?? parsed.workspaceId,
      },
      wasLegacyAlias: Boolean(parsed.isLegacyAlias),
    };
  }, []);

  const [platformState, setPlatformState] = useState<PlatformState>(initialBootstrap.platform);
  const [parcels, setParcels] = useState<LocalParcelRecord[]>(initialBootstrap.parcels);
  const [location, setLocation] = useState<CanonicalLocation>(initialBootstrap.initialLocation);

  // Per-workspace last safe location memory (N16)
  const [lastSafeByWs, setLastSafeByWs] = useState<Record<string, CanonicalLocation>>(() => ({
    [initialBootstrap.initialLocation.workspaceId ?? initialBootstrap.platform.activeWorkspaceId]:
      initialBootstrap.initialLocation,
  }));

  const isPoppingHistoryRef = useRef(false);
  const workspaceSwitchSeqRef = useRef(0);
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null);

  const activeWorkspaceId =
    platformState.activeWorkspaceId || platformState.workspaces[0]?.id || 'ws-meridian';
  const currentRole: WorkspaceRole = platformState.activeRole || 'org_owner';

  const activeWorkspace = useMemo(
    () =>
      platformState.workspaces.find((w) => w.id === activeWorkspaceId) ??
      platformState.workspaces[0],
    [platformState.workspaces, activeWorkspaceId]
  );

  // Persist platform state locally
  useEffect(() => {
    savePlatformState(platformState);
  }, [platformState]);

  // Replace legacy alias URL once on initial load (zero redirect loops - N14)
  useEffect(() => {
    if (initialBootstrap.wasLegacyAlias && typeof window !== 'undefined') {
      const canonical = buildCanonicalHash(initialBootstrap.initialLocation, activeWorkspaceId);
      window.history.replaceState(null, '', canonical);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [portalClientId, setPortalClientId] = useState<string>(
    () => initialBootstrap.platform.clients[0]?.id ?? 'cli-kira'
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
  const [navV2Enabled, setNavV2EnabledState] = useState<boolean>(() => isNavV2Enabled());
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingNavAction, setPendingNavAction] = useState<{
    label: string;
    run: () => void;
  } | null>(null);

  // Map Explorer State
  const [showPortfolioDrawer, setShowPortfolioDrawer] = useState(true);
  const [showInspectorDrawer, setShowInspectorDrawer] = useState(true);
  const [mapExplorerTab, setMapExplorerTab] = useState<'map' | 'layers'>('map');
  const [plotsMapView, setPlotsMapView] = useState<'satellite' | 'vector'>(() =>
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? 'satellite' : 'vector'
  );
  const [remotePlotNonce, setRemotePlotNonce] = useState(0);
  const [selectedParcelId, setSelectedParcelId] = useState<string>(
    () => initialBootstrap.initialLocation.parcelId ?? initialBootstrap.parcels[0]?.id ?? ''
  );
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [compareRevisionId, setCompareRevisionId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [focusPartIndex, setFocusPartIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | ParcelMethod>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [mobilePlotsPane, setMobilePlotsPane] = useState<'list' | 'map' | 'inspector'>('map');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [stagedImport, setStagedImport] = useState<StagedImportResult | null>(null);

  // Independent Survey Tools commit target (explicit selection required — never implicit overwrite N24!)
  const [toolsTab, setToolsTab] = useState<'cogo' | 'control-points' | 'subdivision'>(() => {
    if (initialBootstrap.initialLocation.destination === 'tools') {
      if (
        initialBootstrap.initialLocation.tab === 'control-points' ||
        initialBootstrap.initialLocation.tab === 'points'
      ) {
        return 'control-points';
      }
      if (initialBootstrap.initialLocation.tab === 'subdivision') {
        return 'subdivision';
      }
    }
    return 'cogo';
  });
  const [toolsTargetSurveyId, setToolsTargetSurveyId] = useState<string>('');
  const [toolsTargetRevisionId, setToolsTargetRevisionId] = useState<string>('');

  // Firebase Auth (optional — offline capture always works with zero login)
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [preferences, setPreferences] = useState<UserPreferences>(loadPreferences);
  const [areaUnit, setAreaUnit] = useState<AreaUnit>(() => loadPreferences().areaUnit);
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>(() => loadPreferences().lengthUnit);
  const [shapefileExportCount, setShapefileExportCount] = useState(0);
  const [apiCallCount, setApiCallCount] = useState(0);
  const [dataRevisionKey, setDataRevisionKey] = useState(0);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [notice, setNotice] = useState<{
    tone: 'info' | 'warning' | 'error' | 'success';
    text: string;
  } | null>(() =>
    initialBootstrap.recoveredFromCorruption
      ? {
          tone: 'warning',
          text: 'Recovered local portfolio from corrupt browser storage and restored synthetic verification fixtures.',
        }
      : null
  );

  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = subscribeAuth((user) => {
      setAuthUser(user);
      if (user) {
        void optionalAuthFetch('/api/v1/auth/me').catch(() => {});
      }
    });
    return unsub;
  }, []);

  // Theme & Sidebar persistence
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = darkTheme ? 'dark' : 'light';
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
      // ignore
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    savePreferences({ ...preferences, areaUnit, lengthUnit });
  }, [areaUnit, lengthUnit, preferences]);

  useEffect(() => {
    const res = saveParcelsSafely(parcels);
    if (!res.ok && res.error) setNotice({ tone: 'error', text: res.error });
  }, [parcels]);

  useEffect(() => {
    const handleQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
  }, []);

  // Enforce strict operator surface isolation
  useEffect(() => {
    if (location.surface === 'platform-operator' && !isPlatformOperator(currentRole)) {
      setLocation((prev) => ({ ...prev, surface: 'workspace', destination: 'dashboard' }));
    }
  }, [currentRole, location.surface]);

  // Mobile drawer Escape & focus return (N21)
  useEffect(() => {
    if (!sidebarOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false);
        setTimeout(() => mobileMenuBtnRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [sidebarOpen]);

  // Sync canonical hash URL (pushState on navigation, never looping on popstate/hashchange)
  useEffect(() => {
    if (isPoppingHistoryRef.current) {
      isPoppingHistoryRef.current = false;
      return;
    }
    const nextHash = buildCanonicalHash(location, activeWorkspace.id);
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
  }, [location, activeWorkspace.id]);

  // Handle browser Back/Forward & external hash links (including legacy aliases)
  useEffect(() => {
    const handleHashOrPop = () => {
      const parsed = parseCanonicalHash(
        window.location.hash,
        activeWorkspace.id,
        activeWorkspace.experience
      );
      isPoppingHistoryRef.current = true;
      const targetWs = platformState.workspaces.find((w) => w.id === parsed.workspaceId);
      if (targetWs && targetWs.id !== activeWorkspace.id) {
        setPlatformState((prev) => ({ ...prev, activeWorkspaceId: targetWs.id }));
      }
      setLocation(parsed);
      if (parsed.destination === 'tools') {
        setToolsTab(
          parsed.tab === 'control-points' || parsed.tab === 'points'
            ? 'control-points'
            : parsed.tab === 'subdivision'
              ? 'subdivision'
              : 'cogo'
        );
      }
      if (parsed.destination === 'map') {
        setMapExplorerTab(parsed.tab === 'layers' ? 'layers' : 'map');
      }
      if (parsed.isLegacyAlias) {
        const canonical = buildCanonicalHash(parsed, activeWorkspace.id);
        window.history.replaceState(null, '', canonical);
      }
    };
    window.addEventListener('hashchange', handleHashOrPop);
    window.addEventListener('popstate', handleHashOrPop);
    return () => {
      window.removeEventListener('hashchange', handleHashOrPop);
      window.removeEventListener('popstate', handleHashOrPop);
    };
  }, [activeWorkspace.id, activeWorkspace.experience, platformState.workspaces]);

  // Global keyboard shortcuts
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

  // Workspace-isolated slices (strict workspaceId isolation — N16)
  const workspaceParcels = useMemo(
    () =>
      parcels.filter(
        (p) =>
          !p.deletedAtUtc &&
          (p.workspaceId === activeWorkspace.id ||
            (!p.workspaceId && activeWorkspace.id === 'ws-meridian'))
      ),
    [parcels, activeWorkspace.id]
  );

  const deletedParcels = useMemo(
    () =>
      parcels.filter(
        (p) => Boolean(p.deletedAtUtc) && p.workspaceId === activeWorkspace.id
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
  const wsSurveys = useMemo(
    () => (platformState.surveys ?? []).filter((s) => s.workspaceId === activeWorkspace.id),
    [platformState.surveys, activeWorkspace.id]
  );
  const wsDeliverables = useMemo(
    () => (platformState.deliverables ?? []).filter((d) => d.workspaceId === activeWorkspace.id),
    [platformState.deliverables, activeWorkspace.id]
  );
  const wsSyncQueue = useMemo(
    () => (platformState.syncQueue ?? []).filter((q) => q.workspaceId === activeWorkspace.id),
    [platformState.syncQueue, activeWorkspace.id]
  );
  const wsDocuments = useMemo(
    () => platformState.workspaceDocuments.filter((d) => d.workspaceId === activeWorkspace.id),
    [platformState.workspaceDocuments, activeWorkspace.id]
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

  // Active member & strict ID-based fieldworker assignment scope (R01)
  const activeMember = useMemo(
    () =>
      resolveActiveMember({
        members: platformState.members,
        workspaceId: activeWorkspace.id,
        role: currentRole,
        activeMemberId: platformState.activeMemberId,
      }),
    [platformState.members, activeWorkspace.id, currentRole, platformState.activeMemberId]
  );

  const assignedSurveyIds = useMemo(
    () =>
      resolveAssignedSurveyIds({
        surveys: wsSurveys,
        role: currentRole,
        activeMemberId: activeMember?.id ?? null,
      }),
    [wsSurveys, currentRole, activeMember?.id]
  );

  const canAccessDeveloper = useMemo(
    () => hasDeveloperWorkspaceAccess(currentRole, activeMember),
    [currentRole, activeMember]
  );

  const accessCtx = useMemo<AccessContext>(
    () => ({
      experience: activeWorkspace.experience,
      role: currentRole,
      tier: activeWorkspace.tier,
      modules: platformState.modules,
      hasAssignedSurveys: assignedSurveyIds.size > 0,
      canAccessDeveloper,
    }),
    [
      activeWorkspace.experience,
      currentRole,
      activeWorkspace.tier,
      platformState.modules,
      assignedSurveyIds,
      canAccessDeveloper,
    ]
  );

  const actorDisplayName =
    authUser?.displayName || authUser?.email || activeMember?.fullName || ROLE_LABELS[currentRole];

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

  const runGuardedNav = useCallback(
    (contextLabel: string, action: () => void) => {
      if (hasUnsavedChanges) {
        setPendingNavAction({ label: contextLabel, run: action });
        return;
      }
      action();
    },
    [hasUnsavedChanges]
  );

  const navigateCanonical = useCallback(
    (next: CanonicalLocation) => {
      const normalized: CanonicalLocation = {
        ...next,
        workspaceId: next.workspaceId ?? activeWorkspace.id,
      };
      runGuardedNav('Active Editor', () => {
        setLocation(normalized);
        if (normalized.surface === 'workspace' && normalized.workspaceId) {
          setLastSafeByWs((prev) => ({ ...prev, [normalized.workspaceId!]: normalized }));
        }
        if (normalized.parcelId) setSelectedParcelId(normalized.parcelId);
        if (normalized.destination === 'map' && normalized.tab === 'layers') {
          setMapExplorerTab('layers');
        } else if (normalized.destination === 'map') {
          setMapExplorerTab('map');
        }
        if (
          normalized.destination === 'tools' &&
          (normalized.tab === 'control-points' || normalized.tab === 'points')
        ) {
          setToolsTab('control-points');
        } else if (normalized.destination === 'tools' && normalized.tab === 'subdivision') {
          setToolsTab('subdivision');
        } else if (normalized.destination === 'tools') {
          setToolsTab('cogo');
        }
        setSidebarOpen(false);
      });
    },
    [activeWorkspace.id, runGuardedNav]
  );

  // Legacy route bridge (used by NotificationsDrawer etc.)
  const navigateLegacyRoute = useCallback(
    (legacyRoute: NavRoute) => {
      const canonical = translateLegacyRouteToCanonical({
        legacyRoute,
        workspaceId: activeWorkspace.id,
        experience: activeWorkspace.experience,
        parcelId: selectedParcelId || undefined,
      });
      navigateCanonical(canonical);
    },
    [activeWorkspace.id, activeWorkspace.experience, selectedParcelId, navigateCanonical]
  );

  // Strict Workspace Switcher (clears cross-workspace selections & restores safe location - N16)
  const handleSwitchWorkspace = useCallback(
    (nextWsId: string) => {
      if (nextWsId === activeWorkspace.id) return;
      const targetWs = platformState.workspaces.find((w) => w.id === nextWsId);
      if (!targetWs) return;
      runGuardedNav('Active Workspace', () => {
        workspaceSwitchSeqRef.current += 1;
        setPlatformState((prev) => ({ ...prev, activeWorkspaceId: nextWsId }));
        // Clear cross-workspace selection completely
        setSelectedParcelId('');
        setSelectedRevisionId(null);
        setCompareRevisionId(null);
        setSelectedEdgeId(null);
        setFocusPartIndex(null);
        setToolsTargetSurveyId('');
        setToolsTargetRevisionId('');
        const restored = lastSafeByWs[nextWsId] ?? {
          surface: 'workspace',
          workspaceId: nextWsId,
          destination: 'dashboard',
        };
        setLocation({ ...restored, workspaceId: nextWsId });
        setNotice({
          tone: 'info',
          text: `Switched to ${targetWs.name} (${targetWs.experience === 'personal' ? 'Personal' : 'Professional'} Workspace).`,
        });
      });
    },
    [activeWorkspace.id, platformState.workspaces, lastSafeByWs, runGuardedNav]
  );

  const switchSurface = useCallback(
    (nextSurface: AppSurface) => {
      if (nextSurface === 'platform-operator' && !isPlatformOperator(currentRole)) {
        setNotice({ tone: 'error', text: 'Operator Console requires Platform Super Admin role.' });
        return;
      }
      navigateCanonical({
        surface: nextSurface,
        workspaceId: activeWorkspace.id,
        destination: 'dashboard',
      });
    },
    [currentRole, activeWorkspace.id, navigateCanonical]
  );

  // Start New Survey action (Personal creates durable draft immediately; Professional opens Project Picker)
  const handleStartNewSurvey = useCallback(
    (parcelId?: string, projectId?: string) => {
      if (activeWorkspace.experience === 'personal') {
        const res = createSurveyRecord({
          workspace: activeWorkspace,
          title: `Land Survey ${wsSurveys.length + 1}`,
          type: 'boundary',
          parcelId,
          parcels: workspaceParcels,
          assigneeName: actorDisplayName,
          actorName: actorDisplayName,
        });
        if (res.ok) {
          setPlatformState((prev) => ({
            ...prev,
            surveys: [res.survey, ...(prev.surveys ?? [])],
            syncQueue: enqueueSyncOperation(prev.syncQueue ?? [], {
              idempotencyKey: `survey:${res.survey.id}:create`,
              workspaceId: activeWorkspace.id,
              entityType: 'survey',
              entityId: res.survey.id,
              label: `Local draft survey "${res.survey.title}"`,
              ownerRole: currentRole,
              ownerName: actorDisplayName,
              status: 'pending',
            }),
          }));
          appendAudit('survey.created', 'survey', res.survey.id, `Created personal survey "${res.survey.title}".`);
          navigateCanonical({
            surface: 'workspace',
            workspaceId: activeWorkspace.id,
            destination: 'surveys',
            surveyId: res.survey.id,
            tab: 'capture',
            revisionId: res.survey.currentRevisionId,
          });
        }
      } else {
        navigateCanonical({
          surface: 'workspace',
          workspaceId: activeWorkspace.id,
          destination: 'surveys',
          view: 'new',
          projectId,
          parcelId,
        });
      }
    },
    [
      activeWorkspace,
      workspaceParcels,
      wsSurveys.length,
      actorDisplayName,
      currentRole,
      appendAudit,
      navigateCanonical,
    ]
  );

  // Cloud Sync Push / Pull with workspace-switch sequence guard (N16) & per-operation acks (R08)
  const handlePushCloudSync = useCallback(
    async (forceOverwriteParcelIds?: string[]): Promise<string> => {
      const seq = workspaceSwitchSeqRef.current;
      const wsSnapshot = activeWorkspace;
      setSyncBusy(true);
      try {
        const outcome = await pushWorkspaceSnapshot({
          workspace: wsSnapshot,
          platform: platformState,
          parcels,
          forceOverwriteParcelIds,
        });
        if (workspaceSwitchSeqRef.current !== seq) {
          return 'Ignored stale sync response after workspace switch.';
        }
        setPlatformState((prev) => {
          const existingIds = new Set(prev.syncConflicts.map((c) => c.id));
          const mergedConflicts = [
            ...outcome.conflicts.filter((c) => !existingIds.has(c.id)),
            ...prev.syncConflicts,
          ];
          const currentVersions = computeEntityVersionMap({
            workspaceId: wsSnapshot.id,
            parcels,
            platform: prev,
          });
          const nextQueue = applyOperationAcknowledgements({
            queue: prev.syncQueue ?? [],
            workspaceId: wsSnapshot.id,
            sentOperations: outcome.sentOperations,
            operationResults: outcome.operationResults,
            currentVersions,
          });
          return {
            ...prev,
            lastCloudSyncUtc: outcome.syncedAtUtc,
            syncConflicts: mergedConflicts,
            syncQueue: nextQueue,
          };
        });
        appendAudit('sync.push', 'workspace', wsSnapshot.id, outcome.message);
        setNotice({ tone: outcome.conflicts.length > 0 ? 'warning' : 'success', text: outcome.message });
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
    const seq = workspaceSwitchSeqRef.current;
    const wsIdSnapshot = activeWorkspace.id;
    setSyncBusy(true);
    try {
      const outcome = await pullWorkspaceSnapshot(wsIdSnapshot, platformState, parcels);
      if (workspaceSwitchSeqRef.current !== seq) {
        return 'Ignored stale pull response after workspace switch.';
      }
      if (outcome.persisted && outcome.platformPatch) {
        setParcels(outcome.pulledParcels);
        setPlatformState((prev) => ({ ...prev, ...outcome.platformPatch }));
        setDataRevisionKey((k) => k + 1);
      }
      appendAudit('sync.pull', 'workspace', wsIdSnapshot, outcome.message);
      setNotice({ tone: outcome.persisted ? 'success' : 'info', text: outcome.message });
      return outcome.message;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Cloud sync pull failed.';
      setNotice({ tone: 'error', text: msg });
      return msg;
    } finally {
      setSyncBusy(false);
    }
  }, [activeWorkspace.id, platformState, parcels, appendAudit]);

  const handleResolveConflict = (conflictId: string, resolution: 'keep_local' | 'keep_server' | 'fork') => {
    const conflict = platformState.syncConflicts.find((c) => c.id === conflictId);
    if (!conflict) return;
    if (resolution === 'keep_server') {
      setParcels((prev) =>
        prev.map((p) =>
          p.id === conflict.parcelId
            ? { ...p, revision: conflict.serverRevision, history: [conflict.serverRevision, ...(p.history ?? [])] }
            : p
        )
      );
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
            ? { ...p, revision: conflict.serverRevision, history: [conflict.serverRevision, ...(p.history ?? [])] }
            : p
        ),
      ]);
    } else {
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
      syncConflicts: prev.syncConflicts.map((c) => (c.id === conflictId ? { ...c, status: nextStatus } : c)),
    }));
    appendAudit('sync.conflict_resolved', 'parcel', conflict.parcelId, `Resolved sync conflict using "${resolution}".`);
  };

  // Parcel Handlers
  const handleSelectParcel = (id: string) => {
    setSelectedParcelId(id);
    setSelectedRevisionId(null);
    setCompareRevisionId(null);
    setSelectedEdgeId(null);
    setFocusPartIndex(null);
  };

  const handleUpsertParcel = (record: LocalParcelRecord, isUpdate: boolean) => {
    const tagged: LocalParcelRecord = { ...record, workspaceId: record.workspaceId ?? activeWorkspace.id };
    setParcels((prev) => {
      const exists = prev.some((p) => p.id === tagged.id);
      if (isUpdate || exists) {
        return prev.map((p) => (p.id === tagged.id ? tagged : p));
      }
      return [tagged, ...prev];
    });
    setSelectedParcelId(tagged.id);
  };

  const handleCreateDrawnParcel = (ring: Position[], meta?: RemotePlotMetadata) => {
    if (ring.length < 3) return;
    const id = crypto.randomUUID();
    const alias = meta?.alias?.trim() || `Remote Plot ${workspaceParcels.length + 1}`;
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
      sourceLabel: meta?.sourceLabel || 'Remote Satellite Plotting',
      revision,
      history: [revision],
      metadata: {
        reference: meta?.reference,
        location: meta?.location || activeWorkspace.country,
        tenure: meta?.tenure,
        notes:
          meta?.notes ||
          'Digitized remotely from satellite imagery (indicative WGS84 boundary; ground verification required for legal cadastre).',
      },
    };
    const overlapCheck = detectPortfolioOverlaps([record, ...workspaceParcels]).filter(
      (f) => f.parcelAId === id || f.parcelBId === id
    );
    setParcels((prev) => [record, ...prev]);
    handleSelectParcel(id);
    appendAudit('parcel.remote_satellite_plotted', 'parcel', id, `Remote plotted "${alias}" from Satellite GIS.`);
    setNotice(
      overlapCheck.length > 0
        ? { tone: 'warning', text: `Saved "${alias}", but detected boundary overlap: ${overlapCheck[0].detail}` }
        : { tone: 'success', text: `Saved remote satellite plot "${alias}" (${formatArea(revision.metrics.netM2, areaUnit)}).` }
    );
  };

  const handleSaveEditedParcel = (
    parcelId: string,
    revision: ParcelRevision,
    vertexMeta: PersistedVertexLockMeta[]
  ) => {
    const existing = parcels.find((p) => p.id === parcelId);
    if (!existing) return;
    const updatedRecord: LocalParcelRecord = {
      ...existing,
      revision,
      history: [revision, ...(existing.history ?? [existing.revision])],
      metadata: {
        ...(existing.metadata ?? {}),
        vertexMeta,
      },
    };
    const nextPortfolio = workspaceParcels.map((p) => (p.id === parcelId ? updatedRecord : p));
    const overlapCheck = detectPortfolioOverlaps(nextPortfolio).filter(
      (f) => f.parcelAId === parcelId || f.parcelBId === parcelId
    );
    setParcels((prev) => prev.map((p) => (p.id === parcelId ? updatedRecord : p)));
    setSelectedRevisionId('');
    const lockedCount = vertexMeta.filter((m) => m.locked).length;
    appendAudit(
      'parcel.boundary_edited',
      'parcel',
      parcelId,
      `Saved edited boundary revision ${revision.revisionId.slice(0, 10)} (${lockedCount} locked point${lockedCount === 1 ? '' : 's'}).`
    );
    setNotice(
      overlapCheck.length > 0
        ? {
            tone: 'warning',
            text: `Saved boundary revision for "${revision.alias}" (${formatArea(revision.metrics.netM2, areaUnit)}), overlap detected: ${overlapCheck[0].detail}`,
          }
        : {
            tone: 'success',
            text: `Saved boundary revision for "${revision.alias}" (${formatArea(revision.metrics.netM2, areaUnit)}).`,
          }
    );
  };

  const handleSaveRoadLayer = (layer: MapLayerRecord) => {
    setPlatformState((prev) => ({
      ...prev,
      mapLayers: [layer, ...prev.mapLayers],
    }));
    appendAudit(
      'map.road_marked',
      'map_layer',
      layer.id,
      `Marked road reserve "${layer.name}" from satellite imagery.`
    );
    setNotice({
      tone: 'success',
      text: `Saved road reserve "${layer.name}" as a GIS layer. Future plots will validate against it.`,
    });
  };

  const handleUpdateParcelMetadata = (parcelId: string, nextMeta: PropertyMetadata) => {
    const existing = parcels.find((p) => p.id === parcelId);
    if (!existing) return;
    setParcels((prev) =>
      prev.map((p) => (p.id === parcelId ? { ...p, metadata: nextMeta } : p))
    );
    appendAudit(
      'parcel.uganda_land_board_updated',
      'parcel',
      parcelId,
      `Updated Uganda Survey / Land Board & Primary Markstone record for "${existing.revision.alias}".`
    );
    setNotice({
      tone: 'success',
      text: `Saved Uganda Survey & Primary Markstone details for "${existing.revision.alias}".`,
    });
  };

  const { openAtEvent: openPortfolioContextMenu, menuElement: portfolioContextMenu } =
    useMarkstoneContextMenu();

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
    appendAudit('parcel.imported', 'parcel', newRecords[0]?.id ?? 'batch', `Imported ${newRecords.length} parcel(s) from ${sourceLabel}.`);
    setNotice({ tone: 'success', text: `Imported ${newRecords.length} validated parcel(s) from ${sourceLabel}.` });
  };

  const handleLocalFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      const outcome = lower.endsWith('.zip')
        ? await stageShapefileZipImport({ fileName: file.name, fileSizeBytes: file.size, bytes: await file.arrayBuffer() })
        : stageLocalFileImport({ fileName: file.name, fileSizeBytes: file.size, text: await file.text() });
      if (!outcome.ok) {
        setNotice({ tone: 'error', text: outcome.error });
        return;
      }
      setStagedImport(outcome.staged);
    } catch (err: unknown) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to parse selected file.' });
    }
  };

  const handleConfirmStagedImport = (customAlias: string) => {
    if (!stagedImport) return;
    handleImportRevisions([{ ...stagedImport.revision, alias: customAlias }], `${stagedImport.detectedFormat} · ${stagedImport.fileName}`);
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
    setParcels((prev) => [
      { ...parcel, id: copyId, workspaceId: activeWorkspace.id, origin: 'local-draft', sourceLabel: 'Duplicated Parcel', revision: copyRev, history: [copyRev] },
      ...prev,
    ]);
    handleSelectParcel(copyId);
  };

  const handleToggleArchive = (id: string) => {
    setParcels((prev) =>
      prev.map((p) => (p.id === id ? { ...p, metadata: { ...p.metadata, archived: !p.metadata?.archived } } : p))
    );
  };

  const handleDeleteConfirmed = (id: string) => {
    const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    setParcels((prev) => prev.map((p) => (p.id === id ? { ...p, deletedAtUtc: ts } : p)));
    setConfirmDeleteId(null);
    if (selectedParcelId === id) setSelectedParcelId('');
    setNotice({ tone: 'warning', text: 'Moved parcel to recoverable tombstones under Settings → Offline & Sync.' });
  };

  const handleRestoreDeletedParcel = (id: string) => {
    setParcels((prev) => prev.map((p) => (p.id === id ? { ...p, deletedAtUtc: undefined } : p)));
    handleSelectParcel(id);
    setNotice({ tone: 'success', text: 'Restored parcel to active land register.' });
  };

  const handleCommitLotsToPortfolio = (records: LocalParcelRecord[], summary: string, parentPropertyId?: string) => {
    const tagged = records.map((r) => ({ ...r, workspaceId: activeWorkspace.id }));
    setParcels((prev) => [...tagged, ...prev]);
    if (tagged[0]) handleSelectParcel(tagged[0].id);
    if (parentPropertyId && tagged.length > 0) {
      const newIds = tagged.map((r) => r.id);
      setPlatformState((prev) => ({
        ...prev,
        properties: prev.properties.map((prop) =>
          prop.id === parentPropertyId
            ? { ...prop, linkedParcelIds: Array.from(new Set([...prop.linkedParcelIds, ...newIds])), updatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') }
            : prop
        ),
      }));
    }
    appendAudit('subdivision.committed', 'parcel', tagged[0]?.id ?? 'batch', summary);
    setNotice({ tone: 'success', text: summary });
  };

  const handleAddShareComment = (grantId: string, comment: ClientShareComment) => {
    setPlatformState((prev) => ({
      ...prev,
      shareGrants: prev.shareGrants.map((g) =>
        g.id === grantId ? { ...g, clientComments: [comment, ...(g.clientComments ?? [])] } : g
      ),
    }));
  };

  // Explicit parcel selection for Map Explorer (never silently falling back to another workspace's parcel)
  const selectedParcel = useMemo(
    () => workspaceParcels.find((p) => p.id === selectedParcelId) ?? workspaceParcels[0] ?? null,
    [workspaceParcels, selectedParcelId]
  );
  const activeRevision = useMemo<ParcelRevision | null>(() => {
    if (!selectedParcel) return null;
    if (selectedRevisionId && selectedParcel.history) {
      return selectedParcel.history.find((r) => r.revisionId === selectedRevisionId) ?? selectedParcel.revision;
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
  const linkedPropertyForSelected = useMemo(
    () => (selectedParcel ? wsProperties.find((prop) => prop.linkedParcelIds.includes(selectedParcel.id)) ?? null : null),
    [selectedParcel, wsProperties]
  );
  const filteredParcels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspaceParcels.filter((p) => {
      if (!showArchived && p.metadata?.archived) return false;
      if (methodFilter !== 'all' && !p.revision.methods.includes(methodFilter)) return false;
      if (!q) return true;
      return (
        p.revision.alias.toLowerCase().includes(q) ||
        (p.metadata?.reference ?? '').toLowerCase().includes(q) ||
        (p.metadata?.location ?? '').toLowerCase().includes(q)
      );
    });
  }, [workspaceParcels, searchQuery, methodFilter, showArchived]);

  // Notifications
  const workspaceNotifications = useMemo<AppNotificationItem[]>(() => {
    const items: AppNotificationItem[] = [];
    const nowIso = new Date().toISOString();
    for (const conf of wsSyncConflicts.filter((c) => c.status === 'open')) {
      items.push({
        id: `notif-conf-${conf.id}`,
        title: `Sync conflict: ${conf.parcelAlias}`,
        detail: `Local revision differs from PostgreSQL revision.`,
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
    return items;
  }, [wsSyncConflicts, workspaceParcels]);

  // Separate Full-Screen Surfaces
  if (location.surface === 'public') {
    return (
      <PublicLandingSurface
        user={authUser}
        onEnterWorkspace={() => switchSurface('workspace')}
        onOpenPortal={() => switchSurface('client-portal')}
      />
    );
  }

  if (location.surface === 'client-portal') {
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

  if (location.surface === 'developer') {
    if (!canAccessDeveloper) {
      return (
        <div className="min-h-screen bg-ms-canvas text-ms-ink p-6 flex items-center justify-center">
          <div className="max-w-md w-full bg-ms-surface border border-ms-border p-5 space-y-3">
            <h1 className="text-[16px] font-semibold text-ms-ink">Developer Workspace Restricted</h1>
            <p className="text-[12.5px] text-ms-secondary">
              Your current role ({ROLE_LABELS[currentRole]}) does not have independent Developer Workspace access for {activeWorkspace.name}.
            </p>
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                navigateCanonical({
                  surface: 'workspace',
                  workspaceId: activeWorkspace.id,
                  destination: 'dashboard',
                })
              }
            >
              Return to workspace
            </Button>
          </div>
        </div>
      );
    }
    return (
      <DeveloperWorkspace
        workspace={activeWorkspace}
        role={currentRole}
        activeSection={location.developerSection ?? 'overview'}
        parcels={workspaceParcels}
        selectedParcelId={selectedParcel?.id ?? ''}
        areaUnit={areaUnit}
        canManageApiKeys={hasPermission(currentRole, 'api_keys.manage')}
        onSelectSection={(sec) =>
          navigateCanonical({
            surface: 'developer',
            workspaceId: activeWorkspace.id,
            destination: 'dashboard',
            developerSection: sec,
          })
        }
        onReturnToWorkspace={() =>
          navigateCanonical({
            surface: 'workspace',
            workspaceId: activeWorkspace.id,
            destination: 'settings',
            settingsSection: 'developer',
          })
        }
        onImportRevisions={handleImportRevisions}
        onApiActivity={() => setApiCallCount((c) => c + 1)}
        onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
        onAudit={appendAudit}
      />
    );
  }

  if (location.surface === 'platform-operator') {
    return (
      <div className="min-h-screen bg-ms-canvas text-ms-ink p-3 md:p-5">
        <PlatformOperatorSurface
          currentRole={currentRole}
          workspaces={platformState.workspaces}
          modules={platformState.modules}
          members={platformState.members}
          auditEvents={platformState.auditEvents}
          onToggleModule={(moduleKey) =>
            setPlatformState((prev) => ({
              ...prev,
              modules: prev.modules.map((m) => (m.key === moduleKey ? { ...m, enabled: !m.enabled } : m)),
            }))
          }
          onUpdateModuleTier={(moduleKey, tier: SaasTierId) =>
            setPlatformState((prev) => ({
              ...prev,
              modules: prev.modules.map((m) => (m.key === moduleKey ? { ...m, minTier: tier } : m)),
            }))
          }
          onUpdateWorkspaceTier={(wsId, tier: SaasTierId) =>
            setPlatformState((prev) => ({
              ...prev,
              workspaces: prev.workspaces.map((w) => (w.id === wsId ? { ...w, tier } : w)),
            }))
          }
          onCreateWorkspace={(workspace: WorkspaceTenant) => {
            setPlatformState((prev) => ({ ...prev, workspaces: [...prev.workspaces, workspace] }));
          }}
          onToggleWorkspaceStatus={(wsId: string) =>
            setPlatformState((prev) => ({
              ...prev,
              workspaces: prev.workspaces.map((w) =>
                w.id === wsId ? { ...w, status: w.status === 'active' ? 'suspended' : 'active' } : w
              ),
            }))
          }
          onReturnToWorkspace={() => switchSurface('workspace')}
        />
      </div>
    );
  }

  // Sidebar items & strict scoped validation
  const { primary: sidebarPrimary, footer: sidebarFooter } = getSidebarDestinations(accessCtx);
  const activeSidebarDest = getActiveSidebarDestination(location, activeWorkspace.experience);

  const scopedValidation = validateScopedLocation({
    location,
    activeWorkspaceId: activeWorkspace.id,
    experience: activeWorkspace.experience,
    role: currentRole,
    clients: wsClients,
    projects: wsProjects,
    surveys: wsSurveys,
    parcels: workspaceParcels,
    assignedSurveyIds,
  });

  const breadcrumbs = buildContextualBreadcrumbs({
    location,
    workspaceId: activeWorkspace.id,
    experience: activeWorkspace.experience,
    role: currentRole,
    clients: wsClients,
    projects: wsProjects,
    surveys: wsSurveys,
    parcels: workspaceParcels,
  });

  const canEditSurvey = hasPermission(currentRole, 'survey.edit');
  const canManageProjects = hasPermission(currentRole, 'projects.manage');

  // Role-appropriate primary CTA for sidebar (R02: QA reviewer sees Review Queue without survey.edit!)
  const sidebarPrimaryCta = (() => {
    if (currentRole === 'qa_reviewer' && hasPermission(currentRole, 'survey.approve')) {
      return {
        label: 'Review Queue',
        onClick: () =>
          navigateCanonical({
            surface: 'workspace',
            workspaceId: activeWorkspace.id,
            destination: 'projects',
            view: 'review',
          }),
      };
    }
    if (!canEditSurvey) return null;
    if (activeWorkspace.experience === 'personal') {
      return { label: 'New Survey', onClick: () => handleStartNewSurvey() };
    }
    if (!hasPermission(currentRole, 'projects.read')) {
      const firstAssigned = wsSurveys.find((s) => assignedSurveyIds.has(s.id));
      if (firstAssigned) {
        return {
          label: 'Resume Survey',
          onClick: () =>
            navigateCanonical({
              surface: 'workspace',
              workspaceId: activeWorkspace.id,
              destination: 'surveys',
              surveyId: firstAssigned.id,
              tab: 'capture',
              revisionId: firstAssigned.currentRevisionId,
            }),
        };
      }
      return null;
    }
    if (canManageProjects) {
      return {
        label: 'New Project',
        onClick: () =>
          navigateCanonical({
            surface: 'workspace',
            workspaceId: activeWorkspace.id,
            destination: 'projects',
            view: 'new',
          }),
      };
    }
    return { label: 'New Survey', onClick: () => handleStartNewSurvey() };
  })();

  const editableSurveysForTools = wsSurveys.filter(
    (s) =>
      (s.status === 'draft' || s.status === 'changes_requested') &&
      (activeWorkspace.experience === 'personal' ||
        hasPermission(currentRole, 'projects.read') ||
        assignedSurveyIds.has(s.id))
  );

  const buildParcelContextItems = (p: LocalParcelRecord): ContextMenuItem[] => [
    {
      id: 'center-map',
      label: 'Center & Inspect on Map',
      icon: <MapIcon className="w-3.5 h-3.5" />,
      onSelect: () => {
        handleSelectParcel(p.id);
        setMobilePlotsPane('map');
      },
    },
    {
      id: 'edit-in-field',
      label: 'Edit / Survey in Field Studio',
      icon: <Edit3 className="w-3.5 h-3.5" />,
      onSelect: () => handleStartNewSurvey(p.id),
    },
    {
      id: 'primary-markstone',
      label: 'Primary Markstone & Land Board',
      icon: <Landmark className="w-3.5 h-3.5" />,
      onSelect: () => {
        handleSelectParcel(p.id);
        setShowInspectorDrawer(true);
        setMobilePlotsPane('inspector');
      },
    },
    {
      id: 'print-plan',
      label: 'Print Deed Plan',
      icon: <Printer className="w-3.5 h-3.5" />,
      onSelect: () => {
        handleSelectParcel(p.id);
        navigateCanonical({
          surface: 'workspace',
          workspaceId: activeWorkspace.id,
          destination: 'reports',
          tab: 'print',
        });
      },
    },
    {
      id: 'share-plot',
      label: 'Share / Client Portal Access',
      icon: <Share2 className="w-3.5 h-3.5" />,
      dividerBefore: true,
      onSelect: () => {
        handleSelectParcel(p.id);
        const url = `${window.location.origin}${window.location.pathname}#/w/${encodeURIComponent(activeWorkspace.id)}/map?parcel=${encodeURIComponent(p.id)}`;
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(url).catch(() => {});
        }
        setNotice({
          tone: 'success',
          text: `Copied direct link for "${p.revision.alias}".`,
        });
      },
    },
    {
      id: 'duplicate',
      label: 'Duplicate Plot',
      icon: <Copy className="w-3.5 h-3.5" />,
      onSelect: () => handleDuplicateParcel(p),
    },
    {
      id: 'archive',
      label: p.metadata?.archived ? 'Restore from Archive' : 'Archive Plot',
      icon: p.metadata?.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />,
      onSelect: () => handleToggleArchive(p.id),
    },
    ...(p.origin !== 'synthetic-fixture' && canEditSurvey
      ? [
          {
            id: 'delete',
            label: 'Delete Plot',
            icon: <Trash2 className="w-3.5 h-3.5" />,
            danger: true,
            dividerBefore: true,
            onSelect: () => setConfirmDeleteId(p.id),
          },
        ]
      : []),
  ];

  const isMapExplorerFullBleed = location.destination === 'map' && scopedValidation.valid;

  return (
    <div className={isMapExplorerFullBleed ? 'min-h-screen bg-ms-canvas text-ms-ink' : 'min-h-screen flex bg-ms-canvas text-ms-ink'}>
      <input
        ref={importInputRef}
        type="file"
        accept=".geojson,.json,.kml,.csv,.zip"
        className="hidden"
        onChange={handleLocalFileSelected}
      />

      {isMapExplorerFullBleed ? (
        <MapExplorerWorkspace
          activeWorkspace={activeWorkspace}
          platformState={platformState}
          setPlatformState={setPlatformState}
          authUser={authUser}
          darkTheme={darkTheme}
          onToggleTheme={() => setDarkTheme((d) => !d)}
          onOpenWorkspaceModal={() => setWorkspaceModalOpen(true)}
          onOpenAccountModal={() => setAccountOpen(true)}
          onOpenCommandModal={() => setCommandOpen(true)}
          onOpenNotifications={() => setNotificationsOpen(true)}
          notificationCount={workspaceNotifications.length}
          allowedDestinations={[...sidebarPrimary, ...sidebarFooter].map((item) => ({
            id: item.id,
            label: item.label,
          }))}
          onNavigateCanonical={navigateCanonical}
          pendingSyncCount={wsSyncQueue.filter((q) => q.status === 'pending' || q.status === 'failed').length}
          lastCloudSyncUtc={platformState.lastCloudSyncUtc}
          workspaceParcels={workspaceParcels}
          filteredParcels={filteredParcels}
          selectedParcel={selectedParcel}
          activeRevision={activeRevision}
          selectedAnalysis={selectedAnalysis}
          compareRevision={compareRevision}
          compareRevisionId={compareRevisionId}
          wsMapLayers={wsMapLayers}
          wsSurveyPoints={wsSurveyPoints}
          linkedPropertyForSelected={linkedPropertyForSelected}
          areaUnit={areaUnit}
          lengthUnit={lengthUnit}
          coordFormat={preferences.coordFormat}
          selectedEdgeId={selectedEdgeId}
          focusPartIndex={focusPartIndex}
          mapsQuotaExceeded={mapsQuotaExceeded}
          canEditSurvey={canEditSurvey}
          hasExplicitTarget={Boolean(location.parcelId)}
          hasOverlap={
            selectedParcel
              ? detectPortfolioOverlaps(workspaceParcels).some(
                  (f) => f.parcelAId === selectedParcel.id || f.parcelBId === selectedParcel.id,
                )
              : false
          }
          overlapAreaM2={
            selectedParcel
              ? detectPortfolioOverlaps(workspaceParcels)
                  .filter(
                    (f) => f.parcelAId === selectedParcel.id || f.parcelBId === selectedParcel.id,
                  )
                  .reduce((sum, f) => sum + f.sharedAreaM2, 0)
              : 0
          }
          onSelectParcel={handleSelectParcel}
          onAreaUnitChange={setAreaUnit}
          onLengthUnitChange={setLengthUnit}
          onSelectEdge={setSelectedEdgeId}
          onFocusPart={setFocusPartIndex}
          onSelectRevision={setSelectedRevisionId}
          onToggleCompareRevision={setCompareRevisionId}
          onStartNewSurvey={(pid) => handleStartNewSurvey(pid)}
          onOpenPrintPlan={(p) => {
            handleSelectParcel(p.id);
            navigateCanonical({
              surface: 'workspace',
              workspaceId: activeWorkspace.id,
              destination: 'reports',
              tab: 'print',
            });
          }}
          onUpdateParcelMetadata={canEditSurvey ? handleUpdateParcelMetadata : undefined}
          onCreateDrawnParcel={canEditSurvey ? handleCreateDrawnParcel : undefined}
          onSaveRoadLayer={canEditSurvey ? handleSaveRoadLayer : undefined}
          onSaveEditedParcel={canEditSurvey ? handleSaveEditedParcel : undefined}
          onShareParcel={(p) => {
            const url = `${window.location.origin}${window.location.pathname}#/w/${encodeURIComponent(activeWorkspace.id)}/map?parcel=${encodeURIComponent(p.id)}`;
            if (navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(url).catch(() => {});
            }
            setNotice({
              tone: 'success',
              text: `Copied shareable parcel link for "${p.revision.alias}".`,
            });
          }}
          onDeleteParcel={
            selectedParcel && selectedParcel.origin !== 'synthetic-fixture' && canEditSurvey
              ? (id) => setConfirmDeleteId(id)
              : undefined
          }
          onImportFile={() => importInputRef.current?.click()}
          onBuildParcelContextItems={buildParcelContextItems}
          onOpenContextMenu={openPortfolioContextMenu}
          onNotice={(tone, text) => setNotice({ tone, text })}
        />
      ) : (
        <>

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => {
            setSidebarOpen(false);
            setTimeout(() => mobileMenuBtnRef.current?.focus(), 0);
          }}
          aria-hidden
        />
      )}

      {/* Slim, Experience-Specific Left Navigation Rail (240px / 60px collapsed) */}
      <aside
        aria-label="Primary navigation"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          paddingLeft: 'env(safe-area-inset-left)',
        }}
        className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen bg-ms-rail-bg text-ms-rail-text flex flex-col shrink-0 transition-all duration-150 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${sidebarCollapsed ? 'w-[60px]' : 'w-[240px]'}`}
      >
        {/* Rail Brand & Collapse */}
        <div className="h-12 px-3 flex items-center justify-between bg-[var(--msb-navigation)] border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() =>
              navigateCanonical({
                surface: 'workspace',
                workspaceId: activeWorkspace.id,
                destination: 'dashboard',
              })
            }
            aria-label="Markstone home"
            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
          >
            <MarkstoneLogo
              layout={sidebarCollapsed ? 'micro' : 'compact'}
              treatment="reverse"
              size="sm"
              accessibilityLabel="Markstone home"
            />
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1 text-ms-rail-muted hover:text-ms-rail-text hover:bg-ms-rail-hover"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setTimeout(() => mobileMenuBtnRef.current?.focus(), 0);
            }}
            aria-label="Close navigation menu"
            className="lg:hidden p-1 text-ms-rail-muted hover:text-ms-rail-text"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Workspace Switcher in Sidebar Header (separate from Account Menu) */}
        <div className="px-2 pt-2 pb-1.5 border-b border-white/10">
          <button
            type="button"
            onClick={() => setWorkspaceModalOpen(true)}
            title={`Switch workspace (${activeWorkspace.name})`}
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-1.5' : 'justify-between px-2'
            } py-1.5 text-left bg-white/5 hover:bg-white/10 transition-colors`}
          >
            {sidebarCollapsed ? (
              <span className="text-[11px] font-bold text-white">
                {activeWorkspace.experience === 'personal' ? 'P' : 'W'}
              </span>
            ) : (
              <>
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold text-white truncate">{activeWorkspace.name}</div>
                  <div className="text-[10.5px] text-ms-rail-muted">
                    {activeWorkspace.experience === 'personal' ? 'Personal Workspace' : 'Professional Workspace'}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-ms-rail-muted shrink-0" />
              </>
            )}
          </button>
        </div>

        {/* Primary CTA above navigation */}
        {sidebarPrimaryCta && (
          <div className="px-2 pt-2">
            <button
              type="button"
              onClick={sidebarPrimaryCta.onClick}
              title={sidebarPrimaryCta.label}
              className={`ms-btn-action w-full flex items-center justify-center gap-1.5 h-8 text-[12.5px] font-bold transition-colors cursor-pointer ${
                sidebarCollapsed ? 'px-0' : 'px-2.5'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{sidebarPrimaryCta.label}</span>}
            </button>
          </div>
        )}

        {/* Navigation V2 vs Classic Rollback Shell (R11) */}
        {navV2Enabled ? (
          <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
            {sidebarPrimary.map((item) => {
              const Icon = sidebarIconFor(item.id);
              const active = activeSidebarDest === item.id;
              return (
                <div
                  key={item.id}
                  className={item.gapAfter ? 'mb-2.5 pb-2.5 border-b border-white/10' : ''}
                >
                  <button
                    type="button"
                    title={sidebarCollapsed ? item.label : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={() =>
                      navigateCanonical({
                        surface: 'workspace',
                        workspaceId: activeWorkspace.id,
                        destination: item.id,
                      })
                    }
                    className={`w-full flex items-center ${
                      sidebarCollapsed ? 'justify-center px-1.5' : 'gap-2.5 px-2.5'
                    } py-2 text-[12.5px] font-medium transition-colors ${
                      active
                        ? 'bg-ms-rail-surface text-white border-l-[3px] border-l-[var(--msb-action)] font-bold'
                        : 'text-ms-rail-text/85 border-l-[3px] border-l-transparent hover:bg-ms-rail-hover hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </button>
                </div>
              );
            })}
          </nav>
        ) : (
          <nav
            aria-label="Classic Legacy Navigation"
            className="flex-1 overflow-y-auto py-2 px-2 space-y-1"
          >
            {!sidebarCollapsed && (
              <div className="px-2 py-1.5 mb-1.5 bg-ms-warning/15 border border-ms-warning/30 text-[11px] text-ms-warning space-y-1.5">
                <div className="font-semibold">Classic Navigation (Rollback)</div>
                <button
                  type="button"
                  onClick={() => {
                    setNavV2Enabled(true);
                    setNavV2EnabledState(true);
                    setNotice({
                      tone: 'success',
                      text: 'Restored Navigation V2 live without modifying saved records.',
                    });
                  }}
                  className="underline text-white hover:opacity-80"
                >
                  Restore Navigation V2
                </button>
              </div>
            )}
            {(
              [
                { route: 'dashboard' as NavRoute, label: 'Dashboard', icon: LayoutDashboard },
                { route: 'plots' as NavRoute, label: 'Plots & Map', icon: MapIcon },
                { route: 'capture' as NavRoute, label: 'Field Capture', icon: Compass },
                { route: 'cogo' as NavRoute, label: 'COGO & Traverse', icon: Calculator },
                { route: 'control-points' as NavRoute, label: 'Control Points', icon: Compass },
                ...(activeWorkspace.experience === 'professional' && hasPermission(currentRole, 'clients.read')
                  ? [{ route: 'clients' as NavRoute, label: 'Clients', icon: Users }]
                  : []),
                ...(activeWorkspace.experience === 'professional' && hasPermission(currentRole, 'projects.read')
                  ? [{ route: 'projects' as NavRoute, label: 'Projects', icon: Briefcase }]
                  : []),
                { route: 'properties' as NavRoute, label: 'Land & Properties', icon: Building },
                { route: 'review' as NavRoute, label: 'Reports & Print', icon: FileOutput },
                { route: 'sync-audit' as NavRoute, label: 'Offline & Sync', icon: RotateCcw },
              ]
            ).map((legacy) => {
              const Icon = legacy.icon;
              return (
                <button
                  key={legacy.route}
                  type="button"
                  onClick={() => navigateLegacyRoute(legacy.route)}
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'justify-center px-1.5' : 'gap-2.5 px-2.5'
                  } py-1.5 text-[12px] font-medium text-ms-rail-text/85 hover:bg-ms-rail-hover hover:text-white`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{legacy.label}</span>}
                </button>
              );
            })}
          </nav>
        )}

        {/* Footer: Settings Pinned */}
        <div className="p-2 border-t border-white/10 space-y-1 shrink-0">
          {sidebarFooter.map((item) => {
            const Icon = sidebarIconFor(item.id);
            const active = activeSidebarDest === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={sidebarCollapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                onClick={() =>
                  navigateCanonical({
                    surface: 'workspace',
                    workspaceId: activeWorkspace.id,
                    destination: item.id,
                    settingsSection: 'general',
                  })
                }
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-1.5' : 'gap-2.5 px-2.5'
                } py-2 text-[12.5px] font-medium transition-colors ${
                  active
                    ? 'bg-ms-rail-surface text-white border-l-[3px] border-l-[var(--msb-action)] font-bold'
                    : 'text-ms-rail-text/85 border-l-[3px] border-l-transparent hover:bg-ms-rail-hover hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Column */}
      <div
        className="flex-1 min-w-0 flex flex-col"
        style={{ paddingRight: 'env(safe-area-inset-right)' }}
      >
        {/* Clean Contextual Top Bar */}
        <header
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
          className="no-print sticky top-0 z-30 min-h-11 bg-ms-surface border-b border-ms-border px-3 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              ref={mobileMenuBtnRef}
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Contextual Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1 min-w-0 text-[12.5px] overflow-x-auto">
              {breadcrumbs.map((seg, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={`${seg.label}-${idx}`}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-ms-muted shrink-0" />}
                    {seg.location && !isLast ? (
                      <button
                        type="button"
                        onClick={() => navigateCanonical(seg.location!)}
                        className="text-ms-secondary hover:text-ms-ink whitespace-nowrap truncate max-w-[160px]"
                      >
                        {seg.label}
                      </button>
                    ) : (
                      <span className="font-semibold text-ms-ink whitespace-nowrap truncate max-w-[220px]">
                        {seg.label}
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="inline-flex items-center gap-2 h-7 px-2.5 text-[12px] bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink border border-ms-border"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search…</span>
              <kbd className="hidden md:inline font-mono text-[10px] text-ms-muted">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={() => setDarkTheme((d) => !d)}
              title="Toggle light/dark theme"
              aria-label="Toggle theme"
              className="p-1.5 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover"
            >
              {darkTheme ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              title="Keyboard shortcuts & help"
              aria-label="Help"
              className="p-1.5 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              title="Workspace alerts"
              aria-label="Notifications"
              className="relative p-1.5 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover"
            >
              <Bell className="w-4 h-4" />
              {workspaceNotifications.length > 0 && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-ms-warning" />
              )}
            </button>

            {/* Account Menu (strictly separate from Workspace Switcher) */}
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              title="Account & sync status"
              className="inline-flex items-center gap-1.5 h-7 px-2 text-[12px] bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover border border-ms-border"
            >
              <UserIcon className="w-3.5 h-3.5 text-ms-link" />
              <span className="hidden md:inline max-w-[120px] truncate">
                {authUser ? authUser.displayName || authUser.email : 'Local Device'}
              </span>
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 p-3 md:p-4 max-w-[1600px] w-full mx-auto space-y-3">
          {notice && (
            <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
              {notice.text}
            </NoticeBanner>
          )}

          {/* Neutral Scoped Unavailable / Forbidden Guard (No silent first-record or latest-revision fallbacks - N15) */}
          {!scopedValidation.valid ? (
            <section className="bg-ms-surface border border-ms-border p-8 text-center space-y-3 max-w-lg mx-auto my-8">
              <Lock className="w-6 h-6 text-ms-muted mx-auto" />
              <h1 className="text-[15px] font-semibold text-ms-ink">
                {scopedValidation.errorTitle || 'Item unavailable'}
              </h1>
              <p className="text-[12.5px] text-ms-secondary">
                {scopedValidation.errorDetail || 'This record cannot be opened in the current workspace or role.'}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    navigateCanonical(
                      scopedValidation.safeReturn ?? {
                        surface: 'workspace',
                        workspaceId: activeWorkspace.id,
                        destination: 'dashboard',
                      }
                    )
                  }
                >
                  Return to Safe View
                </Button>
              </div>
            </section>
          ) : (
            <>
              {/* 1. DASHBOARD */}
              {location.destination === 'dashboard' && (
                <SurveyDashboardWorkspace
                  workspace={activeWorkspace}
                  role={currentRole}
                  parcels={workspaceParcels}
                  surveys={wsSurveys}
                  projects={wsProjects}
                  deliverables={wsDeliverables}
                  assignedSurveyIds={assignedSurveyIds}
                  qualityReviews={wsQualityReviews}
                  auditEvents={wsAuditEvents}
                  syncConflicts={wsSyncConflicts}
                  syncQueue={wsSyncQueue}
                  lastCloudSyncUtc={platformState.lastCloudSyncUtc}
                  onSyncNow={async () => {
                    await handlePushCloudSync();
                  }}
                  syncBusy={syncBusy}
                  areaUnit={areaUnit}
                  dataRevisionKey={dataRevisionKey}
                  onNavigateCanonical={navigateCanonical}
                  onStartNewSurvey={() => handleStartNewSurvey()}
                  onOpenParcel={(parcelId) =>
                    navigateCanonical({
                      surface: 'workspace',
                      workspaceId: activeWorkspace.id,
                      destination: 'land',
                      parcelId,
                      tab: 'overview',
                    })
                  }
                  onOpenPrintPlan={(parcelId) => {
                    handleSelectParcel(parcelId);
                    navigateCanonical({
                      surface: 'workspace',
                      workspaceId: activeWorkspace.id,
                      destination: 'reports',
                      tab: 'print',
                    });
                  }}
                />
              )}

              {/* 2. MAP EXPLORER (Satellite GIS + Remote Plotting + Vector + Layers & Offline) */}
              {location.destination === 'map' && (
                <div className="space-y-1.5">
                  <div className="bg-ms-surface border border-ms-border px-2 py-1 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1" role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mapExplorerTab === 'map'}
                        onClick={() => setMapExplorerTab('map')}
                        className={`px-3 py-1 text-[12px] font-medium border-b-2 ${
                          mapExplorerTab === 'map'
                            ? 'border-ms-brand text-ms-link'
                            : 'border-transparent text-ms-secondary hover:text-ms-ink'
                        }`}
                      >
                        Map Explorer
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mapExplorerTab === 'layers'}
                        onClick={() => setMapExplorerTab('layers')}
                        className={`px-3 py-1 text-[12px] font-medium border-b-2 ${
                          mapExplorerTab === 'layers'
                            ? 'border-ms-brand text-ms-link'
                            : 'border-transparent text-ms-secondary hover:text-ms-ink'
                        }`}
                      >
                        Layers &amp; Offline Packs
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {mapExplorerTab === 'map' && (
                        <>
                          <div className="flex bg-ms-surface-secondary p-0.5">
                            <button
                              type="button"
                              onClick={() => setPlotsMapView('satellite')}
                              className={`px-2 py-0.5 text-[11.5px] font-medium ${
                                plotsMapView === 'satellite' ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                              }`}
                            >
                              Satellite GIS
                            </button>
                            <button
                              type="button"
                              onClick={() => setPlotsMapView('vector')}
                              className={`px-2 py-0.5 text-[11.5px] font-medium ${
                                plotsMapView === 'vector' ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                              }`}
                            >
                              CAD Vector
                            </button>
                          </div>
                          {canEditSurvey && (
                            <>
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => {
                                  setPlotsMapView('satellite');
                                  setMobilePlotsPane('map');
                                  setRemotePlotNonce((n) => n + 1);
                                }}
                              >
                                <Globe className="w-3.5 h-3.5" />
                                Plot from Satellite
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => handleStartNewSurvey(selectedParcel?.id)}
                              >
                                <Plus className="w-3.5 h-3.5" />
                                New Survey
                              </Button>
                            </>
                          )}
                          <Button size="sm" variant="secondary" onClick={() => importInputRef.current?.click()}>
                            <Upload className="w-3.5 h-3.5" />
                            Import File
                          </Button>
                          <button
                            type="button"
                            onClick={() => setShowPortfolioDrawer((v) => !v)}
                            className="hidden lg:inline-flex items-center gap-1 px-2 py-1 text-[11.5px] bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink"
                          >
                            <PanelLeft className="w-3.5 h-3.5" />
                            List
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowInspectorDrawer((v) => !v)}
                            className="hidden lg:inline-flex items-center gap-1 px-2 py-1 text-[11.5px] bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink"
                          >
                            <PanelRight className="w-3.5 h-3.5" />
                            Inspector
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {mapExplorerTab === 'layers' ? (
                    <MapLayersWorkspace
                      platform={platformState}
                      parcels={workspaceParcels}
                      selectedParcelId={selectedParcel?.id ?? ''}
                      onUpdatePlatform={setPlatformState}
                    />
                  ) : (
                    <>
                      {/* Mobile Pane Switcher */}
                      <div className="flex lg:hidden bg-ms-surface border border-ms-border p-1 gap-1">
                        {(['list', 'map', 'inspector'] as const).map((pane) => (
                          <button
                            key={pane}
                            type="button"
                            onClick={() => setMobilePlotsPane(pane)}
                            className={`flex-1 py-1 text-[11.5px] font-medium capitalize ${
                              mobilePlotsPane === pane
                                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                                : 'bg-ms-surface-secondary text-ms-secondary'
                            }`}
                          >
                            {pane === 'list' ? `Parcels (${filteredParcels.length})` : pane}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
                        {/* Portfolio Drawer */}
                        <section
                          className={`${mobilePlotsPane === 'list' ? 'block' : 'hidden'} ${
                            showPortfolioDrawer ? 'lg:block lg:col-span-3' : 'lg:hidden'
                          } bg-ms-surface border border-ms-border p-2.5 space-y-2`}
                        >
                          <div className="space-y-1.5">
                            <input
                              type="search"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              placeholder="Filter parcels…"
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
                                <option value="import">Imported</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => setShowArchived((a) => !a)}
                                className={`h-7 px-2 text-[11px] flex items-center gap-1 ${
                                  showArchived ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'bg-ms-surface-secondary text-ms-secondary'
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
                                No parcels match filters.
                              </div>
                            ) : (
                              filteredParcels.map((p) => {
                                const isSel = selectedParcel?.id === p.id;
                                const parcelCtxItems: ContextMenuItem[] = [
                                  {
                                    id: 'center-map',
                                    label: 'Center & Inspect on Map',
                                    icon: <MapIcon className="w-3.5 h-3.5" />,
                                    onSelect: () => {
                                      handleSelectParcel(p.id);
                                      setMobilePlotsPane('map');
                                    },
                                  },
                                  {
                                    id: 'edit-in-field',
                                    label: 'Edit / Survey in Field Studio',
                                    icon: <Edit3 className="w-3.5 h-3.5" />,
                                    onSelect: () => handleStartNewSurvey(p.id),
                                  },
                                  {
                                    id: 'primary-markstone',
                                    label: 'Primary Markstone & Land Board',
                                    icon: <Landmark className="w-3.5 h-3.5" />,
                                    onSelect: () => {
                                      handleSelectParcel(p.id);
                                      setShowInspectorDrawer(true);
                                      setMobilePlotsPane('inspector');
                                    },
                                  },
                                  {
                                    id: 'print-plan',
                                    label: 'Print Deed Plan',
                                    icon: <Printer className="w-3.5 h-3.5" />,
                                    onSelect: () => {
                                      handleSelectParcel(p.id);
                                      navigateCanonical({
                                        surface: 'workspace',
                                        workspaceId: activeWorkspace.id,
                                        destination: 'reports',
                                        tab: 'print',
                                      });
                                    },
                                  },
                                  {
                                    id: 'share-plot',
                                    label: 'Share / Client Portal Access',
                                    icon: <Share2 className="w-3.5 h-3.5" />,
                                    dividerBefore: true,
                                    onSelect: () => {
                                      handleSelectParcel(p.id);
                                      const url = `${window.location.origin}${window.location.pathname}#/w/${encodeURIComponent(activeWorkspace.id)}/map?parcel=${encodeURIComponent(p.id)}`;
                                      if (navigator.clipboard?.writeText) {
                                        navigator.clipboard.writeText(url).catch(() => {});
                                      }
                                      setNotice({
                                        tone: 'success',
                                        text: `Copied direct link for "${p.revision.alias}".`,
                                      });
                                    },
                                  },
                                  {
                                    id: 'duplicate',
                                    label: 'Duplicate Plot',
                                    icon: <Copy className="w-3.5 h-3.5" />,
                                    onSelect: () => handleDuplicateParcel(p),
                                  },
                                  {
                                    id: 'archive',
                                    label: p.metadata?.archived ? 'Restore from Archive' : 'Archive Plot',
                                    icon: p.metadata?.archived ? (
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    ) : (
                                      <Archive className="w-3.5 h-3.5" />
                                    ),
                                    onSelect: () => handleToggleArchive(p.id),
                                  },
                                  ...(p.origin !== 'synthetic-fixture' && canEditSurvey
                                    ? [
                                        {
                                          id: 'delete',
                                          label: 'Delete Plot',
                                          icon: <Trash2 className="w-3.5 h-3.5" />,
                                          danger: true,
                                          dividerBefore: true,
                                          onSelect: () => setConfirmDeleteId(p.id),
                                        },
                                      ]
                                    : []),
                                ];
                                return (
                                  <div
                                    key={p.id}
                                    onContextMenu={(e) =>
                                      openPortfolioContextMenu(e, parcelCtxItems)
                                    }
                                    className={`p-2 border ${
                                      isSel
                                        ? 'border-ms-brand bg-ms-brand-subtle'
                                        : 'border-ms-border bg-ms-surface-secondary hover:bg-ms-surface-hover'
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
                                        <span className="font-mono text-[10.5px] font-semibold text-ms-link shrink-0">
                                          {formatArea(p.revision.metrics.netM2, areaUnit)}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between text-[10.5px] text-ms-muted">
                                        <span className="truncate">
                                          {p.metadata?.primaryMarkstoneCode
                                            ? `▲ ${p.metadata.primaryMarkstoneCode} · `
                                            : ''}
                                          {p.metadata?.district ||
                                            p.metadata?.location ||
                                            p.sourceLabel}
                                        </span>
                                        <StatusIndicator
                                          status={p.metadata?.archived ? 'archived' : 'active'}
                                          label={p.metadata?.archived ? 'Archived' : 'Active'}
                                        />
                                      </div>
                                    </button>
                                    <div className="flex items-center justify-end gap-1 pt-1 mt-1 border-t border-black/5">
                                      <button
                                        type="button"
                                        title="Duplicate parcel"
                                        onClick={() => handleDuplicateParcel(p)}
                                        className="p-1 text-ms-secondary hover:text-ms-ink"
                                      >
                                        <Copy className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        title={p.metadata?.archived ? 'Unarchive' : 'Archive'}
                                        onClick={() => handleToggleArchive(p.id)}
                                        className="p-1 text-ms-secondary hover:text-ms-ink"
                                      >
                                        {p.metadata?.archived ? <RotateCcw className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                                      </button>
                                      {p.origin !== 'synthetic-fixture' && canEditSurvey && (
                                        <button
                                          type="button"
                                          title="Delete parcel"
                                          onClick={() => setConfirmDeleteId(p.id)}
                                          className="p-1 text-ms-error"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      )}
                                      <ContextMenuButton
                                        ariaLabel={`Actions for ${p.revision.alias}`}
                                        size="sm"
                                        items={parcelCtxItems}
                                      />
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </section>

                        {/* Center Map */}
                        <section
                          className={`${mobilePlotsPane === 'map' ? 'block' : 'hidden lg:block'} ${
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
                              startRemotePlotNonce={remotePlotNonce}
                              hasExplicitTarget={Boolean(location.parcelId)}
                              workspaceId={activeWorkspace.id}
                              accountKey={authUser?.uid ?? 'local'}
                              onSelectParcel={handleSelectParcel}
                              onCreateDrawnParcel={canEditSurvey ? handleCreateDrawnParcel : undefined}
                              onSaveRoadLayer={canEditSurvey ? handleSaveRoadLayer : undefined}
                              onSaveEditedParcel={canEditSurvey ? handleSaveEditedParcel : undefined}
                            />
                          ) : (
                            <ParcelVectorCanvas
                              parcels={workspaceParcels}
                              selectedParcelId={selectedParcel?.id ?? ''}
                              selectedAnalysis={selectedAnalysis}
                              compareRevision={compareRevision}
                              mapLayers={wsMapLayers}
                              surveyPoints={wsSurveyPoints}
                              selectedEdgeId={selectedEdgeId}
                              focusPartIndex={focusPartIndex}
                              areaUnit={areaUnit}
                              lengthUnit={lengthUnit}
                              onSelectParcel={handleSelectParcel}
                              onSelectEdge={setSelectedEdgeId}
                              onClearFocusPart={() => setFocusPartIndex(null)}
                              onCreateDrawnParcel={canEditSurvey ? handleCreateDrawnParcel : undefined}
                            />
                          )}
                        </section>

                        {/* Inspector */}
                        <section
                          className={`${mobilePlotsPane === 'inspector' ? 'block' : 'hidden'} ${
                            showInspectorDrawer ? 'lg:block lg:col-span-4' : 'lg:hidden'
                          }`}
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
                              surveyPoints={wsSurveyPoints}
                              hasOverlap={detectPortfolioOverlaps(workspaceParcels).some(
                                (f) =>
                                  f.parcelAId === selectedParcel.id ||
                                  f.parcelBId === selectedParcel.id
                              )}
                              overlapAreaM2={detectPortfolioOverlaps(workspaceParcels)
                                .filter(
                                  (f) =>
                                    f.parcelAId === selectedParcel.id ||
                                    f.parcelBId === selectedParcel.id
                                )
                                .reduce((sum, f) => sum + f.sharedAreaM2, 0)}
                              onAreaUnitChange={setAreaUnit}
                              onLengthUnitChange={setLengthUnit}
                              onSelectEdge={setSelectedEdgeId}
                              onFocusPart={setFocusPartIndex}
                              onSelectRevision={setSelectedRevisionId}
                              onToggleCompareRevision={setCompareRevisionId}
                              onEditInField={(p) => handleStartNewSurvey(p.id)}
                              onOpenPrintPlan={(p) => {
                                handleSelectParcel(p.id);
                                navigateCanonical({
                                  surface: 'workspace',
                                  workspaceId: activeWorkspace.id,
                                  destination: 'reports',
                                  tab: 'print',
                                });
                              }}
                              onUpdateParcelMetadata={
                                canEditSurvey ? handleUpdateParcelMetadata : undefined
                              }
                              onShareParcel={(p) => {
                                const url = `${window.location.origin}${window.location.pathname}#/w/${encodeURIComponent(activeWorkspace.id)}/map?parcel=${encodeURIComponent(p.id)}`;
                                if (navigator.clipboard?.writeText) {
                                  navigator.clipboard.writeText(url).catch(() => {});
                                }
                                setNotice({
                                  tone: 'success',
                                  text: `Copied shareable parcel link for "${p.revision.alias}".`,
                                });
                              }}
                              onDeleteParcel={
                                selectedParcel.origin !== 'synthetic-fixture' && canEditSurvey
                                  ? (id) => setConfirmDeleteId(id)
                                  : undefined
                              }
                              onOpenPrimaryMarkstones={() =>
                                navigateCanonical({
                                  surface: 'workspace',
                                  workspaceId: activeWorkspace.id,
                                  destination: 'surveys',
                                  view: 'points',
                                })
                              }
                              onOpenProperty={(propId) =>
                                navigateCanonical({
                                  surface: 'workspace',
                                  workspaceId: activeWorkspace.id,
                                  destination: 'land',
                                  view: 'properties',
                                  propertyId: propId,
                                })
                              }
                              onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                              onDxfExported={() =>
                                appendAudit('export.dxf', 'parcel', selectedParcel.id, `Exported DXF for "${selectedParcel.revision.alias}".`)
                              }
                            />
                          ) : (
                            <EmptyState
                              icon={<FolderOpen className="w-5 h-5" />}
                              title="No parcel selected"
                              description="Select a parcel or capture a new survey."
                            />
                          )}
                        </section>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* 3. CLIENTS (Professional only) */}
              {location.destination === 'clients' && (
                <ClientDetailWorkspace
                  workspaceId={activeWorkspace.id}
                  role={currentRole}
                  clients={wsClients}
                  projects={wsProjects}
                  properties={wsProperties}
                  parcels={workspaceParcels}
                  documents={wsDocuments}
                  shareGrants={wsShareGrants}
                  selectedClientId={location.clientId}
                  activeTab={location.tab}
                  onNavigate={navigateCanonical}
                  onAddClient={(cli) => {
                    setPlatformState((prev) => ({ ...prev, clients: [cli, ...prev.clients] }));
                    appendAudit('client.created', 'client', cli.id, `Added client "${cli.name}".`);
                  }}
                  onUpdateClient={(cli) =>
                    setPlatformState((prev) => ({
                      ...prev,
                      clients: prev.clients.map((c) => (c.id === cli.id ? cli : c)),
                    }))
                  }
                  onAddProject={(proj) => {
                    setPlatformState((prev) => ({ ...prev, projects: [proj, ...prev.projects] }));
                    appendAudit('project.created', 'project', proj.id, `Created project "${proj.title}".`);
                  }}
                  onRevokeShare={(grantId) => {
                    const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
                    setPlatformState((prev) => ({
                      ...prev,
                      shareGrants: prev.shareGrants.map((g) =>
                        g.id === grantId ? { ...g, status: 'revoked', revokedAtUtc: ts } : g
                      ),
                    }));
                  }}
                  onOpenClientPortal={(clientId) => {
                    setPortalClientId(clientId);
                    switchSurface('client-portal');
                  }}
                  onDirtyChange={setHasUnsavedChanges}
                />
              )}

              {/* 4. PROJECTS (Professional only) */}
              {location.destination === 'projects' && (
                <ProjectDetailWorkspace
                  workspace={activeWorkspace}
                  role={currentRole}
                  actorName={actorDisplayName}
                  projects={wsProjects}
                  clients={wsClients}
                  properties={wsProperties}
                  parcels={workspaceParcels}
                  surveys={wsSurveys}
                  deliverables={wsDeliverables}
                  documents={wsDocuments}
                  shareGrants={wsShareGrants}
                  mapLayers={wsMapLayers}
                  surveyPoints={wsSurveyPoints}
                  assignedSurveyIds={assignedSurveyIds}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  shapefileExportCount={shapefileExportCount}
                  apiCallCount={apiCallCount}
                  selectedProjectId={location.projectId}
                  activeTab={location.tab}
                  activeView={location.view}
                  initialClientId={location.clientId}
                  members={platformState.members.filter((m) => m.workspaceId === activeWorkspace.id)}
                  onNavigate={navigateCanonical}
                  onAddProject={(proj: SurveyProjectRecord) => {
                    setPlatformState((prev) => ({ ...prev, projects: [proj, ...prev.projects] }));
                    appendAudit('project.created', 'project', proj.id, `Created project "${proj.title}".`);
                  }}
                  onUpdateProject={(proj: SurveyProjectRecord) =>
                    setPlatformState((prev) => ({
                      ...prev,
                      projects: prev.projects.map((p) => (p.id === proj.id ? proj : p)),
                    }))
                  }
                  onAddClient={(cli) => {
                    setPlatformState((prev) => ({ ...prev, clients: [cli, ...prev.clients] }));
                    appendAudit('client.created', 'client', cli.id, `Added client "${cli.name}".`);
                  }}
                  onAddSurvey={(surv: SurveyRecord) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      surveys: [surv, ...(prev.surveys ?? [])],
                    }));
                    appendAudit('survey.created', 'survey', surv.id, `Created survey "${surv.title}".`);
                  }}
                  onGrantShare={(grant) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      shareGrants: [grant, ...prev.shareGrants],
                    }));
                    appendAudit('share.granted', 'share_grant', grant.id, `Shared "${grant.parcelAlias}" with ${grant.clientName}.`);
                  }}
                  onRevokeShare={(grantId) => {
                    const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
                    setPlatformState((prev) => ({
                      ...prev,
                      shareGrants: prev.shareGrants.map((g) =>
                        g.id === grantId ? { ...g, status: 'revoked', revokedAtUtc: ts } : g
                      ),
                    }));
                  }}
                  onRevokeDeliverable={(deliverableId) => {
                    const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
                    setPlatformState((prev) => ({
                      ...prev,
                      deliverables: (prev.deliverables ?? []).map((d) =>
                        d.id === deliverableId ? { ...d, status: 'withdrawn' } : d
                      ),
                      shareGrants: prev.shareGrants.map((g) =>
                        g.deliverableId === deliverableId && g.status === 'active'
                          ? { ...g, status: 'revoked', revokedAtUtc: ts }
                          : g
                      ),
                    }));
                    appendAudit('deliverable.revoked', 'deliverable', deliverableId, `Withdrew deliverable ${deliverableId} and revoked linked shares.`);
                  }}
                  onOperationsChange={() => setDataRevisionKey((k) => k + 1)}
                  onDirtyChange={setHasUnsavedChanges}
                />
              )}

              {/* 5. LAND REGISTER (My Land / Land & Properties) */}
              {location.destination === 'land' && (
                <LandRegisterWorkspace
                  workspace={activeWorkspace}
                  role={currentRole}
                  actorName={actorDisplayName}
                  parcels={workspaceParcels}
                  properties={wsProperties}
                  surveys={wsSurveys}
                  projects={wsProjects}
                  documents={wsDocuments}
                  mapLayers={wsMapLayers}
                  surveyPoints={wsSurveyPoints}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  selectedParcelId={location.parcelId}
                  selectedPropertyId={location.propertyId}
                  activeTab={location.tab}
                  activeView={location.view}
                  onNavigate={navigateCanonical}
                  onStartSurveyForParcel={(parcelId) => handleStartNewSurvey(parcelId)}
                  onAdoptBoundary={(updatedParcel, updatedSurvey) => {
                    handleUpsertParcel(updatedParcel, true);
                    setPlatformState((prev) => ({
                      ...prev,
                      surveys: (prev.surveys ?? []).map((s) =>
                        s.id === updatedSurvey.id ? updatedSurvey : s
                      ),
                    }));
                    appendAudit('parcel.boundary_adopted', 'parcel', updatedParcel.id, `Adopted boundary into "${updatedParcel.revision.alias}".`);
                    setNotice({ tone: 'success', text: `Adopted boundary into "${updatedParcel.revision.alias}".` });
                  }}
                  onAddProperty={(prop) => {
                    setPlatformState((prev) => ({ ...prev, properties: [prop, ...prev.properties] }));
                    appendAudit('property.created', 'property', prop.id, `Created property "${prop.title}".`);
                  }}
                  onUpdateProperty={(prop) =>
                    setPlatformState((prev) => ({
                      ...prev,
                      properties: prev.properties.map((x) => (x.id === prop.id ? prop : x)),
                    }))
                  }
                  onDeleteProperty={(id) =>
                    setPlatformState((prev) => ({
                      ...prev,
                      properties: prev.properties.filter((x) => x.id !== id),
                    }))
                  }
                  onDirtyChange={setHasUnsavedChanges}
                />
              )}

              {/* 6. SURVEYS (My Surveys / Project Surveys / Contextual Survey Editor) */}
              {location.destination === 'surveys' && (
                <SurveyRecordWorkspace
                  workspace={activeWorkspace}
                  platform={platformState}
                  role={currentRole}
                  actorName={actorDisplayName}
                  surveys={wsSurveys}
                  projects={wsProjects}
                  clients={wsClients}
                  parcels={workspaceParcels}
                  properties={wsProperties}
                  deliverables={wsDeliverables}
                  documents={wsDocuments}
                  surveyPoints={wsSurveyPoints}
                  mapLayers={wsMapLayers}
                  qualityReviews={wsQualityReviews}
                  assignedSurveyIds={assignedSurveyIds}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  preferences={preferences}
                  mapsQuotaExceeded={mapsQuotaExceeded}
                  selectedSurveyId={location.surveyId}
                  requestedRevisionId={location.revisionId}
                  activeTab={location.tab}
                  activeView={location.view}
                  initialProjectId={location.projectId}
                  initialParcelId={location.parcelId}
                  onNavigate={navigateCanonical}
                  onUpdatePlatform={setPlatformState}
                  onCreateSurvey={(surv) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      surveys: [surv, ...(prev.surveys ?? [])],
                      syncQueue: enqueueSyncOperation(prev.syncQueue ?? [], {
                        idempotencyKey: `survey:${surv.id}:create`,
                        workspaceId: activeWorkspace.id,
                        entityType: 'survey',
                        entityId: surv.id,
                        label: `Saved survey "${surv.title}" locally`,
                        ownerRole: currentRole,
                        ownerName: actorDisplayName,
                        status: 'pending',
                      }),
                    }));
                  }}
                  onUpdateSurvey={(surv) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      surveys: (prev.surveys ?? []).map((s) => (s.id === surv.id ? surv : s)),
                      syncQueue: enqueueSyncOperation(prev.syncQueue ?? [], {
                        idempotencyKey: `survey:${surv.id}:${surv.currentRevisionId}`,
                        workspaceId: activeWorkspace.id,
                        entityType: 'survey',
                        entityId: surv.id,
                        label: `Updated "${surv.title}" (${surv.status})`,
                        ownerRole: currentRole,
                        ownerName: actorDisplayName,
                        status: 'pending',
                      }),
                    }));
                  }}
                  onUpsertParcel={handleUpsertParcel}
                  onCreateProject={(proj) => {
                    setPlatformState((prev) => ({ ...prev, projects: [proj, ...prev.projects] }));
                    appendAudit('project.created', 'project', proj.id, `Created project "${proj.title}".`);
                  }}
                  onCreateDeliverable={(deliv) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      deliverables: [deliv, ...(prev.deliverables ?? [])],
                    }));
                  }}
                  onAddDocument={(doc) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      workspaceDocuments: [doc, ...prev.workspaceDocuments],
                    }));
                  }}
                  onRecordQualityReview={(qr) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      qualityReviews: [qr, ...prev.qualityReviews],
                    }));
                  }}
                  onCommitLots={handleCommitLotsToPortfolio}
                  onUpdatePreferences={(next) => {
                    setPreferences(next);
                    setAreaUnit(next.areaUnit);
                    setLengthUnit(next.lengthUnit);
                  }}
                  onRestoreBackup={(restored, summary) => {
                    setParcels(restored);
                    setNotice({ tone: 'success', text: summary });
                  }}
                  onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                  onSaveRoadLayer={canEditSurvey ? handleSaveRoadLayer : undefined}
                  onAudit={appendAudit}
                  onDirtyChange={setHasUnsavedChanges}
                />
              )}

              {/* 7. INDEPENDENT SURVEY TOOLS (COGO, CRS & Shared Control Points — Explicit Target Required N24) */}
              {location.destination === 'tools' && (
                <div className="space-y-3">
                  <div className="bg-ms-surface border border-ms-border px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1" role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={toolsTab === 'cogo'}
                        onClick={() => setToolsTab('cogo')}
                        className={`px-3 py-1 text-[12.5px] font-medium border-b-2 ${
                          toolsTab === 'cogo'
                            ? 'border-ms-brand text-ms-link'
                            : 'border-transparent text-ms-secondary hover:text-ms-ink'
                        }`}
                      >
                        COGO, Traverse &amp; CRS
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={toolsTab === 'control-points'}
                        onClick={() => setToolsTab('control-points')}
                        className={`px-3 py-1 text-[12.5px] font-medium border-b-2 ${
                          toolsTab === 'control-points'
                            ? 'border-ms-brand text-ms-link'
                            : 'border-transparent text-ms-secondary hover:text-ms-ink'
                        }`}
                      >
                        Survey Control Register
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={toolsTab === 'subdivision'}
                        onClick={() => setToolsTab('subdivision')}
                        className={`px-3 py-1 text-[12.5px] font-medium border-b-2 ${
                          toolsTab === 'subdivision'
                            ? 'border-ms-brand text-ms-link'
                            : 'border-transparent text-ms-secondary hover:text-ms-ink'
                        }`}
                      >
                        Divide Land &amp; Roads
                      </button>
                    </div>

                    {toolsTab === 'cogo' && (
                      <div className="flex flex-wrap items-center gap-2 text-[12px]">
                        <span className="text-ms-secondary">Save COGO output to:</span>
                        <select
                          aria-label="Target survey for COGO output"
                          value={toolsTargetSurveyId}
                          onChange={(e) => {
                            const sid = e.target.value;
                            setToolsTargetSurveyId(sid);
                            const found = editableSurveysForTools.find((s) => s.id === sid);
                            setToolsTargetRevisionId(found?.currentRevisionId ?? '');
                          }}
                          className="h-7 px-2 text-[12px]"
                        >
                          <option value="">Scratchpad only (select survey to save)</option>
                          {editableSurveysForTools.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.title}
                            </option>
                          ))}
                        </select>
                        {toolsTargetSurveyId && (
                          <select
                            aria-label="Target survey revision"
                            value={toolsTargetRevisionId}
                            onChange={(e) => setToolsTargetRevisionId(e.target.value)}
                            className="h-7 px-2 text-[12px] font-mono"
                          >
                            {(
                              editableSurveysForTools.find((s) => s.id === toolsTargetSurveyId)?.revisions ?? []
                            )
                              .filter((r) => !r.frozen && r.status === 'draft')
                              .map((r) => (
                                <option key={r.revisionId} value={r.revisionId}>
                                  {`R${r.versionNumber}`}
                                </option>
                              ))}
                          </select>
                        )}
                      </div>
                    )}
                  </div>

                  {toolsTab === 'cogo' ? (
                    <CogoToolsWorkspace
                      parcels={workspaceParcels}
                      selectedParcelId={selectedParcel?.id ?? ''}
                      onCommitParcelRevision={(revision, sourceLabel) => {
                        // Explicit target required — never silently overwrite an existing survey (N24)
                        if (!toolsTargetSurveyId || !toolsTargetRevisionId) {
                          setNotice({
                            tone: 'warning',
                            text: 'Select an explicit target survey and editable revision in the bar above before saving COGO results.',
                          });
                          return;
                        }
                        const target = wsSurveys.find((s) => s.id === toolsTargetSurveyId);
                        if (!target) return;
                        const targetRev = target.revisions.find(
                          (r) => r.revisionId === toolsTargetRevisionId
                        );
                        if (!targetRev || targetRev.frozen || targetRev.status !== 'draft') {
                          setNotice({
                            tone: 'error',
                            text: 'Target revision is frozen. Reopen the survey as a new revision first.',
                          });
                          return;
                        }
                        const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
                        setPlatformState((prev) => ({
                          ...prev,
                          surveys: (prev.surveys ?? []).map((s) =>
                            s.id === target.id
                              ? {
                                  ...s,
                                  updatedAtUtc: now,
                                  syncState: 'pending',
                                  revisions: s.revisions.map((r) =>
                                    r.revisionId === targetRev.revisionId
                                      ? {
                                          ...r,
                                          geometry: revision.geometry,
                                          metrics: revision.metrics,
                                          savedAtUtc: now,
                                        }
                                      : r
                                  ),
                                }
                              : s
                          ),
                        }));
                        appendAudit(
                          'tools.cogo_saved_to_survey',
                          'survey',
                          target.id,
                          `Saved ${sourceLabel} calculation into "${target.title}" (R${targetRev.versionNumber}).`
                        );
                        setNotice({
                          tone: 'success',
                          text: `Saved ${sourceLabel} result into "${target.title}" (R${targetRev.versionNumber}).`,
                        });
                      }}
                    />
                  ) : toolsTab === 'subdivision' ? (
                    <SubdivisionWorkspace
                      parcels={workspaceParcels}
                      selectedParcelId={selectedParcel?.id ?? ''}
                      areaUnit={areaUnit}
                      lengthUnit={lengthUnit}
                      properties={wsProperties}
                      onSelectParcel={(pid: string) => setSelectedParcelId(pid)}
                      onCommitLotsToPortfolio={
                        canEditSurvey ? handleCommitLotsToPortfolio : undefined
                      }
                      onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                    />
                  ) : (
                    <SurveyPointsWorkspace
                      platform={platformState}
                      parcels={workspaceParcels}
                      selectedParcelId={selectedParcel?.id ?? ''}
                      onUpdatePlatform={setPlatformState}
                    />
                  )}
                </div>
              )}

              {/* 8. REPORTS HUB */}
              {location.destination === 'reports' && (
                <ReportsHubWorkspace
                  workspace={activeWorkspace}
                  platform={platformState}
                  role={currentRole}
                  deliverables={wsDeliverables}
                  surveys={wsSurveys}
                  projects={wsProjects}
                  clients={wsClients}
                  parcels={workspaceParcels}
                  shareGrants={wsShareGrants}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  preferences={preferences}
                  activeTab={location.tab}
                  onNavigate={navigateCanonical}
                  onSelectParcel={handleSelectParcel}
                  onUpdatePlatform={setPlatformState}
                  onImportRevisions={handleImportRevisions}
                  onUpdatePreferences={(next) => {
                    setPreferences(next);
                    setAreaUnit(next.areaUnit);
                    setLengthUnit(next.lengthUnit);
                  }}
                  onRestoreBackup={(restored, summary) => {
                    setParcels(restored);
                    setNotice({ tone: 'success', text: summary });
                  }}
                  onRevokeShare={(grantId) => {
                    const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
                    setPlatformState((prev) => ({
                      ...prev,
                      shareGrants: prev.shareGrants.map((g) =>
                        g.id === grantId ? { ...g, status: 'revoked', revokedAtUtc: ts } : g
                      ),
                    }));
                  }}
                  onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                  onApiActivity={() => setApiCallCount((c) => c + 1)}
                  onAudit={appendAudit}
                />
              )}

              {/* 9. SETTINGS HUB */}
              {location.destination === 'settings' && (
                <SettingsHubWorkspace
                  workspace={activeWorkspace}
                  platform={platformState}
                  role={currentRole}
                  actorName={actorDisplayName}
                  accessCtx={accessCtx}
                  parcels={workspaceParcels}
                  deletedParcels={deletedParcels}
                  clients={wsClients}
                  projects={wsProjects}
                  qualityReviews={wsQualityReviews}
                  auditEvents={wsAuditEvents}
                  syncConflicts={wsSyncConflicts}
                  syncQueue={wsSyncQueue}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  preferences={preferences}
                  shapefileExportCount={shapefileExportCount}
                  apiCallCount={apiCallCount}
                  userEmail={authUser?.email ?? null}
                  syncBusy={syncBusy}
                  activeSection={location.settingsSection}
                  activeTab={location.tab}
                  onNavigate={navigateCanonical}
                  onUpdatePlatform={setPlatformState}
                  onChangeAreaUnit={setAreaUnit}
                  onChangeLengthUnit={setLengthUnit}
                  onUpdatePreferences={(next) => {
                    setPreferences(next);
                    setAreaUnit(next.areaUnit);
                    setLengthUnit(next.lengthUnit);
                  }}
                  onSyncPush={() => handlePushCloudSync()}
                  onSyncPull={handlePullCloudSync}
                  onRetrySyncQueueItem={(itemId) => {
                    setPlatformState((prev) => ({
                      ...prev,
                      syncQueue: (prev.syncQueue ?? []).map((q) =>
                        q.id === itemId ? { ...q, status: 'pending', attempts: q.attempts + 1 } : q
                      ),
                    }));
                    void handlePushCloudSync();
                  }}
                  onResolveConflict={handleResolveConflict}
                  onRestoreDeletedParcel={handleRestoreDeletedParcel}
                  onImportRevisions={handleImportRevisions}
                  onShapefileExported={() => setShapefileExportCount((c) => c + 1)}
                  onApiActivity={() => setApiCallCount((c) => c + 1)}
                  onAudit={appendAudit}
                  onOperationsChange={() => setDataRevisionKey((k) => k + 1)}
                  navV2Enabled={navV2Enabled}
                  onToggleNavV2={(next) => {
                    setNavV2Enabled(next);
                    setNavV2EnabledState(next);
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>
        </>
      )}

      {/* Overlays & Modals */}
      <QuickCommandModal
        open={commandOpen}
        workspace={activeWorkspace}
        accessCtx={accessCtx}
        parcels={workspaceParcels}
        properties={wsProperties}
        surveys={wsSurveys}
        projects={wsProjects}
        clients={wsClients}
        surveyPoints={wsSurveyPoints}
        deliverables={wsDeliverables}
        assignedSurveyIds={assignedSurveyIds}
        activeSurveyId={location.destination === 'surveys' ? location.surveyId : undefined}
        areaUnit={areaUnit}
        onClose={() => setCommandOpen(false)}
        onNavigateCanonical={navigateCanonical}
        onStartNewSurvey={() => handleStartNewSurvey()}
      />

      <WorkspaceContextModal
        open={workspaceModalOpen}
        workspaces={platformState.workspaces}
        activeWorkspaceId={activeWorkspace.id}
        currentRole={currentRole}
        surface={location.surface}
        areaUnit={areaUnit}
        lengthUnit={lengthUnit}
        onSelectWorkspace={handleSwitchWorkspace}
        onSelectRole={(r) => setPlatformState((prev) => ({ ...prev, activeRole: r }))}
        onSelectSurface={switchSurface}
        onChangeAreaUnit={setAreaUnit}
        onChangeLengthUnit={setLengthUnit}
        onClose={() => setWorkspaceModalOpen(false)}
      />

      <NotificationsDrawer
        open={notificationsOpen}
        notifications={workspaceNotifications}
        onClose={() => setNotificationsOpen(false)}
        onNavigateRoute={navigateLegacyRoute}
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
        contextLabel={pendingNavAction?.label ?? 'Active Editor'}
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

      {portfolioContextMenu}

      {confirmDeleteId && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            className="bg-ms-surface border border-ms-border max-w-sm w-full p-4 space-y-3 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-[14px] font-bold text-ms-ink">Move parcel to tombstones?</h2>
            <p className="text-[12px] text-ms-secondary">
              This removes the parcel from active views while preserving a recoverable tombstone
              under Settings → Offline &amp; Sync.
            </p>
            <div className="flex justify-end gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setConfirmDeleteId(null)}>
                Cancel
              </Button>
              <Button size="sm" variant="destructive" onClick={() => handleDeleteConfirmed(confirmDeleteId)}>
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
