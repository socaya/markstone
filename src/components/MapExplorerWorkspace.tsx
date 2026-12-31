import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Edit3,
  FileText,
  Layers,
  Minus,
  Moon,
  MoreHorizontal,
  PanelLeftOpen,
  PanelRightOpen,
  Plus,
  Search,
  Square,
  Sun,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  formatArea,
  formatLength,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import type {
  AreaUnit,
  LengthUnit,
  LocalParcelRecord,
  MapLayerRecord,
  ParcelRevision,
  PropertyMetadata,
  PropertyRecord,
  SurveyAnalysis,
  SurveyPointRecord,
  WorkspaceTenant,
} from '../types/parcel';
import type { CanonicalDestinationId, CanonicalLocation } from '../engine/navigationRouter';
import { MapExplorerRibbon, type ExplorerBasemap, type RibbonMode } from './MapExplorerRibbon';
import { ParcelInspector } from './ParcelInspector';
import { ParcelVectorCanvas } from './ParcelVectorCanvas';
import { SatelliteGisMap, type RemotePlotMetadata } from './SatelliteGisMap';
import { MapLayersWorkspace } from './MapLayersWorkspace';
import type { PlatformState } from '../engine/platformStore';
import { ContextMenuButton, type ContextMenuItem } from './ui/ContextMenu';
import { MarkstoneLogo } from './ui/MarkstoneLogo';

export interface MapExplorerWorkspaceProps {
  activeWorkspace: WorkspaceTenant;
  platformState: PlatformState;
  setPlatformState: React.Dispatch<React.SetStateAction<PlatformState>>;
  authUser: User | null;
  darkTheme: boolean;
  onToggleTheme: () => void;
  onOpenWorkspaceModal: () => void;
  onOpenAccountModal: () => void;
  onOpenCommandModal: () => void;
  onOpenNotifications?: () => void;
  notificationCount?: number;
  allowedDestinations?: Array<{ id: CanonicalDestinationId; label: string }>;
  onNavigateCanonical: (loc: CanonicalLocation) => void;
  // Sync & storage status
  pendingSyncCount: number;
  lastCloudSyncUtc?: string | null;
  // Parcels & selection
  workspaceParcels: LocalParcelRecord[];
  filteredParcels: LocalParcelRecord[];
  selectedParcel: LocalParcelRecord | null;
  activeRevision: ParcelRevision | null;
  selectedAnalysis: SurveyAnalysis | null;
  compareRevision: ParcelRevision | null;
  compareRevisionId: string | null;
  wsMapLayers: MapLayerRecord[];
  wsSurveyPoints: SurveyPointRecord[];
  linkedPropertyForSelected: PropertyRecord | null;
  // Units & preferences
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  coordFormat: 'dd' | 'dms' | 'utm';
  selectedEdgeId: string | null;
  focusPartIndex: number | null;
  mapsQuotaExceeded: boolean;
  canEditSurvey: boolean;
  hasExplicitTarget: boolean;
  hasOverlap: boolean;
  overlapAreaM2: number;
  // Handlers
  onSelectParcel: (parcelId: string) => void;
  onAreaUnitChange: (unit: AreaUnit) => void;
  onLengthUnitChange: (unit: LengthUnit) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onFocusPart: (partIndex: number | null) => void;
  onSelectRevision: (revisionId: string) => void;
  onToggleCompareRevision: (revisionId: string | null) => void;
  onStartNewSurvey: (parcelId?: string) => void;
  onOpenPrintPlan: (parcel: LocalParcelRecord) => void;
  onUpdateParcelMetadata?: (parcelId: string, nextMeta: PropertyMetadata) => void;
  onCreateDrawnParcel?: (
    ring: import('../types/parcel').Position[],
    meta?: RemotePlotMetadata,
  ) => void;
  onSaveRoadLayer?: (layer: MapLayerRecord) => void;
  onSaveEditedParcel?: (
    parcelId: string,
    revision: ParcelRevision,
    vertexMeta: import('../engine/boundaryEditor').PersistedVertexLockMeta[],
  ) => void;
  onShareParcel: (parcel: LocalParcelRecord) => void;
  onDeleteParcel?: (parcelId: string) => void;
  onImportFile: () => void;
  onBuildParcelContextItems: (parcel: LocalParcelRecord) => ContextMenuItem[];
  onOpenContextMenu: (ev: React.MouseEvent, items: ContextMenuItem[]) => void;
  onNotice: (tone: 'info' | 'warning' | 'error' | 'success', text: string) => void;
}

const LAYER_STORAGE_KEY = 'markstone.explorer.panels.v21';

interface PanelPersistence {
  layersOpen: boolean;
  detailsOpen: boolean;
}

function loadPanelPrefs(): PanelPersistence {
  try {
    const raw = localStorage.getItem(LAYER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PanelPersistence>;
      return {
        layersOpen: typeof parsed.layersOpen === 'boolean' ? parsed.layersOpen : true,
        detailsOpen: typeof parsed.detailsOpen === 'boolean' ? parsed.detailsOpen : true,
      };
    }
  } catch {
    // ignore storage failures
  }
  return { layersOpen: true, detailsOpen: true };
}

function formatCoordAxis(val: number, posHem: string, negHem: string): string {
  const hem = val >= 0 ? posHem : negHem;
  return `${Math.abs(val).toFixed(5)}° ${hem}`;
}

function methodSourceLabel(methods: string[] | undefined): string {
  if (!methods || methods.length === 0) return 'Map sketch';
  if (methods.includes('external')) return 'RTK / External GNSS';
  if (methods.includes('walk')) return 'GNSS walk track';
  if (methods.includes('gps')) return 'GNSS point capture';
  if (methods.includes('traverse')) return 'COGO traverse';
  if (methods.includes('manual')) return 'Manual coordinates';
  if (methods.includes('import')) return 'Imported boundary';
  return 'Map sketch';
}

function countCorners(rev: ParcelRevision | null): number {
  if (!rev) return 0;
  return normalizeGeometryToParts(rev.geometry).reduce(
    (sum, poly) => sum + poly.reduce((rSum, ring) => rSum + Math.max(0, ring.length - 1), 0),
    0,
  );
}

/**
 * Derive Length × Width ONLY for valid 4-corner near-rectangles (opposite edges within 1.5%).
 * Per Section 1B: never prescribe width or length for arbitrary irregular polygons.
 */
function deriveRectangularDimensions(
  analysis: SurveyAnalysis | null,
): { lengthM: number; widthM: number } | null {
  if (!analysis || analysis.edges.length !== 4) return null;
  const lens = analysis.edges.map((e) => e.outgoingLengthM);
  const diffA = Math.abs(lens[0] - lens[2]) / Math.max(lens[0], lens[2], 1);
  const diffB = Math.abs(lens[1] - lens[3]) / Math.max(lens[1], lens[3], 1);
  if (diffA > 0.015 || diffB > 0.015) return null;
  const a = (lens[0] + lens[2]) / 2;
  const b = (lens[1] + lens[3]) / 2;
  return { lengthM: Math.max(a, b), widthM: Math.min(a, b) };
}

/**
 * Markstone Brand v2.1 Web Map Explorer (V01 Light & V02 Dark · Pages 1–3).
 * Reference geometry at 1440×864: 66px charcoal top nav, 57px compact GIS ribbon,
 * 254px collapsible layer drawer, fluid center map, 322px collapsible parcel details panel,
 * 37px DM Mono coordinate status bar, and Esc-capable Map Focus Mode.
 */
export const MapExplorerWorkspace: React.FC<MapExplorerWorkspaceProps> = ({
  activeWorkspace,
  platformState,
  setPlatformState,
  authUser,
  darkTheme,
  onToggleTheme,
  onOpenWorkspaceModal,
  onOpenAccountModal,
  onOpenCommandModal,
  onOpenNotifications,
  notificationCount = 0,
  allowedDestinations,
  onNavigateCanonical,
  pendingSyncCount,
  lastCloudSyncUtc,
  workspaceParcels,
  filteredParcels,
  selectedParcel,
  activeRevision,
  selectedAnalysis,
  compareRevision,
  compareRevisionId,
  wsMapLayers,
  wsSurveyPoints,
  linkedPropertyForSelected,
  areaUnit,
  lengthUnit,
  coordFormat,
  selectedEdgeId,
  focusPartIndex,
  mapsQuotaExceeded,
  canEditSurvey,
  hasExplicitTarget,
  hasOverlap,
  overlapAreaM2,
  onSelectParcel,
  onAreaUnitChange,
  onLengthUnitChange,
  onSelectEdge,
  onFocusPart,
  onSelectRevision,
  onToggleCompareRevision,
  onStartNewSurvey,
  onOpenPrintPlan,
  onUpdateParcelMetadata,
  onCreateDrawnParcel,
  onSaveRoadLayer,
  onSaveEditedParcel,
  onShareParcel,
  onDeleteParcel,
  onImportFile,
  onBuildParcelContextItems,
  onOpenContextMenu,
  onNotice,
}) => {
  const [panelPrefs, setPanelPrefs] = useState<PanelPersistence>(loadPanelPrefs);
  const [focusMode, setFocusMode] = useState(false);
  const [preFocusPanels, setPreFocusPanels] = useState<PanelPersistence | null>(null);
  const [activeMode, setActiveMode] = useState<RibbonMode>('select');
  const [basemap, setBasemap] = useState<ExplorerBasemap>(
    mapsQuotaExceeded ? 'vector' : 'satellite',
  );
  const [manageLayersOpen, setManageLayersOpen] = useState(false);
  const [moreNavOpen, setMoreNavOpen] = useState(false);
  const [advancedDetailsOpen, setAdvancedDetailsOpen] = useState(false);
  const [layerFilter, setLayerFilter] = useState('');
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [remotePlotNonce, setRemotePlotNonce] = useState(0);
  const [locationBusy, setLocationBusy] = useState(false);
  const [liveCoord, setLiveCoord] = useState<[number, number] | null>(null);

  // Built-in survey layer visibility flags matching Reference Pages 1 & 2 order
  const [surveyLayers, setSurveyLayers] = useState({
    parcelBoundaries: true,
    cornerLabels: true,
    controlPoints: true,
    roadReserves: false,
    contours: false,
  });

  // Track available viewport width for adaptive breakpoints (Section 1B)
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const moreNavRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Trigger native map resize cleanly when panel tracks collapse or expand
  useEffect(() => {
    const el = mapHostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      window.dispatchEvent(new Event('resize'));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Persist explicit user drawer states
  useEffect(() => {
    try {
      localStorage.setItem(LAYER_STORAGE_KEY, JSON.stringify(panelPrefs));
    } catch {
      // ignore
    }
  }, [panelPrefs]);

  // Escape exits Focus Mode (after nested menus)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (moreNavOpen) {
          setMoreNavOpen(false);
          return;
        }
        if (focusMode) {
          setFocusMode(false);
          if (preFocusPanels) setPanelPrefs(preFocusPanels);
        }
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (moreNavOpen && moreNavRef.current && !moreNavRef.current.contains(e.target as Node)) {
        setMoreNavOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [focusMode, preFocusPanels, moreNavOpen]);

  const toggleFocusMode = () => {
    if (!focusMode) {
      setPreFocusPanels(panelPrefs);
      setFocusMode(true);
    } else {
      setFocusMode(false);
      if (preFocusPanels) setPanelPrefs(preFocusPanels);
    }
  };

  const setLayersOpen = (open: boolean) => {
    setPanelPrefs((prev) => {
      // On 1024-1279px keep one docked drawer at a time
      if (open && viewportWidth >= 1024 && viewportWidth < 1280) {
        return { layersOpen: true, detailsOpen: false };
      }
      return { ...prev, layersOpen: open };
    });
  };

  const setDetailsOpen = (open: boolean) => {
    setPanelPrefs((prev) => {
      if (open && viewportWidth >= 1024 && viewportWidth < 1280) {
        return { layersOpen: false, detailsOpen: true };
      }
      return { ...prev, detailsOpen: open };
    });
  };

  const isDesktopWide = viewportWidth >= 1280;
  const isDesktopCompact = viewportWidth >= 1024 && viewportWidth < 1280;
  const effectiveLayersOpen =
    !focusMode && panelPrefs.layersOpen && (isDesktopWide || (isDesktopCompact && !panelPrefs.detailsOpen));
  const effectiveDetailsOpen = !focusMode && panelPrefs.detailsOpen && (isDesktopWide || isDesktopCompact);

  const builtInLayerItems = useMemo(
    () => [
      {
        id: 'parcelBoundaries' as const,
        label: 'Parcel boundaries',
        checked: surveyLayers.parcelBoundaries,
        available: true,
        hasMenu: true,
      },
      {
        id: 'cornerLabels' as const,
        label: 'Corner labels',
        checked: surveyLayers.cornerLabels,
        available: true,
        hasMenu: true,
      },
      {
        id: 'controlPoints' as const,
        label: 'Control points',
        checked: surveyLayers.controlPoints,
        available: true,
        hasMenu: true,
      },
      {
        id: 'roadReserves' as const,
        label: 'Road reserves',
        checked: surveyLayers.roadReserves,
        available: true,
        hasMenu: true,
      },
      {
        id: 'contours' as const,
        label: 'Contours',
        checked: surveyLayers.contours,
        available: wsMapLayers.some((l) => /contour/i.test(l.name)),
        hasMenu: false,
      },
    ],
    [surveyLayers, wsMapLayers],
  );

  const visibleBuiltInLayers = useMemo(() => {
    const q = layerFilter.trim().toLowerCase();
    if (!q) return builtInLayerItems;
    return builtInLayerItems.filter((item) => item.label.toLowerCase().includes(q));
  }, [builtInLayerItems, layerFilter]);

  const filteredDrawerParcels = useMemo(() => {
    const q = layerFilter.trim().toLowerCase();
    if (!q) return filteredParcels;
    return filteredParcels.filter(
      (p) =>
        p.revision.alias.toLowerCase().includes(q) ||
        (p.metadata?.reference ?? '').toLowerCase().includes(q) ||
        (p.metadata?.location ?? '').toLowerCase().includes(q),
    );
  }, [filteredParcels, layerFilter]);

  const handleMyLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotice('warning', 'Geolocation is unavailable in this browser.');
      return;
    }
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationBusy(false);
        setLiveCoord([pos.coords.longitude, pos.coords.latitude]);
        onNotice(
          'success',
          `Location fix acquired (±${Math.round(pos.coords.accuracy)} m): ${pos.coords.latitude.toFixed(5)}°, ${pos.coords.longitude.toFixed(5)}°`,
        );
      },
      (err) => {
        setLocationBusy(false);
        const reason =
          err.code === 1
            ? 'Location permission denied. Enable browser location access and retry.'
            : err.code === 3
              ? 'Location request timed out. Move to clear sky and retry.'
              : 'Device position unavailable.';
        onNotice('warning', reason);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const handleMapSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = mapSearchQuery.trim();
    if (!q) return;
    // Check direct lat, lon coordinates
    const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const a = Number(coordMatch[1]);
      const b = Number(coordMatch[2]);
      if (Math.abs(a) <= 90 && Math.abs(b) <= 180) {
        setLiveCoord([b, a]);
        onNotice('info', `Centered coordinates: ${formatCoordAxis(a, 'N', 'S')} ${formatCoordAxis(b, 'E', 'W')}`);
        return;
      }
    }
    // Otherwise match parcel name/reference
    const match = workspaceParcels.find(
      (p) =>
        p.revision.alias.toLowerCase().includes(q.toLowerCase()) ||
        (p.metadata?.reference ?? '').toLowerCase().includes(q.toLowerCase()),
    );
    if (match) {
      onSelectParcel(match.id);
      setDetailsOpen(true);
      onNotice('success', `Selected parcel "${match.revision.alias}".`);
    } else {
      onNotice('info', `No matching parcel for "${q}". Try parcel name or decimal lat, lon.`);
    }
  };

  const displayMetrics = selectedAnalysis?.computedMetrics ?? activeRevision?.metrics ?? null;
  const rectDims = useMemo(() => deriveRectangularDimensions(selectedAnalysis), [selectedAnalysis]);
  const cornerCount = useMemo(() => countCorners(activeRevision), [activeRevision]);
  const statusCoord = liveCoord ?? selectedAnalysis?.centroid ?? [32.5835, 0.3465];

  const userInitials = useMemo(() => {
    const raw = authUser?.displayName || authUser?.email || activeWorkspace.name || 'MS';
    const parts = raw.trim().split(/[\s@._-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return raw.slice(0, 2).toUpperCase();
  }, [authUser, activeWorkspace.name]);

  const storageStatusLabel =
    pendingSyncCount > 0
      ? `${pendingSyncCount} pending sync`
      : lastCloudSyncUtc
        ? 'Synced'
        : 'Saved locally';

  // Enforce role & experience-scoped navigation destinations (A07 / Section 0).
  // Never expose Projects or Clients to Personal or restricted accounts.
  const permittedMap = useMemo(() => {
    const m = new Map<CanonicalDestinationId, string>();
    for (const d of allowedDestinations ?? []) {
      m.set(d.id, d.label);
    }
    return m;
  }, [allowedDestinations]);

  const primaryIds: CanonicalDestinationId[] = ['dashboard', 'map', 'surveys', 'reports'];
  const navDestinations: Array<{ id: CanonicalDestinationId; label: string }> = useMemo(() => {
    const preferredLabels: Partial<Record<CanonicalDestinationId, string>> = {
      dashboard: 'Overview',
      map: 'Map Explorer',
      surveys: 'Surveys',
      reports: 'Reports',
    };
    if (!allowedDestinations || allowedDestinations.length === 0) {
      return primaryIds.map((id) => ({ id, label: preferredLabels[id] ?? id }));
    }
    return primaryIds
      .filter((id) => permittedMap.has(id))
      .map((id) => ({ id, label: preferredLabels[id] ?? permittedMap.get(id)! }));
  }, [allowedDestinations, permittedMap]);

  const extraNavDestinations: Array<{ id: CanonicalDestinationId; label: string }> = useMemo(() => {
    if (!allowedDestinations || allowedDestinations.length === 0) {
      return [
        { id: 'land', label: 'Land & Properties' },
        { id: 'tools', label: 'Survey Tools' },
        { id: 'settings', label: 'Settings' },
      ];
    }
    return allowedDestinations.filter((d) => !primaryIds.includes(d.id));
  }, [allowedDestinations]);

  // Filtered map layers honoring built-in toggles (filtering text NEVER hides features)
  const effectiveMapLayers = useMemo(
    () =>
      wsMapLayers.map((layer) => {
        if (/road/i.test(layer.name)) {
          return { ...layer, visible: surveyLayers.roadReserves };
        }
        return layer;
      }),
    [wsMapLayers, surveyLayers.roadReserves],
  );

  const hasGoogleMapsKey = Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim());
  const effectiveSurveyPoints = surveyLayers.controlPoints ? wsSurveyPoints : [];
  const effectiveBasemap: ExplorerBasemap = mapsQuotaExceeded ? 'vector' : basemap;

  const gridStyle = {
    '--layers-width': effectiveLayersOpen ? '254px' : '0px',
    '--details-width': effectiveDetailsOpen ? '322px' : '0px',
  } as React.CSSProperties;

  return (
    <div
      data-testid="map-explorer-root"
      className={`ms-explorer ${focusMode ? 'ms-explorer--focus' : ''}`}
    >
      {/* 1. TOP NAVIGATION BAR (66px charcoal #191F24 in both light & dark modes — hidden in Focus Mode) */}
      {!focusMode && (
        <header
          data-testid="explorer-top-nav"
          className="ms-nav-bar no-print h-[66px] bg-[var(--msb-navigation)] text-[var(--msb-on-navigation)] px-5 flex items-center justify-between gap-4 shrink-0 relative z-30"
        >
          {/* Left: Compact Reverse Logo + Workspace Switcher */}
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() =>
                onNavigateCanonical({
                  surface: 'workspace',
                  workspaceId: activeWorkspace.id,
                  destination: 'dashboard',
                })
              }
              aria-label="Markstone home"
              className="flex items-center shrink-0 cursor-pointer rounded-[4px]"
            >
              <MarkstoneLogo
                layout="compact"
                treatment="reverse"
                width={176}
                accessibilityLabel="Markstone home"
              />
            </button>

            <span className="h-7 w-px bg-[#393F44] shrink-0 hidden sm:inline-block" aria-hidden="true" />

            <button
              type="button"
              onClick={onOpenWorkspaceModal}
              className="hidden sm:inline-flex items-center gap-2 text-[14px] font-medium text-white/95 hover:text-white px-2 py-1.5 rounded-[6px] hover:bg-white/10 truncate max-w-[200px] cursor-pointer"
              title="Switch workspace or project"
            >
              <span className="truncate">{activeWorkspace.name}</span>
              <ChevronDown className="w-4 h-4 text-[#D2D5D8] shrink-0" aria-hidden="true" />
            </button>
          </div>

          {/* Center: Primary Navigation Tabs with Orange Active Underline */}
          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-7 h-full">
            {navDestinations.map((dest) => {
              const isActive = dest.id === 'map';
              return (
                <button
                  key={dest.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() =>
                    onNavigateCanonical({
                      surface: 'workspace',
                      workspaceId: activeWorkspace.id,
                      destination: dest.id,
                    })
                  }
                  className={`relative h-full inline-flex items-center text-[14px] transition-colors cursor-pointer ${
                    isActive
                      ? 'text-white font-bold'
                      : 'text-[#D2D5D8] font-medium hover:text-white'
                  }`}
                >
                  <span>{dest.label}</span>
                  {isActive && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--msb-action)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}

            {/* Overflow link to remaining workspaces (Land, Projects, Clients, Tools, Settings) */}
            <div ref={moreNavRef} className="relative h-full flex items-center">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={moreNavOpen}
                onClick={() => setMoreNavOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[14px] text-[#D2D5D8] hover:text-white px-2 py-1 rounded-[6px] hover:bg-white/10 cursor-pointer"
              >
                <span>Workspaces</span>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              {moreNavOpen && (
                <div
                  role="menu"
                  className="absolute left-0 top-full mt-1 w-52 rounded-[8px] bg-[var(--msb-surface)] text-[var(--msb-text)] border border-[var(--msb-divider)] shadow-xl py-1.5 z-50 text-[13px]"
                >
                  {extraNavDestinations.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreNavOpen(false);
                        onNavigateCanonical({
                          surface: 'workspace',
                          workspaceId: activeWorkspace.id,
                          destination: item.id,
                        });
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-[var(--msb-subtle)] cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                  <div className="border-t border-[var(--msb-divider)] my-1" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreNavOpen(false);
                      onOpenCommandModal();
                    }}
                    className="w-full px-3.5 py-2 text-left flex items-center justify-between hover:bg-[var(--msb-subtle)] cursor-pointer"
                  >
                    <span>Quick search</span>
                    <kbd className="font-mono text-[11px] text-[var(--msb-secondary)]">⌘K</kbd>
                  </button>
                </div>
              )}
            </div>
          </nav>

          {/* Right: Storage Status, Global Search, Notifications, Theme Switcher, Account Avatar */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenAccountModal}
              className="hidden md:inline-flex items-center gap-1.5 text-[13px] text-[#D2D5D8] hover:text-white cursor-pointer px-2 py-1 rounded-[6px] hover:bg-white/10"
              title="Storage and sync status"
            >
              <Check className="w-4 h-4 text-[#B9E5A8] shrink-0" aria-hidden="true" />
              <span>{storageStatusLabel}</span>
            </button>

            <button
              type="button"
              onClick={onOpenCommandModal}
              aria-label="Global workspace search"
              title="Global search (⌘K)"
              className="inline-flex items-center justify-center w-9 h-9 rounded-[6px] text-[#D2D5D8] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Search className="w-5 h-5" aria-hidden="true" />
            </button>

            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label={`Notifications (${notificationCount})`}
                title="Workspace alerts"
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-[6px] text-[#D2D5D8] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Bell className="w-5 h-5" aria-hidden="true" />
                {notificationCount > 0 && (
                  <span
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--msb-action)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            )}

            <button
              type="button"
              data-testid="explorer-theme-toggle"
              onClick={onToggleTheme}
              aria-label={darkTheme ? 'Switch to light appearance' : 'Switch to dark appearance'}
              title={darkTheme ? 'Switch to light appearance' : 'Switch to dark appearance'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-[6px] text-white hover:bg-white/10 cursor-pointer"
            >
              {darkTheme ? (
                <Sun className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Moon className="w-5 h-5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenAccountModal}
              aria-label="Account and workspace settings"
              className="inline-flex items-center gap-1.5 rounded-[6px] px-1 py-1 hover:bg-white/10 cursor-pointer"
            >
              <span className="w-8 h-8 rounded-[6px] bg-[#44484E] text-white text-[13px] font-bold inline-flex items-center justify-center">
                {userInitials}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[#D2D5D8]" aria-hidden="true" />
            </button>
          </div>
        </header>
      )}

      {/* 2. COMPACT GIS RIBBON (57px · V03) */}
      <MapExplorerRibbon
        activeMode={activeMode}
        canEdit={canEditSurvey}
        hasSelectedParcel={Boolean(selectedParcel)}
        hasBounds={Boolean(selectedAnalysis && selectedAnalysis.edges.length > 0)}
        layersOpen={panelPrefs.layersOpen}
        inspectorOpen={panelPrefs.detailsOpen}
        roadsVisible={surveyLayers.roadReserves}
        focusMode={focusMode}
        basemap={effectiveBasemap}
        mapsQuotaExceeded={mapsQuotaExceeded}
        locationBusy={locationBusy}
        onSelectMode={() => setActiveMode('select')}
        onStartDraw={() => {
          setActiveMode('draw');
          setManageLayersOpen(false);
          setRemotePlotNonce((n) => n + 1);
        }}
        onEditBoundary={() => {
          if (!selectedParcel || !canEditSurvey) return;
          setActiveMode('edit');
          onStartNewSurvey(selectedParcel.id);
        }}
        onToggleMeasure={() => {
          setActiveMode((m) => (m === 'measure' ? 'select' : 'measure'));
          setDetailsOpen(true);
        }}
        onOpenPoints={() =>
          onNavigateCanonical({
            surface: 'workspace',
            workspaceId: activeWorkspace.id,
            destination: 'tools',
            tab: 'control-points',
          })
        }
        onToggleRoads={() =>
          setSurveyLayers((prev) => ({ ...prev, roadReserves: !prev.roadReserves }))
        }
        onToggleLayers={() => setLayersOpen(!panelPrefs.layersOpen)}
        onFitPlot={() => {
          if (selectedParcel) {
            onSelectParcel(selectedParcel.id);
            onNotice('info', `Fit bounds to "${selectedParcel.revision.alias}".`);
          }
        }}
        onMyLocation={handleMyLocation}
        onChangeBasemap={(next) => {
          setManageLayersOpen(false);
          setBasemap(next);
        }}
        onToggleFocusMode={toggleFocusMode}
        onToggleInspector={() => setDetailsOpen(!panelPrefs.detailsOpen)}
        onManageLayers={() => setManageLayersOpen((v) => !v)}
        onNewSurvey={() => onStartNewSurvey(selectedParcel?.id)}
        onImportFile={onImportFile}
        onPrintPlan={() => {
          if (selectedParcel) onOpenPrintPlan(selectedParcel);
        }}
      />

      {/* 3. MAIN 3-COLUMN EXPLORER BODY (OR MANAGE LAYERS OVERLAY WITH RETURN PATH) */}
      {manageLayersOpen ? (
        <div className="min-h-0 overflow-y-auto p-4 bg-[var(--msb-canvas)]">
          <div className="max-w-5xl mx-auto space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[18px] font-bold text-[var(--msb-text)]">
                Manage layers &amp; offline packs
              </h2>
              <button
                type="button"
                onClick={() => setManageLayersOpen(false)}
                className="ms-btn-action px-3.5 h-9 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4 rotate-180" />
                Return to Map Explorer
              </button>
            </div>
            <MapLayersWorkspace
              platform={platformState}
              parcels={workspaceParcels}
              selectedParcelId={selectedParcel?.id ?? ''}
              onUpdatePlatform={setPlatformState}
            />
          </div>
        </div>
      ) : (
        <div className="ms-explorer__body" style={gridStyle}>
          {/* LEFT DRAWER: Map layers & Parcels (254px) */}
          <aside
            data-testid="explorer-layers-drawer"
            aria-label="Map layers and parcels"
            aria-hidden={!effectiveLayersOpen}
            className={`ms-explorer__drawer border-r border-[var(--msb-divider)] flex flex-col justify-between ${
              effectiveLayersOpen ? '' : 'hidden'
            }`}
          >
            <div className="p-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
              {/* Heading + Add Layer */}
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[18px] font-bold text-[var(--msb-text)] leading-tight">
                  Map layers
                </h2>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setManageLayersOpen(true)}
                    aria-label="Add or manage layers"
                    title="Add or manage layers"
                    className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Layer Search */}
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[var(--msb-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={layerFilter}
                  onChange={(e) => setLayerFilter(e.target.value)}
                  placeholder="Find a layer"
                  aria-label="Find a layer or parcel"
                  className="w-full h-9 pl-9 pr-3 text-[14px] rounded-[6px] bg-[var(--msb-subtle)] border border-transparent focus:border-[var(--msb-focus)] text-[var(--msb-text)] placeholder:text-[var(--msb-secondary)]"
                />
              </div>

              {/* SURVEY Group */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-mono font-medium uppercase tracking-wider text-[var(--msb-secondary)]">
                  SURVEY
                </div>
                <div className="space-y-2">
                  {visibleBuiltInLayers.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 group"
                    >
                      <label className="flex items-center gap-2.5 text-[14px] text-[var(--msb-text)] cursor-pointer select-none min-w-0">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          disabled={!item.available}
                          onChange={() =>
                            setSurveyLayers((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }))
                          }
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`w-[18px] h-[18px] rounded-[4px] inline-flex items-center justify-center shrink-0 border transition-colors ${
                            item.checked
                              ? 'bg-[var(--msb-action)] border-[var(--msb-action-edge)] text-[var(--msb-on-action)]'
                              : 'bg-transparent border-[var(--msb-outline)] text-transparent'
                          } ${!item.available ? 'opacity-45' : ''}`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                        <span className={`truncate ${!item.available ? 'opacity-65' : ''}`}>
                          {item.label}
                        </span>
                      </label>
                      {item.hasMenu && (
                        <button
                          type="button"
                          onClick={() => setManageLayersOpen(true)}
                          aria-label={`Layer options for ${item.label}`}
                          className="w-6 h-6 rounded inline-flex items-center justify-center text-[var(--msb-secondary)] hover:text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] shrink-0 cursor-pointer"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-[var(--msb-divider)]" />

              {/* PARCELS Group */}
              <div className="space-y-2">
                <div className="text-[11px] font-mono font-medium uppercase tracking-wider text-[var(--msb-secondary)]">
                  PARCELS / {String(filteredDrawerParcels.length).padStart(2, '0')}
                </div>
                <div className="space-y-1 -mx-5">
                  {filteredDrawerParcels.length === 0 ? (
                    <div className="px-5 py-3 text-[13px] text-[var(--msb-secondary)]">
                      No matching parcels.
                    </div>
                  ) : (
                    filteredDrawerParcels.map((p) => {
                      const isSel = selectedParcel?.id === p.id;
                      const ctxItems = onBuildParcelContextItems(p);
                      return (
                        <div
                          key={p.id}
                          onContextMenu={(e) => onOpenContextMenu(e, ctxItems)}
                          className={`group flex items-center justify-between gap-2 pl-5 pr-3 py-2.5 transition-colors border-l-[3px] ${
                            isSel
                              ? 'bg-[var(--msb-selected)] border-l-[var(--msb-action)]'
                              : 'border-l-transparent hover:bg-[var(--msb-subtle)]'
                          }`}
                        >
                          <button
                            type="button"
                            aria-current={isSel ? 'true' : undefined}
                            onClick={() => {
                              onSelectParcel(p.id);
                              setDetailsOpen(true);
                            }}
                            className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Square
                                className={`w-3.5 h-3.5 rotate-12 shrink-0 ${
                                  isSel ? 'text-[var(--msb-action)]' : 'text-[var(--msb-secondary)]'
                                }`}
                                aria-hidden="true"
                              />
                              <span
                                className={`text-[14px] leading-snug break-words ${
                                  isSel
                                    ? 'font-bold text-[var(--msb-text)]'
                                    : 'font-medium text-[var(--msb-text)]'
                                }`}
                              >
                                {p.revision.alias}
                              </span>
                            </span>
                            <span className="font-mono text-[13px] text-[var(--msb-secondary)] shrink-0">
                              {formatArea(p.revision.metrics.netM2, areaUnit)}
                            </span>
                          </button>
                          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                            <ContextMenuButton
                              ariaLabel={`Actions for ${p.revision.alias}`}
                              size="sm"
                              items={ctxItems}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Bottom Action: Manage layers */}
            <div className="px-5 py-3.5 border-t border-[var(--msb-divider)] bg-[var(--msb-surface)] shrink-0">
              <button
                type="button"
                onClick={() => setManageLayersOpen(true)}
                className="w-full inline-flex items-center gap-2.5 text-[14px] font-bold text-[var(--msb-text)] hover:text-[var(--msb-link)] cursor-pointer"
              >
                <Layers className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                <span>Manage layers</span>
              </button>
            </div>
          </aside>

          {/* CENTER FLUID MAP COLUMN (864 × 704 px at 1440×864 when both panels open) */}
          <div ref={mapHostRef} data-testid="explorer-map-canvas" className="ms-explorer__map">
            {/* Floating Search places or coordinates bar (upper-left, ~338×44px per Pages 1 & 2) */}
            <form
              onSubmit={handleMapSearchSubmit}
              className="absolute top-3.5 left-3.5 z-20 w-[min(338px,calc(100%-84px))] flex items-center"
            >
              <div className="relative w-full">
                <Search
                  className="w-4 h-4 text-[var(--msb-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={mapSearchQuery}
                  onChange={(e) => setMapSearchQuery(e.target.value)}
                  placeholder="Search places or coordinates"
                  aria-label="Search places or coordinates"
                  className="w-full h-[44px] pl-10 pr-3 rounded-[8px] text-[14px] shadow-md"
                  style={{
                    backgroundColor: 'var(--msb-map-plate)',
                    color: 'var(--msb-on-map-plate)',
                    border: '1px solid var(--msb-divider)',
                  }}
                />
              </div>
            </form>

            {/* Independent Reopen Pills when either panel is collapsed */}
            {!focusMode && (!effectiveLayersOpen || !effectiveDetailsOpen) && (
              <div className="absolute top-[66px] left-3.5 z-20 flex items-center gap-2">
                {!effectiveLayersOpen && (
                  <button
                    type="button"
                    data-testid="reopen-layers-btn"
                    onClick={() => setLayersOpen(true)}
                    className="h-9 px-3 rounded-[8px] shadow-md inline-flex items-center gap-1.5 text-[13px] font-bold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--msb-map-plate)',
                      color: 'var(--msb-on-map-plate)',
                      border: '1px solid var(--msb-divider)',
                    }}
                  >
                    <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
                    <span>Layers</span>
                  </button>
                )}
                {!effectiveDetailsOpen && (
                  <button
                    type="button"
                    data-testid="reopen-details-btn"
                    onClick={() => setDetailsOpen(true)}
                    className="h-9 px-3 rounded-[8px] shadow-md inline-flex items-center gap-1.5 text-[13px] font-bold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--msb-map-plate)',
                      color: 'var(--msb-on-map-plate)',
                      border: '1px solid var(--msb-divider)',
                    }}
                  >
                    <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
                    <span>Details</span>
                  </button>
                )}
              </div>
            )}

            {/* Focus mode exit pill */}
            {focusMode && (
              <div className="absolute top-3.5 left-1/2 -translate-x-1/2 z-30">
                <button
                  type="button"
                  data-testid="exit-focus-mode-btn"
                  onClick={toggleFocusMode}
                  className="ms-btn-action h-9 px-4 text-[13px] shadow-lg inline-flex items-center gap-2 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  <span>Exit focus mode (Esc)</span>
                </button>
              </div>
            )}

            {/* Floating upper-right Locate / Zoom In / Zoom Out buttons (Pages 1 & 2) */}
            <div className="absolute top-3.5 right-3.5 z-20 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleMyLocation}
                aria-label="Center on my location"
                title="My location"
                className="w-10 h-10 rounded-[8px] shadow-md inline-flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: 'var(--msb-map-plate)',
                  color: 'var(--msb-on-map-plate)',
                  border: '1px solid var(--msb-divider)',
                }}
              >
                <Crosshair className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
              <div
                className="flex flex-col rounded-[8px] shadow-md overflow-hidden"
                style={{
                  backgroundColor: 'var(--msb-map-plate)',
                  color: 'var(--msb-on-map-plate)',
                  border: '1px solid var(--msb-divider)',
                }}
              >
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('markstone:map-zoom', { detail: 1 }))}
                  aria-label="Zoom in"
                  title="Zoom in"
                  className="w-10 h-10 inline-flex items-center justify-center border-b border-[var(--msb-divider)] hover:opacity-80 cursor-pointer"
                >
                  <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('markstone:map-zoom', { detail: -1 }))}
                  aria-label="Zoom out"
                  title="Zoom out"
                  className="w-10 h-10 inline-flex items-center justify-center hover:opacity-80 cursor-pointer"
                >
                  <Minus className="w-[18px] h-[18px]" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Real Map Engine: Satellite GIS or Offline CAD Vector */}
            <div className="w-full h-full">
              {effectiveBasemap !== 'vector' && !mapsQuotaExceeded ? (
                <SatelliteGisMap
                  parcels={surveyLayers.parcelBoundaries ? workspaceParcels : []}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  selectedAnalysis={selectedAnalysis}
                  compareRevision={compareRevision}
                  mapLayers={effectiveMapLayers}
                  surveyPoints={effectiveSurveyPoints}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  startRemotePlotNonce={remotePlotNonce}
                  hasExplicitTarget={hasExplicitTarget}
                  workspaceId={activeWorkspace.id}
                  accountKey={authUser?.uid ?? 'local'}
                  onSelectParcel={(id) => {
                    onSelectParcel(id);
                    setDetailsOpen(true);
                  }}
                  onCreateDrawnParcel={canEditSurvey ? onCreateDrawnParcel : undefined}
                  onSaveRoadLayer={canEditSurvey ? onSaveRoadLayer : undefined}
                  onSaveEditedParcel={canEditSurvey ? onSaveEditedParcel : undefined}
                  embeddedExplorer
                  darkTheme={darkTheme}
                  showCornerLabels={surveyLayers.cornerLabels}
                  externalMapType={effectiveBasemap}
                />
              ) : (
                <ParcelVectorCanvas
                  parcels={surveyLayers.parcelBoundaries ? workspaceParcels : []}
                  selectedParcelId={selectedParcel?.id ?? ''}
                  selectedAnalysis={selectedAnalysis}
                  compareRevision={compareRevision}
                  mapLayers={effectiveMapLayers}
                  surveyPoints={effectiveSurveyPoints}
                  selectedEdgeId={selectedEdgeId}
                  focusPartIndex={focusPartIndex}
                  areaUnit={areaUnit}
                  lengthUnit={lengthUnit}
                  onSelectParcel={(id) => {
                    onSelectParcel(id);
                    setDetailsOpen(true);
                  }}
                  onSelectEdge={onSelectEdge}
                  onClearFocusPart={() => onFocusPart(null)}
                  onCreateDrawnParcel={
                    canEditSurvey && onCreateDrawnParcel
                      ? (ring) => onCreateDrawnParcel(ring)
                      : undefined
                  }
                  embeddedExplorer
                  darkTheme={darkTheme}
                  showCornerLabels={surveyLayers.cornerLabels}
                />
              )}
            </div>
          </div>

          {/* RIGHT DRAWER: Parcel Details Inspector (322px) */}
          <aside
            data-testid="explorer-details-drawer"
            aria-label="Parcel details"
            aria-hidden={!effectiveDetailsOpen}
            className={`ms-explorer__drawer border-l border-[var(--msb-divider)] flex flex-col ${
              effectiveDetailsOpen ? '' : 'hidden'
            }`}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--msb-divider)] flex items-center justify-between gap-2 shrink-0">
              <h2 className="font-display text-[18px] font-bold text-[var(--msb-text)]">
                Parcel details
              </h2>
              <button
                type="button"
                data-testid="close-details-btn"
                onClick={() => setDetailsOpen(false)}
                aria-label="Close parcel details panel"
                className="w-8 h-8 rounded-[6px] inline-flex items-center justify-center text-[var(--msb-secondary)] hover:text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
              >
                <X className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            </div>

            {selectedParcel && activeRevision && selectedAnalysis && displayMetrics ? (
              <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">
                {/* Parcel Title + Draft Status Pill */}
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-[22px] font-bold text-[var(--msb-text)] leading-tight break-words min-w-0">
                      {selectedParcel.revision.alias}
                    </h3>
                    <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--msb-warning)] shrink-0">
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-1.5 rounded-full shrink-0 bg-[var(--msb-warning)]"
                      />
                      {selectedParcel.metadata?.archived ? 'Archived' : 'Draft'}
                    </span>
                  </div>
                  <div className="font-mono text-[13px] text-[var(--msb-secondary)] break-words">
                    {selectedParcel.metadata?.reference || `MS-${selectedParcel.id.slice(0, 6).toUpperCase()}`}
                    {' / '}
                    {selectedParcel.metadata?.district ||
                      selectedParcel.metadata?.location ||
                      activeWorkspace.name}
                  </div>
                </div>

                {/* Estimated Area Inset Metric Card */}
                <div className="rounded-[8px] bg-[var(--msb-subtle)] p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] text-[var(--msb-secondary)]">Estimated area</span>
                    <select
                      aria-label="Area display unit"
                      value={areaUnit}
                      onChange={(e) => onAreaUnitChange(e.target.value as AreaUnit)}
                      className="h-6 px-1.5 text-[11px] font-mono rounded bg-[var(--msb-surface)] text-[var(--msb-text)] border border-[var(--msb-divider)]"
                    >
                      <option value="m2">m²</option>
                      <option value="ha">ha</option>
                      <option value="acres">ac</option>
                      <option value="decimals">dec</option>
                      <option value="sqft">ft²</option>
                    </select>
                  </div>
                  <div className="font-mono text-[28px] leading-tight text-[var(--msb-text)] tracking-tight">
                    {formatArea(displayMetrics.netM2, areaUnit)}
                  </div>
                </div>

                {/* Aligned Key-Value Metrics */}
                <dl className="divide-y divide-[var(--msb-divider)] text-[14px]">
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[var(--msb-secondary)]">Perimeter</dt>
                    <dd className="font-mono text-[var(--msb-text)]">
                      {formatLength(displayMetrics.outerM, lengthUnit)}
                    </dd>
                  </div>
                  {rectDims ? (
                    <>
                      <div className="py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-[var(--msb-secondary)]">Length</dt>
                        <dd className="font-mono text-[var(--msb-text)]">
                          {formatLength(rectDims.lengthM, lengthUnit)}
                        </dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-[var(--msb-secondary)]">Width</dt>
                        <dd className="font-mono text-[var(--msb-text)]">
                          {formatLength(rectDims.widthM, lengthUnit)}
                        </dd>
                      </div>
                    </>
                  ) : (
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-[var(--msb-secondary)]">Parts / Exclusions</dt>
                      <dd className="font-mono text-[var(--msb-text)]">
                        {selectedAnalysis.parts.length} /{' '}
                        {normalizeGeometryToParts(activeRevision.geometry).reduce(
                          (sum, poly) => sum + Math.max(0, poly.length - 1),
                          0,
                        )}
                      </dd>
                    </div>
                  )}
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[var(--msb-secondary)]">Corners</dt>
                    <dd className="font-mono text-[var(--msb-text)]">{cornerCount}</dd>
                  </div>
                </dl>

                {/* Source & Verification Disclaimer */}
                <div className="space-y-0.5 pt-1">
                  <div className="text-[14px] font-bold text-[var(--msb-text)]">
                    {methodSourceLabel(activeRevision.methods)}
                  </div>
                  <div className="text-[13px] text-[var(--msb-secondary)]">
                    Field verification required.
                  </div>
                </div>

                {/* Primary & Secondary Actions */}
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={!canEditSurvey}
                    title={
                      !canEditSurvey
                        ? 'Read-only workspace role cannot edit boundaries'
                        : 'Edit boundary in field workflow'
                    }
                    onClick={() => onStartNewSurvey(selectedParcel.id)}
                    className="ms-btn-action w-full h-11 px-4 text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Edit boundary</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenPrintPlan(selectedParcel)}
                    className="w-full h-11 px-4 rounded-[6px] text-[14px] font-bold bg-[var(--msb-surface)] text-[var(--msb-text)] border border-[var(--msb-outline)] hover:bg-[var(--msb-subtle)] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>View report</span>
                  </button>

                  <button
                    type="button"
                    data-testid="explorer-divide-land-btn"
                    onClick={() =>
                      onNavigateCanonical({
                        surface: 'workspace',
                        workspaceId: activeWorkspace.id,
                        destination: 'tools',
                        tab: 'subdivision',
                        parcelId: selectedParcel.id,
                      })
                    }
                    className="w-full h-10 px-4 rounded-[6px] text-[13px] font-semibold bg-[var(--msb-subtle)] text-[var(--msb-text)] border border-[var(--msb-outline)] hover:bg-[var(--msb-selected)] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Divide land &amp; plan roads</span>
                  </button>
                </div>

                {/* Full Advanced Technical Inspector Accordion (zero feature loss) */}
                <div className="border-t border-[var(--msb-divider)] pt-3">
                  <button
                    type="button"
                    aria-expanded={advancedDetailsOpen}
                    onClick={() => setAdvancedDetailsOpen((v) => !v)}
                    className="w-full flex items-center justify-between text-[13px] font-bold text-[var(--msb-link)] hover:underline cursor-pointer"
                  >
                    <span>Revisions, exports &amp; survey schedule</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${advancedDetailsOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {advancedDetailsOpen && (
                    <div className="mt-3 -mx-3">
                      <ParcelInspector
                        parcel={selectedParcel}
                        activeRevision={activeRevision}
                        compareRevisionId={compareRevisionId}
                        analysis={selectedAnalysis}
                        areaUnit={areaUnit}
                        lengthUnit={lengthUnit}
                        defaultCoordFormat={coordFormat}
                        selectedEdgeId={selectedEdgeId}
                        focusPartIndex={focusPartIndex}
                        linkedProperty={linkedPropertyForSelected}
                        surveyPoints={wsSurveyPoints}
                        hasOverlap={hasOverlap}
                        overlapAreaM2={overlapAreaM2}
                        onAreaUnitChange={onAreaUnitChange}
                        onLengthUnitChange={onLengthUnitChange}
                        onSelectEdge={onSelectEdge}
                        onFocusPart={onFocusPart}
                        onSelectRevision={onSelectRevision}
                        onToggleCompareRevision={onToggleCompareRevision}
                        onEditInField={(p) => onStartNewSurvey(p.id)}
                        onOpenPrintPlan={onOpenPrintPlan}
                        onUpdateParcelMetadata={onUpdateParcelMetadata}
                        onShareParcel={onShareParcel}
                        onDeleteParcel={onDeleteParcel}
                        onOpenPrimaryMarkstones={() =>
                          onNavigateCanonical({
                            surface: 'workspace',
                            workspaceId: activeWorkspace.id,
                            destination: 'tools',
                            tab: 'control-points',
                          })
                        }
                      />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
                <Square className="w-8 h-8 text-[var(--msb-secondary)] rotate-12" aria-hidden="true" />
                <div className="font-display text-[15px] font-bold text-[var(--msb-text)]">
                  No parcel selected
                </div>
                <p className="text-[13px] text-[var(--msb-secondary)]">
                  Choose a parcel from Map layers or click a boundary on the map to inspect its measurements.
                </p>
                {canEditSurvey && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMode('draw');
                      setRemotePlotNonce((n) => n + 1);
                    }}
                    className="ms-btn-action h-9 px-4 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Draw new parcel
                  </button>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* 4. STATUS BAR (37px · DM Mono · WGS 84 / EPSG:4326 + coordinates + honest source state) */}
      <footer
        data-testid="explorer-status-bar"
        className="no-print h-[37px] bg-[var(--msb-subtle)] border-t border-[var(--msb-divider)] px-5 flex items-center justify-between gap-4 font-mono text-[12px] text-[var(--msb-secondary)] shrink-0"
      >
        <div className="flex items-center gap-6 min-w-0 truncate">
          <span className="shrink-0">WGS 84 / EPSG:4326</span>
          <span className="truncate">
            {formatCoordAxis(statusCoord[1], 'N', 'S')}{' '}
            {formatCoordAxis(statusCoord[0], 'E', 'W')}
          </span>
        </div>
        <div className="shrink-0 hidden sm:block">
          {selectedParcel?.origin === 'synthetic-fixture' ? 'Synthetic fixture · ' : ''}
          {effectiveBasemap === 'vector' || !hasGoogleMapsKey
            ? 'Offline CAD Vector'
            : `Google ${effectiveBasemap}`}
        </div>
      </footer>
    </div>
  );
};
