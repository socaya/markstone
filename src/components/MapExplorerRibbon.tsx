import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Hand,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  MousePointer2,
  Navigation,
  PanelLeft,
  PanelRight,
  PenTool,
  Plus,
  Printer,
  Radio,
  RotateCcw,
  Route,
  Ruler,
  Scan,
  Scissors,
  Search,
  Share2,
  Triangle,
  Upload,
} from 'lucide-react';

export type RibbonMode = 'select' | 'pan' | 'draw' | 'edit' | 'measure';
export type RibbonTabId = 'home' | 'land' | 'survey' | 'view';
export type ExplorerBasemap = 'satellite' | 'hybrid' | 'terrain' | 'roadmap' | 'vector';
export type PlotToolPreset = 'trace' | 'standard' | 'road';

export interface MapExplorerRibbonProps {
  activeMode: RibbonMode;
  canEdit: boolean;
  hasSelectedParcel: boolean;
  hasBounds: boolean;
  hasMultipleParcels?: boolean;
  layersOpen: boolean;
  inspectorOpen: boolean;
  beaconsOpen?: boolean;
  beaconCount?: number;
  parcelCount?: number;
  roadsVisible: boolean;
  allBlocksVisible: boolean;
  pinsVisible: boolean;
  nearbyControlVisible?: boolean;
  nearbyControlCount?: number;
  legendVisible: boolean;
  rtkOpen: boolean;
  primaryTieVisible: boolean;
  followMeActive?: boolean;
  setbackM?: number;
  focusMode: boolean;
  ribbonCollapsed: boolean;
  basemap: ExplorerBasemap;
  mapsQuotaExceeded: boolean;
  locationBusy?: boolean;
  // Docked search inside the ribbon (never overlays the map canvas or notifications)
  mapSearchQuery: string;
  onMapSearchQueryChange: (q: string) => void;
  onMapSearchSubmit: (e: React.FormEvent) => void;
  onSelectMode: () => void;
  onPanMode: () => void;
  onStartDraw: (preset?: PlotToolPreset) => void;
  onEditBoundary: () => void;
  onToggleMeasure: () => void;
  onToggleBeacons: () => void;
  onToggleRoads: () => void;
  onToggleAllBlocks: () => void;
  onTogglePins: () => void;
  onToggleNearbyControl?: () => void;
  onToggleLegend: () => void;
  onToggleRtk: () => void;
  onTogglePrimaryTie: () => void;
  onChangeSetback: (m: number) => void;
  onToggleLayers: () => void;
  onToggleInspector: () => void;
  onFitPlot: () => void;
  onFitAll: () => void;
  onMyLocation: () => void;
  onToggleFollowMe: () => void;
  onChangeBasemap: (next: ExplorerBasemap) => void;
  onToggleFocusMode: () => void;
  onToggleRibbonCollapsed: () => void;
  onResetLayout: () => void;
  onManageLayers: () => void;
  onOpenSubdivide: () => void;
  onNewSurvey: () => void;
  onImportFile: () => void;
  onPrintPlan: () => void;
  onShareParcel: () => void;
}

const BASEMAP_LABELS: Record<ExplorerBasemap, string> = {
  satellite: 'Satellite',
  hybrid: 'Hybrid',
  terrain: 'Terrain',
  roadmap: 'Streets',
  vector: 'CAD Vector',
};

const RIBBON_TABS: Array<{ id: RibbonTabId; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'land', label: 'Land & Subdivision' },
  { id: 'survey', label: 'Survey & GNSS' },
  { id: 'view', label: 'View & Output' },
];

const Divider: React.FC = () => (
  <span className="w-px h-4 bg-[var(--msb-divider)]/70 mx-1 shrink-0" aria-hidden="true" />
);

/**
 * Compact, zero-duplicate CAD/GIS Ribbon for Markstone Map Explorer.
 * - Zero verbose group labels to maximize vertical map height.
 * - Explicit Select (click corners, edges, parcels) vs Pan (drag map) modes.
 * - General-purpose "Plot on map" tool (supports any polygon, any custom W×D plot size, and road corridors)
 *   whose interactive controls dock inside the Right Details Pane so the map is never obstructed.
 * - Zero duplicate commands across tabs.
 */
export const MapExplorerRibbon: React.FC<MapExplorerRibbonProps> = ({
  activeMode,
  canEdit,
  hasSelectedParcel,
  hasBounds,
  hasMultipleParcels = true,
  layersOpen,
  inspectorOpen,
  beaconsOpen = false,
  beaconCount = 0,
  parcelCount = 0,
  roadsVisible,
  allBlocksVisible,
  pinsVisible,
  nearbyControlVisible = true,
  nearbyControlCount = 0,
  legendVisible,
  rtkOpen,
  primaryTieVisible,
  followMeActive = false,
  setbackM = 0,
  focusMode,
  ribbonCollapsed,
  basemap,
  mapsQuotaExceeded,
  locationBusy = false,
  mapSearchQuery,
  onMapSearchQueryChange,
  onMapSearchSubmit,
  onSelectMode,
  onPanMode,
  onStartDraw,
  onEditBoundary,
  onToggleMeasure,
  onToggleBeacons,
  onToggleRoads,
  onToggleAllBlocks,
  onTogglePins,
  onToggleNearbyControl,
  onToggleLegend,
  onToggleRtk,
  onTogglePrimaryTie,
  onChangeSetback,
  onToggleLayers,
  onToggleInspector,
  onFitPlot,
  onFitAll,
  onMyLocation,
  onToggleFollowMe,
  onChangeBasemap,
  onToggleFocusMode,
  onToggleRibbonCollapsed,
  onResetLayout,
  onManageLayers,
  onOpenSubdivide,
  onNewSurvey,
  onImportFile,
  onPrintPlan,
  onShareParcel,
}) => {
  const [activeTab, setActiveTab] = useState<RibbonTabId>('home');
  const [basemapOpen, setBasemapOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const basemapRef = useRef<HTMLDivElement | null>(null);
  const basemapBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (basemapOpen && basemapRef.current && !basemapRef.current.contains(e.target as Node)) {
        setBasemapOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && basemapOpen) {
        e.stopPropagation();
        setBasemapOpen(false);
        basemapBtnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [basemapOpen]);

  const effectiveBasemap: ExplorerBasemap = mapsQuotaExceeded ? 'vector' : basemap;

  const cmdBtn = (active: boolean, disabled = false) =>
    `inline-flex items-center gap-1 h-8 px-2.5 text-[12px] leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      disabled
        ? 'opacity-45 cursor-not-allowed text-[var(--msb-on-disabled)]'
        : active
          ? 'bg-[var(--msb-action)] text-[var(--msb-on-action)] font-bold'
          : 'bg-transparent text-[var(--msb-text)] font-medium hover:bg-[var(--msb-subtle)]'
    }`;

  const toggleBtn = (active: boolean, disabled = false) =>
    `inline-flex items-center gap-1 h-8 px-2.5 text-[12px] leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      disabled
        ? 'opacity-45 cursor-not-allowed text-[var(--msb-on-disabled)]'
        : active
          ? 'bg-[var(--msb-selected)] text-[var(--msb-text)] font-bold'
          : 'bg-transparent text-[var(--msb-text)] font-medium hover:bg-[var(--msb-subtle)]'
    }`;

  const quickBtn = (active: boolean) =>
    `inline-flex items-center gap-1 h-7 px-2 text-[12px] leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      active
        ? 'bg-[var(--msb-surface)] text-[var(--msb-text)] font-bold'
        : 'text-[var(--msb-secondary)] hover:text-[var(--msb-text)] hover:bg-[var(--msb-surface)]/70'
    }`;

  const editDisabledReason = !canEdit
    ? 'Your role is read-only in this workspace'
    : !hasSelectedParcel
      ? 'Select a parcel to edit its boundary'
      : undefined;

  return (
    <section
      aria-label="GIS Map Ribbon"
      data-testid="gis-ribbon"
      className="no-print bg-[var(--msb-surface)] select-none relative z-20 min-w-0 w-full max-w-full overflow-hidden"
    >
      {/* ROW 1: Compact 34px Tab Strip + Docked Search + Quick-Access Panel Controls */}
      <div className="min-h-[34px] bg-[var(--msb-subtle)] px-2 flex items-center justify-between gap-2 min-w-0">
        <div
          role="tablist"
          aria-label="Ribbon tool categories"
          className="flex items-center h-[34px] overflow-x-auto ms-ribbon-scroll min-w-0 flex-1"
        >
          {RIBBON_TABS.map((tab) => {
            const selected = activeTab === tab.id && !ribbonCollapsed;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  if (ribbonCollapsed) {
                    setActiveTab(tab.id);
                    onToggleRibbonCollapsed();
                  } else {
                    setActiveTab(tab.id);
                  }
                }}
                className={`relative h-full px-2.5 text-[12px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[var(--msb-surface)] text-[var(--msb-text)] font-bold'
                    : 'text-[var(--msb-secondary)] font-medium hover:text-[var(--msb-text)] hover:bg-[var(--msb-surface)]/50'
                }`}
              >
                <span>{tab.label}</span>
                {selected && (
                  <span
                    className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--msb-action)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Right: Docked Search (zero map overlap) + Basemap + Panel Toggles + Collapse + Focus */}
        <div className="flex items-center gap-1 shrink-0">
          <form
            onSubmit={onMapSearchSubmit}
            className="hidden md:flex items-center relative w-44 lg:w-56"
          >
            <Search
              className="w-3.5 h-3.5 text-[var(--msb-secondary)] absolute left-2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="ribbon-map-search"
              value={mapSearchQuery}
              onChange={(e) => onMapSearchQueryChange(e.target.value)}
              placeholder="Search parcel or lat, lon"
              aria-label="Search parcels or coordinates"
              className="w-full h-7 pl-7 pr-2 text-[12px] bg-[var(--msb-surface)] text-[var(--msb-text)] placeholder:text-[var(--msb-secondary)]"
            />
          </form>

          <button
            type="button"
            data-testid="ribbon-mobile-search-toggle"
            aria-expanded={mobileSearchOpen}
            aria-label="Search parcels or coordinates"
            title="Search parcels or coordinates"
            onClick={() => setMobileSearchOpen((v) => !v)}
            className={`md:hidden ${quickBtn(mobileSearchOpen)}`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>

          <div ref={basemapRef} className="relative">
            <button
              ref={basemapBtnRef}
              type="button"
              data-ribbon-cmd="basemap"
              aria-haspopup="menu"
              aria-expanded={basemapOpen}
              onClick={() => setBasemapOpen((v) => !v)}
              className="inline-flex items-center gap-1 h-7 px-2 text-[12px] font-bold text-[var(--msb-text)] bg-[var(--msb-surface)] hover:bg-[var(--msb-selected)] whitespace-nowrap cursor-pointer"
              title="Switch active map basemap"
            >
              <MapIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{BASEMAP_LABELS[effectiveBasemap]}</span>
              <ChevronDown className="w-3 h-3 shrink-0 text-[var(--msb-secondary)]" aria-hidden="true" />
            </button>

            {basemapOpen && (
              <div
                role="menu"
                aria-label="Basemap layers"
                className="absolute right-0 top-full mt-1 w-52 bg-[var(--msb-surface)] shadow-lg py-1 z-50 text-[12px]"
              >
                {(['satellite', 'hybrid', 'terrain', 'roadmap', 'vector'] as ExplorerBasemap[]).map(
                  (bm) => {
                    const unavailable = mapsQuotaExceeded && bm !== 'vector';
                    const active = effectiveBasemap === bm;
                    return (
                      <button
                        key={bm}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        disabled={unavailable}
                        onClick={() => {
                          setBasemapOpen(false);
                          onChangeBasemap(bm);
                        }}
                        className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer disabled:opacity-45 ${
                          active
                            ? 'bg-[var(--msb-selected)] text-[var(--msb-text)] font-bold'
                            : 'text-[var(--msb-text)] hover:bg-[var(--msb-subtle)]'
                        }`}
                      >
                        <span>{BASEMAP_LABELS[bm]}</span>
                        {active && (
                          <span className="text-[11px] font-mono text-[var(--msb-warning)]">Active</span>
                        )}
                        {unavailable && (
                          <span className="text-[11px] text-[var(--msb-secondary)]">Offline</span>
                        )}
                      </button>
                    );
                  },
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            data-ribbon-cmd="layers"
            aria-pressed={layersOpen}
            aria-label={layersOpen ? 'Hide Layers & Parcels panel' : 'Show Layers & Parcels panel'}
            onClick={onToggleLayers}
            title={layersOpen ? 'Hide Layers & Parcels panel' : 'Show Layers & Parcels panel'}
            className={quickBtn(layersOpen)}
          >
            <PanelLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline">Parcels ({parcelCount})</span>
          </button>

          <button
            type="button"
            data-ribbon-cmd="inspector"
            aria-pressed={inspectorOpen}
            aria-label={inspectorOpen ? 'Hide Details & Tools panel' : 'Show Details & Tools panel'}
            onClick={onToggleInspector}
            title={inspectorOpen ? 'Hide Details & Tools panel' : 'Show Details & Tools panel'}
            className={quickBtn(inspectorOpen)}
          >
            <PanelRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline">Details</span>
          </button>

          <button
            type="button"
            data-ribbon-cmd="collapse-ribbon"
            aria-expanded={!ribbonCollapsed}
            aria-label={ribbonCollapsed ? 'Expand ribbon tools' : 'Collapse ribbon tools'}
            onClick={onToggleRibbonCollapsed}
            title={ribbonCollapsed ? 'Expand ribbon tools' : 'Collapse ribbon for more map space'}
            className={quickBtn(false)}
          >
            {ribbonCollapsed ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            data-ribbon-cmd="fullscreen"
            aria-pressed={focusMode}
            aria-label={focusMode ? 'Exit map focus mode' : 'Maximize map canvas'}
            title={focusMode ? 'Restore workspace panels (Esc)' : 'Maximize map canvas'}
            onClick={onToggleFocusMode}
            className={quickBtn(focusMode)}
          >
            {focusMode ? (
              <Minimize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* MOBILE/TABLET DOCKED SEARCH BAR (zero map overlap) */}
      {mobileSearchOpen && (
        <form
          onSubmit={(e) => {
            onMapSearchSubmit(e);
            setMobileSearchOpen(false);
          }}
          className="md:hidden px-2 py-1.5 bg-[var(--msb-surface)] flex items-center gap-1.5"
        >
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3.5 h-3.5 text-[var(--msb-secondary)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="ribbon-map-search-mobile"
              value={mapSearchQuery}
              onChange={(e) => onMapSearchQueryChange(e.target.value)}
              placeholder="Search parcel, block, or lat, lon"
              aria-label="Search parcels or coordinates"
              className="w-full h-7 pl-7 pr-2 text-[12px] bg-[var(--msb-subtle)] text-[var(--msb-text)] placeholder:text-[var(--msb-secondary)]"
            />
          </div>
          <button
            type="submit"
            className="h-7 px-2.5 text-[12px] font-bold bg-[var(--msb-action)] text-[var(--msb-on-action)] shrink-0 cursor-pointer"
          >
            Go
          </button>
        </form>
      )}

      {/* ROW 2: Slim 40px Command Strip (zero group captions, zero duplicate tools across tabs) */}
      {!ribbonCollapsed && (
        <div
          role="toolbar"
          aria-label={`${RIBBON_TABS.find((t) => t.id === activeTab)?.label ?? 'Map'} tools`}
          className="px-2 py-1 bg-[var(--msb-surface)] flex items-center gap-0.5 overflow-x-auto ms-ribbon-scroll min-h-[40px]"
        >
          {/* ================= TAB 1: HOME (Core Daily Map Interaction) ================= */}
          {activeTab === 'home' && (
            <>
              <button
                type="button"
                data-ribbon-cmd="select"
                aria-pressed={activeMode === 'select'}
                onClick={onSelectMode}
                title="Select mode: click parcels, boundary edges, and corners without panning"
                className={cmdBtn(activeMode === 'select')}
              >
                <MousePointer2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Select</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="pan"
                aria-pressed={activeMode === 'pan'}
                onClick={onPanMode}
                title="Pan mode: drag the map freely"
                className={cmdBtn(activeMode === 'pan')}
              >
                <Hand className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Pan</span>
              </button>

              <Divider />

              <button
                type="button"
                data-ribbon-cmd="plot-map"
                disabled={!canEdit}
                aria-pressed={activeMode === 'draw'}
                onClick={() => onStartDraw('trace')}
                title={
                  canEdit
                    ? 'Plot any parcel boundary, custom-size plot, or road corridor on the map'
                    : 'Your role is read-only'
                }
                className={cmdBtn(activeMode === 'draw', !canEdit)}
              >
                <PenTool className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Plot on map</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="edit"
                disabled={!canEdit || !hasSelectedParcel}
                aria-pressed={activeMode === 'edit'}
                onClick={onEditBoundary}
                title={editDisabledReason ?? 'Edit boundary vertices, corners, and edge lengths'}
                className={cmdBtn(activeMode === 'edit', !canEdit || !hasSelectedParcel)}
              >
                <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Edit boundary</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="measure"
                aria-pressed={activeMode === 'measure'}
                onClick={onToggleMeasure}
                title="Measure geodesic distance and bearing between points"
                className={cmdBtn(activeMode === 'measure')}
              >
                <Ruler className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Ruler</span>
              </button>

              <Divider />

              <button
                type="button"
                data-ribbon-cmd="fit"
                disabled={!hasBounds}
                onClick={onFitPlot}
                title="Zoom and center selected plot"
                className={cmdBtn(false, !hasBounds)}
              >
                <Scan className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Fit plot</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="fit-all"
                disabled={!hasMultipleParcels}
                onClick={onFitAll}
                title="Frame all plots in workspace"
                className={cmdBtn(false, !hasMultipleParcels)}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Fit all</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="locate"
                disabled={locationBusy}
                onClick={onMyLocation}
                title="Center map on your device GPS location"
                className={cmdBtn(false, locationBusy)}
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{locationBusy ? 'Locating…' : 'My location'}</span>
              </button>

              <Divider />

              <label
                className="inline-flex items-center gap-1 h-8 px-1.5 text-[12px] text-[var(--msb-secondary)] whitespace-nowrap shrink-0"
                title="Building setback offset ring inside selected boundary"
              >
                <span>Setback</span>
                <select
                  aria-label="Building setback offset"
                  value={setbackM}
                  onChange={(e) => onChangeSetback(Number(e.target.value))}
                  className="h-6 px-1.5 text-[12px] font-medium bg-[var(--msb-subtle)] text-[var(--msb-text)] cursor-pointer"
                >
                  <option value={0}>Off</option>
                  <option value={2}>2 meters</option>
                  <option value={3}>3 meters</option>
                  <option value={5}>5 meters</option>
                  <option value={10}>10 meters</option>
                </select>
              </label>
            </>
          )}

          {/* ================= TAB 2: LAND & SUBDIVISION (Zero Duplicates from Home) ================= */}
          {activeTab === 'land' && (
            <>
              <button
                type="button"
                data-ribbon-cmd="subdivide"
                disabled={!hasSelectedParcel}
                onClick={onOpenSubdivide}
                title="Divide any parcel into custom lot sizes, counts, or estate layouts with automatic access roads"
                className={cmdBtn(false, !hasSelectedParcel)}
              >
                <Scissors className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Divide land &amp; plan roads</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="mark-road"
                disabled={!canEdit}
                onClick={() => onStartDraw('road')}
                title="Mark a road reserve, access lane, or utility corridor on the map"
                className={cmdBtn(false, !canEdit)}
              >
                <Route className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Mark road corridor</span>
              </button>

              <Divider />

              <button
                type="button"
                data-ribbon-cmd="new-survey"
                disabled={!canEdit}
                onClick={onNewSurvey}
                title="Open GNSS / COGO field survey workflow"
                className={cmdBtn(false, !canEdit)}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>New field survey</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="import-file"
                disabled={!canEdit}
                onClick={onImportFile}
                title="Import GeoJSON, KML, GPX, DXF, CSV, or Shapefile"
                className={cmdBtn(false, !canEdit)}
              >
                <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Import GIS / CAD</span>
              </button>

              <Divider />

              <button
                type="button"
                data-ribbon-cmd="roads-visibility"
                aria-pressed={roadsVisible}
                onClick={onToggleRoads}
                title="Toggle saved road reserve overlays on the map"
                className={toggleBtn(roadsVisible)}
              >
                <Route className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Road reserves</span>
              </button>
            </>
          )}

          {/* ================= TAB 3: SURVEY & GNSS (Zero Duplicates) ================= */}
          {activeTab === 'survey' && (
            <>
              <button
                type="button"
                data-ribbon-cmd="follow"
                aria-pressed={followMeActive}
                onClick={onToggleFollowMe}
                title="Continuously follow live device GPS position"
                className={toggleBtn(followMeActive)}
              >
                <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Follow me</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="rtk"
                aria-pressed={rtkOpen}
                onClick={onToggleRtk}
                title="Open external GNSS / RTK NMEA-0183 decoder in Details pane"
                className={toggleBtn(rtkOpen)}
              >
                <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>RTK / NMEA</span>
              </button>

              <Divider />

              <button
                type="button"
                data-ribbon-cmd="beacons"
                aria-pressed={beaconsOpen}
                onClick={onToggleBeacons}
                title="Inspect primary markstones and ground control points"
                className={toggleBtn(beaconsOpen)}
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Control beacons ({beaconCount})</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="primary-tie"
                aria-pressed={primaryTieVisible}
                onClick={onTogglePrimaryTie}
                title="Show or hide tie lines to official primary control markstones"
                className={toggleBtn(primaryTieVisible)}
              >
                <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Primary tie lines</span>
              </button>
            </>
          )}

          {/* ================= TAB 4: VIEW & OUTPUT (Zero Duplicates) ================= */}
          {activeTab === 'view' && (
            <>
              <button
                type="button"
                data-ribbon-cmd="all-blocks"
                aria-pressed={allBlocksVisible}
                onClick={onToggleAllBlocks}
                title="Show or hide neighboring plots in workspace"
                className={toggleBtn(allBlocksVisible)}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>All blocks</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="pins"
                aria-pressed={pinsVisible}
                onClick={onTogglePins}
                title="Show or hide corner pins and vertex labels"
                className={toggleBtn(pinsVisible)}
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Corner pins</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="nearby-control"
                aria-pressed={nearbyControlVisible}
                onClick={() => onToggleNearbyControl?.()}
                title="Show or hide nearby Uganda national geodetic control points (IGS / MLHUD UGRF)"
                className={toggleBtn(nearbyControlVisible)}
              >
                <Triangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Nearby control{nearbyControlCount > 0 ? ` (${nearbyControlCount})` : ''}
                </span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="legend"
                aria-pressed={legendVisible}
                onClick={onToggleLegend}
                title="Show or hide map legend"
                className={toggleBtn(legendVisible)}
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Legend</span>
              </button>

              <Divider />

              <button
                type="button"
                data-ribbon-cmd="offline-packs"
                onClick={onManageLayers}
                title="Manage GIS layers and offline map tile packs inside Map Explorer"
                className={cmdBtn(false)}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Offline tile packs</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="print"
                disabled={!hasSelectedParcel}
                onClick={onPrintPlan}
                title="Open scaled survey plan print studio"
                className={cmdBtn(false, !hasSelectedParcel)}
              >
                <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Print plan</span>
              </button>

              <button
                type="button"
                data-ribbon-cmd="share"
                disabled={!hasSelectedParcel}
                onClick={onShareParcel}
                title="Copy shareable parcel reference link"
                className={cmdBtn(false, !hasSelectedParcel)}
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Share</span>
              </button>

              <Divider />

              <button
                type="button"
                data-ribbon-cmd="reset-layout"
                onClick={onResetLayout}
                title="Reset panels, widths, and ribbon to defaults"
                className={cmdBtn(false)}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Reset layout</span>
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};
