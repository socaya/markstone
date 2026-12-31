import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Crosshair,
  Edit3,
  ExternalLink,
  FileText,
  Layers,
  MapPin,
  Minus,
  Plus,
  Save,
  Scan,
  Scissors,
  Search,
  Share2,
  Sliders,
  Square,
  Triangle,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  GLOBAL_GEODETIC_CONTROL_POINTS,
  GLOBAL_GEODETIC_PORTAL_INFO,
  findNearbyGlobalControlPoints,
  formatControlDistance,
  globalControlPointToSurveyPoint,
  type GlobalContinent,
  type GlobalControlCoordinateTier,
  type NearbyGlobalControlResult,
} from '../data/globalGeodeticControl';
import {
  formatArea,
  formatBearing,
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
import {
  MapExplorerRibbon,
  type ExplorerBasemap,
  type PlotToolPreset,
  type RibbonMode,
} from './MapExplorerRibbon';
import { ParcelInspector } from './ParcelInspector';
import { ParcelVectorCanvas } from './ParcelVectorCanvas';
import { SatelliteGisMap, type RemotePlotMetadata } from './SatelliteGisMap';
import { MapLayersWorkspace } from './MapLayersWorkspace';
import { SubdivisionWorkspace } from './SubdivisionWorkspace';
import { SurveyPointsWorkspace } from './SurveyPointsWorkspace';
import { WorkspaceTopNav } from './WorkspaceTopNav';
import { appendAuditEvent, ROLE_LABELS, type PlatformState } from '../engine/platformStore';
import { ContextMenuButton, type ContextMenuItem } from './ui/ContextMenu';
import { NoticeBanner, StatusIndicator } from './ui/DesignSystem';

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
  // Inline notice feedback (rendered calmly inside Map Explorer)
  notice?: { tone: 'info' | 'warning' | 'error' | 'success'; text: string } | null;
  onDismissNotice?: () => void;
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
  wsProperties?: PropertyRecord[];
  linkedPropertyForSelected: PropertyRecord | null;
  // Units & preferences
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  coordFormat: 'dd' | 'dms' | 'utm';
  defaultNearbyControlRadiusKm?: 25 | 150 | 500 | 2000 | 0;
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
  onCommitLotsToPortfolio?: (
    records: LocalParcelRecord[],
    summary: string,
    parentPropertyId?: string,
  ) => void;
  onShapefileExported?: () => void;
  onShareParcel: (parcel: LocalParcelRecord) => void;
  onDeleteParcel?: (parcelId: string) => void;
  onImportFile: () => void;
  onBuildParcelContextItems: (parcel: LocalParcelRecord) => ContextMenuItem[];
  onOpenContextMenu: (ev: React.MouseEvent, items: ContextMenuItem[]) => void;
  onNotice: (tone: 'info' | 'warning' | 'error' | 'success', text: string) => void;
}

const LAYER_STORAGE_KEY = 'markstone.explorer.panels.v22';
const DEFAULT_LEFT_WIDTH = 276;
const DEFAULT_RIGHT_WIDTH = 348;
const MIN_LEFT_WIDTH = 220;
const MAX_LEFT_WIDTH = 480;
const MIN_RIGHT_WIDTH = 264;
const MAX_RIGHT_WIDTH = 540;
const STANDARD_UGANDA_PLOT_M2 = 50 * 100 * 0.09290304; // ~464.5152 m²

interface PanelPersistence {
  layersOpen: boolean;
  detailsOpen: boolean;
  leftWidth: number;
  rightWidth: number;
  ribbonCollapsed: boolean;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function loadPanelPrefs(): PanelPersistence {
  try {
    const raw = localStorage.getItem(LAYER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PanelPersistence>;
      return {
        layersOpen: typeof parsed.layersOpen === 'boolean' ? parsed.layersOpen : true,
        detailsOpen: typeof parsed.detailsOpen === 'boolean' ? parsed.detailsOpen : true,
        leftWidth:
          typeof parsed.leftWidth === 'number'
            ? clamp(parsed.leftWidth, MIN_LEFT_WIDTH, MAX_LEFT_WIDTH)
            : DEFAULT_LEFT_WIDTH,
        rightWidth:
          typeof parsed.rightWidth === 'number'
            ? clamp(parsed.rightWidth, MIN_RIGHT_WIDTH, MAX_RIGHT_WIDTH)
            : DEFAULT_RIGHT_WIDTH,
        ribbonCollapsed: typeof parsed.ribbonCollapsed === 'boolean' ? parsed.ribbonCollapsed : false,
      };
    }
  } catch {
    // ignore storage failures
  }
  return {
    layersOpen: true,
    detailsOpen: true,
    leftWidth: DEFAULT_LEFT_WIDTH,
    rightWidth: DEFAULT_RIGHT_WIDTH,
    ribbonCollapsed: false,
  };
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

type LeftTab = 'parcels' | 'layers' | 'beacons';
type RightTab = 'summary' | 'properties' | 'schedule' | 'tool';
type ActiveOverlay = null | 'layers' | 'subdivide' | 'beacons';

export interface SelectedMapFeature {
  kind: 'corner' | 'edge';
  label: string;
  parcelId: string;
  parcelAlias: string;
  cornerIndex?: number;
  edgeId?: string;
  lat: number;
  lon: number;
  lengthM?: number;
  bearingDeg?: number;
}

/**
 * Workstation-grade, calm, borderless, resizable Web Map Explorer.
 * - Professional tabbed & collapsible GIS Ribbon reinstating all plotting, GNSS, overlay & view commands.
 * - Drag-to-resize split panes for Left Panel (Parcels / Layers / Beacons) and Right Panel (Summary / Properties / Schedule).
 * - Non-destructive slide-over overlays for Layers & Offline Packs, Subdivision Planner, and Control Register
 *   so users NEVER lose their active map viewport, parcel selection, or edits.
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
  notice,
  onDismissNotice,
  workspaceParcels,
  filteredParcels,
  selectedParcel,
  activeRevision,
  selectedAnalysis,
  compareRevision,
  compareRevisionId,
  wsMapLayers,
  wsSurveyPoints,
  wsProperties = [],
  linkedPropertyForSelected,
  areaUnit,
  lengthUnit,
  coordFormat,
  defaultNearbyControlRadiusKm = 150,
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
  onCommitLotsToPortfolio,
  onShapefileExported,
  onShareParcel,
  onDeleteParcel,
  onImportFile,
  onBuildParcelContextItems,
  onOpenContextMenu,
  onNotice,
}) => {
  const [panelPrefs, setPanelPrefs] = useState<PanelPersistence>(() => {
    const saved = loadPanelPrefs();
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      return { ...saved, layersOpen: false, detailsOpen: false };
    }
    return saved;
  });

  const [leftTab, setLeftTab] = useState<LeftTab>('parcels');
  const [rightTab, setRightTab] = useState<RightTab>('summary');
  const [activeToolTitle, setActiveToolTitle] = useState<string | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<SelectedMapFeature | null>(null);
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [preFocusPanels, setPreFocusPanels] = useState<PanelPersistence | null>(null);
  const [activeMode, setActiveMode] = useState<RibbonMode>('select');
  const [basemap, setBasemap] = useState<ExplorerBasemap>(
    mapsQuotaExceeded ? 'vector' : 'satellite',
  );
  const [layerFilter, setLayerFilter] = useState('');
  const [blockFilter, setBlockFilter] = useState<string>('ALL');
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [remotePlotNonce, setRemotePlotNonce] = useState(0);
  const [locationBusy, setLocationBusy] = useState(false);
  const [followMeActive, setFollowMeActive] = useState(false);
  const [setbackM, setSetbackM] = useState<number>(0);
  const [allBlocksVisible, setAllBlocksVisible] = useState<boolean>(true);
  const [pinsVisible, setPinsVisible] = useState<boolean>(true);
  const [legendVisible, setLegendVisible] = useState<boolean>(false);
  const [rtkOpen, setRtkOpen] = useState<boolean>(false);
  const [primaryTieVisible, setPrimaryTieVisible] = useState<boolean>(true);
  const [nearbyControlVisible, setNearbyControlVisible] = useState<boolean>(true);
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState<number>(defaultNearbyControlRadiusKm);
  useEffect(() => {
    setNearbyRadiusKm(defaultNearbyControlRadiusKm);
  }, [defaultNearbyControlRadiusKm]);
  const [nearbyContinent, setNearbyContinent] = useState<GlobalContinent | 'all' | 'Uganda'>('all');
  const [nearbyTier, setNearbyTier] = useState<GlobalControlCoordinateTier | 'all'>('all');
  const [beaconSubView, setBeaconSubView] = useState<'global' | 'workspace'>('global');
  const [selectedControlStation, setSelectedControlStation] =
    useState<NearbyGlobalControlResult | null>(null);
  const [fillOpacityPct, setFillOpacityPct] = useState<number>(28);
  const [customLayerVis, setCustomLayerVis] = useState<Record<string, boolean>>({});
  const [liveCoord, setLiveCoord] = useState<[number, number] | null>(null);

  // Interactive split-pane drag resizing
  const [draggingPane, setDraggingPane] = useState<'left' | 'right' | null>(null);

  // Inline editable parcel properties state (Right panel -> Properties tab)
  const [propDraft, setPropDraft] = useState<PropertyMetadata>({});
  const [propDirty, setPropDirty] = useState(false);

  useEffect(() => {
    setPropDraft(selectedParcel?.metadata ? { ...selectedParcel.metadata } : {});
    setPropDirty(false);
    setSelectedFeature(null);
  }, [selectedParcel?.id, selectedParcel?.metadata]);

  const [surveyLayers, setSurveyLayers] = useState({
    parcelBoundaries: true,
    cornerLabels: true,
    controlPoints: true,
    roadReserves: false,
    contours: false,
  });

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );
  const mapHostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const el = mapHostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      window.dispatchEvent(new Event('resize'));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Persist desktop panel layout + custom widths
  useEffect(() => {
    if (viewportWidth < 1024) return;
    try {
      localStorage.setItem(LAYER_STORAGE_KEY, JSON.stringify(panelPrefs));
    } catch {
      // ignore
    }
  }, [panelPrefs, viewportWidth]);

  // Drag-to-resize mouse/pointer handler
  const startResize = useCallback(
    (side: 'left' | 'right', startClientX: number) => {
      if (viewportWidth < 1024) return;
      const startWidth = side === 'left' ? panelPrefs.leftWidth : panelPrefs.rightWidth;
      setDraggingPane(side);

      const onMove = (e: PointerEvent) => {
        const dx = e.clientX - startClientX;
        const maxAllowed = Math.max(260, Math.floor(window.innerWidth * 0.42));
        if (side === 'left') {
          const next = clamp(startWidth + dx, MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, maxAllowed));
          setPanelPrefs((p) => ({ ...p, leftWidth: Math.round(next) }));
        } else {
          const next = clamp(
            startWidth - dx,
            MIN_RIGHT_WIDTH,
            Math.min(MAX_RIGHT_WIDTH, maxAllowed),
          );
          setPanelPrefs((p) => ({ ...p, rightWidth: Math.round(next) }));
        }
      };

      const onUp = () => {
        setDraggingPane(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [panelPrefs.leftWidth, panelPrefs.rightWidth, viewportWidth],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeOverlay) {
          setActiveOverlay(null);
          return;
        }
        if (focusMode) {
          setFocusMode(false);
          if (preFocusPanels) setPanelPrefs(preFocusPanels);
        }
      }
    };
    const onSelectedFeature = (e: Event) => {
      const detail = (e as CustomEvent<SelectedMapFeature | null>).detail;
      setSelectedFeature(detail);
      if (detail) {
        setLiveCoord([detail.lon, detail.lat]);
        if (detail.edgeId) onSelectEdge(detail.edgeId);
        if (window.innerWidth >= 1024) {
          setPanelPrefs((prev) => ({
            ...prev,
            detailsOpen: true,
            layersOpen: window.innerWidth < 1280 ? false : prev.layersOpen,
          }));
          setRightTab('summary');
        }
      }
    };
    const onToolPanel = (e: Event) => {
      const detail = (e as CustomEvent<{ active: boolean; title: string | null }>).detail;
      if (!detail) return;
      setActiveToolTitle(detail.active ? detail.title : null);
      if (detail.active) {
        setRightTab('tool');
        if (window.innerWidth >= 768) {
          setPanelPrefs((prev) => ({
            ...prev,
            detailsOpen: true,
            layersOpen: window.innerWidth < 1280 ? false : prev.layersOpen,
          }));
        }
      } else {
        setRightTab((prev) => (prev === 'tool' ? 'summary' : prev));
        setActiveMode((m) => (m === 'draw' || m === 'edit' || m === 'measure' ? 'select' : m));
      }
    };
    const onSelectedControl = (e: Event) => {
      const detail = (
        e as CustomEvent<{ id: string; code: string; lat: number; lon: number }>
      ).detail;
      if (!detail) return;
      const refPos: [number, number] =
        selectedAnalysis?.centroid ?? liveCoord ?? [32.5835, 0.3465];
      const allRanked = findNearbyGlobalControlPoints(refPos, {
        limit: 200,
      });
      const rawId = detail.id.replace(/^(geo-net-|ug-net-)/, '');
      const matched =
        allRanked.find(
          (r) =>
            r.station.id === rawId ||
            r.station.id === detail.id ||
            r.station.code.toUpperCase() === detail.code.toUpperCase(),
        ) ?? null;
      if (matched) {
        setSelectedControlStation(matched);
        setRightTab('summary');
        setPanelPrefs((prev) => ({
          ...prev,
          detailsOpen: true,
          layersOpen: window.innerWidth < 1280 ? false : prev.layersOpen,
        }));
      }
    };
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('markstone:map-selected-feature', onSelectedFeature);
    window.addEventListener('markstone:explorer-tool-panel', onToolPanel);
    window.addEventListener('markstone:map-selected-control', onSelectedControl);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('markstone:map-selected-feature', onSelectedFeature);
      window.removeEventListener('markstone:explorer-tool-panel', onToolPanel);
      window.removeEventListener('markstone:map-selected-control', onSelectedControl);
    };
  }, [focusMode, preFocusPanels, activeOverlay, onSelectEdge, selectedAnalysis?.centroid, liveCoord, wsSurveyPoints]);

  const toggleFocusMode = () => {
    if (!focusMode) {
      setPreFocusPanels(panelPrefs);
      setFocusMode(true);
    } else {
      setFocusMode(false);
      if (preFocusPanels) setPanelPrefs(preFocusPanels);
    }
  };

  const resetLayout = () => {
    setFocusMode(false);
    setPanelPrefs({
      layersOpen: viewportWidth >= 1024,
      detailsOpen: viewportWidth >= 1280,
      leftWidth: DEFAULT_LEFT_WIDTH,
      rightWidth: DEFAULT_RIGHT_WIDTH,
      ribbonCollapsed: false,
    });
    onNotice('info', 'Restored default workspace panel sizes and ribbon.');
  };

  const isMobileViewport = viewportWidth < 1024;
  const isDesktopCompact = viewportWidth >= 1024 && viewportWidth < 1280;

  const setLayersOpen = (open: boolean) => {
    setPanelPrefs((prev) => {
      if (open && (isDesktopCompact || isMobileViewport)) {
        return { ...prev, layersOpen: true, detailsOpen: false };
      }
      return { ...prev, layersOpen: open };
    });
  };

  const setDetailsOpen = (open: boolean) => {
    setPanelPrefs((prev) => {
      if (open && (isDesktopCompact || isMobileViewport)) {
        return { ...prev, layersOpen: false, detailsOpen: true };
      }
      return { ...prev, detailsOpen: open };
    });
  };

  const effectiveLayersOpen = !focusMode && panelPrefs.layersOpen;
  const effectiveDetailsOpen = !focusMode && panelPrefs.detailsOpen;

  // Distinct blocks / districts for Block filter
  const availableBlocks = useMemo(() => {
    const set = new Set<string>();
    for (const p of workspaceParcels) {
      const blk = p.metadata?.blockNo?.trim() || p.metadata?.district?.trim() || p.metadata?.location?.trim();
      if (blk) set.add(blk);
    }
    return Array.from(set).sort();
  }, [workspaceParcels]);

  const blockScopedParcels = useMemo(() => {
    if (blockFilter === 'ALL') return workspaceParcels;
    return workspaceParcels.filter((p) => {
      const blk = p.metadata?.blockNo?.trim() || p.metadata?.district?.trim() || p.metadata?.location?.trim();
      return blk === blockFilter;
    });
  }, [workspaceParcels, blockFilter]);

  const filteredDrawerParcels = useMemo(() => {
    const q = layerFilter.trim().toLowerCase();
    const base =
      blockFilter === 'ALL'
        ? filteredParcels
        : filteredParcels.filter((p) => {
            const blk =
              p.metadata?.blockNo?.trim() || p.metadata?.district?.trim() || p.metadata?.location?.trim();
            return blk === blockFilter;
          });
    if (!q) return base;
    return base.filter(
      (p) =>
        p.revision.alias.toLowerCase().includes(q) ||
        (p.metadata?.reference ?? '').toLowerCase().includes(q) ||
        (p.metadata?.location ?? '').toLowerCase().includes(q) ||
        (p.metadata?.blockNo ?? '').toLowerCase().includes(q),
    );
  }, [filteredParcels, layerFilter, blockFilter]);

  const filteredBeacons = useMemo(() => {
    const q = layerFilter.trim().toLowerCase();
    if (!q) return wsSurveyPoints;
    return wsSurveyPoints.filter(
      (pt) =>
        pt.code.toLowerCase().includes(q) ||
        pt.name.toLowerCase().includes(q) ||
        pt.pointType.toLowerCase().includes(q),
    );
  }, [wsSurveyPoints, layerFilter]);

  const hasGoogleMapsKey = Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim());
  const effectiveBasemap: ExplorerBasemap = mapsQuotaExceeded ? 'vector' : basemap;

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
        window.dispatchEvent(
          new CustomEvent('markstone:map-pan-to', {
            detail: { lat: pos.coords.latitude, lng: pos.coords.longitude, zoom: 18 },
          }),
        );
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

  const handleToggleFollowMe = () => {
    const next = !followMeActive;
    setFollowMeActive(next);
    window.dispatchEvent(new CustomEvent('markstone:map-toggle-follow'));
    onNotice('info', next ? 'Live GPS Follow Me enabled.' : 'Live GPS Follow Me paused.');
  };

  const handleChangeSetback = (m: number) => {
    setSetbackM(m);
    window.dispatchEvent(new CustomEvent('markstone:map-setback', { detail: m }));
    onNotice('info', m > 0 ? `Setback overlay set to ${m} m.` : 'Setback overlay turned off.');
  };

  const handleToggleAllBlocks = () => {
    const next = !allBlocksVisible;
    setAllBlocksVisible(next);
    window.dispatchEvent(new CustomEvent('markstone:map-toggle-neighbors', { detail: next }));
  };

  const handleTogglePins = () => {
    const next = !pinsVisible;
    setPinsVisible(next);
    setSurveyLayers((l) => ({ ...l, cornerLabels: next }));
    window.dispatchEvent(new CustomEvent('markstone:map-toggle-pins', { detail: next }));
  };

  const handleToggleLegend = () => {
    const next = !legendVisible;
    setLegendVisible(next);
    window.dispatchEvent(new CustomEvent('markstone:map-toggle-legend', { detail: next }));
  };

  const handleToggleRtk = () => {
    const next = !rtkOpen;
    setRtkOpen(next);
    if (next) {
      setActiveToolTitle('GNSS / RTK');
      setRightTab('tool');
      setDetailsOpen(true);
    }
    window.dispatchEvent(new CustomEvent('markstone:map-toggle-rtk', { detail: next }));
  };

  const handleTogglePrimaryTie = () => {
    const next = !primaryTieVisible;
    setPrimaryTieVisible(next);
    window.dispatchEvent(new CustomEvent('markstone:map-toggle-primary-tie', { detail: next }));
  };

  const handleChangeFillOpacity = (pct: number) => {
    const clamped = clamp(pct, 0, 80);
    setFillOpacityPct(clamped);
    window.dispatchEvent(new CustomEvent('markstone:map-fill-opacity', { detail: clamped / 100 }));
  };

  const handleStartDraw = (preset: PlotToolPreset = 'trace') => {
    setActiveMode('draw');
    setActiveOverlay(null);
    setActiveToolTitle('Plot on Map');
    setRightTab('tool');
    setDetailsOpen(true);
    if (hasGoogleMapsKey && !mapsQuotaExceeded) {
      if (effectiveBasemap === 'vector') {
        setBasemap('hybrid');
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('markstone:map-start-plot', { detail: preset }));
          setRemotePlotNonce((n) => n + 1);
        }, 80);
      } else {
        window.dispatchEvent(new CustomEvent('markstone:map-start-plot', { detail: preset }));
        setRemotePlotNonce((n) => n + 1);
      }
    } else {
      window.dispatchEvent(new CustomEvent('markstone:map-toggle-draw', { detail: true }));
    }
  };

  const handleInlineEditBoundary = () => {
    if (!selectedParcel || !canEditSurvey) return;
    if (effectiveBasemap === 'vector' && hasGoogleMapsKey && !mapsQuotaExceeded) {
      setBasemap('hybrid');
    }
    const nextMode = activeMode === 'edit' ? 'select' : 'edit';
    setActiveMode(nextMode);
    if (nextMode === 'edit') {
      setActiveToolTitle('Edit Boundary');
      setRightTab('tool');
      setDetailsOpen(true);
    }
    if (hasGoogleMapsKey && !mapsQuotaExceeded && onSaveEditedParcel) {
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('markstone:map-toggle-edit'));
      }, 60);
    } else {
      onNotice(
        'info',
        'Opening parcel boundary editor in the field survey workflow (offline CAD Vector mode).',
      );
      onStartNewSurvey(selectedParcel.id);
    }
  };

  const handleSaveProperties = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParcel || !onUpdateParcelMetadata) return;
    onUpdateParcelMetadata(selectedParcel.id, {
      ...selectedParcel.metadata,
      ...propDraft,
    });
    setPropDirty(false);
    onNotice('success', `Saved parcel properties for "${selectedParcel.revision.alias}".`);
  };

  const handleMapSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = mapSearchQuery.trim();
    if (!q) return;
    const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const a = Number(coordMatch[1]);
      const b = Number(coordMatch[2]);
      if (Math.abs(a) <= 90 && Math.abs(b) <= 180) {
        setLiveCoord([b, a]);
        window.dispatchEvent(
          new CustomEvent('markstone:map-pan-to', {
            detail: { lat: a, lng: b, zoom: 18 },
          }),
        );
        onNotice(
          'info',
          `Centered coordinates: ${formatCoordAxis(a, 'N', 'S')} ${formatCoordAxis(b, 'E', 'W')}`,
        );
        return;
      }
    }
    const match = workspaceParcels.find(
      (p) =>
        p.revision.alias.toLowerCase().includes(q.toLowerCase()) ||
        (p.metadata?.reference ?? '').toLowerCase().includes(q.toLowerCase()) ||
        (p.metadata?.blockNo ?? '').toLowerCase().includes(q.toLowerCase()),
    );
    if (match) {
      onSelectParcel(match.id);
      setDetailsOpen(true);
      window.dispatchEvent(new CustomEvent('markstone:map-fit-plot'));
      onNotice('success', `Selected and centered parcel "${match.revision.alias}".`);
      return;
    }
    const controlHit = GLOBAL_GEODETIC_CONTROL_POINTS.find(
      (st) =>
        st.code.toLowerCase().includes(q.toLowerCase()) ||
        st.name.toLowerCase().includes(q.toLowerCase()) ||
        st.cityOrDistrict.toLowerCase().includes(q.toLowerCase()) ||
        st.country.toLowerCase().includes(q.toLowerCase()) ||
        (st.domesNumber ?? '').toLowerCase() === q.toLowerCase() ||
        (st.ntripMountpoint ?? '').toLowerCase() === q.toLowerCase(),
    );
    if (controlHit) {
      setNearbyControlVisible(true);
      const refPos: [number, number] = selectedAnalysis?.centroid ?? [32.5835, 0.3465];
      const ranked = findNearbyGlobalControlPoints(refPos, { limit: 150 }).find(
        (r) => r.station.id === controlHit.id,
      );
      if (ranked) setSelectedControlStation(ranked);
      setDetailsOpen(true);
      setRightTab('summary');
      setLiveCoord([controlHit.lon, controlHit.lat]);
      window.dispatchEvent(
        new CustomEvent('markstone:map-pan-to', {
          detail: { lat: controlHit.lat, lng: controlHit.lon, zoom: 14 },
        }),
      );
      onNotice(
        'success',
        `Centered geodetic control station ${controlHit.code} (${controlHit.cityOrDistrict}, ${controlHit.country}).`,
      );
    } else {
      onNotice(
        'info',
        `No matching parcel or control station for "${q}". Try parcel name, city, country, IGS code (e.g. ENTB00UGA, WTZR00DEU, GODS00USA), or decimal lat, lon.`,
      );
    }
  };

  const displayMetrics = selectedAnalysis?.computedMetrics ?? activeRevision?.metrics ?? null;
  const rectDims = useMemo(() => deriveRectangularDimensions(selectedAnalysis), [selectedAnalysis]);
  const cornerCount = useMemo(() => countCorners(activeRevision), [activeRevision]);
  const statusCoord = liveCoord ?? selectedAnalysis?.centroid ?? [32.5835, 0.3465];
  const standardPlotEquiv = displayMetrics
    ? (displayMetrics.netM2 / STANDARD_UGANDA_PLOT_M2).toFixed(2)
    : null;

  const nearbyReferenceCoord: [number, number] = selectedAnalysis?.centroid ?? [32.5835, 0.3465];

  const nearbyGlobalStations = useMemo(
    () =>
      findNearbyGlobalControlPoints(nearbyReferenceCoord, {
        maxRadiusKm: nearbyRadiusKm > 0 ? nearbyRadiusKm : undefined,
        continent: nearbyContinent,
        tier: nearbyTier,
        query: leftTab === 'beacons' ? layerFilter : '',
        limit: 100,
      }),
    [nearbyReferenceCoord, nearbyRadiusKm, nearbyContinent, nearbyTier, leftTab, layerFilter],
  );

  const handleAdoptNationalControlPoint = (
    item: NearbyGlobalControlResult,
    linkToSelectedParcel = false,
  ) => {
    const existing = wsSurveyPoints.find(
      (p) => p.code.toUpperCase() === item.station.code.toUpperCase(),
    );
    let targetPoint = existing;
    if (!targetPoint) {
      targetPoint = globalControlPointToSurveyPoint(item.station, activeWorkspace.id);
      const nextPlatform = appendAuditEvent(
        {
          ...platformState,
          surveyPoints: [targetPoint, ...platformState.surveyPoints],
        },
        {
          actorName: ROLE_LABELS[platformState.activeRole],
          actorRole: platformState.activeRole,
          action: 'primary_markstone.registered',
          targetType: 'survey_point',
          targetId: targetPoint.id,
          summary: `Adopted geodetic control station ${targetPoint.code} (${item.station.cityOrDistrict}, ${item.station.country}) into workspace.`,
        },
      );
      setPlatformState(nextPlatform);
    }

    if (linkToSelectedParcel && selectedParcel && onUpdateParcelMetadata && targetPoint) {
      onUpdateParcelMetadata(selectedParcel.id, {
        ...selectedParcel.metadata,
        primaryMarkstoneId: targetPoint.id,
        primaryMarkstoneCode: targetPoint.code,
      });
      onNotice(
        'success',
        `Linked ${targetPoint.code} (${formatControlDistance(item.distanceM)} away) as primary control tie for "${selectedParcel.revision.alias}".`,
      );
    } else if (targetPoint) {
      onNotice(
        'success',
        existing
          ? `${targetPoint.code} is already in your workspace beacons.`
          : `Added ${targetPoint.code} (${item.station.cityOrDistrict}, ${item.station.country}) to workspace control beacons.`,
      );
    }
  };

  const handleToggleNearbyControl = () => {
    const next = !nearbyControlVisible;
    setNearbyControlVisible(next);
    onNotice(
      'info',
      next
        ? `Showing ${nearbyGlobalStations.length} nearby geodetic control points (${nearbyRadiusKm > 0 ? `within ${nearbyRadiusKm} km` : 'global 2026 network'}).`
        : 'Hidden nearby geodetic control points overlay.',
    );
  };

  const effectiveMapLayers = useMemo(
    () =>
      wsMapLayers.map((layer) => {
        if (customLayerVis[layer.id] !== undefined) {
          return { ...layer, visible: customLayerVis[layer.id] };
        }
        if (/road/i.test(layer.name)) {
          return { ...layer, visible: surveyLayers.roadReserves };
        }
        return layer;
      }),
    [wsMapLayers, surveyLayers.roadReserves, customLayerVis],
  );

  const effectiveSurveyPoints = useMemo(() => {
    const base = surveyLayers.controlPoints ? [...wsSurveyPoints] : [];
    if (!nearbyControlVisible) return base;
    const existingCodes = new Set(base.map((p) => p.code.toUpperCase()));
    const networkOverlayPoints: SurveyPointRecord[] = nearbyGlobalStations
      .filter((r) => !existingCodes.has(r.station.code.toUpperCase()))
      .map((r) => ({
        ...globalControlPointToSurveyPoint(r.station, activeWorkspace.id),
        id: `geo-net-${r.station.id}`,
      }));
    return [...base, ...networkOverlayPoints];
  }, [surveyLayers.controlPoints, wsSurveyPoints, nearbyControlVisible, nearbyGlobalStations, activeWorkspace.id]);

  return (
    <div
      data-testid="map-explorer-root"
      className={`ms-explorer ${focusMode ? 'ms-explorer--focus' : ''} ${draggingPane ? 'select-none' : ''}`}
    >
      {/* 1. UNIFIED PERSISTENT TOP NAVIGATION BAR (56px Charcoal #191F24 — same across every module) */}
      {!focusMode && (
        <WorkspaceTopNav
          activeDestination="map"
          activeWorkspace={activeWorkspace}
          authUser={authUser}
          allowedDestinations={allowedDestinations}
          darkTheme={darkTheme}
          pendingSyncCount={pendingSyncCount}
          lastCloudSyncUtc={lastCloudSyncUtc}
          notificationCount={notificationCount}
          onNavigateCanonical={onNavigateCanonical}
          onOpenWorkspaceModal={onOpenWorkspaceModal}
          onOpenAccountModal={onOpenAccountModal}
          onOpenCommandModal={onOpenCommandModal}
          onOpenNotifications={onOpenNotifications}
          onToggleTheme={onToggleTheme}
        />
      )}

      {/* 2. STREAMLINED TABBED GIS RIBBON (ZERO DUPLICATES) + INLINE NOTICE */}
      <div>
        <MapExplorerRibbon
          activeMode={activeMode}
          canEdit={canEditSurvey}
          hasSelectedParcel={Boolean(selectedParcel)}
          hasBounds={Boolean(selectedAnalysis && selectedAnalysis.edges.length > 0)}
          hasMultipleParcels={workspaceParcels.length > 0}
          layersOpen={effectiveLayersOpen}
          inspectorOpen={effectiveDetailsOpen}
          beaconsOpen={effectiveLayersOpen && leftTab === 'beacons'}
          beaconCount={wsSurveyPoints.length}
          parcelCount={filteredDrawerParcels.length}
          roadsVisible={surveyLayers.roadReserves}
          allBlocksVisible={allBlocksVisible}
          pinsVisible={pinsVisible}
          nearbyControlVisible={nearbyControlVisible}
          nearbyControlCount={nearbyGlobalStations.length}
          legendVisible={legendVisible}
          rtkOpen={rtkOpen}
          primaryTieVisible={primaryTieVisible}
          followMeActive={followMeActive}
          setbackM={setbackM}
          focusMode={focusMode}
          ribbonCollapsed={panelPrefs.ribbonCollapsed}
          basemap={effectiveBasemap}
          mapsQuotaExceeded={mapsQuotaExceeded}
          locationBusy={locationBusy}
          mapSearchQuery={mapSearchQuery}
          onMapSearchQueryChange={setMapSearchQuery}
          onMapSearchSubmit={handleMapSearchSubmit}
          onSelectMode={() => {
            setActiveMode('select');
            window.dispatchEvent(new CustomEvent('markstone:map-interaction-mode', { detail: 'select' }));
            window.dispatchEvent(new CustomEvent('markstone:map-toggle-ruler', { detail: false }));
            window.dispatchEvent(new CustomEvent('markstone:map-toggle-draw', { detail: false }));
            setActiveToolTitle(null);
            if (rightTab === 'tool') setRightTab('summary');
            onNotice('info', 'Select mode active — click any parcel, boundary edge, or corner on the map to inspect.');
          }}
          onPanMode={() => {
            setActiveMode('pan');
            window.dispatchEvent(new CustomEvent('markstone:map-interaction-mode', { detail: 'pan' }));
            window.dispatchEvent(new CustomEvent('markstone:map-toggle-ruler', { detail: false }));
            window.dispatchEvent(new CustomEvent('markstone:map-toggle-draw', { detail: false }));
            setActiveToolTitle(null);
            if (rightTab === 'tool') setRightTab('summary');
            onNotice('info', 'Pan mode active — drag the map canvas to move around.');
          }}
          onStartDraw={handleStartDraw}
          onEditBoundary={handleInlineEditBoundary}
          onToggleMeasure={() => {
            const next = activeMode === 'measure' ? 'select' : 'measure';
            setActiveMode(next);
            window.dispatchEvent(
              new CustomEvent('markstone:map-toggle-ruler', { detail: next === 'measure' }),
            );
            if (next === 'measure') {
              setDetailsOpen(true);
              setRightTab('tool');
              setActiveToolTitle('Geodesic Ruler');
            } else {
              setActiveToolTitle(null);
              if (rightTab === 'tool') setRightTab('summary');
              window.dispatchEvent(new CustomEvent('markstone:map-interaction-mode', { detail: 'select' }));
            }
          }}
          onToggleBeacons={() => {
            setSurveyLayers((prev) => ({ ...prev, controlPoints: true }));
            if (effectiveLayersOpen && leftTab === 'beacons') {
              setLayersOpen(false);
            } else {
              setLeftTab('beacons');
              setLayersOpen(true);
            }
          }}
          onToggleRoads={() =>
            setSurveyLayers((prev) => ({ ...prev, roadReserves: !prev.roadReserves }))
          }
          onToggleAllBlocks={handleToggleAllBlocks}
          onTogglePins={handleTogglePins}
          onToggleNearbyControl={handleToggleNearbyControl}
          onToggleLegend={handleToggleLegend}
          onToggleRtk={handleToggleRtk}
          onTogglePrimaryTie={handleTogglePrimaryTie}
          onChangeSetback={handleChangeSetback}
          onToggleLayers={() => setLayersOpen(!panelPrefs.layersOpen)}
          onToggleInspector={() => setDetailsOpen(!panelPrefs.detailsOpen)}
          onFitPlot={() => {
            if (selectedParcel) {
              onSelectParcel(selectedParcel.id);
              window.dispatchEvent(new CustomEvent('markstone:map-fit-plot'));
            }
          }}
          onFitAll={() => {
            window.dispatchEvent(new CustomEvent('markstone:map-fit-all'));
          }}
          onMyLocation={handleMyLocation}
          onToggleFollowMe={handleToggleFollowMe}
          onChangeBasemap={(next) => setBasemap(next)}
          onToggleFocusMode={toggleFocusMode}
          onToggleRibbonCollapsed={() =>
            setPanelPrefs((p) => ({ ...p, ribbonCollapsed: !p.ribbonCollapsed }))
          }
          onResetLayout={resetLayout}
          onManageLayers={() => setActiveOverlay((o) => (o === 'layers' ? null : 'layers'))}
          onOpenSubdivide={() => setActiveOverlay((o) => (o === 'subdivide' ? null : 'subdivide'))}
          onNewSurvey={() => onStartNewSurvey(selectedParcel?.id)}
          onImportFile={onImportFile}
          onPrintPlan={() => {
            if (selectedParcel) onOpenPrintPlan(selectedParcel);
          }}
          onShareParcel={() => {
            if (selectedParcel) onShareParcel(selectedParcel);
          }}
        />
      </div>

      {/* 3. RESIZABLE 3-PANE WORKSPACE BODY (Map stays mounted under all overlays) */}
      <div className="ms-explorer__body">
        {/* Mobile drawer backdrop (scoped to workspace body so ribbon remains interactive) */}
        {isMobileViewport && (effectiveLayersOpen || effectiveDetailsOpen) && (
          <div
            className="absolute inset-0 bg-black/30 z-30"
            onClick={() => {
              setLayersOpen(false);
              setDetailsOpen(false);
            }}
            aria-hidden="true"
          />
        )}

        {/* LEFT RESIZABLE DRAWER: Parcels · Layers & Display · Beacons */}
        <aside
          data-testid="explorer-layers-drawer"
          aria-label="Parcels, map layers, and control beacons"
          aria-hidden={!effectiveLayersOpen}
          style={!isMobileViewport && effectiveLayersOpen ? { width: `${panelPrefs.leftWidth}px` } : undefined}
          className={`ms-explorer__drawer flex flex-col justify-between ${
            effectiveLayersOpen
              ? isMobileViewport
                ? 'ms-explorer__drawer--mobile-left'
                : ''
              : 'hidden'
          }`}
        >
          {/* Left Panel Header + 3 Tabs */}
          <div className="bg-[var(--msb-subtle)] px-3 pt-2.5 pb-0 shrink-0">
            <div className="flex items-center justify-between gap-2 pb-2">
              <h2 className="font-display text-[14px] font-bold text-[var(--msb-text)] truncate">
                Workspace data
              </h2>
              <button
                type="button"
                onClick={() => setLayersOpen(false)}
                aria-label="Hide left panel"
                title="Hide left panel"
                className="w-7 h-7 inline-flex items-center justify-center text-[var(--msb-secondary)] hover:text-[var(--msb-text)] hover:bg-[var(--msb-surface)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div role="tablist" aria-label="Left panel views" className="grid grid-cols-3 gap-0.5">
              {(
                [
                  { id: 'parcels', label: `Parcels (${filteredDrawerParcels.length})` },
                  { id: 'layers', label: 'Layers' },
                  { id: 'beacons', label: `Beacons (${wsSurveyPoints.length})` },
                ] as const
              ).map((t) => {
                const active = leftTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setLeftTab(t.id)}
                    className={`h-8 px-1.5 text-[12px] whitespace-nowrap truncate cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--msb-surface)] text-[var(--msb-text)] font-bold'
                        : 'text-[var(--msb-secondary)] hover:text-[var(--msb-text)]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Left Panel Scrollable Body */}
          <div className="p-3.5 space-y-3.5 flex-1 min-h-0 overflow-y-auto">
            {/* Filter Search (shared across Parcels & Beacons) */}
            {leftTab !== 'layers' && (
              <div className="space-y-2">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[var(--msb-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={layerFilter}
                    onChange={(e) => setLayerFilter(e.target.value)}
                    placeholder={leftTab === 'parcels' ? 'Search parcels, refs, blocks' : 'Search beacons or codes'}
                    aria-label="Filter items"
                    className="w-full h-9 pl-8 pr-2.5 text-[13px] bg-[var(--msb-subtle)] text-[var(--msb-text)] placeholder:text-[var(--msb-secondary)]"
                  />
                </div>
                {leftTab === 'parcels' && availableBlocks.length > 0 && (
                  <select
                    aria-label="Filter parcels by block or district"
                    value={blockFilter}
                    onChange={(e) => setBlockFilter(e.target.value)}
                    className="w-full h-8 px-2.5 text-[12px] bg-[var(--msb-subtle)] text-[var(--msb-text)] cursor-pointer"
                  >
                    <option value="ALL">All blocks &amp; areas ({workspaceParcels.length})</option>
                    {availableBlocks.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* TAB 1: PARCELS */}
            {leftTab === 'parcels' && (
              <div className="space-y-1 -mx-3.5">
                {filteredDrawerParcels.length === 0 ? (
                  <div className="px-3.5 py-4 text-[13px] text-[var(--msb-secondary)] space-y-2">
                    <p>No parcels match the current filter.</p>
                    {blockFilter !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => {
                          setBlockFilter('ALL');
                          setLayerFilter('');
                        }}
                        className="text-[12px] font-bold text-[var(--msb-link)] hover:underline cursor-pointer"
                      >
                        Show all blocks
                      </button>
                    )}
                  </div>
                ) : (
                  filteredDrawerParcels.map((p) => {
                    const isSel = selectedParcel?.id === p.id;
                    const ctxItems = onBuildParcelContextItems(p);
                    return (
                      <div
                        key={p.id}
                        onContextMenu={(e) => onOpenContextMenu(e, ctxItems)}
                        className={`group flex items-center justify-between gap-2 pl-3.5 pr-2 py-2.5 transition-colors ${
                          isSel
                            ? 'bg-[var(--msb-selected)]'
                            : 'hover:bg-[var(--msb-subtle)]'
                        }`}
                      >
                        <button
                          type="button"
                          aria-current={isSel ? 'true' : undefined}
                          onClick={() => {
                            onSelectParcel(p.id);
                            window.dispatchEvent(new CustomEvent('markstone:map-fit-plot'));
                            if (isMobileViewport) {
                              setLayersOpen(false);
                            } else {
                              setDetailsOpen(true);
                            }
                          }}
                          className="flex-1 min-w-0 text-left cursor-pointer space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 min-w-0">
                              <Square
                                className={`w-3.5 h-3.5 rotate-12 shrink-0 ${
                                  isSel ? 'text-[var(--msb-action)]' : 'text-[var(--msb-secondary)]'
                                }`}
                                aria-hidden="true"
                              />
                              <span
                                className={`text-[13px] leading-snug truncate ${
                                  isSel ? 'font-bold text-[var(--msb-text)]' : 'text-[var(--msb-text)]'
                                }`}
                              >
                                {p.revision.alias}
                              </span>
                            </span>
                            <span className="font-mono text-[12px] text-[var(--msb-secondary)] shrink-0">
                              {formatArea(p.revision.metrics.netM2, areaUnit)}
                            </span>
                          </div>
                          {(p.metadata?.reference || p.metadata?.district || p.metadata?.blockNo) && (
                            <div className="pl-5 text-[11px] text-[var(--msb-secondary)] truncate">
                              {[p.metadata?.reference, p.metadata?.blockNo, p.metadata?.district]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </button>
                        <div className="opacity-75 group-hover:opacity-100 focus-within:opacity-100 shrink-0">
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
            )}

            {/* TAB 2: LAYERS & INLINE LAYER PROPERTIES */}
            {leftTab === 'layers' && (
              <div className="space-y-4">
                {/* Basemap Quick Switch */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[var(--msb-secondary)]">
                    Active basemap
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: 'satellite', label: 'Satellite' },
                        { id: 'hybrid', label: 'Hybrid' },
                        { id: 'terrain', label: 'Terrain' },
                        { id: 'roadmap', label: 'Streets' },
                        { id: 'vector', label: 'CAD Vector' },
                      ] as Array<{ id: ExplorerBasemap; label: string }>
                    ).map((bm) => {
                      const unavailable = mapsQuotaExceeded && bm.id !== 'vector';
                      const active = effectiveBasemap === bm.id;
                      return (
                        <button
                          key={bm.id}
                          type="button"
                          disabled={unavailable}
                          onClick={() => setBasemap(bm.id)}
                          className={`h-8 px-2 text-[12px] text-left cursor-pointer disabled:opacity-45 ${
                            active
                              ? 'bg-[var(--msb-action)] text-[var(--msb-on-action)] font-bold'
                              : 'bg-[var(--msb-subtle)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)]'
                          }`}
                        >
                          {bm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Survey Overlay Visibility Toggles */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-[var(--msb-secondary)]">
                    Survey overlays
                  </div>
                  {(
                    [
                      {
                        label: 'Parcel boundaries',
                        checked: surveyLayers.parcelBoundaries,
                        onChange: () =>
                          setSurveyLayers((s) => ({ ...s, parcelBoundaries: !s.parcelBoundaries })),
                      },
                      {
                        label: 'Corner pins & labels',
                        checked: pinsVisible,
                        onChange: handleTogglePins,
                      },
                      {
                        label: 'All blocks / neighbors',
                        checked: allBlocksVisible,
                        onChange: handleToggleAllBlocks,
                      },
                      {
                        label: 'Workspace beacons',
                        checked: surveyLayers.controlPoints,
                        onChange: () =>
                          setSurveyLayers((s) => ({ ...s, controlPoints: !s.controlPoints })),
                      },
                      {
                        label: `Nearby geodetic control (${nearbyGlobalStations.length})`,
                        checked: nearbyControlVisible,
                        onChange: handleToggleNearbyControl,
                      },
                      {
                        label: 'Control tie line (dotted)',
                        checked: primaryTieVisible,
                        onChange: handleTogglePrimaryTie,
                      },
                      {
                        label: 'Road reserves',
                        checked: surveyLayers.roadReserves,
                        onChange: () =>
                          setSurveyLayers((s) => ({ ...s, roadReserves: !s.roadReserves })),
                      },
                      {
                        label: 'Map legend overlay',
                        checked: legendVisible,
                        onChange: handleToggleLegend,
                      },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.label}
                      className="flex items-center justify-between gap-2 py-1 text-[13px] text-[var(--msb-text)] cursor-pointer select-none"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={item.onChange}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`w-4 h-4 inline-flex items-center justify-center shrink-0 ${
                            item.checked
                              ? 'bg-[var(--msb-action)] text-[var(--msb-on-action)]'
                              : 'bg-[var(--msb-subtle)] text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                    </label>
                  ))}

                  {/* Nearby Global 2026 Geodetic Control Radius & Quick Filter (Map View Options) */}
                  {nearbyControlVisible && (
                    <div
                      data-testid="nearby-control-layer-options"
                      className="bg-[var(--msb-subtle)] p-2.5 space-y-2 text-[12px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="ms-nearby-radius" className="text-[var(--msb-secondary)]">
                          Nearby radius
                        </label>
                        <select
                          id="ms-nearby-radius"
                          value={nearbyRadiusKm}
                          onChange={(e) => setNearbyRadiusKm(Number(e.target.value))}
                          className="h-7 px-2 text-[12px] font-mono bg-[var(--msb-surface)] text-[var(--msb-text)] cursor-pointer"
                        >
                          <option value={25}>Within 25 km</option>
                          <option value={150}>Within 150 km</option>
                          <option value={500}>Within 500 km</option>
                          <option value={2000}>Within 2,000 km</option>
                          <option value={0}>
                            Global ({GLOBAL_GEODETIC_CONTROL_POINTS.length})
                          </option>
                        </select>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--msb-secondary)]">
                          ▲ Navy: IGS20 2026 · △ Ochre: Regional Hub
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setLeftTab('beacons');
                            setBeaconSubView('global');
                          }}
                          className="text-[11px] font-bold text-[var(--msb-link)] hover:underline cursor-pointer shrink-0"
                        >
                          Browse
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Inline Layer Display Properties */}
                <div className="bg-[var(--msb-subtle)] p-3 space-y-3">
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--msb-text)]">
                    <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Layer display properties</span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[12px] text-[var(--msb-secondary)]">
                      <label htmlFor="ms-layer-opacity">Parcel fill opacity</label>
                      <span className="font-mono text-[var(--msb-text)]">{fillOpacityPct}%</span>
                    </div>
                    <input
                      id="ms-layer-opacity"
                      type="range"
                      min={0}
                      max={80}
                      step={5}
                      value={fillOpacityPct}
                      onChange={(e) => handleChangeFillOpacity(Number(e.target.value))}
                      className="w-full accent-[var(--msb-action)] cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <label htmlFor="ms-layer-setback" className="text-[var(--msb-secondary)]">
                      Inward setback
                    </label>
                    <select
                      id="ms-layer-setback"
                      value={setbackM}
                      onChange={(e) => handleChangeSetback(Number(e.target.value))}
                      className="h-7 px-2 text-[12px] font-mono bg-[var(--msb-surface)] text-[var(--msb-text)] cursor-pointer"
                    >
                      <option value={0}>Off</option>
                      <option value={1.5}>1.5 m</option>
                      <option value={3}>3.0 m</option>
                      <option value={5}>5.0 m</option>
                    </select>
                  </div>
                </div>

                {/* Custom / Uploaded Vector Layers */}
                {wsMapLayers.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[var(--msb-secondary)]">
                      Workspace custom layers ({wsMapLayers.length})
                    </div>
                    {wsMapLayers.map((layer) => {
                      const vis =
                        customLayerVis[layer.id] !== undefined
                          ? customLayerVis[layer.id]
                          : layer.visible;
                      return (
                        <label
                          key={layer.id}
                          className="flex items-center justify-between gap-2 py-1 text-[13px] text-[var(--msb-text)] cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={vis}
                              onChange={() =>
                                setCustomLayerVis((prev) => ({ ...prev, [layer.id]: !vis }))
                              }
                              className="sr-only"
                            />
                            <span
                              aria-hidden="true"
                              className={`w-4 h-4 inline-flex items-center justify-center shrink-0 ${
                                vis
                                  ? 'bg-[var(--msb-action)] text-[var(--msb-on-action)]'
                                  : 'bg-[var(--msb-subtle)] text-transparent'
                              }`}
                            >
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                            <span className="truncate">{layer.name}</span>
                          </span>
                          <span className="font-mono text-[11px] text-[var(--msb-secondary)] shrink-0">
                            {Math.round(layer.opacity * 100)}%
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: BEACONS & GLOBAL 2026 GEODETIC CONTROL NETWORK */}
            {leftTab === 'beacons' && (
              <div className="space-y-3" data-testid="explorer-beacons-panel">
                <div className="grid grid-cols-2 gap-1 bg-[var(--msb-subtle)] p-1">
                  <button
                    type="button"
                    onClick={() => setBeaconSubView('global')}
                    className={`h-7 px-2 text-[11px] font-bold cursor-pointer ${
                      beaconSubView === 'global'
                        ? 'bg-[var(--msb-surface)] text-[var(--msb-text)]'
                        : 'text-[var(--msb-secondary)] hover:text-[var(--msb-text)]'
                    }`}
                  >
                    Global 2026 ({nearbyGlobalStations.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBeaconSubView('workspace')}
                    className={`h-7 px-2 text-[11px] font-bold cursor-pointer ${
                      beaconSubView === 'workspace'
                        ? 'bg-[var(--msb-surface)] text-[var(--msb-text)]'
                        : 'text-[var(--msb-secondary)] hover:text-[var(--msb-text)]'
                    }`}
                  >
                    Workspace ({filteredBeacons.length})
                  </button>
                </div>

                {beaconSubView === 'global' ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <select
                        aria-label="Filter continent or country"
                        value={nearbyContinent}
                        onChange={(e) =>
                          setNearbyContinent(e.target.value as GlobalContinent | 'all' | 'Uganda')
                        }
                        className="h-7 px-1.5 bg-[var(--msb-subtle)] text-[var(--msb-text)] cursor-pointer"
                      >
                        <option value="all">All Global ({GLOBAL_GEODETIC_CONTROL_POINTS.length})</option>
                        <option value="Uganda">Uganda (UGRF + IGS)</option>
                        <option value="Africa">Africa (AFREF)</option>
                        <option value="Europe">Europe (EUREF)</option>
                        <option value="North America">North America</option>
                        <option value="South America">South America (SIRGAS)</option>
                        <option value="Asia">Asia (APREF)</option>
                        <option value="Oceania">Oceania</option>
                      </select>
                      <select
                        aria-label="Filter nearby radius"
                        value={nearbyRadiusKm}
                        onChange={(e) => setNearbyRadiusKm(Number(e.target.value))}
                        className="h-7 px-1.5 bg-[var(--msb-subtle)] text-[var(--msb-text)] cursor-pointer"
                      >
                        <option value={25}>Within 25 km</option>
                        <option value={150}>Within 150 km</option>
                        <option value={500}>Within 500 km</option>
                        <option value={2000}>Within 2,000 km</option>
                        <option value={0}>Any distance</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <select
                        aria-label="Filter control station source tier"
                        value={nearbyTier}
                        onChange={(e) =>
                          setNearbyTier(e.target.value as GlobalControlCoordinateTier | 'all')
                        }
                        className="h-7 px-1.5 bg-[var(--msb-subtle)] text-[var(--msb-text)] cursor-pointer flex-1 min-w-0"
                      >
                        <option value="all">
                          All sources ({GLOBAL_GEODETIC_CONTROL_POINTS.length})
                        </option>
                        <option value="published_igs_2026">
                          Published IGS20 / ITRF2020 (
                          {
                            GLOBAL_GEODETIC_CONTROL_POINTS.filter(
                              (s) => s.coordinateTier === 'published_igs_2026',
                            ).length
                          }
                          )
                        </option>
                        <option value="regional_hub_indicative">
                          Uganda UGRF Hubs (
                          {
                            GLOBAL_GEODETIC_CONTROL_POINTS.filter(
                              (s) => s.coordinateTier === 'regional_hub_indicative',
                            ).length
                          }
                          )
                        </option>
                      </select>
                      <button
                        type="button"
                        onClick={handleToggleNearbyControl}
                        className={`h-7 px-2 font-bold cursor-pointer shrink-0 ${
                          nearbyControlVisible
                            ? 'bg-[#2354AC] text-white'
                            : 'bg-[var(--msb-subtle)] text-[var(--msb-secondary)]'
                        }`}
                      >
                        {nearbyControlVisible ? 'On map' : 'Show map'}
                      </button>
                    </div>

                    {nearbyGlobalStations.length === 0 ? (
                      <p className="text-[12px] text-[var(--msb-secondary)]">
                        No geodetic control stations within this radius/filter. Widen radius or choose &ldquo;Any distance&rdquo;.
                      </p>
                    ) : (
                      <div className="space-y-1 -mx-3.5">
                        {nearbyGlobalStations.map((item) => {
                          const isPublished = item.station.coordinateTier === 'published_igs_2026';
                          const isActive = selectedControlStation?.station.id === item.station.id;
                          return (
                            <button
                              key={item.station.id}
                              type="button"
                              data-testid={`nearby-control-item-${item.station.code}`}
                              onClick={() => {
                                setNearbyControlVisible(true);
                                setSelectedControlStation(item);
                                setRightTab('summary');
                                setDetailsOpen(true);
                                setLiveCoord([item.station.lon, item.station.lat]);
                                window.dispatchEvent(
                                  new CustomEvent('markstone:map-pan-to', {
                                    detail: {
                                      lat: item.station.lat,
                                      lng: item.station.lon,
                                      zoom: 14,
                                    },
                                  }),
                                );
                                if (isMobileViewport) setLayersOpen(false);
                              }}
                              className={`w-full px-3.5 py-2.5 text-left transition-colors cursor-pointer space-y-0.5 ${
                                isActive
                                  ? 'bg-[var(--msb-selected)]'
                                  : 'hover:bg-[var(--msb-subtle)]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--msb-text)] truncate">
                                  <Triangle
                                    className={`w-3 h-3 shrink-0 ${
                                      isPublished ? 'text-[#2354AC]' : 'text-[#B44200]'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <span className="font-mono truncate">{item.station.code}</span>
                                </span>
                                <span className="font-mono text-[11px] font-bold text-[var(--msb-text)] tabular-nums shrink-0">
                                  {formatControlDistance(item.distanceM)}
                                </span>
                              </div>
                              <div className="text-[12px] text-[var(--msb-secondary)] truncate">
                                {item.station.cityOrDistrict}, {item.station.country}
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--msb-secondary)]">
                                <span className="truncate">{item.station.network}</span>
                                <span className="font-mono tabular-nums shrink-0">
                                  {formatBearing(item.forwardBearingDeg)}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="bg-[var(--msb-subtle)] p-2.5 text-[11px] text-[var(--msb-secondary)] space-y-1">
                      <div className="font-bold text-[var(--msb-text)]">
                        Global 2026 Reference Catalog
                      </div>
                      <p className="leading-snug">
                        Preloaded with {GLOBAL_GEODETIC_PORTAL_INFO.catalogEdition} core stations plus Uganda UGRF hubs. Verify full monument sheets on{' '}
                        <a
                          href={GLOBAL_GEODETIC_PORTAL_INFO.igsPortalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--msb-link)] font-semibold hover:underline"
                        >
                          IGS
                        </a>{' '}
                        or{' '}
                        <a
                          href={GLOBAL_GEODETIC_PORTAL_INFO.ugandaUgrfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--msb-link)] font-semibold hover:underline"
                        >
                          ugrf.mlhud.go.ug/sbc
                        </a>
                        .
                      </p>
                    </div>
                  </div>
                ) : filteredBeacons.length === 0 ? (
                  <p className="text-[13px] text-[var(--msb-secondary)]">
                    No workspace beacons or primary markstones match this filter.
                  </p>
                ) : (
                  <div className="space-y-1 -mx-3.5">
                    {filteredBeacons.map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => {
                          setLiveCoord([pt.lon, pt.lat]);
                          window.dispatchEvent(
                            new CustomEvent('markstone:map-pan-to', {
                              detail: { lat: pt.lat, lng: pt.lon, zoom: 18 },
                            }),
                          );
                          onNotice('info', `Centered on beacon ${pt.code} (${pt.name}).`);
                          if (isMobileViewport) setLayersOpen(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-[var(--msb-subtle)] transition-colors cursor-pointer space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--msb-text)] truncate">
                            <MapPin className="w-3.5 h-3.5 text-[var(--msb-action)] shrink-0" />
                            <span className="truncate">{pt.code}</span>
                          </span>
                          <span className="text-[11px] text-[var(--msb-secondary)] shrink-0">
                            {pt.pointType === 'primary_markstone' || pt.isOfficialPrimary
                              ? 'Primary'
                              : pt.pointType.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="text-[12px] text-[var(--msb-secondary)] truncate">
                          {pt.name}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--msb-secondary)]">
                          {pt.lat.toFixed(5)}°, {pt.lon.toFixed(5)}°
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setActiveOverlay('beacons')}
                  className="w-full h-9 px-3 text-[13px] font-bold bg-[var(--msb-subtle)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] cursor-pointer"
                >
                  Open Control Register &amp; CSV Import
                </button>
              </div>
            )}
          </div>

          {/* Left Panel Sticky Footer */}
          <div className="px-3.5 py-2.5 bg-[var(--msb-subtle)] shrink-0 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveOverlay('layers')}
              className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--msb-text)] hover:text-[var(--msb-link)] cursor-pointer"
            >
              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Offline packs</span>
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onImportFile}
                title="Import GeoJSON, KML, CSV, or Shapefile"
                className="h-8 px-2 text-[12px] font-semibold text-[var(--msb-text)] hover:bg-[var(--msb-surface)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Import</span>
              </button>
              {canEditSurvey && (
                <button
                  type="button"
                  onClick={() => handleStartDraw('standard')}
                  title="Plot standard 50×100 ft parcel on map"
                  className="ms-btn-action h-8 px-2.5 text-[12px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Plot</span>
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* LEFT DRAG-TO-RESIZE HANDLE (Desktop >= 1024px) */}
        {!isMobileViewport && effectiveLayersOpen && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize left layers and parcels panel"
            aria-valuenow={panelPrefs.leftWidth}
            aria-valuemin={MIN_LEFT_WIDTH}
            aria-valuemax={MAX_LEFT_WIDTH}
            tabIndex={0}
            data-dragging={draggingPane === 'left'}
            title="Drag to resize left panel · Double-click to reset"
            onPointerDown={(e) => {
              e.preventDefault();
              startResize('left', e.clientX);
            }}
            onDoubleClick={() => setPanelPrefs((p) => ({ ...p, leftWidth: DEFAULT_LEFT_WIDTH }))}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                setPanelPrefs((p) => ({ ...p, leftWidth: clamp(p.leftWidth + 20, MIN_LEFT_WIDTH, MAX_LEFT_WIDTH) }));
              } else if (e.key === 'ArrowLeft') {
                setPanelPrefs((p) => ({ ...p, leftWidth: clamp(p.leftWidth - 20, MIN_LEFT_WIDTH, MAX_LEFT_WIDTH) }));
              }
            }}
            data-testid="left-panel-resize"
            className="ms-resize-handle"
          />
        )}

        {/* CENTER FLUID MAP CANVAS (Zero top overlays — never covers error notices or Remote Plotting bar) */}
        <div
          ref={mapHostRef}
          data-testid="explorer-map-canvas"
          className={`ms-explorer__map ${draggingPane ? 'pointer-events-none' : ''}`}
        >
          {/* Focus Mode Exit Control (bottom-center so top banners remain unobstructed) */}
          {focusMode && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30">
              <button
                type="button"
                data-testid="exit-focus-mode-btn"
                onClick={toggleFocusMode}
                className="ms-btn-action h-9 px-4 text-[13px] shadow-md inline-flex items-center gap-2 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span>Restore workspace panels (Esc)</span>
              </button>
            </div>
          )}

          {/* Sleek Bottom-Right Map Controls (Locate + Zoom — never overlaps top notifications or Remote Plot toolbar) */}
          <div className="absolute bottom-5 right-3 z-20 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleMyLocation}
              aria-label="Center on my location"
              title="My location"
              className="w-8 h-8 shadow-md inline-flex items-center justify-center cursor-pointer"
              style={{
                backgroundColor: 'var(--msb-map-plate)',
                color: 'var(--msb-on-map-plate)',
              }}
            >
              <Crosshair className="w-4 h-4" aria-hidden="true" />
            </button>
            <div
              className="flex flex-col shadow-md overflow-hidden"
              style={{
                backgroundColor: 'var(--msb-map-plate)',
                color: 'var(--msb-on-map-plate)',
              }}
            >
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('markstone:map-zoom', { detail: 1 }))}
                aria-label="Zoom in"
                title="Zoom in"
                className="w-8 h-8 inline-flex items-center justify-center hover:opacity-80 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('markstone:map-zoom', { detail: -1 }))}
                aria-label="Zoom out"
                title="Zoom out"
                className="w-8 h-8 inline-flex items-center justify-center hover:opacity-80 cursor-pointer"
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Non-layout-shifting bottom-left notice bar (never jumps or shrinks the map viewport) */}
          {notice && (
            <div
              data-testid="explorer-notice-anchor"
              className="absolute bottom-3 left-3 z-20 max-w-[min(440px,calc(100%-68px))] pointer-events-auto shadow-md"
            >
              <NoticeBanner tone={notice.tone} onDismiss={onDismissNotice}>
                {notice.text}
              </NoticeBanner>
            </div>
          )}

          {/* Live Map Engine: Satellite GIS or Offline CAD Vector */}
          <div className="w-full h-full">
            {effectiveBasemap !== 'vector' && !mapsQuotaExceeded ? (
              <SatelliteGisMap
                parcels={surveyLayers.parcelBoundaries ? blockScopedParcels : []}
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
                  if (!isMobileViewport) setDetailsOpen(true);
                }}
                onCreateDrawnParcel={canEditSurvey ? onCreateDrawnParcel : undefined}
                onSaveRoadLayer={canEditSurvey ? onSaveRoadLayer : undefined}
                onSaveEditedParcel={canEditSurvey ? onSaveEditedParcel : undefined}
                selectedEdgeId={selectedEdgeId}
                onSelectEdge={onSelectEdge}
                embeddedExplorer
                darkTheme={darkTheme}
                showCornerLabels={surveyLayers.cornerLabels}
                externalMapType={effectiveBasemap}
              />
            ) : (
              <ParcelVectorCanvas
                parcels={surveyLayers.parcelBoundaries ? blockScopedParcels : []}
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
                  if (!isMobileViewport) setDetailsOpen(true);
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

        {/* RIGHT DRAG-TO-RESIZE HANDLE (Desktop >= 1024px) */}
        {!isMobileViewport && effectiveDetailsOpen && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize right properties and parcel details panel"
            aria-valuenow={panelPrefs.rightWidth}
            aria-valuemin={MIN_RIGHT_WIDTH}
            aria-valuemax={MAX_RIGHT_WIDTH}
            tabIndex={0}
            data-dragging={draggingPane === 'right'}
            title="Drag to resize properties panel · Double-click to reset"
            onPointerDown={(e) => {
              e.preventDefault();
              startResize('right', e.clientX);
            }}
            onDoubleClick={() => setPanelPrefs((p) => ({ ...p, rightWidth: DEFAULT_RIGHT_WIDTH }))}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                setPanelPrefs((p) => ({
                  ...p,
                  rightWidth: clamp(p.rightWidth + 20, MIN_RIGHT_WIDTH, MAX_RIGHT_WIDTH),
                }));
              } else if (e.key === 'ArrowRight') {
                setPanelPrefs((p) => ({
                  ...p,
                  rightWidth: clamp(p.rightWidth - 20, MIN_RIGHT_WIDTH, MAX_RIGHT_WIDTH),
                }));
              }
            }}
            data-testid="right-panel-resize"
            className="ms-resize-handle"
          />
        )}

        {/* RIGHT RESIZABLE DRAWER: Properties & Parcel Details (Summary · Properties · Schedule) */}
        <aside
          data-testid="explorer-details-drawer"
          aria-label="Parcel details and layer properties"
          aria-hidden={!effectiveDetailsOpen}
          style={!isMobileViewport && effectiveDetailsOpen ? { width: `${panelPrefs.rightWidth}px` } : undefined}
          className={`ms-explorer__drawer flex flex-col ${
            effectiveDetailsOpen
              ? isMobileViewport
                ? 'ms-explorer__drawer--mobile-right'
                : ''
              : 'hidden'
          }`}
        >
          {/* Right Panel Header + 4 Tabs (Summary · Properties · Schedule · Tools) */}
          <div className="bg-[var(--msb-subtle)] px-4 pt-2.5 pb-0 shrink-0">
            <div className="flex items-center justify-between gap-2 pb-2">
              <h2 className="font-display text-[14px] font-bold text-[var(--msb-text)] truncate">
                {rightTab === 'tool' && activeToolTitle ? activeToolTitle : 'Details & map tools'}
              </h2>
              <button
                type="button"
                data-testid="close-details-btn"
                onClick={() => setDetailsOpen(false)}
                aria-label="Close details panel"
                className="w-7 h-7 inline-flex items-center justify-center text-[var(--msb-secondary)] hover:text-[var(--msb-text)] hover:bg-[var(--msb-surface)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div role="tablist" aria-label="Details and tool tabs" className="grid grid-cols-4 gap-0.5">
              {(
                [
                  { id: 'summary', label: 'Summary' },
                  { id: 'properties', label: 'Properties' },
                  { id: 'schedule', label: 'Schedule' },
                  { id: 'tool', label: activeToolTitle ? 'Active tool' : 'Tools' },
                ] as const
              ).map((t) => {
                const active = rightTab === t.id;
                const isLiveTool = t.id === 'tool' && Boolean(activeToolTitle);
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRightTab(t.id)}
                    className={`h-8 px-1.5 text-[12px] whitespace-nowrap truncate cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--msb-surface)] text-[var(--msb-text)] font-bold'
                        : isLiveTool
                          ? 'text-[var(--msb-action)] font-bold hover:bg-[var(--msb-surface)]/50'
                          : 'text-[var(--msb-secondary)] hover:text-[var(--msb-text)]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
            {/* ALWAYS-MOUNTED PORTAL TARGET FOR ACTIVE MAP TOOLS (Plot / Edit / RTK / Ruler)
                Keeps 100% of the map canvas visible and undisturbed at all times! */}
            <div
              id="ms-explorer-tool-portal"
              data-testid="explorer-tool-portal"
              className={rightTab === 'tool' ? 'space-y-3' : 'hidden'}
            />

            {rightTab === 'tool' && !activeToolTitle && (
              <div className="bg-[var(--msb-subtle)] p-4 space-y-3 text-[12px]">
                <div className="font-bold text-[var(--msb-text)]">Map plotting &amp; field tools</div>
                <p className="text-[var(--msb-secondary)] leading-relaxed">
                  Launch a plotting, boundary editing, ruler, or GNSS/RTK tool from the ribbon or below. Tool controls dock here so the map stays fully visible at all times.
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    disabled={!canEditSurvey}
                    onClick={() => handleStartDraw('trace')}
                    className="ms-btn-action h-8 px-3 text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Plot parcel or road on map</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canEditSurvey || !selectedParcel}
                    onClick={handleInlineEditBoundary}
                    className="h-8 px-3 text-[12px] font-semibold bg-[var(--msb-surface)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit selected boundary</span>
                  </button>
                  <button
                    type="button"
                    disabled={!selectedParcel}
                    onClick={() => setActiveOverlay('subdivide')}
                    className="h-8 px-3 text-[12px] font-semibold bg-[var(--msb-surface)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Divide land &amp; plan roads</span>
                  </button>
                </div>
              </div>
            )}

            {/* Selected Global 2026 Control Station Inspector Card */}
            {rightTab !== 'tool' && selectedControlStation && (
              <div
                data-testid="selected-control-station-card"
                className="bg-[var(--msb-subtle)] p-3.5 space-y-2.5 text-[12px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-mono text-[13px] font-bold text-[var(--msb-text)]">
                      <Triangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          selectedControlStation.station.coordinateTier === 'published_igs_2026'
                            ? 'text-[#2354AC]'
                            : 'text-[#B44200]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{selectedControlStation.station.code}</span>
                    </div>
                    <div className="text-[12px] font-semibold text-[var(--msb-text)] leading-snug mt-0.5">
                      {selectedControlStation.station.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedControlStation(null)}
                    className="text-[var(--msb-secondary)] hover:text-[var(--msb-text)] cursor-pointer shrink-0"
                    aria-label="Close control station details"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-[11px] text-[var(--msb-secondary)]">
                  <span
                    className={`font-bold ${
                      selectedControlStation.station.coordinateTier === 'published_igs_2026'
                        ? 'text-[#35662C]'
                        : 'text-[#B44200]'
                    }`}
                  >
                    {selectedControlStation.station.coordinateTier === 'published_igs_2026'
                      ? `${selectedControlStation.station.referenceFrame} (${selectedControlStation.station.epoch})`
                      : 'Regional Hub · Verify pillar at ugrf.mlhud.go.ug'}
                  </span>
                  {' · '}
                  <span>
                    {selectedControlStation.station.cityOrDistrict}, {selectedControlStation.station.country}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-[var(--msb-surface)] p-2.5 font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="font-sans text-[10px] text-[var(--msb-secondary)]">Distance from site</div>
                    <div className="font-bold text-[var(--msb-text)]">
                      {formatControlDistance(selectedControlStation.distanceM)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-[var(--msb-secondary)]">True bearing</div>
                    <div className="font-bold text-[var(--msb-text)]">
                      {formatBearing(selectedControlStation.forwardBearingDeg)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-[var(--msb-secondary)]">WGS84 / ITRF2020</div>
                    <div className="text-[var(--msb-text)]">
                      {selectedControlStation.station.lat.toFixed(6)}°, {selectedControlStation.station.lon.toFixed(6)}°
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-[var(--msb-secondary)]">Ellipsoidal height</div>
                    <div className="text-[var(--msb-text)]">
                      {selectedControlStation.station.elevationM.toFixed(1)} meters
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="font-sans text-[10px] text-[var(--msb-secondary)]">
                      WGS84 UTM Zone {selectedControlStation.wgs84Utm.zone}
                      {selectedControlStation.wgs84Utm.hemisphere}
                    </div>
                    <div className="text-[var(--msb-text)]">
                      E {selectedControlStation.wgs84Utm.easting.toFixed(2)} meters · N{' '}
                      {selectedControlStation.wgs84Utm.northing.toFixed(2)} meters
                    </div>
                  </div>
                  {selectedControlStation.arc1960 && (
                    <div className="col-span-2">
                      <div className="font-sans text-[10px] text-[var(--msb-secondary)]">
                        Arc 1960 UTM Zone {selectedControlStation.arc1960.zone}
                        {selectedControlStation.arc1960.hemisphere} (East Africa)
                      </div>
                      <div className="text-[var(--msb-text)]">
                        E {selectedControlStation.arc1960.easting.toFixed(2)} meters · N{' '}
                        {selectedControlStation.arc1960.northing.toFixed(2)} meters
                      </div>
                    </div>
                  )}
                  {(selectedControlStation.station.domesNumber ||
                    selectedControlStation.station.ntripMountpoint) && (
                    <div className="col-span-2 text-[var(--msb-secondary)]">
                      {selectedControlStation.station.domesNumber
                        ? `DOMES ${selectedControlStation.station.domesNumber}`
                        : ''}
                      {selectedControlStation.station.domesNumber &&
                      selectedControlStation.station.ntripMountpoint
                        ? ' · '
                        : ''}
                      {selectedControlStation.station.ntripMountpoint
                        ? `Mountpoint ${selectedControlStation.station.ntripMountpoint}`
                        : ''}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      window.dispatchEvent(
                        new CustomEvent('markstone:map-pan-to', {
                          detail: {
                            lat: selectedControlStation.station.lat,
                            lng: selectedControlStation.station.lon,
                            zoom: 15,
                          },
                        }),
                      );
                    }}
                    className="h-7 px-2 text-[11px] font-bold bg-[var(--msb-surface)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] cursor-pointer"
                  >
                    Zoom
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdoptNationalControlPoint(selectedControlStation, false)}
                    className="h-7 px-2 text-[11px] font-bold bg-[var(--msb-surface)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] cursor-pointer"
                  >
                    Add to workspace
                  </button>
                  {selectedParcel && onUpdateParcelMetadata && (
                    <button
                      type="button"
                      onClick={() => handleAdoptNationalControlPoint(selectedControlStation, true)}
                      className="h-7 px-2 text-[11px] font-bold bg-[#FF6500] text-[#191F24] hover:opacity-90 cursor-pointer"
                    >
                      Tie to parcel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const st = selectedControlStation.station;
                      const utm = selectedControlStation.wgs84Utm;
                      const arcPart = selectedControlStation.arc1960
                        ? ` | Arc1960 UTM ${selectedControlStation.arc1960.zone}${selectedControlStation.arc1960.hemisphere} E ${selectedControlStation.arc1960.easting.toFixed(2)} N ${selectedControlStation.arc1960.northing.toFixed(2)}`
                        : '';
                      const txt = `${st.code} (${st.name}, ${st.country}) | ${st.referenceFrame} | Lat ${st.lat.toFixed(6)}, Lon ${st.lon.toFixed(6)}, H ${st.elevationM.toFixed(1)} meters | WGS84 UTM ${utm.zone}${utm.hemisphere} E ${utm.easting.toFixed(2)} N ${utm.northing.toFixed(2)}${arcPart}`;
                      navigator.clipboard?.writeText(txt).catch(() => {});
                      onNotice('info', `Copied coordinates for ${st.code}.`);
                    }}
                    className="h-7 px-2 text-[11px] font-semibold bg-[var(--msb-surface)] text-[var(--msb-secondary)] hover:text-[var(--msb-text)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copy</span>
                  </button>
                  <a
                    href={selectedControlStation.station.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-7 px-2 text-[11px] font-semibold text-[var(--msb-link)] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Source</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            )}

            {rightTab !== 'tool' && selectedParcel && activeRevision && selectedAnalysis && displayMetrics ? (
              <>
                {/* Selected Corner / Boundary Edge Readout (when clicked in Select mode) */}
                {selectedFeature && (
                  <div
                    data-testid="selected-feature-card"
                    className="bg-[var(--msb-selected)] p-3 space-y-1.5 text-[12px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--msb-text)]">
                        Selected {selectedFeature.kind === 'corner' ? 'Corner' : 'Boundary Edge'}: {selectedFeature.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedFeature(null)}
                        className="text-[var(--msb-secondary)] hover:text-[var(--msb-text)] cursor-pointer"
                        aria-label="Clear selected feature"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="font-mono text-[11px] text-[var(--msb-secondary)] tabular-nums">
                      {selectedFeature.lat.toFixed(6)}°N, {selectedFeature.lon.toFixed(6)}°E
                      {selectedFeature.lengthM !== undefined && (
                        <>
                          {' · '}
                          {formatLength(selectedFeature.lengthM, lengthUnit)}
                        </>
                      )}
                      {selectedFeature.bearingDeg !== undefined && (
                        <>
                          {' · '}
                          {formatBearing(selectedFeature.bearingDeg)}
                        </>
                      )}
                    </div>
                    {canEditSurvey && (
                      <button
                        type="button"
                        onClick={handleInlineEditBoundary}
                        className="h-7 px-2.5 text-[11px] font-bold bg-[var(--msb-surface)] text-[var(--msb-text)] hover:bg-[var(--msb-action)] hover:text-[var(--msb-on-action)] cursor-pointer"
                      >
                        Edit this boundary
                      </button>
                    )}
                  </div>
                )}

                {/* Parcel Header (Always visible across Summary/Properties/Schedule) */}
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-[17px] font-bold text-[var(--msb-text)] leading-tight break-words min-w-0">
                      {selectedParcel.revision.alias}
                    </h3>
                    <StatusIndicator
                      status={selectedParcel.metadata?.archived ? 'archived' : 'draft'}
                      label={selectedParcel.metadata?.archived ? 'Archived' : 'Active'}
                    />
                  </div>
                  <div className="font-mono text-[12px] text-[var(--msb-secondary)] break-words">
                    {selectedParcel.metadata?.reference || `MS-${selectedParcel.id.slice(0, 6).toUpperCase()}`}
                    {' · '}
                    {selectedParcel.metadata?.district ||
                      selectedParcel.metadata?.location ||
                      activeWorkspace.name}
                  </div>
                </div>

                {/* TAB 1: SUMMARY */}
                {rightTab === 'summary' && (
                  <>
                    {/* Overlap Alert (flat calm notice) */}
                    {hasOverlap && (
                      <div className="bg-[var(--ms-warning-subtle)] px-3 py-2 text-[12px] text-[var(--msb-text)] flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-[var(--msb-warning)] shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold">Boundary overlap detected</div>
                          <div className="font-mono text-[11px] text-[var(--msb-secondary)]">
                            Shared area: {formatArea(overlapAreaM2, areaUnit)}
                          </div>
                        </div>
                      </div>
                    )}

                  {/* Area Readout + Uganda 50x100 Equivalent */}
                  <div className="bg-[var(--msb-subtle)] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] text-[var(--msb-secondary)]">Estimated area</span>
                      <select
                        aria-label="Area display unit"
                        value={areaUnit}
                        onChange={(e) => onAreaUnitChange(e.target.value as AreaUnit)}
                        className="h-7 px-2 text-[12px] font-mono bg-[var(--msb-surface)] text-[var(--msb-text)] cursor-pointer"
                      >
                        <option value="m2">Square meters</option>
                        <option value="ha">Hectares</option>
                        <option value="acres">Acres</option>
                        <option value="decimals">Decimals</option>
                        <option value="sqft">Square feet</option>
                      </select>
                    </div>
                    <div className="font-mono text-[22px] leading-tight text-[var(--msb-text)] font-bold">
                      {formatArea(displayMetrics.netM2, areaUnit)}
                    </div>
                    {standardPlotEquiv && (
                      <div className="text-[12px] text-[var(--msb-secondary)]">
                        ≈ {standardPlotEquiv} standard 50×100 feet plots
                      </div>
                    )}
                  </div>

                  {/* Key Metrics */}
                  <dl className="space-y-1 text-[13px]">
                    <div className="py-1.5 flex items-center justify-between gap-3">
                      <dt className="text-[var(--msb-secondary)]">Perimeter</dt>
                      <dd className="font-mono text-[var(--msb-text)]">
                        {formatLength(displayMetrics.outerM, lengthUnit)}
                      </dd>
                    </div>
                    {rectDims ? (
                      <>
                        <div className="py-1.5 flex items-center justify-between gap-3">
                          <dt className="text-[var(--msb-secondary)]">Length × Width</dt>
                          <dd className="font-mono text-[var(--msb-text)]">
                            {formatLength(rectDims.lengthM, lengthUnit)} ×{' '}
                            {formatLength(rectDims.widthM, lengthUnit)}
                          </dd>
                        </div>
                      </>
                    ) : (
                      <div className="py-1.5 flex items-center justify-between gap-3">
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
                    <div className="py-1.5 flex items-center justify-between gap-3">
                      <dt className="text-[var(--msb-secondary)]">Boundary corners</dt>
                      <dd className="font-mono text-[var(--msb-text)]">{cornerCount}</dd>
                    </div>
                    <div className="py-1.5 flex items-center justify-between gap-3">
                      <dt className="text-[var(--msb-secondary)]">Land tenure</dt>
                      <dd className="text-[var(--msb-text)]">
                        {selectedParcel.metadata?.tenure || 'Unspecified'}
                      </dd>
                    </div>
                    <div className="py-1.5 flex items-center justify-between gap-3">
                      <dt className="text-[var(--msb-secondary)]">Capture source</dt>
                      <dd className="text-[var(--msb-text)] text-right">
                        {methodSourceLabel(activeRevision.methods)}
                      </dd>
                    </div>
                  </dl>

                  <p className="text-[12px] text-[var(--msb-secondary)]">
                    Field survey verification and registered beacons are required for legal boundaries.
                  </p>

                  {/* Non-Destructive Action Stack (keeps user inside Map Explorer) */}
                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      disabled={!canEditSurvey}
                      onClick={handleInlineEditBoundary}
                      className="ms-btn-action w-full h-10 px-4 text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{activeMode === 'edit' ? 'Finish map editing' : 'Edit boundary on map'}</span>
                    </button>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => window.dispatchEvent(new CustomEvent('markstone:map-fit-plot'))}
                        className="h-9 px-3 text-[12px] font-semibold bg-[var(--msb-subtle)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Scan className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Center plot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onShareParcel(selectedParcel)}
                        className="h-9 px-3 text-[12px] font-semibold bg-[var(--msb-subtle)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Share link</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      data-testid="explorer-divide-land-btn"
                      onClick={() => setActiveOverlay('subdivide')}
                      className="w-full h-9 px-3 text-[13px] font-semibold bg-[var(--msb-subtle)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Scissors className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Divide land &amp; plan roads</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenPrintPlan(selectedParcel)}
                      className="w-full h-9 px-3 text-[13px] font-semibold bg-[var(--msb-subtle)] text-[var(--msb-text)] hover:bg-[var(--msb-selected)] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Deed plan &amp; print report</span>
                    </button>
                  </div>
                </>
              )}

              {/* TAB 2: EDITABLE PARCEL & LAYER PROPERTIES */}
              {rightTab === 'properties' && (
                <form onSubmit={handleSaveProperties} className="space-y-3.5">
                  <div className="text-[12px] font-bold text-[var(--msb-secondary)]">
                    Cadastral &amp; Land Board properties
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[12px]">
                      <span className="text-[var(--msb-secondary)] block">Reference / File No.</span>
                      <input
                        type="text"
                        disabled={!canEditSurvey}
                        value={propDraft.reference ?? ''}
                        onChange={(e) => {
                          setPropDraft((d) => ({ ...d, reference: e.target.value }));
                          setPropDirty(true);
                        }}
                        placeholder="e.g. KLA-BLK24-P12"
                        className="w-full h-9 px-2.5 text-[13px]"
                      />
                    </label>
                    <label className="space-y-1 text-[12px]">
                      <span className="text-[var(--msb-secondary)] block">Land tenure</span>
                      <select
                        disabled={!canEditSurvey}
                        value={propDraft.tenure ?? ''}
                        onChange={(e) => {
                          setPropDraft((d) => ({
                            ...d,
                            tenure: e.target.value as PropertyMetadata['tenure'],
                          }));
                          setPropDirty(true);
                        }}
                        className="w-full h-9 px-2 text-[13px]"
                      >
                        <option value="">Unspecified</option>
                        <option value="Mailo">Mailo</option>
                        <option value="Freehold">Freehold</option>
                        <option value="Leasehold">Leasehold</option>
                        <option value="Customary">Customary</option>
                        <option value="Other">Other</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[12px]">
                      <span className="text-[var(--msb-secondary)] block">District</span>
                      <input
                        type="text"
                        disabled={!canEditSurvey}
                        value={propDraft.district ?? ''}
                        onChange={(e) => {
                          setPropDraft((d) => ({ ...d, district: e.target.value }));
                          setPropDirty(true);
                        }}
                        placeholder="e.g. Wakiso"
                        className="w-full h-9 px-2.5 text-[13px]"
                      />
                    </label>
                    <label className="space-y-1 text-[12px]">
                      <span className="text-[var(--msb-secondary)] block">County / Sub-county</span>
                      <input
                        type="text"
                        disabled={!canEditSurvey}
                        value={propDraft.county ?? ''}
                        onChange={(e) => {
                          setPropDraft((d) => ({ ...d, county: e.target.value }));
                          setPropDirty(true);
                        }}
                        placeholder="e.g. Kyadondo"
                        className="w-full h-9 px-2.5 text-[13px]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[12px]">
                      <span className="text-[var(--msb-secondary)] block">Block No.</span>
                      <input
                        type="text"
                        disabled={!canEditSurvey}
                        value={propDraft.blockNo ?? ''}
                        onChange={(e) => {
                          setPropDraft((d) => ({ ...d, blockNo: e.target.value }));
                          setPropDirty(true);
                        }}
                        placeholder="e.g. Block 214"
                        className="w-full h-9 px-2.5 text-[13px]"
                      />
                    </label>
                    <label className="space-y-1 text-[12px]">
                      <span className="text-[var(--msb-secondary)] block">Plot No.</span>
                      <input
                        type="text"
                        disabled={!canEditSurvey}
                        value={propDraft.plotNo ?? ''}
                        onChange={(e) => {
                          setPropDraft((d) => ({ ...d, plotNo: e.target.value }));
                          setPropDirty(true);
                        }}
                        placeholder="e.g. Plot 408"
                        className="w-full h-9 px-2.5 text-[13px]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[12px]">
                      <span className="text-[var(--msb-secondary)] block">FRV / LRV / Folio</span>
                      <input
                        type="text"
                        disabled={!canEditSurvey}
                        value={propDraft.frvLrvFolio ?? ''}
                        onChange={(e) => {
                          setPropDraft((d) => ({ ...d, frvLrvFolio: e.target.value }));
                          setPropDirty(true);
                        }}
                        placeholder="Volume / Folio"
                        className="w-full h-9 px-2.5 text-[13px]"
                      />
                    </label>
                    <label className="space-y-1 text-[12px]">
                      <span className="text-[var(--msb-secondary)] block">Instruction to Survey</span>
                      <input
                        type="text"
                        disabled={!canEditSurvey}
                        value={propDraft.instructionToSurveyNo ?? ''}
                        onChange={(e) => {
                          setPropDraft((d) => ({ ...d, instructionToSurveyNo: e.target.value }));
                          setPropDirty(true);
                        }}
                        placeholder="IS No."
                        className="w-full h-9 px-2.5 text-[13px]"
                      />
                    </label>
                  </div>

                  <label className="space-y-1 text-[12px] block">
                    <span className="text-[var(--msb-secondary)] block">Location / Village</span>
                    <input
                      type="text"
                      disabled={!canEditSurvey}
                      value={propDraft.location ?? ''}
                      onChange={(e) => {
                        setPropDraft((d) => ({ ...d, location: e.target.value }));
                        setPropDirty(true);
                      }}
                      placeholder="Parish, village, or landmark"
                      className="w-full h-9 px-2.5 text-[13px]"
                    />
                  </label>

                  <label className="space-y-1 text-[12px] block">
                    <span className="text-[var(--msb-secondary)] block">Surveyor &amp; field notes</span>
                    <textarea
                      rows={3}
                      disabled={!canEditSurvey}
                      value={propDraft.notes ?? ''}
                      onChange={(e) => {
                        setPropDraft((d) => ({ ...d, notes: e.target.value }));
                        setPropDirty(true);
                      }}
                      placeholder="Boundary marks, witness notes, access road width..."
                      className="w-full p-2.5 text-[13px]"
                    />
                  </label>

                  {canEditSurvey && onUpdateParcelMetadata && (
                    <button
                      type="submit"
                      disabled={!propDirty}
                      className="ms-btn-action w-full h-9 px-4 text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Save className="w-4 h-4" aria-hidden="true" />
                      <span>{propDirty ? 'Save parcel properties' : 'Properties saved'}</span>
                    </button>
                  )}

                  {/* Quick Layer Rendering Properties right inside Properties tab */}
                  <div className="bg-[var(--msb-subtle)] p-3 space-y-2.5 mt-2">
                    <div className="text-[12px] font-bold text-[var(--msb-text)]">
                      Active layer display
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[12px] text-[var(--msb-secondary)]">
                        <span>Boundary fill opacity</span>
                        <span className="font-mono text-[var(--msb-text)]">{fillOpacityPct}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={80}
                        step={5}
                        value={fillOpacityPct}
                        onChange={(e) => handleChangeFillOpacity(Number(e.target.value))}
                        className="w-full accent-[var(--msb-action)] cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--msb-secondary)]">Building setback</span>
                      <select
                        value={setbackM}
                        onChange={(e) => handleChangeSetback(Number(e.target.value))}
                        className="h-7 px-2 text-[12px] font-mono bg-[var(--msb-surface)] text-[var(--msb-text)] cursor-pointer"
                      >
                        <option value={0}>Off</option>
                        <option value={1.5}>1.5 m</option>
                        <option value={3}>3.0 m</option>
                        <option value={5}>5.0 m</option>
                      </select>
                    </div>
                  </div>
                </form>
              )}

              {/* TAB 3: FULL TECHNICAL SCHEDULE, REVISIONS & EXPORTS */}
              {rightTab === 'schedule' && (
                <div className="-mx-2">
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
                    onOpenPrimaryMarkstones={() => {
                      setLeftTab('beacons');
                      setLayersOpen(true);
                    }}
                  />
                </div>
              )}
              </>
            ) : rightTab !== 'tool' ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
                <Square className="w-8 h-8 text-[var(--msb-secondary)] rotate-12" aria-hidden="true" />
                <div className="font-display text-[15px] font-bold text-[var(--msb-text)]">
                  No parcel selected
                </div>
                <p className="text-[13px] text-[var(--msb-secondary)]">
                  Select a parcel in the left drawer or click any parcel boundary on the map to view and edit its properties.
                </p>
                {canEditSurvey && (
                  <button
                    type="button"
                    onClick={() => handleStartDraw('trace')}
                    className="ms-btn-action h-9 px-4 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Plot parcel on map
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </aside>

        {/* NON-DESTRUCTIVE SLIDE-OVER OVERLAYS (Map stays mounted behind — never loses session!) */}
        {activeOverlay && (
          <div
            data-testid="explorer-slideover-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveOverlay(null);
            }}
            className="fixed inset-0 z-50 flex justify-end bg-black/35"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={
                activeOverlay === 'layers'
                  ? 'Layers and offline packs'
                  : activeOverlay === 'subdivide'
                    ? 'Subdivision and road planner'
                    : 'Primary markstones and control register'
              }
              className="w-full max-w-4xl h-full bg-[var(--msb-canvas)] text-[var(--msb-text)] flex flex-col shadow-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-[var(--msb-surface)] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h2 className="font-display text-[16px] font-bold text-[var(--msb-text)] truncate">
                    {activeOverlay === 'layers'
                      ? 'Layers & offline tile packs'
                      : activeOverlay === 'subdivide'
                        ? 'Subdivision & road corridor planner'
                        : 'Primary markstones & control register'}
                  </h2>
                  <p className="text-[12px] text-[var(--msb-secondary)]">
                    Working inside Map Explorer — close anytime to return directly to your map view.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveOverlay(null)}
                  className="ms-btn-action h-9 px-3.5 text-[13px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                  <span>Back to map</span>
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-4">
                {activeOverlay === 'layers' && (
                  <MapLayersWorkspace
                    platform={platformState}
                    parcels={workspaceParcels}
                    selectedParcelId={selectedParcel?.id ?? ''}
                    onUpdatePlatform={setPlatformState}
                  />
                )}
                {activeOverlay === 'subdivide' && (
                  <SubdivisionWorkspace
                    parcels={workspaceParcels}
                    selectedParcelId={selectedParcel?.id ?? ''}
                    areaUnit={areaUnit}
                    lengthUnit={lengthUnit}
                    properties={wsProperties}
                    onSelectParcel={onSelectParcel}
                    onCommitLotsToPortfolio={canEditSurvey ? onCommitLotsToPortfolio : undefined}
                    onShapefileExported={onShapefileExported}
                  />
                )}
                {activeOverlay === 'beacons' && (
                  <SurveyPointsWorkspace
                    platform={platformState}
                    parcels={workspaceParcels}
                    selectedParcelId={selectedParcel?.id ?? ''}
                    onUpdatePlatform={setPlatformState}
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. STATUS BAR (36px · Coordinates, active mode, basemap source) */}
      <footer
        data-testid="explorer-status-bar"
        className="no-print h-[36px] bg-[var(--msb-subtle)] px-3 sm:px-4 flex items-center justify-between gap-4 font-mono text-[12px] text-[var(--msb-secondary)] shrink-0"
      >
        <div className="flex items-center gap-4 min-w-0 truncate">
          <span className="shrink-0">WGS 84 / EPSG:4326</span>
          <span className="truncate">
            {formatCoordAxis(statusCoord[1], 'N', 'S')}{' '}
            {formatCoordAxis(statusCoord[0], 'E', 'W')}
          </span>
          {setbackM > 0 && <span className="hidden md:inline shrink-0">Setback {setbackM}m</span>}
          {followMeActive && <span className="hidden md:inline shrink-0 text-[var(--msb-action)]">GPS Follow On</span>}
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
