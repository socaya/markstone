import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  Compass,
  Copy,
  Crosshair,
  Download,
  Expand,
  Grid3X3,
  Layers,
  LayoutGrid,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  PenTool,
  Plus,
  Radio,
  Ruler,
  Scan,
  Shield,
  Undo2,
  X,
} from 'lucide-react';
import {
  computeInwardSetbackRing,
  formatDms,
  parseNmeaSentence,
  wgs84ToUtm,
} from '../engine/advancedSurvey';
import { detectPortfolioOverlaps, wgs84ToArc1960Utm } from '../engine/geodesyTools';
import {
  formatAccuracyLabel,
  sharedGeolocationController,
  type LiveLocationFix,
} from '../engine/locationService';
import { classifySurveyPointProvenance } from '../engine/ugandaSurveyStandards';
import {
  buildRevisionFromParts,
  computeGeodesicLeg,
  computeRingGeodesic,
  formatArea,
  formatBearing,
  formatLength,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import type {
  AreaUnit,
  CornerEdgeRow,
  LengthUnit,
  LocalParcelRecord,
  MapLayerRecord,
  NmeaFixSummary,
  ParcelRevision,
  Position,
  SurveyAnalysis,
  SurveyPointRecord,
} from '../types/parcel';

export type CanvasStyle = 'grid' | 'neutral' | 'dark';
type CrsReadoutMode = 'utm' | 'arc1960' | 'dd' | 'dms';

interface ParcelVectorCanvasProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  selectedAnalysis: SurveyAnalysis | null;
  compareRevision?: ParcelRevision | null;
  selectedEdgeId: string | null;
  focusPartIndex: number | null;
  mapLayers?: MapLayerRecord[];
  surveyPoints?: SurveyPointRecord[];
  areaUnit?: AreaUnit;
  lengthUnit: LengthUnit;
  onSelectParcel: (parcelId: string) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onClearFocusPart: () => void;
  onCreateDrawnParcel?: (ring: Position[]) => void;
  embeddedExplorer?: boolean;
  darkTheme?: boolean;
  showCornerLabels?: boolean;
}

interface ViewBoxState {
  cx: number;
  cy: number;
  scale: number; // px per projected unit
}

const CANVAS_W = 840;
const CANVAS_H = 560;
const SAMPLE_RTK_NMEA =
  '$GNGGA,115230.00,0020.7396,N,03234.9180,E,4,18,0.6,1189.4,M,-16.8,M,1.2,0000*49';

function approxKmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * 111.32;
  const dLon = (lon2 - lon1) * 111.32 * Math.cos(((lat1 + lat2) * 0.5 * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

export const ParcelVectorCanvas: React.FC<ParcelVectorCanvasProps> = ({
  parcels,
  selectedParcelId,
  selectedAnalysis,
  compareRevision = null,
  selectedEdgeId,
  focusPartIndex,
  mapLayers = [],
  surveyPoints = [],
  areaUnit = 'ha',
  lengthUnit,
  onSelectParcel,
  onSelectEdge,
  onClearFocusPart,
  onCreateDrawnParcel,
  embeddedExplorer = false,
  darkTheme = false,
  showCornerLabels,
}) => {
  const [canvasStyle, setCanvasStyle] = useState<CanvasStyle>(darkTheme ? 'dark' : 'grid');
  useEffect(() => {
    if (embeddedExplorer) {
      setCanvasStyle(darkTheme ? 'dark' : 'grid');
    }
  }, [embeddedExplorer, darkTheme]);
  useEffect(() => {
    if (typeof showCornerLabels === 'boolean') {
      setShowVertices(showCornerLabels);
    }
  }, [showCornerLabels]);
  useEffect(() => {
    const onZoom = (e: Event) => {
      const dir = (e as CustomEvent<number>).detail;
      if (typeof dir === 'number') {
        setView((prev) => ({
          ...prev,
          scale: Math.max(0.1, prev.scale * (dir > 0 ? 1.25 : 0.8)),
        }));
      }
    };
    window.addEventListener('markstone:map-zoom', onZoom);
    return () => window.removeEventListener('markstone:map-zoom', onZoom);
  }, []);
  const [showNeighbors, setShowNeighbors] = useState(true);
  const [showVertices, setShowVertices] = useState(true);
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [showBeacons, setShowBeacons] = useState(true);
  const [showLegend, setShowLegend] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [setbackM, setSetbackM] = useState<number>(0);
  const [crsMode, setCrsMode] = useState<CrsReadoutMode>('utm');
  const [copiedCoords, setCopiedCoords] = useState(false);

  // Local layer visibility overrides so Legend checkboxes work interactively
  const [layerOverrides, setLayerOverrides] = useState<Record<string, boolean>>({});
  const effectiveLayers = useMemo(
    () =>
      mapLayers.map((l) => ({
        ...l,
        visible: layerOverrides[l.id] !== undefined ? layerOverrides[l.id] : l.visible,
      })),
    [mapLayers, layerOverrides]
  );

  // Interactive Tools: Select/Pan mode, Ruler, Draw Parcel, My GPS, RTK
  const [interactionMode, setInteractionMode] = useState<'select' | 'pan'>(
    embeddedExplorer ? 'select' : 'pan'
  );
  const [rulerMode, setRulerMode] = useState(false);
  const [rulerPoints, setRulerPoints] = useState<Position[]>([]);
  const [drawMode, setDrawMode] = useState(false);
  const [drawPoints, setDrawPoints] = useState<Position[]>([]);
  const [selectedBeacon, setSelectedBeacon] = useState<SurveyPointRecord | null>(null);

  const [gpsActive, setGpsActive] = useState(false);
  const [liveGps, setLiveGps] = useState<LiveLocationFix | null>(
    () => sharedGeolocationController.latestFix
  );
  const [gpsError, setGpsError] = useState<string | null>(null);
  const watchUnsubRef = useRef<(() => void) | null>(null);
  const watchSubIdRef = useRef(`cad-canvas-${Math.random().toString(36).slice(2, 9)}`);

  const [showRtkDrawer, setShowRtkDrawer] = useState(false);
  const [nmeaInput, setNmeaInput] = useState(SAMPLE_RTK_NMEA);
  const [rtkFix, setRtkFix] = useState<NmeaFixSummary | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Reference latitude for local tangent aspect correction (cos(lat))
  const refLat = useMemo(() => {
    const b = selectedAnalysis?.bounds;
    if (b) return (b.minLat + b.maxLat) / 2;
    return 0.3456;
  }, [selectedAnalysis]);

  const cosLat = useMemo(() => Math.max(0.1, Math.cos((refLat * Math.PI) / 180)), [refLat]);

  // Project WGS84 [lon, lat] to local tangent plane [x, y] (north up -> -y in SVG)
  const project = (pos: Position): [number, number] => [pos[0] * cosLat, -pos[1]];
  const unproject = (x: number, y: number): Position => [x / cosLat, -y];

  const computeBoundsForParts = (
    parts: Position[][][],
    onlyPartIndex?: number | null
  ): { minX: number; maxX: number; minY: number; maxY: number } | null => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    parts.forEach((poly, idx) => {
      if (onlyPartIndex !== undefined && onlyPartIndex !== null && idx + 1 !== onlyPartIndex) {
        return;
      }
      poly.forEach((ring) => {
        ring.forEach((pt) => {
          const [px, py] = project(pt);
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        });
      });
    });
    if (!Number.isFinite(minX)) return null;
    return { minX, maxX, minY, maxY };
  };

  const computeFitView = (
    bounds: { minX: number; maxX: number; minY: number; maxY: number } | null,
    padFactor = 0.72
  ): ViewBoxState => {
    if (!bounds) return { cx: 32.5825 * cosLat, cy: -0.3456, scale: 120000 };
    const spanX = Math.max(bounds.maxX - bounds.minX, 0.00015);
    const spanY = Math.max(bounds.maxY - bounds.minY, 0.00015);
    const scale = Math.min((CANVAS_W * padFactor) / spanX, (CANVAS_H * padFactor) / spanY);
    return {
      cx: (bounds.minX + bounds.maxX) / 2,
      cy: (bounds.minY + bounds.maxY) / 2,
      scale,
    };
  };

  const selectedParcel = useMemo(
    () => parcels.find((p) => p.id === selectedParcelId) ?? parcels[0] ?? null,
    [parcels, selectedParcelId]
  );

  const [view, setView] = useState<ViewBoxState>(() => {
    if (!selectedParcel) return { cx: 32.5825 * cosLat, cy: -0.3456, scale: 120000 };
    const parts = normalizeGeometryToParts(selectedParcel.revision.geometry);
    return computeFitView(computeBoundsForParts(parts));
  });

  // Fit selection whenever selectedParcelId or focusPartIndex changes
  useEffect(() => {
    if (!selectedParcel) return;
    const parts = normalizeGeometryToParts(selectedParcel.revision.geometry);
    const b = computeBoundsForParts(parts, focusPartIndex);
    setView(computeFitView(b));
  }, [selectedParcelId, focusPartIndex]);

  useEffect(() => {
    return () => {
      if (watchUnsubRef.current) {
        watchUnsubRef.current();
        watchUnsubRef.current = null;
      }
    };
  }, []);

  const toScreen = (pos: Position): [number, number] => {
    const [px, py] = project(pos);
    return [
      CANVAS_W / 2 + (px - view.cx) * view.scale,
      CANVAS_H / 2 + (py - view.cy) * view.scale,
    ];
  };

  const screenToGeo = (sx: number, sy: number): Position => {
    const px = view.cx + (sx - CANVAS_W / 2) / view.scale;
    const py = view.cy + (sy - CANVAS_H / 2) / view.scale;
    return unproject(px, py);
  };

  const centerOnGeo = (lon: number, lat: number, minScale = 140000) => {
    const [px, py] = project([lon, lat]);
    setView((prev) => ({
      cx: px,
      cy: py,
      scale: Math.max(prev.scale, minScale),
    }));
  };

  const handleFitSelection = () => {
    onClearFocusPart();
    if (!selectedParcel) return;
    const parts = normalizeGeometryToParts(selectedParcel.revision.geometry);
    setView(computeFitView(computeBoundsForParts(parts)));
  };

  const handleFitAll = () => {
    onClearFocusPart();
    setShowNeighbors(true);
    const allParts: Position[][][] = [];
    parcels.forEach((p) => {
      allParts.push(...normalizeGeometryToParts(p.revision.geometry));
    });
    setView(computeFitView(computeBoundsForParts(allParts), 0.78));
  };

  const vectorCmdRef = useRef<{
    fitPlot: () => void;
    fitAll: () => void;
    panTo: (lat: number, lng: number) => void;
    setSetback: (m: number) => void;
    toggleRuler: (active?: boolean) => void;
    toggleDraw: (active?: boolean) => void;
    toggleNeighbors: (active?: boolean) => void;
    togglePins: (active?: boolean) => void;
    toggleLegend: (active?: boolean) => void;
    toggleRtk: (active?: boolean) => void;
    locateMe: () => void;
  }>({
    fitPlot: () => {},
    fitAll: () => {},
    panTo: () => {},
    setSetback: () => {},
    toggleRuler: () => {},
    toggleDraw: () => {},
    toggleNeighbors: () => {},
    togglePins: () => {},
    toggleLegend: () => {},
    toggleRtk: () => {},
    locateMe: () => {},
  });
  vectorCmdRef.current = {
    fitPlot: () => handleFitSelection(),
    fitAll: () => {
      setShowNeighbors(true);
      handleFitAll();
    },
    panTo: (lat, lng) => centerOnGeo(lng, lat),
    setSetback: (m) => setSetbackM(Number.isFinite(m) && m >= 0 ? m : 0),
    toggleRuler: (active) => {
      setRulerMode((prev) => {
        const next = typeof active === 'boolean' ? active : !prev;
        if (!next) setRulerPoints([]);
        return next;
      });
      setDrawMode(false);
    },
    toggleDraw: (active) => {
      if (!onCreateDrawnParcel) return;
      setDrawMode((prev) => {
        const next = typeof active === 'boolean' ? active : !prev;
        if (!next) setDrawPoints([]);
        return next;
      });
      setRulerMode(false);
    },
    toggleNeighbors: (active) => {
      setShowNeighbors((prev) => (typeof active === 'boolean' ? active : !prev));
    },
    togglePins: (active) => {
      setShowVertices((prev) => (typeof active === 'boolean' ? active : !prev));
    },
    toggleLegend: (active) => {
      setShowLegend((prev) => (typeof active === 'boolean' ? active : !prev));
    },
    toggleRtk: (active) => {
      setShowRtkDrawer((prev) => (typeof active === 'boolean' ? active : !prev));
    },
    locateMe: () => toggleLiveGps(),
  };

  useEffect(() => {
    if (!embeddedExplorer) return;
    const onFit = () => vectorCmdRef.current.fitPlot();
    const onFitAll = () => vectorCmdRef.current.fitAll();
    const onPanTo = (e: Event) => {
      const detail = (e as CustomEvent<{ lat: number; lng: number }>).detail;
      if (detail && Number.isFinite(detail.lat) && Number.isFinite(detail.lng)) {
        vectorCmdRef.current.panTo(detail.lat, detail.lng);
      }
    };
    const onSetback = (e: Event) => {
      const m = (e as CustomEvent<number>).detail;
      if (typeof m === 'number') vectorCmdRef.current.setSetback(m);
    };
    const onRuler = (e: Event) => {
      const detail = (e as CustomEvent<boolean | undefined>).detail;
      vectorCmdRef.current.toggleRuler(typeof detail === 'boolean' ? detail : undefined);
    };
    const onDraw = (e: Event) => {
      const detail = (e as CustomEvent<boolean | undefined>).detail;
      vectorCmdRef.current.toggleDraw(typeof detail === 'boolean' ? detail : undefined);
    };
    const onStartPlot = () => {
      vectorCmdRef.current.toggleDraw(true);
    };
    const onLocateMe = () => {
      vectorCmdRef.current.locateMe();
    };
    const onNeighbors = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      vectorCmdRef.current.toggleNeighbors(typeof d === 'boolean' ? d : undefined);
    };
    const onPins = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      vectorCmdRef.current.togglePins(typeof d === 'boolean' ? d : undefined);
    };
    const onLegend = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      vectorCmdRef.current.toggleLegend(typeof d === 'boolean' ? d : undefined);
    };
    const onRtk = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      vectorCmdRef.current.toggleRtk(typeof d === 'boolean' ? d : undefined);
    };
    const onInteractionMode = (e: Event) => {
      const m = (e as CustomEvent<'select' | 'pan'>).detail;
      if (m === 'select' || m === 'pan') setInteractionMode(m);
    };
    window.addEventListener('markstone:map-fit-plot', onFit);
    window.addEventListener('markstone:map-fit-all', onFitAll);
    window.addEventListener('markstone:map-pan-to', onPanTo);
    window.addEventListener('markstone:map-setback', onSetback);
    window.addEventListener('markstone:map-toggle-ruler', onRuler);
    window.addEventListener('markstone:map-toggle-draw', onDraw);
    window.addEventListener('markstone:map-start-plot', onStartPlot);
    window.addEventListener('markstone:map-locate-me', onLocateMe);
    window.addEventListener('markstone:map-toggle-neighbors', onNeighbors);
    window.addEventListener('markstone:map-toggle-pins', onPins);
    window.addEventListener('markstone:map-toggle-legend', onLegend);
    window.addEventListener('markstone:map-toggle-rtk', onRtk);
    window.addEventListener('markstone:map-interaction-mode', onInteractionMode);
    return () => {
      window.removeEventListener('markstone:map-fit-plot', onFit);
      window.removeEventListener('markstone:map-fit-all', onFitAll);
      window.removeEventListener('markstone:map-pan-to', onPanTo);
      window.removeEventListener('markstone:map-setback', onSetback);
      window.removeEventListener('markstone:map-toggle-ruler', onRuler);
      window.removeEventListener('markstone:map-toggle-draw', onDraw);
      window.removeEventListener('markstone:map-start-plot', onStartPlot);
      window.removeEventListener('markstone:map-locate-me', onLocateMe);
      window.removeEventListener('markstone:map-toggle-neighbors', onNeighbors);
      window.removeEventListener('markstone:map-toggle-pins', onPins);
      window.removeEventListener('markstone:map-toggle-legend', onLegend);
      window.removeEventListener('markstone:map-toggle-rtk', onRtk);
      window.removeEventListener('markstone:map-interaction-mode', onInteractionMode);
    };
  }, [embeddedExplorer]);

  useEffect(() => {
    if (!embeddedExplorer) return;
    if (drawMode) {
      window.dispatchEvent(
        new CustomEvent('markstone:explorer-tool-panel', {
          detail: { active: true, title: 'Plot on Map' },
        })
      );
    } else if (showRtkDrawer) {
      window.dispatchEvent(
        new CustomEvent('markstone:explorer-tool-panel', {
          detail: { active: true, title: 'GNSS / RTK Receiver' },
        })
      );
    } else if (rulerMode) {
      window.dispatchEvent(
        new CustomEvent('markstone:explorer-tool-panel', {
          detail: { active: true, title: 'Geodesic Ruler' },
        })
      );
    }
  }, [embeddedExplorer, drawMode, showRtkDrawer, rulerMode]);

  const renderInExplorerPortal = (node: React.ReactNode) => {
    if (embeddedExplorer && typeof document !== 'undefined') {
      const target = document.getElementById('ms-explorer-tool-portal');
      if (target) return createPortal(node, target);
    }
    return node;
  };

  const handleZoom = (factor: number) => {
    setView((prev) => ({
      ...prev,
      scale: Math.max(50, Math.min(20_000_000, prev.scale * factor)),
    }));
  };

  // Attach a native non-passive wheel listener so scroll-to-zoom works
  // without scrolling the host page or triggering passive listener warnings.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      handleZoom(factor);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const getSvgCoords = (e: React.PointerEvent<SVGSVGElement>): [number, number] | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const sy = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    return [sx, sy];
  };

  const handlePointerDown: React.PointerEventHandler<SVGSVGElement> = (e) => {
    const coords = getSvgCoords(e);
    if (!coords) return;

    if (drawMode) {
      const geo = screenToGeo(coords[0], coords[1]);
      setDrawPoints((prev) => [...prev, [Number(geo[0].toFixed(7)), Number(geo[1].toFixed(7))]]);
      return;
    }

    if (rulerMode) {
      const geo = screenToGeo(coords[0], coords[1]);
      setRulerPoints((prev) => (prev.length >= 2 ? [geo] : [...prev, geo]));
      return;
    }

    // In Select mode, never pan-drag the map so users can accurately select corners & boundaries
    if (interactionMode === 'select') {
      return;
    }

    setIsDragging(true);
    dragStartRef.current = {
      x: coords[0],
      y: coords[1],
      cx: view.cx,
      cy: view.cy,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove: React.PointerEventHandler<SVGSVGElement> = (e) => {
    if (!isDragging || !dragStartRef.current) return;
    const coords = getSvgCoords(e);
    if (!coords) return;
    const dx = coords[0] - dragStartRef.current.x;
    const dy = coords[1] - dragStartRef.current.y;
    setView((prev) => ({
      ...prev,
      cx: dragStartRef.current!.cx - dx / prev.scale,
      cy: dragStartRef.current!.cy - dy / prev.scale,
    }));
  };

  const handlePointerUp: React.PointerEventHandler<SVGSVGElement> = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const startLiveGpsWatch = () => {
    if (watchUnsubRef.current) {
      watchUnsubRef.current();
      watchUnsubRef.current = null;
    }
    setGpsError(null);
    setGpsActive(true);
    watchUnsubRef.current = sharedGeolocationController.subscribeWatch({
      id: watchSubIdRef.current,
      onFix: (fix) => {
        setGpsError(null);
        setLiveGps(fix);
      },
      onError: (failure) => {
        setGpsError(`${failure.title}: ${failure.detail}`);
        if (failure.kind === 'permission_denied' || failure.kind === 'embedded_blocked') {
          setGpsActive(false);
        }
      },
    });
  };

  const toggleLiveGps = () => {
    if (gpsActive || liveGps) {
      if (watchUnsubRef.current) {
        watchUnsubRef.current();
        watchUnsubRef.current = null;
      }
      setGpsActive(false);
      setLiveGps(null);
      setGpsError(null);
      return;
    }
    startLiveGpsWatch();
  };

  const handleParseNmea = () => {
    const parsed = parseNmeaSentence(nmeaInput);
    if (!parsed) {
      setGpsError('Invalid NMEA-0183 GGA sentence or checksum mismatch.');
      return;
    }
    setGpsError(null);
    setRtkFix(parsed);
    centerOnGeo(parsed.lon, parsed.lat);
  };

  const handleCommitDrawnParcel = () => {
    if (drawPoints.length < 3 || !onCreateDrawnParcel) return;
    onCreateDrawnParcel([...drawPoints, drawPoints[0]]);
    setDrawPoints([]);
    setDrawMode(false);
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(selectedParcel?.revision.alias ?? 'markstone-plan')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-plan.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Nearby / linked control beacons & Uganda National Control Network stations
  const nearbyBeacons = useMemo(() => {
    if (!surveyPoints.length) return [];
    const c = selectedAnalysis?.centroid ?? [32.5825, 0.3456];
    return surveyPoints.filter(
      (pt) =>
        pt.id.startsWith('geo-net-') ||
        pt.id.startsWith('ug-net-') ||
        pt.parcelId === selectedParcel?.id ||
        approxKmBetween(c[1], c[0], pt.lat, pt.lon) <= 60
    );
  }, [surveyPoints, selectedParcel?.id, selectedAnalysis?.centroid]);

  // Building setback ring for active parcel
  const setbackResult = useMemo(() => {
    if (!selectedParcel || setbackM <= 0) return { ring: [] as Position[], areaM2: 0 };
    const parts = normalizeGeometryToParts(selectedParcel.revision.geometry);
    const ext = parts[0]?.[0] ?? [];
    return computeInwardSetbackRing(ext, setbackM);
  }, [selectedParcel, setbackM]);

  // Live draft stats + overlap check during Draw Parcel mode
  const draftPreview = useMemo(() => {
    if (drawPoints.length < 3) return null;
    const closed = [...drawPoints, drawPoints[0]];
    const g = computeRingGeodesic(closed);
    const built = buildRevisionFromParts({
      alias: 'Draft Plot',
      parts: [[drawPoints]],
      methods: ['map'],
    });
    const candidate: LocalParcelRecord = {
      id: '__cad_draw__',
      origin: 'local-draft',
      sourceLabel: 'CAD Draw',
      revision: built.revision,
      history: [built.revision],
    };
    const overlapHits = detectPortfolioOverlaps([candidate, ...parcels]).filter(
      (f) => f.parcelAId === '__cad_draw__' || f.parcelBId === '__cad_draw__'
    );
    return {
      areaM2: g.absAreaM2,
      perimeterM: g.perimeterM,
      overlapDetail: overlapHits[0]?.detail ?? null,
    };
  }, [drawPoints, parcels]);

  // Compute dynamic geodesic scale bar
  const scaleBar = useMemo(() => {
    const leftGeo = screenToGeo(CANVAS_W / 2 - 60, CANVAS_H / 2);
    const rightGeo = screenToGeo(CANVAS_W / 2 + 60, CANVAS_H / 2);
    const leg = computeGeodesicLeg(leftGeo, rightGeo);
    const metersPer120Px = Math.max(leg.distanceM, 0.01);
    const niceSteps = [
      1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 50000,
    ];
    let chosenM = niceSteps[0];
    for (const s of niceSteps) {
      if (s <= metersPer120Px * 1.15) chosenM = s;
    }
    const widthPx = Math.max(44, Math.min(148, (chosenM / metersPer120Px) * 120));
    const label =
      chosenM >= 1000 ? `${(chosenM / 1000).toFixed(chosenM % 1000 === 0 ? 0 : 1)} km` : `${chosenM} m`;
    return { widthPx, label };
  }, [view, cosLat]);

  // Compute nice graticule grid lines in WGS84 degrees
  const gridLines = useMemo(() => {
    const topLeft = screenToGeo(0, 0);
    const bottomRight = screenToGeo(CANVAS_W, CANVAS_H);
    const minLon = Math.min(topLeft[0], bottomRight[0]);
    const maxLon = Math.max(topLeft[0], bottomRight[0]);
    const minLat = Math.min(topLeft[1], bottomRight[1]);
    const maxLat = Math.max(topLeft[1], bottomRight[1]);

    const span = Math.max(maxLon - minLon, maxLat - minLat);
    const rawStep = span / 5;
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(rawStep, 1e-7))));
    const norm = rawStep / mag;
    const step = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * mag;
    const decimals = Math.max(0, Math.min(5, -Math.floor(Math.log10(step)) + 1));

    const lons: { val: number; x: number; label: string }[] = [];
    const startLon = Math.ceil(minLon / step) * step;
    for (let lon = startLon; lon <= maxLon; lon += step) {
      const [sx] = toScreen([lon, (minLat + maxLat) / 2]);
      if (sx > 48 && sx < CANVAS_W - 48) {
        lons.push({ val: lon, x: sx, label: `${lon.toFixed(decimals)}°E` });
      }
      if (lons.length > 10) break;
    }

    const lats: { val: number; y: number; label: string }[] = [];
    const startLat = Math.ceil(minLat / step) * step;
    for (let lat = startLat; lat <= maxLat; lat += step) {
      const [, sy] = toScreen([(minLon + maxLon) / 2, lat]);
      if (sy > 28 && sy < CANVAS_H - 48) {
        lats.push({ val: lat, y: sy, label: `${lat.toFixed(decimals)}°N` });
      }
      if (lats.length > 10) break;
    }

    return { lons, lats };
  }, [view, cosLat]);

  const rulerMeasurement = useMemo(() => {
    if (rulerPoints.length !== 2) return null;
    return computeGeodesicLeg(rulerPoints[0], rulerPoints[1]);
  }, [rulerPoints]);

  const buildPolygonPath = (poly: Position[][]): string => {
    return poly
      .map((ring) => {
        if (ring.length === 0) return '';
        const pts = ring.map((pt) => {
          const [sx, sy] = toScreen(pt);
          return `${sx.toFixed(2)},${sy.toFixed(2)}`;
        });
        return `M ${pts.join(' L ')} Z`;
      })
      .join(' ');
  };

  const getRingScreenMetrics = (ring: Position[]) => {
    const open = ring.length > 1 ? ring.slice(0, -1) : ring;
    if (open.length === 0) return { cx: 0, cy: 0, width: 0, height: 0 };
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let sumX = 0;
    let sumY = 0;
    for (const pt of open) {
      const [sx, sy] = toScreen(pt);
      minX = Math.min(minX, sx);
      maxX = Math.max(maxX, sx);
      minY = Math.min(minY, sy);
      maxY = Math.max(maxY, sy);
      sumX += sx;
      sumY += sy;
    }
    return {
      cx: sumX / open.length,
      cy: sumY / open.length,
      width: maxX - minX,
      height: maxY - minY,
    };
  };

  const isMultiRing = useMemo(() => {
    if (!selectedAnalysis) return false;
    return (
      selectedAnalysis.parts.length > 1 ||
      selectedAnalysis.parts.some((p) => p.holes.length > 0)
    );
  }, [selectedAnalysis]);

  const hasExclusionHoles = useMemo(() => {
    if (!selectedAnalysis) return false;
    return selectedAnalysis.parts.some((p) => p.holes.length > 0);
  }, [selectedAnalysis]);

  const selectedEdge: CornerEdgeRow | null = useMemo(() => {
    if (!selectedEdgeId || !selectedAnalysis) return null;
    return selectedAnalysis.edges.find((e) => e.id === selectedEdgeId) ?? null;
  }, [selectedEdgeId, selectedAnalysis]);

  const activeCenterGeo = selectedAnalysis?.centroid ?? [32.5825, 0.3456];
  const centroidUtm = useMemo(
    () => wgs84ToUtm(activeCenterGeo[0], activeCenterGeo[1]),
    [activeCenterGeo]
  );
  const centroidArc = useMemo(
    () => wgs84ToArc1960Utm(activeCenterGeo[0], activeCenterGeo[1]),
    [activeCenterGeo]
  );
  const crsLabel = useMemo(() => {
    if (crsMode === 'utm') {
      return `EPSG:${centroidUtm.epsg} · ${centroidUtm.zone}${centroidUtm.hemisphere} ${centroidUtm.easting.toFixed(1)}E ${centroidUtm.northing.toFixed(1)}N`;
    }
    if (crsMode === 'arc1960') {
      return `Arc1960 ${centroidArc.zone}${centroidArc.hemisphere} · ${centroidArc.easting.toFixed(1)}E ${centroidArc.northing.toFixed(1)}N`;
    }
    if (crsMode === 'dd') {
      return `WGS84 ${activeCenterGeo[1].toFixed(6)}, ${activeCenterGeo[0].toFixed(6)}`;
    }
    return `${formatDms(activeCenterGeo[1], true)}, ${formatDms(activeCenterGeo[0], false)}`;
  }, [crsMode, centroidUtm, centroidArc, activeCenterGeo]);

  const handleCopyCrs = () => {
    navigator.clipboard?.writeText(crsLabel).catch(() => {});
    setCopiedCoords(true);
    window.setTimeout(() => setCopiedCoords(false), 1600);
  };

  const visibleLayerCount = effectiveLayers.filter((l) => l.visible).length;

  const theme = useMemo(() => {
    if (canvasStyle === 'dark') {
      return {
        bg: 'bg-ms-rail-bg',
        gridStroke: 'rgba(148, 163, 184, 0.14)',
        gridText: '#94a3b8',
        unselectedFill: 'rgba(148, 163, 184, 0.12)',
        unselectedStroke: '#64748b',
        unselectedText: '#cbd5e1',
        selectedFill: 'rgba(255, 101, 0, 0.20)',
        selectedStroke: '#FF6500',
        selectedText: '#FFFFFF',
        holeStroke: '#FFCBA2',
        holeHatch: 'rgba(255, 203, 162, 0.35)',
        edgeHighlight: '#FF6500',
        vertexBg: '#191F24',
        vertexStroke: '#FFFFFF',
        vertexText: '#FFFFFF',
        labelBg: 'rgba(25, 31, 36, 0.92)',
        labelText: '#FFFFFF',
        hudBg: 'bg-[#191F24]/95 text-[#FFFFFF]',
        scaleStroke: '#FFFFFF',
      };
    }
    if (canvasStyle === 'neutral') {
      return {
        bg: 'bg-[#ffffff]',
        gridStroke: 'transparent',
        gridText: '#44484E',
        unselectedFill: 'rgba(68, 72, 78, 0.08)',
        unselectedStroke: '#898E94',
        unselectedText: '#44484E',
        selectedFill: 'rgba(255, 101, 0, 0.14)',
        selectedStroke: '#FF6500',
        selectedText: '#191F24',
        holeStroke: '#B44200',
        holeHatch: 'rgba(180, 66, 0, 0.28)',
        edgeHighlight: '#B44200',
        vertexBg: '#ffffff',
        vertexStroke: '#191F24',
        vertexText: '#191F24',
        labelBg: 'rgba(25, 31, 36, 0.92)',
        labelText: '#FFFFFF',
        hudBg: 'bg-[#ffffff]/95 text-[#191F24]',
        scaleStroke: '#191F24',
      };
    }
    return {
      bg: 'bg-[#F4F5F6]',
      gridStroke: 'rgba(68, 72, 78, 0.16)',
      gridText: '#44484E',
      unselectedFill: 'rgba(68, 72, 78, 0.10)',
      unselectedStroke: '#898E94',
      unselectedText: '#44484E',
      selectedFill: 'rgba(255, 101, 0, 0.16)',
      selectedStroke: '#FF6500',
      selectedText: '#191F24',
      holeStroke: '#B44200',
      holeHatch: 'rgba(180, 66, 0, 0.28)',
      edgeHighlight: '#B44200',
      vertexBg: '#ffffff',
      vertexStroke: '#191F24',
      vertexText: '#191F24',
      labelBg: 'rgba(25, 31, 36, 0.92)',
      labelText: '#FFFFFF',
      hudBg: 'bg-[#ffffff]/95 text-[#191F24]',
      scaleStroke: '#191F24',
    };
  }, [canvasStyle]);

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-ms-surface'
          : 'flex flex-col h-full bg-ms-surface overflow-hidden'
      }
    >
      {/* Clear, Grouped Survey Plan Toolbar (hidden when embedded in Brand v2.1 MapExplorerWorkspace) */}
      {!embeddedExplorer && (
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-2 bg-ms-surface-secondary">
        {/* Group 1: Plan Style */}
        <div
          className="flex items-center gap-0.5 p-0.5 bg-ms-surface"
          role="group"
          aria-label="Plan visual style"
        >
          {(
            [
              { id: 'grid', label: 'Grid' },
              { id: 'neutral', label: 'Clean' },
              { id: 'dark', label: 'Dark' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setCanvasStyle(s.id)}
              className={`px-2 py-1 text-[12px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                canvasStyle === s.id
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Group 2: Overlays & Layers */}
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => setShowNeighbors((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium whitespace-nowrap shrink-0 ${
              showNeighbors
                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
            title="Show or hide adjacent plots in the cadastral block"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            {showNeighbors ? 'All Blocks' : 'Focused'}
          </button>

          <button
            type="button"
            onClick={() => setShowVertices((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium whitespace-nowrap shrink-0 ${
              showVertices
                ? 'bg-[var(--msb-navigation)] text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
            title="Toggle corner pin labels"
          >
            <MapPin className="w-3.5 h-3.5" />
            Pins
          </button>

          <button
            type="button"
            onClick={() => setShowEdgeLabels((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium whitespace-nowrap shrink-0 ${
              showEdgeLabels
                ? 'bg-[var(--msb-navigation)] text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
            title="Toggle boundary leg length labels"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            Lengths
          </button>

          {nearbyBeacons.length > 0 && (
            <button
              type="button"
              onClick={() => setShowBeacons((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium whitespace-nowrap shrink-0 ${
                showBeacons
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
              }`}
              title="Show verified survey control monuments and markstones"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Beacons ({nearbyBeacons.length})
            </button>
          )}

          <label
            className="inline-flex items-center gap-1 px-2 h-7 text-[12px] text-ms-ink bg-ms-surface"
            title="Preview building setback envelope inside active plot"
          >
            <Shield className="w-3.5 h-3.5 text-ms-link" />
            <select
              aria-label="Architectural setback envelope"
              value={setbackM}
              onChange={(e) => setSetbackM(Number(e.target.value))}
              className="bg-transparent text-[12px] font-medium focus:outline-none"
            >
              <option value={0}>Setback: Off</option>
              <option value={3}>Setback: 3 m</option>
              <option value={5}>Setback: 5 m</option>
              <option value={10}>Setback: 10 m</option>
            </select>
          </label>

          {/* Group 3: Field Survey Tools */}
          {onCreateDrawnParcel && (
            <button
              type="button"
              onClick={() => {
                setDrawMode((d) => !d);
                if (drawMode) setDrawPoints([]);
                setRulerMode(false);
              }}
              className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium whitespace-nowrap shrink-0 ${
                drawMode
                  ? 'bg-ms-brand text-ms-brand-fg border border-ms-brand-edge'
                  : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
              }`}
              title="Click on the plan to draw a new parcel boundary"
            >
              <PenTool className="w-3.5 h-3.5" />
              {drawMode ? 'Drawing' : 'Draw Parcel'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setRulerMode((m) => !m);
              if (rulerMode) setRulerPoints([]);
              setDrawMode(false);
            }}
            className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium whitespace-nowrap shrink-0 ${
              rulerMode
                ? 'bg-ms-brand text-ms-brand-fg border border-ms-brand-edge'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
            title="Measure geodesic distance and bearing between two clicks"
          >
            <Ruler className="w-3.5 h-3.5" />
            {rulerMode ? 'Ruler On' : 'Ruler'}
          </button>

          <button
            type="button"
            onClick={toggleLiveGps}
            className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium whitespace-nowrap shrink-0 ${
              gpsActive || liveGps
                ? 'bg-ms-info-subtle text-ms-info border border-ms-info'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
            title="Plot your live browser GNSS position"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            {gpsActive || liveGps ? 'GPS On' : 'My GPS'}
          </button>

          <button
            type="button"
            onClick={() => setShowRtkDrawer((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium whitespace-nowrap shrink-0 ${
              showRtkDrawer || rtkFix
                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
            title="Decode external RTK / GNSS NMEA-0183 GGA sentence"
          >
            <Radio className="w-3.5 h-3.5" />
            RTK
          </button>

          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium whitespace-nowrap shrink-0 ${
              showLegend
                ? 'bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
            title="Toggle legend and map overlay layers"
          >
            <Layers className="w-3.5 h-3.5" />
            Legend{visibleLayerCount > 0 ? ` (${visibleLayerCount})` : ''}
          </button>

          {/* Group 4: Camera & Export */}
          <button
            type="button"
            onClick={handleFitSelection}
            className="inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
            title="Center and zoom to the selected plot"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Fit
          </button>

          <button
            type="button"
            onClick={handleFitAll}
            className="inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
            title="Frame all plots in the portfolio"
          >
            <Scan className="w-3.5 h-3.5" />
            Fit All
          </button>

          <div className="inline-flex items-center bg-ms-surface">
            <button
              type="button"
              onClick={() => handleZoom(1.3)}
              aria-label="Zoom in"
              title="Zoom in"
              className="h-7 w-7 inline-flex items-center justify-center text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(1 / 1.3)}
              aria-label="Zoom out"
              title="Zoom out"
              className="h-7 w-7 inline-flex items-center justify-center text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadSvg}
            className="h-7 w-7 inline-flex items-center justify-center bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink"
            title="Download vector CAD plan as SVG"
            aria-label="Download vector CAD plan as SVG"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="h-7 w-7 inline-flex items-center justify-center bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen canvas'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen canvas'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Expand className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
      )}

      {/* Live GPS Status / Error Strip */}
      {(gpsError || liveGps || gpsActive) && (
        <div className="px-3 py-1.5 bg-ms-info-subtle text-ms-ink text-[12px] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <LocateFixed className="w-3.5 h-3.5 text-ms-link shrink-0" />
            {gpsError ? (
              <span className="text-ms-error">{gpsError}</span>
            ) : liveGps ? (
              <span className="tabular-nums">
                <strong>Live Location:</strong>{' '}
                {liveGps.lat.toFixed(6)}°N, {liveGps.lng.toFixed(6)}°E ({formatAccuracyLabel(liveGps)})
              </span>
            ) : (
              <span className="text-ms-secondary">Acquiring device position…</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {gpsError && (
              <button
                type="button"
                onClick={startLiveGpsWatch}
                className="px-2 py-0.5 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium"
              >
                Retry
              </button>
            )}
            {liveGps && (
              <button
                type="button"
                onClick={() => centerOnGeo(liveGps.lng, liveGps.lat)}
                className="px-2 py-0.5 bg-ms-surface text-ms-link text-[11px] font-medium hover:bg-ms-surface-hover"
              >
                Center on Fix
              </button>
            )}
            <button
              type="button"
              onClick={toggleLiveGps}
              className="p-0.5 text-ms-secondary hover:text-ms-ink"
              title="Stop location"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* External RTK / NMEA-0183 Decoder Drawer (docked into Right Details Pane in Map Explorer) */}
      {showRtkDrawer &&
        renderInExplorerPortal(
          <div className="p-3 bg-ms-surface-secondary text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-ms-ink flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-ms-link" />
                GNSS / RTK NMEA-0183 Decoder ($GPGGA / $GNGGA)
              </div>
              <button
                type="button"
                onClick={() => setNmeaInput(SAMPLE_RTK_NMEA)}
                className="text-[11px] text-ms-link hover:underline cursor-pointer"
              >
                Sample Fix
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <input
                type="text"
                value={nmeaInput}
                onChange={(e) => setNmeaInput(e.target.value)}
                placeholder="$GNGGA,..."
                className="w-full h-8 px-2.5 bg-ms-surface text-[12px]"
                style={{ fontFamily: 'var(--font-code)' }}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleParseNmea}
                  className="px-3 h-8 bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Decode &amp; Plot Fix
                </button>
                {rtkFix && (
                  <>
                    <button
                      type="button"
                      onClick={() => centerOnGeo(rtkFix.lon, rtkFix.lat)}
                      className="px-2.5 h-8 bg-ms-surface text-ms-link font-medium hover:bg-ms-surface-hover whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Center
                    </button>
                    <button
                      type="button"
                      onClick={() => setRtkFix(null)}
                      className="px-2.5 h-8 bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>

            {rtkFix && (
              <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] tabular-nums">
                <div className="p-2 bg-ms-surface">
                  <div className="text-ms-muted">Fix Mode</div>
                  <div className="font-bold text-ms-link">{rtkFix.fixQuality}</div>
                </div>
                <div className="p-2 bg-ms-surface">
                  <div className="text-ms-muted">Satellites / HDOP</div>
                  <div className="font-bold text-ms-ink">
                    {rtkFix.satellites} SV · {rtkFix.hdop ?? '—'}
                  </div>
                </div>
                <div className="p-2 bg-ms-surface">
                  <div className="text-ms-muted">Est. Accuracy</div>
                  <div className="font-bold text-ms-ink">±{rtkFix.estimatedAccuracyM} meters</div>
                </div>
                <div className="p-2 bg-ms-surface">
                  <div className="text-ms-muted">Altitude (MSL)</div>
                  <div className="font-bold text-ms-ink">
                    {rtkFix.altitudeM !== null ? `${rtkFix.altitudeM.toFixed(2)} meters` : '—'}
                  </div>
                </div>
                <div className="p-2 bg-ms-surface col-span-2">
                  <div className="text-ms-muted">WGS84 Position</div>
                  <div className="font-bold text-ms-ink truncate">
                    {rtkFix.lat.toFixed(6)}, {rtkFix.lon.toFixed(6)}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

      {/* Docked Remote / CAD Plotting Panel (docked into Right Details Pane in Map Explorer so Map stays 100% visible) */}
      {drawMode &&
        renderInExplorerPortal(
          <div
            data-testid="remote-plot-bar"
            className="p-3 bg-ms-warning-subtle text-ms-ink text-[12px] space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold">
                <PenTool className="w-3.5 h-3.5 text-ms-warning shrink-0" />
                <span>
                  Plot on Map ({drawPoints.length} corner{drawPoints.length === 1 ? '' : 's'})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawPoints([]);
                  setDrawMode(false);
                }}
                className="px-2 h-6 bg-ms-surface text-ms-secondary hover:text-ms-ink text-[11px] cursor-pointer"
              >
                Close
              </button>
            </div>
            {draftPreview ? (
              <div className="tabular-nums text-ms-secondary space-y-0.5">
                <div>
                  Area: <strong className="text-ms-ink">{formatArea(draftPreview.areaM2, areaUnit)}</strong>
                </div>
                <div>
                  Perimeter: <strong className="text-ms-ink">{formatLength(draftPreview.perimeterM, lengthUnit)}</strong>
                </div>
              </div>
            ) : (
              <div className="text-ms-secondary">
                Click at least 3 corners on the map canvas to trace a new parcel of any shape or size.
              </div>
            )}
            {draftPreview?.overlapDetail && (
              <div className="inline-flex items-center gap-1 text-ms-warning font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {draftPreview.overlapDetail}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={drawPoints.length < 3}
                onClick={handleCommitDrawnParcel}
                className="inline-flex items-center gap-1 px-2.5 h-7 bg-ms-brand text-ms-brand-fg font-semibold text-[12px] disabled:opacity-40 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Save parcel
              </button>
              <button
                type="button"
                disabled={drawPoints.length === 0}
                onClick={() => setDrawPoints((prev) => prev.slice(0, -1))}
                className="inline-flex items-center gap-1 px-2 h-7 bg-ms-surface text-ms-ink text-[12px] disabled:opacity-40 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawPoints([]);
                  setDrawMode(false);
                }}
                className="px-2 h-7 bg-ms-surface text-ms-secondary hover:text-ms-ink text-[12px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

      {/* Docked Geodesic Ruler Panel (docked into Right Details Pane in Map Explorer) */}
      {rulerMode &&
        !drawMode &&
        renderInExplorerPortal(
          <div
            data-testid="ruler-bar"
            className="p-3 bg-ms-warning-subtle text-ms-ink text-[12px] space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">Geodesic Ruler (WGS84)</span>
              <button
                type="button"
                onClick={() => {
                  setRulerPoints([]);
                  setRulerMode(false);
                }}
                className="px-2 h-6 bg-ms-surface text-ms-secondary text-[11px] cursor-pointer"
              >
                Close
              </button>
            </div>
            {rulerMeasurement ? (
              <div className="tabular-nums">
                Distance: <strong>{formatLength(rulerMeasurement.distanceM, lengthUnit)}</strong> · Bearing:{' '}
                <strong>{formatBearing(rulerMeasurement.bearingDeg)}</strong>
              </div>
            ) : (
              <div className="text-ms-secondary">
                {rulerPoints.length === 0
                  ? 'Click two points on the plan to measure geodesic distance & bearing.'
                  : 'Click a second point to complete the measurement.'}
              </div>
            )}
            {rulerPoints.length > 0 && (
              <button
                type="button"
                onClick={() => setRulerPoints([])}
                className="px-2.5 h-7 bg-ms-surface text-ms-warning text-[12px] font-medium cursor-pointer"
                title="Clear ruler"
              >
                Clear points
              </button>
            )}
          </div>
        )}

      {/* Interactive SVG Viewport */}
      <div
        className={`relative flex-1 select-none ${theme.bg} ${
          isFullscreen || embeddedExplorer ? 'min-h-0 h-full' : 'min-h-[450px]'
        }`}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
          className={`w-full h-full block ${
            drawMode || rulerMode
              ? 'cursor-crosshair'
              : interactionMode === 'select'
                ? 'cursor-default'
                : isDragging
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          role="img"
          aria-label={
            selectedParcel
              ? `Vector boundary plan for ${selectedParcel.revision.alias}`
              : 'Vector boundary plan'
          }
        >
          <defs>
            <pattern
              id="msExclusionHatch"
              width="8"
              height="8"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="8" stroke={theme.holeHatch} strokeWidth="1.5" />
            </pattern>
          </defs>

          {/* Coordinate Graticule */}
          {canvasStyle !== 'neutral' && (
            <g>
              {gridLines.lons.map((g) => (
                <g key={`lon-${g.val}`}>
                  <line
                    x1={g.x}
                    y1={0}
                    x2={g.x}
                    y2={CANVAS_H}
                    stroke={theme.gridStroke}
                    strokeWidth={1}
                  />
                  <text x={g.x + 4} y={14} fill={theme.gridText} fontSize={10}>
                    {g.label}
                  </text>
                </g>
              ))}
              {gridLines.lats.map((g) => (
                <g key={`lat-${g.val}`}>
                  <line
                    x1={0}
                    y1={g.y}
                    x2={CANVAS_W}
                    y2={g.y}
                    stroke={theme.gridStroke}
                    strokeWidth={1}
                  />
                  <text x={8} y={g.y - 4} fill={theme.gridText} fontSize={10}>
                    {g.label}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Custom GIS GeoJSON Map Layers (e.g., Road Reserve Centerlines) */}
          {effectiveLayers
            .filter((l) => l.visible && l.geojson)
            .map((layer) => {
              const features = Array.isArray(layer.geojson?.features)
                ? layer.geojson.features
                : [];
              return (
                <g key={`lyr-${layer.id}`} opacity={layer.opacity} pointerEvents="none">
                  {features.map((feat, fIdx) => {
                    const geom = feat?.geometry;
                    if (!geom) return null;
                    if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
                      const pts = (geom.coordinates as Position[])
                        .map((pt) => toScreen(pt).map((n) => n.toFixed(1)).join(','))
                        .join(' ');
                      return (
                        <polyline
                          key={`ls-${fIdx}`}
                          points={pts}
                          fill="none"
                          stroke={layer.color || '#a15810'}
                          strokeWidth={2}
                          strokeDasharray="8 4"
                        />
                      );
                    }
                    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
                      return (
                        <path
                          key={`pg-${fIdx}`}
                          d={buildPolygonPath(geom.coordinates as Position[][])}
                          fill={layer.color || '#2354AC'}
                          fillOpacity={0.12}
                          stroke={layer.color || '#2354AC'}
                          strokeWidth={1.5}
                        />
                      );
                    }
                    return null;
                  })}
                </g>
              );
            })}

          {/* Adjacent Non-Overlapping Parcels in Block Context */}
          {showNeighbors &&
            parcels
              .filter((p) => p.id !== selectedParcel?.id)
              .map((p) => {
                const parts = normalizeGeometryToParts(p.revision.geometry);
                return (
                  <g
                    key={p.id}
                    className="cursor-pointer"
                    onClick={(e) => {
                      if (rulerMode || drawMode) return;
                      e.stopPropagation();
                      onSelectParcel(p.id);
                    }}
                  >
                    {parts.map((poly, idx) => {
                      const extMetrics = getRingScreenMetrics(poly[0] ?? []);
                      const canLabel = extMetrics.width >= 76 && extMetrics.height >= 34;
                      return (
                        <g key={idx}>
                          <path
                            d={buildPolygonPath(poly)}
                            fill={theme.unselectedFill}
                            fillRule="evenodd"
                            stroke={theme.unselectedStroke}
                            strokeWidth={1.35}
                          />
                          {poly.slice(1).map((holeRing, hIdx) => (
                            <path
                              key={`nb-hole-${hIdx}`}
                              d={buildPolygonPath([holeRing])}
                              fill="url(#msExclusionHatch)"
                              stroke={theme.holeStroke}
                              strokeWidth={1.1}
                              strokeDasharray="4 3"
                            />
                          ))}
                          {canLabel && (
                            <g pointerEvents="none">
                              <text
                                x={extMetrics.cx}
                                y={extMetrics.cy - 2}
                                textAnchor="middle"
                                fontSize={10.5}
                                fontWeight={700}
                                fill={theme.unselectedText}
                              >
                                {parts.length > 1
                                  ? `${p.revision.alias.slice(0, 16)} (P${idx + 1})`
                                  : p.revision.alias.slice(0, 22)}
                              </text>
                              <text
                                x={extMetrics.cx}
                                y={extMetrics.cy + 11}
                                textAnchor="middle"
                                fontSize={9.5}
                                fill={theme.gridText}
                              >
                                {formatArea(p.revision.metrics.netM2, areaUnit)}
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}
                  </g>
                );
              })}

          {/* Baseline Revision Diff Overlay (LAND04 / W2) */}
          {compareRevision && (
            <g>
              {normalizeGeometryToParts(compareRevision.geometry).map((poly, pIdx) => (
                <path
                  key={`cmp-${pIdx}`}
                  d={buildPolygonPath(poly)}
                  fill="rgba(36, 81, 166, 0.08)"
                  fillRule="evenodd"
                  stroke="#FF6500"
                  strokeWidth={2}
                  strokeDasharray="7 4"
                  strokeLinejoin="round"
                />
              ))}
            </g>
          )}

          {/* Selected Parcel with real transparent evenodd cut-outs & hatched exclusion reserves */}
          {selectedParcel && (
            <g>
              {normalizeGeometryToParts(selectedParcel.revision.geometry).map((poly, pIdx) => {
                const isFocusedPart = focusPartIndex === null || focusPartIndex === pIdx + 1;
                const extMetrics = getRingScreenMetrics(poly[0] ?? []);
                const hasHolesInPart = poly.length > 1;
                const showCenterTitle =
                  extMetrics.width >= 110 && extMetrics.height >= 48 && !hasHolesInPart;
                return (
                  <g key={`part-${pIdx}`} opacity={isFocusedPart ? 1 : 0.35}>
                    {/* Brand v2.1 geospatial casing: white outer halo -> charcoal ink casing -> safety orange boundary */}
                    <path
                      d={buildPolygonPath(poly)}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={6}
                      strokeLinejoin="round"
                    />
                    <path
                      d={buildPolygonPath(poly)}
                      fill={theme.selectedFill}
                      fillRule="evenodd"
                      stroke="#191F24"
                      strokeWidth={4}
                      strokeLinejoin="round"
                    />
                    <path
                      d={buildPolygonPath(poly)}
                      fill="none"
                      stroke={theme.selectedStroke}
                      strokeWidth={2.25}
                      strokeLinejoin="round"
                    />
                    {/* Distinct hatched fill + dashed outline for internal exclusion zones */}
                    {poly.slice(1).map((holeRing, hIdx) => {
                      const d = buildPolygonPath([holeRing]);
                      const hMetrics = getRingScreenMetrics(holeRing);
                      return (
                        <g key={`hole-${hIdx}`}>
                          <path
                            d={d}
                            fill="url(#msExclusionHatch)"
                            stroke={theme.holeStroke}
                            strokeWidth={1.75}
                            strokeDasharray="5 3"
                            strokeLinejoin="round"
                          />
                          {hMetrics.width >= 58 && hMetrics.height >= 24 && (
                            <text
                              x={hMetrics.cx}
                              y={hMetrics.cy + 3}
                              textAnchor="middle"
                              fontSize={9}
                              fontWeight={700}
                              fill={theme.holeStroke}
                            >
                              EXCLUDED
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {showCenterTitle && (
                      <g pointerEvents="none">
                        <text
                          x={extMetrics.cx}
                          y={extMetrics.cy - 3}
                          textAnchor="middle"
                          fontSize={12}
                          fontWeight={700}
                          fill={theme.selectedText}
                        >
                          {selectedParcel.revision.alias}
                        </text>
                        <text
                          x={extMetrics.cx}
                          y={extMetrics.cy + 12}
                          textAnchor="middle"
                          fontSize={10.5}
                          fill={theme.selectedStroke}
                          fontWeight={700}
                        >
                          {formatArea(selectedParcel.revision.metrics.netM2, areaUnit)}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Optional Architectural Building Setback Ring */}
              {setbackResult.ring.length >= 4 && (
                <path
                  d={buildPolygonPath([setbackResult.ring])}
                  fill="none"
                  stroke="#2354AC"
                  strokeWidth={1.75}
                  strokeDasharray="5 3"
                />
              )}

              {/* Edge dimension labels — cleanly offset outside the boundary line */}
              {showEdgeLabels &&
                selectedAnalysis?.edges.map((edge) => {
                  const [x1, y1] = toScreen([edge.longitude, edge.latitude]);
                  const [x2, y2] = toScreen([edge.nextLongitude, edge.nextLatitude]);
                  const dx = x2 - x1;
                  const dy = y2 - y1;
                  const segPx = Math.hypot(dx, dy);
                  if (segPx < 72) return null;

                  const nx = -dy / segPx;
                  const ny = dx / segPx;
                  const offset = edge.ringKind === 'hole' ? -13 : 14;
                  const mx = (x1 + x2) / 2 + nx * offset;
                  const my = (y1 + y2) / 2 + ny * offset;
                  const isHighlighted = edge.id === selectedEdgeId;
                  const text = formatLength(edge.outgoingLengthM, lengthUnit);
                  const boxW = Math.max(54, text.length * 6.5 + 12);

                  return (
                    <g
                      key={`lbl-${edge.id}`}
                      className="cursor-pointer"
                      onClick={(e) => {
                        if (rulerMode || drawMode) return;
                        e.stopPropagation();
                        onSelectEdge(edge.id === selectedEdgeId ? null : edge.id);
                      }}
                    >
                      <rect
                        x={mx - boxW / 2}
                        y={my - 9}
                        width={boxW}
                        height={18}
                        fill={isHighlighted ? theme.edgeHighlight : theme.labelBg}
                        stroke={isHighlighted ? theme.edgeHighlight : theme.gridStroke}
                        strokeWidth={1}
                      />
                      <text
                        x={mx}
                        y={my + 3.5}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={isHighlighted ? 700 : 600}
                        fill={isHighlighted ? '#ffffff' : theme.labelText}
                      >
                        {text}
                      </text>
                    </g>
                  );
                })}

              {/* Highlighted Outgoing Edge */}
              {selectedEdge && (() => {
                const [x1, y1] = toScreen([selectedEdge.longitude, selectedEdge.latitude]);
                const [x2, y2] = toScreen([selectedEdge.nextLongitude, selectedEdge.nextLatitude]);
                return (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={theme.edgeHighlight}
                    strokeWidth={3.5}
                    strokeLinecap="square"
                  />
                );
              })()}

              {/* Clickable Boundary Edge Hit-Lines (Select mode inspects boundary length & bearing directly) */}
              {!rulerMode &&
                !drawMode &&
                selectedAnalysis?.edges.map((edge) => {
                  const [x1, y1] = toScreen([edge.longitude, edge.latitude]);
                  const [x2, y2] = toScreen([edge.nextLongitude, edge.nextLatitude]);
                  return (
                    <line
                      key={`edge-hit-${edge.id}`}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="transparent"
                      strokeWidth={12}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEdge(edge.id === selectedEdgeId ? null : edge.id);
                        window.dispatchEvent(
                          new CustomEvent('markstone:map-selected-feature', {
                            detail: {
                              kind: 'edge',
                              label: `Boundary from Corner ${edge.sequence}`,
                              lat: edge.latitude,
                              lon: edge.longitude,
                              lengthM: edge.outgoingLengthM,
                              bearingDeg: edge.trueBearingDeg,
                              edgeId: edge.id,
                              parcelAlias: selectedParcel?.revision.alias,
                            },
                          })
                        );
                      }}
                    />
                  );
                })}

              {/* Numbered Corner Markers */}
              {showVertices &&
                selectedAnalysis?.edges.map((edge) => {
                  const [vx, vy] = toScreen([edge.longitude, edge.latitude]);
                  const isHighlighted = edge.id === selectedEdgeId;
                  const isHole = edge.ringKind === 'hole';
                  const badgeLabel = isMultiRing
                    ? isHole
                      ? `H${edge.ringIndex}·${edge.sequence}`
                      : `P${edge.partIndex}·${edge.sequence}`
                    : String(edge.sequence);
                  const badgeW = isMultiRing ? 30 : 18;
                  const badgeH = 18;

                  return (
                    <g
                      key={`v-${edge.id}`}
                      className="cursor-pointer"
                      onClick={(e) => {
                        if (rulerMode || drawMode) return;
                        e.stopPropagation();
                        onSelectEdge(edge.id === selectedEdgeId ? null : edge.id);
                        window.dispatchEvent(
                          new CustomEvent('markstone:map-selected-feature', {
                            detail: {
                              kind: 'corner',
                              label: `Corner ${badgeLabel}`,
                              lat: edge.latitude,
                              lon: edge.longitude,
                              lengthM: edge.outgoingLengthM,
                              bearingDeg: edge.trueBearingDeg,
                              edgeId: edge.id,
                              parcelAlias: selectedParcel?.revision.alias,
                            },
                          })
                        );
                      }}
                    >
                      <rect
                        x={vx - badgeW / 2}
                        y={vy - badgeH / 2}
                        width={badgeW}
                        height={badgeH}
                        fill={isHighlighted ? theme.edgeHighlight : theme.vertexBg}
                        stroke={
                          isHighlighted
                            ? '#ffffff'
                            : isHole
                              ? theme.holeStroke
                              : theme.vertexStroke
                        }
                        strokeWidth={isHighlighted ? 2 : 1.5}
                      />
                      <text
                        x={vx}
                        y={vy + 3.5}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={700}
                        fill={isHighlighted ? '#ffffff' : theme.vertexText}
                      >
                        {badgeLabel}
                      </text>
                    </g>
                  );
                })}
            </g>
          )}

          {/* Survey Control Beacons, Primary Markstones & Uganda National UGRF/IGS Stations */}
          {showBeacons &&
            nearbyBeacons.map((pt) => {
              const [bx, by] = toScreen([pt.lon, pt.lat]);
              if (bx < -40 || bx > CANVAS_W + 40 || by < -40 || by > CANVAS_H + 40) return null;
              const isSelected = selectedBeacon?.id === pt.id;
              const isNationalNet = pt.id.startsWith('geo-net-') || pt.id.startsWith('ug-net-');
              const isPublishedNational = isNationalNet && Boolean(pt.isOfficialPrimary && pt.status === 'verified');
              const prov = classifySurveyPointProvenance(pt);
              const isSample = !isNationalNet && prov.kind === 'synthetic_sample';
              const tagText = isNationalNet
                ? isPublishedNational
                  ? `${pt.code} · IGS20`
                  : `${pt.code} · UGRF`
                : isSample
                  ? `${pt.code} · Sample`
                  : pt.code;
              const badgeFill = isSelected
                ? '#FF6500'
                : isNationalNet
                  ? isPublishedNational
                    ? '#2354AC'
                    : '#B44200'
                  : isSample
                    ? '#44484E'
                    : '#2354AC';
              const badgeTextFill = isSelected ? '#191F24' : '#ffffff';
              return (
                <g
                  key={`bcn-${pt.id}`}
                  className="cursor-pointer"
                  onClick={(e) => {
                    if (rulerMode || drawMode) return;
                    e.stopPropagation();
                    setSelectedBeacon(isSelected ? null : pt);
                    window.dispatchEvent(
                      new CustomEvent('markstone:map-selected-control', {
                        detail: {
                          id: pt.id,
                          code: pt.code,
                          lat: pt.lat,
                          lon: pt.lon,
                        },
                      }),
                    );
                  }}
                >
                  {isNationalNet ? (
                    <polygon
                      points={`${bx},${by - 8} ${bx + 8},${by + 6} ${bx - 8},${by + 6}`}
                      fill={badgeFill}
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                  ) : (
                    <polygon
                      points={`${bx},${by - 7} ${bx + 7},${by} ${bx},${by + 7} ${bx - 7},${by}`}
                      fill={badgeFill}
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                  )}
                  <rect
                    x={bx + 9}
                    y={by - 8}
                    width={Math.max(54, tagText.length * 6.2 + 12)}
                    height={16}
                    fill={badgeFill}
                  />
                  <text
                    x={bx + 14}
                    y={by + 3.5}
                    fontSize={9.5}
                    fontWeight={700}
                    fill={badgeTextFill}
                  >
                    {tagText}
                  </text>
                </g>
              );
            })}

          {/* Interactive Draw Parcel Draft Polygon */}
          {drawPoints.length > 0 && (
            <g>
              {drawPoints.length >= 3 && (
                <path
                  d={`M ${drawPoints.map((pt) => toScreen(pt).map((n) => n.toFixed(1)).join(',')).join(' L ')} Z`}
                  fill="rgba(161, 88, 16, 0.18)"
                  stroke="#a15810"
                  strokeWidth={2.25}
                />
              )}
              {drawPoints.length === 2 && (
                <polyline
                  points={drawPoints.map((pt) => toScreen(pt).join(',')).join(' ')}
                  fill="none"
                  stroke="#a15810"
                  strokeWidth={2.25}
                />
              )}
              {drawPoints.map((pt, idx) => {
                const [dx, dy] = toScreen(pt);
                return (
                  <g key={`dp-${idx}`}>
                    <rect x={dx - 8} y={dy - 8} width={16} height={16} fill="#a15810" stroke="#ffffff" strokeWidth={1.5} />
                    <text x={dx} y={dy + 3.5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="#ffffff">
                      {idx + 1}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {/* Live GPS Fix Marker */}
          {liveGps && (() => {
            const [gx, gy] = toScreen([liveGps.lng, liveGps.lat]);
            return (
              <g pointerEvents="none">
                <circle cx={gx} cy={gy} r={14} fill="rgba(37, 99, 235, 0.18)" stroke="#2354AC" strokeWidth={1.25} />
                <circle cx={gx} cy={gy} r={4.5} fill="#2354AC" stroke="#ffffff" strokeWidth={1.75} />
                <rect x={gx + 9} y={gy - 8} width={68} height={16} fill="#2354AC" />
                <text x={gx + 14} y={gy + 3.5} fontSize={9} fontWeight={700} fill="#ffffff">
                  GPS ±{liveGps.accuracyM.toFixed(1)}m
                </text>
              </g>
            );
          })()}

          {/* Decoded RTK Fix Marker */}
          {rtkFix && (() => {
            const [rx, ry] = toScreen([rtkFix.lon, rtkFix.lat]);
            return (
              <g pointerEvents="none">
                <circle cx={rx} cy={ry} r={11} fill="rgba(27, 114, 66, 0.22)" stroke="#35662C" strokeWidth={1.5} />
                <circle cx={rx} cy={ry} r={4} fill="#35662C" stroke="#ffffff" strokeWidth={1.5} />
                <rect x={rx + 9} y={ry - 8} width={76} height={16} fill="#35662C" />
                <text x={rx + 14} y={ry + 3.5} fontSize={9} fontWeight={700} fill="#ffffff">
                  {rtkFix.fixQuality}
                </text>
              </g>
            );
          })()}

          {/* Session-local temporary ruler overlay */}
          {rulerPoints.length > 0 && (
            <g>
              {rulerPoints.length === 2 && (() => {
                const [x1, y1] = toScreen(rulerPoints[0]);
                const [x2, y2] = toScreen(rulerPoints[1]);
                return (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#a15810"
                    strokeWidth={2.25}
                    strokeDasharray="6 4"
                  />
                );
              })()}
              {rulerPoints.map((pt, idx) => {
                const [sx, sy] = toScreen(pt);
                return (
                  <circle
                    key={`rp-${idx}`}
                    cx={sx}
                    cy={sy}
                    r={4.5}
                    fill="#a15810"
                    stroke="#ffffff"
                    strokeWidth={1.75}
                  />
                );
              })}
            </g>
          )}
        </svg>

        {/* Draw & Ruler bars are now cleanly docked above the SVG viewport to avoid overlaying parcels */}

        {/* Selected Beacon Quick Inspector Popover */}
        {selectedBeacon && !drawMode && !rulerMode && (
          <div className="absolute top-2.5 left-2.5 max-w-xs bg-ms-surface/95 px-3 py-2 text-[12px] space-y-1 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-ms-link">◆ {selectedBeacon.code}</span>
              <button
                type="button"
                onClick={() => setSelectedBeacon(null)}
                className="p-0.5 text-ms-muted hover:text-ms-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="font-medium text-ms-ink">{selectedBeacon.name}</div>
            <div className="text-ms-secondary tabular-nums">
              {selectedBeacon.lat.toFixed(6)}°N, {selectedBeacon.lon.toFixed(6)}°E · Elev{' '}
              {selectedBeacon.elevationM ?? '—'} m
            </div>
            <div className="text-[11px] text-ms-muted">
              {selectedBeacon.monumentType.replace(/_/g, ' ')} · ±{selectedBeacon.accuracyM} m ({selectedBeacon.status})
            </div>
          </div>
        )}

        {/* Interactive Map Legend & Layer Control Popover */}
        {showLegend && (
          <div className="absolute bottom-12 right-2.5 w-60 bg-ms-surface/95 p-2.5 text-[12px] space-y-1.5 text-ms-ink shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-1">
              <span className="font-bold">Map Legend &amp; Layers</span>
              <button
                type="button"
                onClick={() => setShowLegend(false)}
                className="p-0.5 text-ms-muted hover:text-ms-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 bg-ms-brand inline-block shrink-0" />
              <span>Selected Plot Boundary</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 bg-[#8391a3] inline-block shrink-0" />
              <span>Adjacent Portfolio Plots</span>
            </div>
            {hasExclusionHoles && (
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 inline-block shrink-0"
                  style={{
                    background:
                      'repeating-linear-gradient(45deg, rgba(161,88,16,0.45), rgba(161,88,16,0.45) 2px, transparent 2px, transparent 4px)',
                  }}
                />
                <span>Excluded Reserve Cutout</span>
              </div>
            )}
            {nearbyBeacons.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 bg-ms-brand inline-block shrink-0 rotate-45 scale-75" />
                <span>Survey Beacons ({nearbyBeacons.length})</span>
              </div>
            )}
            {setbackM > 0 && (
              <div className="flex items-center gap-2">
                <span className="w-3 h-0.5 bg-ms-info inline-block shrink-0" />
                <span>Setback ({setbackM} m)</span>
              </div>
            )}
            {effectiveLayers.length > 0 && (
              <div className="pt-1.5 space-y-1">
                <div className="text-[11px] font-bold text-ms-secondary">GIS Overlay Layers</div>
                {effectiveLayers.map((l) => (
                  <label key={l.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={l.visible}
                      onChange={(e) =>
                        setLayerOverrides((prev) => ({ ...prev, [l.id]: e.target.checked }))
                      }
                      className="accent-ms-brand"
                    />
                    <span
                      className="w-2.5 h-2.5 inline-block shrink-0"
                      style={{ backgroundColor: l.color }}
                    />
                    <span className="truncate">{l.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Top-right North Arrow & WGS84 Basis (hidden in embedded explorer where map controls occupy upper right) */}
        {!embeddedExplorer && (
          <div
            className={`absolute top-2.5 right-2.5 px-2.5 py-1 text-[11px] font-medium flex items-center gap-1.5 ${theme.hudBg}`}
          >
            <Compass className="w-3.5 h-3.5 text-ms-link" />
            <span>True North · WGS84</span>
          </div>
        )}

        {/* Bottom-left Dynamic Scale Bar */}
        {embeddedExplorer ? (
          <div className="absolute bottom-4 left-4 px-3 py-1.5 bg-[#191F24]/92 text-white font-mono text-[12px] flex items-center gap-3 shadow-md">
            <span className="tabular-nums leading-none shrink-0">{scaleBar.label}</span>
            <svg width={scaleBar.widthPx} height={8} aria-hidden="true">
              <line x1={0.5} y1={1} x2={0.5} y2={7} stroke="#FFFFFF" strokeWidth={1.5} />
              <line
                x1={scaleBar.widthPx - 0.5}
                y1={1}
                x2={scaleBar.widthPx - 0.5}
                y2={7}
                stroke="#FFFFFF"
                strokeWidth={1.5}
              />
              <line x1={0} y1={6.5} x2={scaleBar.widthPx} y2={6.5} stroke="#FFFFFF" strokeWidth={1.5} />
            </svg>
          </div>
        ) : (
        <div
          className={`absolute bottom-2.5 left-2.5 px-3 py-1.5 text-[11px] flex flex-wrap items-center gap-3 ${theme.hudBg}`}
        >
          <div className="flex flex-col gap-0.5">
            <span className="tabular-nums font-bold leading-none">{scaleBar.label}</span>
            <svg width={scaleBar.widthPx} height={7} aria-hidden="true">
              <line x1={0.5} y1={0} x2={0.5} y2={6} stroke={theme.scaleStroke} strokeWidth={1.25} />
              <line
                x1={scaleBar.widthPx - 0.5}
                y1={0}
                x2={scaleBar.widthPx - 0.5}
                y2={6}
                stroke={theme.scaleStroke}
                strokeWidth={1.25}
              />
              <line x1={0} y1={5.5} x2={scaleBar.widthPx} y2={5.5} stroke={theme.scaleStroke} strokeWidth={1.5} />
              <rect x={0.5} y={3} width={scaleBar.widthPx / 2} height={2.5} fill={theme.scaleStroke} />
            </svg>
          </div>

          <button
            type="button"
            onClick={() =>
              setCrsMode((m) =>
                m === 'utm' ? 'arc1960' : m === 'arc1960' ? 'dd' : m === 'dd' ? 'dms' : 'utm'
              )
            }
            className="tabular-nums hover:text-ms-link transition-colors"
            title="Click to cycle coordinate format (UTM / Arc 1960 / DD / DMS)"
          >
            {crsLabel}
          </button>

          <button
            type="button"
            onClick={handleCopyCrs}
            className="inline-flex items-center gap-1 text-[11px] text-ms-secondary hover:text-ms-link"
            title="Copy active coordinate"
          >
            {copiedCoords ? <Check className="w-3 h-3 text-ms-success" /> : <Copy className="w-3 h-3" />}
            {copiedCoords ? 'Copied' : 'Copy'}
          </button>

          {setbackM > 0 && setbackResult.areaM2 > 0 && (
            <span className="text-ms-info font-medium tabular-nums">
              Buildable ({setbackM}m): {formatArea(setbackResult.areaM2, areaUnit)}
            </span>
          )}
        </div>
        )}
      </div>
    </div>
  );
};
