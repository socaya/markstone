import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Crosshair,
  FolderOpen,
  Layers,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  MousePointer2,
  PanelRight,
  PenTool,
  Plus,
  Printer,
  Route,
  Ruler,
  Scan,
  Square,
  Upload,
} from 'lucide-react';

export type RibbonMode = 'select' | 'draw' | 'edit' | 'measure';
export type ExplorerBasemap = 'satellite' | 'hybrid' | 'terrain' | 'roadmap' | 'vector';

export interface RibbonCommand {
  id:
    | 'select'
    | 'draw'
    | 'edit-boundary'
    | 'measure'
    | 'points'
    | 'roads'
    | 'layers'
    | 'fit-plot'
    | 'my-location'
    | 'more'
    | 'basemap'
    | 'fullscreen';
  label: string;
  group: 1 | 2 | 3 | 4;
  priority: number;
  enabled: boolean;
  disabledReason?: string;
  active: boolean;
}

export interface MapExplorerRibbonProps {
  activeMode: RibbonMode;
  canEdit: boolean;
  hasSelectedParcel: boolean;
  hasBounds: boolean;
  layersOpen: boolean;
  inspectorOpen: boolean;
  roadsVisible: boolean;
  focusMode: boolean;
  basemap: ExplorerBasemap;
  mapsQuotaExceeded: boolean;
  locationBusy?: boolean;
  onSelectMode: () => void;
  onStartDraw: () => void;
  onEditBoundary: () => void;
  onToggleMeasure: () => void;
  onOpenPoints: () => void;
  onToggleRoads: () => void;
  onToggleLayers: () => void;
  onFitPlot: () => void;
  onMyLocation: () => void;
  onChangeBasemap: (next: ExplorerBasemap) => void;
  onToggleFocusMode: () => void;
  // Overflow "More" command handlers preserving all existing features
  onToggleInspector: () => void;
  onManageLayers: () => void;
  onNewSurvey: () => void;
  onImportFile: () => void;
  onPrintPlan: () => void;
}

const BASEMAP_LABELS: Record<ExplorerBasemap, string> = {
  satellite: 'Satellite',
  hybrid: 'Hybrid',
  terrain: 'Terrain',
  roadmap: 'Streets',
  vector: 'CAD Vector',
};

/**
 * Markstone Brand v2.1 Compact GIS Ribbon (V03 · Page 3 of Markstone-Theme-Review.pdf).
 * 57px tall single row with 12 grouped controls in canonical order, accessible keyboard & popover support,
 * and responsive overflow into "More" on narrow viewports.
 */
export const MapExplorerRibbon: React.FC<MapExplorerRibbonProps> = ({
  activeMode,
  canEdit,
  hasSelectedParcel,
  hasBounds,
  layersOpen,
  inspectorOpen,
  roadsVisible,
  focusMode,
  basemap,
  mapsQuotaExceeded,
  locationBusy = false,
  onSelectMode,
  onStartDraw,
  onEditBoundary,
  onToggleMeasure,
  onOpenPoints,
  onToggleRoads,
  onToggleLayers,
  onFitPlot,
  onMyLocation,
  onChangeBasemap,
  onToggleFocusMode,
  onToggleInspector,
  onManageLayers,
  onNewSurvey,
  onImportFile,
  onPrintPlan,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const [basemapOpen, setBasemapOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const basemapRef = useRef<HTMLDivElement | null>(null);
  const basemapBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (moreOpen && moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
      if (basemapOpen && basemapRef.current && !basemapRef.current.contains(e.target as Node)) {
        setBasemapOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (moreOpen) {
          e.stopPropagation();
          setMoreOpen(false);
          moreBtnRef.current?.focus();
        } else if (basemapOpen) {
          e.stopPropagation();
          setBasemapOpen(false);
          basemapBtnRef.current?.focus();
        }
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen, basemapOpen]);

  const effectiveBasemap: ExplorerBasemap = mapsQuotaExceeded ? 'vector' : basemap;

  const toolButtonClass = (active: boolean, disabled = false) =>
    `inline-flex items-center gap-2 h-10 px-3 rounded-[6px] text-[14px] leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      disabled
        ? 'opacity-45 cursor-not-allowed text-[var(--msb-on-disabled)]'
        : active
          ? 'bg-[var(--msb-action)] text-[var(--msb-on-action)] border-[1.5px] border-[var(--msb-action-edge)] font-bold shadow-xs'
          : 'bg-transparent text-[var(--msb-text)] border border-transparent font-medium hover:bg-[var(--msb-subtle)]'
    }`;

  const sep = (
    <span
      className="h-6 w-px bg-[var(--msb-divider)] shrink-0 mx-1 hidden sm:inline-block"
      aria-hidden="true"
    />
  );

  const editDisabledReason = !canEdit
    ? 'Your role is read-only in this workspace'
    : !hasSelectedParcel
      ? 'Select a parcel to edit its boundary'
      : undefined;

  return (
    <div
      role="toolbar"
      aria-label="GIS Map Tools"
      data-testid="gis-ribbon"
      className="no-print h-[57px] bg-[var(--msb-surface)] border-b border-[var(--msb-divider)] px-3 flex items-center gap-1 select-none relative z-20"
    >
      {/* Group 1: Selection, Drawing, Editing */}
      <button
        type="button"
        data-ribbon-cmd="select"
        aria-pressed={activeMode === 'select'}
        onClick={onSelectMode}
        className={toolButtonClass(activeMode === 'select')}
      >
        <MousePointer2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        <span>Select</span>
      </button>

      <button
        type="button"
        data-ribbon-cmd="draw"
        aria-pressed={activeMode === 'draw'}
        disabled={!canEdit}
        title={!canEdit ? 'Your role is read-only in this workspace' : 'Draw or plot a new parcel'}
        onClick={onStartDraw}
        className={toolButtonClass(activeMode === 'draw', !canEdit)}
      >
        <PenTool className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Draw</span>
      </button>

      <button
        type="button"
        data-ribbon-cmd="edit-boundary"
        aria-pressed={activeMode === 'edit'}
        disabled={Boolean(editDisabledReason)}
        title={editDisabledReason ?? 'Edit selected parcel boundary'}
        onClick={onEditBoundary}
        className={toolButtonClass(activeMode === 'edit', Boolean(editDisabledReason))}
      >
        <Square className="w-[18px] h-[18px] shrink-0 rotate-12" aria-hidden="true" />
        <span className="hidden md:inline">Edit boundary</span>
      </button>

      {sep}

      {/* Group 2: Measure, Points, Roads */}
      <button
        type="button"
        data-ribbon-cmd="measure"
        aria-pressed={activeMode === 'measure'}
        onClick={onToggleMeasure}
        className={`${toolButtonClass(activeMode === 'measure')} hidden md:inline-flex`}
      >
        <Ruler className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        <span>Measure</span>
      </button>

      <button
        type="button"
        data-ribbon-cmd="points"
        onClick={onOpenPoints}
        className={`${toolButtonClass(false)} hidden lg:inline-flex`}
      >
        <MapPin className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        <span>Points</span>
      </button>

      <button
        type="button"
        data-ribbon-cmd="roads"
        aria-pressed={roadsVisible}
        onClick={onToggleRoads}
        className={`${toolButtonClass(roadsVisible)} hidden xl:inline-flex`}
      >
        <Route className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        <span>Roads</span>
      </button>

      <span
        className="h-6 w-px bg-[var(--msb-divider)] shrink-0 mx-1 hidden lg:inline-block"
        aria-hidden="true"
      />

      {/* Group 3: Layers, Fit plot, My location */}
      <button
        type="button"
        data-ribbon-cmd="layers"
        aria-expanded={layersOpen}
        onClick={onToggleLayers}
        className={toolButtonClass(false)}
      >
        <Layers className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Layers</span>
      </button>

      <button
        type="button"
        data-ribbon-cmd="fit-plot"
        disabled={!hasBounds}
        title={!hasBounds ? 'No parcel geometry bounds available' : 'Fit selected parcel to map view'}
        onClick={onFitPlot}
        className={`${toolButtonClass(false, !hasBounds)} hidden lg:inline-flex`}
      >
        <Scan className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        <span>Fit plot</span>
      </button>

      <button
        type="button"
        data-ribbon-cmd="my-location"
        disabled={locationBusy}
        title="Center on your current device location"
        onClick={onMyLocation}
        className={`${toolButtonClass(false, locationBusy)} hidden xl:inline-flex`}
      >
        <Crosshair className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        <span>{locationBusy ? 'Locating…' : 'My location'}</span>
      </button>

      {sep}

      {/* Group 4: More overflow menu */}
      <div ref={moreRef} className="relative">
        <button
          ref={moreBtnRef}
          type="button"
          data-ribbon-cmd="more"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          onClick={() => {
            setBasemapOpen(false);
            setMoreOpen((v) => !v);
          }}
          className={toolButtonClass(false)}
        >
          <MoreHorizontal className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">More</span>
        </button>

        {moreOpen && (
          <div
            role="menu"
            aria-label="More map tools"
            className="absolute left-0 top-full mt-1.5 w-60 rounded-[8px] bg-[var(--msb-surface)] border border-[var(--msb-divider)] shadow-xl py-1.5 z-50 text-[13px]"
          >
            {/* Narrow-viewport fallback commands */}
            <div className="xl:hidden border-b border-[var(--msb-divider)] pb-1 mb-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onToggleMeasure();
                }}
                className="md:hidden w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
              >
                <Ruler className="w-4 h-4 shrink-0" />
                <span>Measure distance &amp; bearing</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenPoints();
                }}
                className="lg:hidden w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
              >
                <MapPin className="w-4 h-4 shrink-0" />
                <span>Survey points &amp; ties</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onToggleRoads();
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
              >
                <Route className="w-4 h-4 shrink-0" />
                <span>{roadsVisible ? 'Hide road reserves' : 'Show road reserves'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!hasBounds}
                onClick={() => {
                  setMoreOpen(false);
                  onFitPlot();
                }}
                className="lg:hidden w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] disabled:opacity-45 cursor-pointer"
              >
                <Scan className="w-4 h-4 shrink-0" />
                <span>Fit plot bounds</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onMyLocation();
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
              >
                <Crosshair className="w-4 h-4 shrink-0" />
                <span>My location (one-shot fix)</span>
              </button>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                onToggleInspector();
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
            >
              <PanelRight className="w-4 h-4 shrink-0" />
              <span>{inspectorOpen ? 'Hide parcel details panel' : 'Show parcel details panel'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                onManageLayers();
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>Layers &amp; offline packs</span>
            </button>
            {canEdit && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onNewSurvey();
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>New field survey</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                onImportFile();
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Import GeoJSON / KML / SHP</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!hasSelectedParcel}
              onClick={() => {
                setMoreOpen(false);
                onPrintPlan();
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] disabled:opacity-45 cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Print deed plan / report</span>
            </button>
          </div>
        )}
      </div>

      {/* Right-aligned Basemap dropdown & Fullscreen focus toggle */}
      <div className="ml-auto flex items-center gap-1 shrink-0">
        <span className="h-6 w-px bg-[var(--msb-divider)] shrink-0 mx-1 hidden sm:inline-block" aria-hidden="true" />

        <div ref={basemapRef} className="relative">
          <button
            ref={basemapBtnRef}
            type="button"
            data-ribbon-cmd="basemap"
            aria-haspopup="menu"
            aria-expanded={basemapOpen}
            onClick={() => {
              setMoreOpen(false);
              setBasemapOpen((v) => !v);
            }}
            className="inline-flex items-center gap-2 h-10 px-3 rounded-[6px] text-[14px] font-bold text-[var(--msb-text)] hover:bg-[var(--msb-subtle)] whitespace-nowrap cursor-pointer"
          >
            <MapIcon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            <span>{BASEMAP_LABELS[effectiveBasemap]}</span>
            <ChevronDown className="w-4 h-4 shrink-0 text-[var(--msb-secondary)]" aria-hidden="true" />
          </button>

          {basemapOpen && (
            <div
              role="menu"
              aria-label="Basemap layers"
              className="absolute right-0 top-full mt-1.5 w-56 rounded-[8px] bg-[var(--msb-surface)] border border-[var(--msb-divider)] shadow-xl py-1.5 z-50 text-[13px]"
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
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer disabled:opacity-45 ${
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
              {mapsQuotaExceeded && (
                <div className="px-3 pt-1.5 mt-1 border-t border-[var(--msb-divider)] text-[11px] text-[var(--msb-secondary)]">
                  Online imagery unavailable. Using offline CAD Vector fallback.
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          data-ribbon-cmd="fullscreen"
          aria-pressed={focusMode}
          aria-label={focusMode ? 'Exit map focus mode' : 'Enter map focus mode'}
          title={focusMode ? 'Exit map focus mode (Esc)' : 'Expand map focus mode'}
          onClick={onToggleFocusMode}
          className={toolButtonClass(focusMode)}
        >
          {focusMode ? (
            <Minimize2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          ) : (
            <Maximize2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
};
