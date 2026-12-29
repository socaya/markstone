import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  Grid3X3,
  Maximize2,
  Minus,
  Plus,
  Ruler,
  Trash2,
} from 'lucide-react';
import {
  computeGeodesicLeg,
  formatBearing,
  formatLength,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import type {
  CornerEdgeRow,
  LengthUnit,
  LocalParcelRecord,
  ParcelRevision,
  Position,
  SurveyAnalysis,
} from '../types/parcel';

export type CanvasStyle = 'grid' | 'neutral' | 'dark';

interface ParcelVectorCanvasProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  selectedAnalysis: SurveyAnalysis | null;
  compareRevision?: ParcelRevision | null;
  selectedEdgeId: string | null;
  focusPartIndex: number | null;
  lengthUnit: LengthUnit;
  onSelectParcel: (parcelId: string) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onClearFocusPart: () => void;
}

interface ViewBoxState {
  cx: number;
  cy: number;
  scale: number; // px per projected unit
}

const CANVAS_W = 800;
const CANVAS_H = 560;

export const ParcelVectorCanvas: React.FC<ParcelVectorCanvasProps> = ({
  parcels,
  selectedParcelId,
  selectedAnalysis,
  compareRevision = null,
  selectedEdgeId,
  focusPartIndex,
  lengthUnit,
  onSelectParcel,
  onSelectEdge,
  onClearFocusPart,
}) => {
  const [canvasStyle, setCanvasStyle] = useState<CanvasStyle>('grid');
  const [showVertices, setShowVertices] = useState(true);
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [rulerMode, setRulerMode] = useState(false);
  const [rulerPoints, setRulerPoints] = useState<Position[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Reference latitude for local tangent aspect correction (cos(lat))
  const refLat = useMemo(() => {
    const b = selectedAnalysis?.bounds;
    if (b) return (b.minLat + b.maxLat) / 2;
    return 0;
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
    bounds: { minX: number; maxX: number; minY: number; maxY: number } | null
  ): ViewBoxState => {
    if (!bounds) return { cx: 32, cy: 0, scale: 120000 };
    const spanX = Math.max(bounds.maxX - bounds.minX, 0.00015);
    const spanY = Math.max(bounds.maxY - bounds.minY, 0.00015);
    const padFactor = 0.72;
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
    if (!selectedParcel) return { cx: 32, cy: 0, scale: 120000 };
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

  const handleFitSelection = () => {
    onClearFocusPart();
    if (!selectedParcel) return;
    const parts = normalizeGeometryToParts(selectedParcel.revision.geometry);
    setView(computeFitView(computeBoundsForParts(parts)));
  };

  const handleFitAll = () => {
    onClearFocusPart();
    const allParts: Position[][][] = [];
    parcels.forEach((p) => {
      allParts.push(...normalizeGeometryToParts(p.revision.geometry));
    });
    setView(computeFitView(computeBoundsForParts(allParts)));
  };

  const handleZoom = (factor: number) => {
    setView((prev) => ({
      ...prev,
      scale: Math.max(50, Math.min(20_000_000, prev.scale * factor)),
    }));
  };

  const handleWheel: React.WheelEventHandler<SVGSVGElement> = (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    handleZoom(factor);
  };

  const getSvgCoords = (e: React.PointerEvent<SVGSVGElement>): [number, number] | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const sy = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    return [sx, sy];
  };

  const handlePointerDown: React.PointerEventHandler<SVGSVGElement> = (e) => {
    if (rulerMode) {
      const coords = getSvgCoords(e);
      if (!coords) return;
      const geo = screenToGeo(coords[0], coords[1]);
      setRulerPoints((prev) => (prev.length >= 2 ? [geo] : [...prev, geo]));
      return;
    }
    const coords = getSvgCoords(e);
    if (!coords) return;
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
    const widthPx = Math.max(36, Math.min(150, (chosenM / metersPer120Px) * 120));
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
    const decimals = Math.max(0, Math.min(6, -Math.floor(Math.log10(step)) + 1));

    const lons: { val: number; x: number; label: string }[] = [];
    const startLon = Math.ceil(minLon / step) * step;
    for (let lon = startLon; lon <= maxLon; lon += step) {
      const [sx] = toScreen([lon, (minLat + maxLat) / 2]);
      if (sx > 24 && sx < CANVAS_W - 24) {
        lons.push({ val: lon, x: sx, label: `${lon.toFixed(decimals)}°E` });
      }
      if (lons.length > 12) break;
    }

    const lats: { val: number; y: number; label: string }[] = [];
    const startLat = Math.ceil(minLat / step) * step;
    for (let lat = startLat; lat <= maxLat; lat += step) {
      const [, sy] = toScreen([(minLon + maxLon) / 2, lat]);
      if (sy > 24 && sy < CANVAS_H - 24) {
        lats.push({ val: lat, y: sy, label: `${lat.toFixed(decimals)}°N` });
      }
      if (lats.length > 12) break;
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

  const selectedEdge: CornerEdgeRow | null = useMemo(() => {
    if (!selectedEdgeId || !selectedAnalysis) return null;
    return selectedAnalysis.edges.find((e) => e.id === selectedEdgeId) ?? null;
  }, [selectedEdgeId, selectedAnalysis]);

  const theme = useMemo(() => {
    if (canvasStyle === 'dark') {
      return {
        bg: 'bg-slate-900',
        gridStroke: '#1e293b',
        gridText: '#94a3b8',
        unselectedFill: 'rgba(148, 163, 184, 0.14)',
        unselectedStroke: '#64748b',
        selectedFill: 'rgba(52, 211, 153, 0.22)',
        selectedStroke: '#34d399',
        holeStroke: '#fbbf24',
        edgeHighlight: '#f59e0b',
        vertexBg: '#0f172a',
        vertexStroke: '#34d399',
        vertexText: '#f8fafc',
        labelBg: 'rgba(15, 23, 42, 0.88)',
        labelText: '#e2e8f0',
        hudBg: 'bg-slate-900/90 border-slate-700 text-slate-200',
      };
    }
    if (canvasStyle === 'neutral') {
      return {
        bg: 'bg-white',
        gridStroke: 'transparent',
        gridText: '#64748b',
        unselectedFill: 'rgba(100, 116, 139, 0.10)',
        unselectedStroke: '#94a3b8',
        selectedFill: 'rgba(29, 78, 216, 0.14)',
        selectedStroke: '#1d4ed8',
        holeStroke: '#b45309',
        edgeHighlight: '#b45309',
        vertexBg: '#ffffff',
        vertexStroke: '#1d4ed8',
        vertexText: '#0f172a',
        labelBg: 'rgba(255, 255, 255, 0.94)',
        labelText: '#0f172a',
        hudBg: 'bg-white/95 border-slate-200 text-slate-700',
      };
    }
    return {
      bg: 'bg-ms-surface-secondary',
      gridStroke: '#cbd5e1',
      gridText: '#475569',
      unselectedFill: 'rgba(100, 116, 139, 0.12)',
      unselectedStroke: '#64748b',
      selectedFill: 'rgba(29, 78, 216, 0.15)',
      selectedStroke: '#1d4ed8',
      holeStroke: '#b45309',
      edgeHighlight: '#d97706',
      vertexBg: '#ffffff',
      vertexStroke: '#1d4ed8',
      vertexText: '#0f172a',
      labelBg: 'rgba(255, 255, 255, 0.94)',
      labelText: '#0f172a',
      hudBg: 'bg-white/95 border-slate-200 text-slate-700',
    };
  }, [canvasStyle]);

  return (
    <div className="flex flex-col h-full bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md" role="group" aria-label="Plan visual style">
          {(
            [
              { id: 'grid', label: 'Survey Grid' },
              { id: 'neutral', label: 'Neutral Plan' },
              { id: 'dark', label: 'Dark Plan' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setCanvasStyle(s.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                canvasStyle === s.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setShowVertices((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
              showVertices
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            Vertices
          </button>

          <button
            type="button"
            onClick={() => setShowEdgeLabels((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
              showEdgeLabels
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            Leg Labels
          </button>

          <button
            type="button"
            onClick={() => {
              setRulerMode((m) => !m);
              if (rulerMode) setRulerPoints([]);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
              rulerMode
                ? 'bg-amber-700 text-white border-amber-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            {rulerMode ? 'Ruler Active' : 'Ruler'}
          </button>

          <div className="h-4 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={handleFitSelection}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            title="Fit selected parcel"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Fit Selected
          </button>

          <button
            type="button"
            onClick={handleFitAll}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Fit All
          </button>

          <div className="inline-flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => handleZoom(1.3)}
              aria-label="Zoom in"
              className="p-1.5 text-slate-700 hover:bg-slate-50 border-r border-slate-200"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(1 / 1.3)}
              aria-label="Zoom out"
              className="p-1.5 text-slate-700 hover:bg-slate-50"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive SVG Viewport */}
      <div className={`relative flex-1 min-h-[380px] select-none ${theme.bg}`}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
          className={`w-full h-full block ${
            rulerMode ? 'cursor-crosshair' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          onWheel={handleWheel}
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
                  <text
                    x={g.x + 4}
                    y={14}
                    fill={theme.gridText}
                    fontSize={10}
                    className="font-mono"
                  >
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
                  <text
                    x={8}
                    y={g.y - 4}
                    fill={theme.gridText}
                    fontSize={10}
                    className="font-mono"
                  >
                    {g.label}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Unselected Parcels */}
          {parcels
            .filter((p) => p.id !== selectedParcel?.id)
            .map((p) => {
              const parts = normalizeGeometryToParts(p.revision.geometry);
              return (
                <g
                  key={p.id}
                  className="cursor-pointer"
                  onClick={(e) => {
                    if (rulerMode) return;
                    e.stopPropagation();
                    onSelectParcel(p.id);
                  }}
                >
                  {parts.map((poly, idx) => (
                    <path
                      key={idx}
                      d={buildPolygonPath(poly)}
                      fill={theme.unselectedFill}
                      fillRule="evenodd"
                      stroke={theme.unselectedStroke}
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                    />
                  ))}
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
                  fill="rgba(29, 78, 216, 0.08)"
                  fillRule="evenodd"
                  stroke="#1d4ed8"
                  strokeWidth={2}
                  strokeDasharray="7 4"
                  strokeLinejoin="round"
                />
              ))}
            </g>
          )}

          {/* Selected Parcel with real transparent evenodd cut-outs */}
          {selectedParcel && (
            <g>
              {normalizeGeometryToParts(selectedParcel.revision.geometry).map((poly, pIdx) => {
                const isFocusedPart = focusPartIndex === null || focusPartIndex === pIdx + 1;
                return (
                  <g key={`part-${pIdx}`} opacity={isFocusedPart ? 1 : 0.35}>
                    <path
                      d={buildPolygonPath(poly)}
                      fill={theme.selectedFill}
                      fillRule="evenodd"
                      stroke={theme.selectedStroke}
                      strokeWidth={2.25}
                      strokeLinejoin="round"
                    />
                    {/* Distinct dashed outline for internal holes so exclusion is visible beyond color */}
                    {poly.slice(1).map((holeRing, hIdx) => {
                      const d = buildPolygonPath([holeRing]);
                      return (
                        <path
                          key={`hole-${hIdx}`}
                          d={d}
                          fill="none"
                          stroke={theme.holeStroke}
                          strokeWidth={2}
                          strokeDasharray="6 3"
                          strokeLinejoin="round"
                        />
                      );
                    })}
                  </g>
                );
              })}

              {/* Edge labels */}
              {showEdgeLabels &&
                selectedAnalysis?.edges.map((edge) => {
                  const [x1, y1] = toScreen([edge.longitude, edge.latitude]);
                  const [x2, y2] = toScreen([edge.nextLongitude, edge.nextLatitude]);
                  const segPx = Math.hypot(x2 - x1, y2 - y1);
                  if (segPx < 48) return null;
                  const mx = (x1 + x2) / 2;
                  const my = (y1 + y2) / 2;
                  const isHighlighted = edge.id === selectedEdgeId;
                  return (
                    <g
                      key={`lbl-${edge.id}`}
                      className="cursor-pointer"
                      onClick={(e) => {
                        if (rulerMode) return;
                        e.stopPropagation();
                        onSelectEdge(edge.id === selectedEdgeId ? null : edge.id);
                      }}
                    >
                      <rect
                        x={mx - 34}
                        y={my - 10}
                        width={68}
                        height={20}
                        rx={3}
                        fill={isHighlighted ? theme.edgeHighlight : theme.labelBg}
                        stroke={isHighlighted ? theme.edgeHighlight : theme.gridStroke}
                        strokeWidth={1}
                      />
                      <text
                        x={mx}
                        y={my + 3.5}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={isHighlighted ? 600 : 500}
                        fill={isHighlighted ? '#ffffff' : theme.labelText}
                        className="font-mono"
                      >
                        {formatLength(edge.outgoingLengthM, lengthUnit)}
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
                    strokeWidth={4}
                    strokeLinecap="round"
                  />
                );
              })()}

              {/* Numbered Vertices */}
              {showVertices &&
                selectedAnalysis?.edges.map((edge) => {
                  const [vx, vy] = toScreen([edge.longitude, edge.latitude]);
                  const isHighlighted = edge.id === selectedEdgeId;
                  const isHole = edge.ringKind === 'hole';
                  return (
                    <g
                      key={`v-${edge.id}`}
                      className="cursor-pointer"
                      onClick={(e) => {
                        if (rulerMode) return;
                        e.stopPropagation();
                        onSelectEdge(edge.id === selectedEdgeId ? null : edge.id);
                      }}
                    >
                      <circle
                        cx={vx}
                        cy={vy}
                        r={isHighlighted ? 11 : 9}
                        fill={isHighlighted ? theme.edgeHighlight : theme.vertexBg}
                        stroke={
                          isHighlighted
                            ? '#ffffff'
                            : isHole
                              ? theme.holeStroke
                              : theme.vertexStroke
                        }
                        strokeWidth={isHighlighted ? 2.5 : 1.75}
                      />
                      <text
                        x={vx}
                        y={vy + 3.5}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={600}
                        fill={isHighlighted ? '#ffffff' : theme.vertexText}
                        className="font-mono"
                      >
                        {edge.sequence}
                      </text>
                    </g>
                  );
                })}
            </g>
          )}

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
                    stroke="#d97706"
                    strokeWidth={2.5}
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
                    r={5}
                    fill="#d97706"
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                );
              })}
            </g>
          )}
        </svg>

        {/* Bottom-left Scale Bar & Legend HUD */}
        <div
          className={`absolute bottom-3 left-3 px-3 py-2 rounded-md border text-xs flex items-center gap-4 ${theme.hudBg}`}
        >
          <div className="flex flex-col gap-1">
            <span className="font-mono tabular-nums text-[11px] font-medium">
              {scaleBar.label}
            </span>
            <div
              className="h-1.5 border-x border-b border-current"
              style={{ width: `${scaleBar.widthPx}px` }}
            />
          </div>
          <div className="h-6 w-px bg-slate-300/60" aria-hidden="true" />
          <div className="flex items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 bg-ms-brand inline-block" />
              Exterior
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 border-t-2 border-dashed border-amber-600 inline-block" />
              Exclusion hole
            </span>
            {compareRevision && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-0.5 border-t-2 border-dashed border-blue-700 inline-block" />
                Baseline rev
              </span>
            )}
          </div>
        </div>

        {/* Top-right North Arrow & WGS84 Basis */}
        <div
          className={`absolute top-3 right-3 px-2.5 py-1.5 rounded-md border text-[11px] font-mono flex items-center gap-2 ${theme.hudBg}`}
        >
          <Compass className="w-3.5 h-3.5 text-ms-brand" />
          <span>True North · WGS84</span>
        </div>

        {/* Session-local ruler readout */}
        {rulerMode && (
          <div className="absolute top-3 left-3 px-3 py-2 rounded-md border border-amber-300 bg-amber-50 text-amber-950 text-xs flex items-center gap-3 shadow-xs">
            <div className="space-y-0.5">
              <div className="font-medium">Temporary ruler (session-local estimate)</div>
              {rulerMeasurement ? (
                <div className="font-mono tabular-nums text-[11px]">
                  Distance: {formatLength(rulerMeasurement.distanceM, lengthUnit)} · Bearing:{' '}
                  {formatBearing(rulerMeasurement.bearingDeg)}
                </div>
              ) : (
                <div className="text-[11px] text-amber-800">
                  {rulerPoints.length === 0
                    ? 'Click two points on the plan to measure a geodesic leg.'
                    : 'Click a second point to complete the temporary measurement.'}
                </div>
              )}
            </div>
            {rulerPoints.length > 0 && (
              <button
                type="button"
                onClick={() => setRulerPoints([])}
                className="p-1.5 rounded hover:bg-amber-200/60 text-amber-900"
                title="Clear ruler"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
