import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Check,
  Compass,
  Copy,
  Crosshair,
  Expand,
  Layers,
  LayoutGrid,
  Loader2,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  PenTool,
  Plus,
  Radio,
  RefreshCw,
  Ruler,
  Scan,
  Shield,
  Trash2,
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
  PropertyMetadata,
  SubdivisionLot,
  SurveyAnalysis,
  SurveyPointRecord,
} from '../types/parcel';
import { ParcelVectorCanvas } from './ParcelVectorCanvas';
import { SatellitePlaceSearch } from './SatellitePlaceSearch';

type GoogleMapType = 'satellite' | 'hybrid' | 'terrain' | 'roadmap';
type CrsReadoutMode = 'utm' | 'arc1960' | 'dd' | 'dms';
type MapLoadState = 'loading' | 'ready' | 'fallback';

export interface RemotePlotMetadata {
  alias?: string;
  reference?: string;
  location?: string;
  tenure?: PropertyMetadata['tenure'];
  notes?: string;
  sourceLabel?: string;
}

interface DraftEdgeSummary {
  index: number;
  fromLabel: string;
  toLabel: string;
  from: Position;
  to: Position;
  distanceM: number;
  bearingDeg: number;
  midLat: number;
  midLng: number;
  isClosing: boolean;
}

interface SatelliteGisMapProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  selectedAnalysis: SurveyAnalysis | null;
  compareRevision?: ParcelRevision | null;
  subdivisionLots?: SubdivisionLot[] | null;
  mapLayers?: MapLayerRecord[];
  surveyPoints?: SurveyPointRecord[];
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  startRemotePlotNonce?: number;
  onSelectParcel?: (parcelId: string) => void;
  onClickAddCorner?: (pt: Position) => void;
  onCreateDrawnParcel?: (ring: Position[], meta?: RemotePlotMetadata) => void;
}

const SAMPLE_RTK_NMEA =
  '$GNGGA,115230.00,0020.7396,N,03234.9180,E,4,18,0.6,1189.4,M,-16.8,M,1.2,0000*49';

function computePolygonCentroid(parts: Position[][][]): { lat: number; lng: number } {
  let sumLon = 0;
  let sumLat = 0;
  let count = 0;
  for (const poly of parts) {
    const ext = poly[0] ?? [];
    for (let i = 0; i < Math.max(0, ext.length - 1); i++) {
      sumLon += ext[i][0];
      sumLat += ext[i][1];
      count++;
    }
  }
  if (count === 0) return { lat: 0.3456, lng: 32.5825 };
  return { lat: sumLat / count, lng: sumLon / count };
}

function approxKmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * 111.32;
  const dLon = (lon2 - lon1) * 111.32 * Math.cos(((lat1 + lat2) * 0.5 * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

function formatCornerBadge(edge: CornerEdgeRow, isMultiRing: boolean): string {
  if (!isMultiRing) return String(edge.sequence);
  if (edge.ringKind === 'hole') return `H${edge.ringIndex}·${edge.sequence}`;
  return `P${edge.partIndex}·${edge.sequence}`;
}

interface OverlayRendererProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  compareRevision: ParcelRevision | null;
  subdivisionLots: SubdivisionLot[] | null;
  mapLayers: MapLayerRecord[];
  overlapParcelIds: Set<string>;
  setbackRing: Position[];
  fillOpacity: number;
  rulerPoints: Position[];
  drawMode: boolean;
  drawPoints: Position[];
  liveGps: { lat: number; lng: number; accuracyM: number } | null;
  mapType: GoogleMapType;
  fitTrigger: number;
  fitAllTrigger: number;
  zoomAction: { seq: number; delta: number };
  panTarget: { seq: number; lat: number; lng: number; zoom?: number } | null;
  onSelectParcel?: (id: string) => void;
  onZoomChange?: (zoom: number) => void;
  onMapReady?: () => void;
}

const MapGeometryOverlays: React.FC<OverlayRendererProps> = ({
  parcels,
  selectedParcelId,
  compareRevision,
  subdivisionLots,
  mapLayers,
  overlapParcelIds,
  setbackRing,
  fillOpacity,
  rulerPoints,
  drawMode,
  drawPoints,
  liveGps,
  mapType,
  fitTrigger,
  fitAllTrigger,
  zoomAction,
  panTarget,
  onSelectParcel,
  onZoomChange,
  onMapReady,
}) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const coreLib = useMapsLibrary('core');

  const overlaysRef = useRef<
    (google.maps.Polygon | google.maps.Polyline | google.maps.Circle)[]
  >([]);
  const parcelsRef = useRef(parcels);
  parcelsRef.current = parcels;
  const onSelectRef = useRef(onSelectParcel);
  onSelectRef.current = onSelectParcel;
  const onReadyRef = useRef(onMapReady);
  onReadyRef.current = onMapReady;

  useEffect(() => {
    if (!map) return;
    let signaled = false;
    const markReady = () => {
      if (signaled) return;
      signaled = true;
      const z = map.getZoom();
      if (typeof z === 'number' && onZoomChange) onZoomChange(z);
      onReadyRef.current?.();
    };
    const tilesListener = map.addListener('tilesloaded', markReady);
    const idleListener = map.addListener('idle', markReady);
    const zoomListener = map.addListener('zoom_changed', () => {
      const z = map.getZoom();
      if (typeof z === 'number' && onZoomChange) onZoomChange(z);
    });
    return () => {
      tilesListener.remove();
      idleListener.remove();
      zoomListener.remove();
    };
  }, [map, onZoomChange]);

  useEffect(() => {
    if (!map || !mapsLib) return;

    overlaysRef.current.forEach((ov) => ov.setMap(null));
    overlaysRef.current = [];

    const created: (google.maps.Polygon | google.maps.Polyline | google.maps.Circle)[] = [];

    // Custom GIS Map Layers (GeoJSON FeatureCollection overlays)
    for (const layer of mapLayers) {
      if (!layer.visible || !layer.geojson) continue;
      const features = Array.isArray(layer.geojson.features) ? layer.geojson.features : [];
      for (const feat of features) {
        const geom = feat?.geometry;
        if (!geom) continue;
        if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
          const paths = (geom.coordinates as Position[][]).map((ring) =>
            ring.slice(0, -1).map(([lng, lat]) => ({ lat, lng }))
          );
          created.push(
            new mapsLib.Polygon({
              paths,
              map,
              strokeColor: layer.color || '#2451a6',
              strokeOpacity: Math.min(1, layer.opacity + 0.25),
              strokeWeight: 1.75,
              fillColor: layer.color || '#2451a6',
              fillOpacity: Math.min(0.5, layer.opacity * 0.6),
              clickable: false,
            })
          );
        } else if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
          const path = (geom.coordinates as Position[]).map(([lng, lat]) => ({ lat, lng }));
          created.push(
            new mapsLib.Polyline({
              path,
              map,
              strokeColor: layer.color || '#2451a6',
              strokeOpacity: Math.min(1, layer.opacity + 0.2),
              strokeWeight: 2.25,
              clickable: false,
            })
          );
        } else if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
          const [lng, lat] = geom.coordinates as Position;
          created.push(
            new mapsLib.Circle({
              center: { lat, lng },
              radius: 3.5,
              map,
              strokeColor: layer.color || '#2451a6',
              strokeOpacity: 1,
              strokeWeight: 1.5,
              fillColor: layer.color || '#2451a6',
              fillOpacity: 0.7,
              clickable: false,
            })
          );
        }
      }
    }

    if (subdivisionLots && subdivisionLots.length > 0) {
      for (const lot of subdivisionLots) {
        const path = lot.corners.slice(0, -1).map(([lng, lat]) => ({ lat, lng }));
        const isRoad = lot.kind === 'road';
        const isRes = lot.kind === 'residual';
        created.push(
          new mapsLib.Polygon({
            paths: [path],
            map,
            strokeColor: isRoad ? '#374151' : isRes ? '#b45309' : '#2f6f55',
            strokeOpacity: 0.95,
            strokeWeight: isRoad ? 2 : 1.75,
            fillColor: isRoad ? '#9ca3af' : isRes ? '#d97706' : '#3d7c63',
            fillOpacity: isRoad ? Math.min(0.75, fillOpacity + 0.25) : fillOpacity,
            clickable: false,
          })
        );
      }
    } else {
      // Unselected parcels
      for (const p of parcels) {
        if (p.id === selectedParcelId) continue;
        const isOverlapping = overlapParcelIds.has(p.id);
        const parts = normalizeGeometryToParts(p.revision.geometry);
        for (const polyParts of parts) {
          const paths = polyParts.map((ring) =>
            ring.slice(0, -1).map(([lng, lat]) => ({ lat, lng }))
          );
          const gPoly = new mapsLib.Polygon({
            paths,
            map,
            strokeColor: isOverlapping ? '#dc2626' : '#d6d3ce',
            strokeOpacity: 0.9,
            strokeWeight: isOverlapping ? 2.25 : 1.5,
            fillColor: isOverlapping ? '#ef4444' : '#6b7280',
            fillOpacity: isOverlapping ? 0.25 : Math.max(0.1, fillOpacity * 0.5),
            clickable: Boolean(onSelectRef.current),
          });
          if (onSelectRef.current) {
            gPoly.addListener('click', () => onSelectRef.current?.(p.id));
          }
          created.push(gPoly);
        }
      }

      // Baseline comparison revision overlay
      if (compareRevision) {
        const cmpParts = normalizeGeometryToParts(compareRevision.geometry);
        for (const polyParts of cmpParts) {
          const paths = polyParts.map((ring) =>
            ring.slice(0, -1).map(([lng, lat]) => ({ lat, lng }))
          );
          created.push(
            new mapsLib.Polygon({
              paths,
              map,
              strokeColor: '#93c5fd',
              strokeOpacity: 0.95,
              strokeWeight: 2,
              fillColor: '#3b82f6',
              fillOpacity: 0.14,
              clickable: false,
            })
          );
        }
      }

      // Selected active parcel
      const active = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0];
      if (active) {
        const isOverlapping = overlapParcelIds.has(active.id);
        const parts = normalizeGeometryToParts(active.revision.geometry);
        for (const polyParts of parts) {
          const paths = polyParts.map((ring) =>
            ring.slice(0, -1).map(([lng, lat]) => ({ lat, lng }))
          );
          created.push(
            new mapsLib.Polygon({
              paths,
              map,
              strokeColor: isOverlapping ? '#f87171' : '#a7f3d0',
              strokeOpacity: 1,
              strokeWeight: 2.75,
              fillColor: isOverlapping ? '#b91c1c' : '#2f6f55',
              fillOpacity,
              clickable: false,
            })
          );

          for (let h = 1; h < polyParts.length; h++) {
            const holePath = polyParts[h].map(([lng, lat]) => ({ lat, lng }));
            created.push(
              new mapsLib.Polyline({
                path: holePath,
                map,
                strokeColor: '#fbbf24',
                strokeOpacity: 1,
                strokeWeight: 2.25,
                clickable: false,
              })
            );
          }
        }
      }

      // Setback ring
      if (setbackRing.length >= 4) {
        created.push(
          new mapsLib.Polyline({
            path: setbackRing.map(([lng, lat]) => ({ lat, lng })),
            map,
            strokeColor: '#38bdf8',
            strokeOpacity: 0.95,
            strokeWeight: 2.25,
            clickable: false,
          })
        );
      }
    }

    // Active Direct Map Drawing Polygon Draft
    if (drawPoints.length >= 2) {
      const path = drawPoints.map(([lng, lat]) => ({ lat, lng }));
      if (drawPoints.length >= 3) {
        created.push(
          new mapsLib.Polygon({
            paths: [path],
            map,
            strokeColor: '#f59e0b',
            strokeOpacity: 1,
            strokeWeight: 2.5,
            fillColor: '#f59e0b',
            fillOpacity: 0.25,
            clickable: false,
          })
        );
      } else {
        created.push(
          new mapsLib.Polyline({
            path,
            map,
            strokeColor: '#f59e0b',
            strokeOpacity: 1,
            strokeWeight: 2.5,
            clickable: false,
          })
        );
      }
    }

    // Geodesic satellite ruler line
    if (rulerPoints.length === 2) {
      created.push(
        new mapsLib.Polyline({
          path: rulerPoints.map(([lng, lat]) => ({ lat, lng })),
          map,
          geodesic: true,
          strokeColor: '#f59e0b',
          strokeOpacity: 1,
          strokeWeight: 3,
          clickable: false,
        })
      );
    }

    // Live GPS accuracy circle
    if (liveGps) {
      created.push(
        new mapsLib.Circle({
          center: { lat: liveGps.lat, lng: liveGps.lng },
          radius: Math.max(1, liveGps.accuracyM),
          map,
          strokeColor: '#2563eb',
          strokeOpacity: 0.85,
          strokeWeight: 1.5,
          fillColor: '#3b82f6',
          fillOpacity: 0.18,
          clickable: false,
        })
      );
    }

    overlaysRef.current = created;
    return () => {
      created.forEach((ov) => ov.setMap(null));
      overlaysRef.current = [];
    };
  }, [
    map,
    mapsLib,
    parcels,
    selectedParcelId,
    compareRevision,
    subdivisionLots,
    mapLayers,
    overlapParcelIds,
    setbackRing,
    fillOpacity,
    rulerPoints,
    drawPoints,
    liveGps,
  ]);

  // Keep Google Maps tile layer (satellite / hybrid / terrain / roadmap) strictly synced
  useEffect(() => {
    if (!map) return;
    map.setMapTypeId(mapType);
  }, [map, mapType]);

  // Set precision crosshair cursor & disable double-click zoom while remote plotting points
  useEffect(() => {
    if (!map) return;
    map.setOptions({
      draggableCursor: drawMode ? 'crosshair' : null,
      disableDoubleClickZoom: drawMode,
    });
    return () => {
      map.setOptions({ draggableCursor: null, disableDoubleClickZoom: false });
    };
  }, [map, drawMode]);

  // Fit bounds ONLY when selected parcel or explicit Fit button trigger changes (never snap back during GPS/pan)
  useEffect(() => {
    if (!map || !coreLib) return;
    const currentParcels = parcelsRef.current;
    const active = currentParcels.find((p) => p.id === selectedParcelId) ?? currentParcels[0];
    if (!active) return;
    const parts = normalizeGeometryToParts(active.revision.geometry);
    const bounds = new coreLib.LatLngBounds();
    let hasPoints = false;
    for (const poly of parts) {
      for (const ring of poly) {
        for (const [lng, lat] of ring) {
          bounds.extend({ lat, lng });
          hasPoints = true;
        }
      }
    }
    if (hasPoints) {
      map.fitBounds(bounds, 48);
    }
  }, [map, coreLib, selectedParcelId, fitTrigger]);

  // Fit bounds across all displayed portfolio blocks
  useEffect(() => {
    if (!map || !coreLib || fitAllTrigger <= 0) return;
    const bounds = new coreLib.LatLngBounds();
    let hasPoints = false;
    for (const p of parcelsRef.current) {
      const parts = normalizeGeometryToParts(p.revision.geometry);
      for (const poly of parts) {
        for (const ring of poly) {
          for (const [lng, lat] of ring) {
            bounds.extend({ lat, lng });
            hasPoints = true;
          }
        }
      }
    }
    if (hasPoints) {
      map.fitBounds(bounds, 52);
    }
  }, [map, coreLib, fitAllTrigger]);

  // Zoom +/- commands from toolbar
  useEffect(() => {
    if (!map || zoomAction.seq <= 0) return;
    const current = map.getZoom() ?? 17;
    map.setZoom(Math.max(4, Math.min(21, current + zoomAction.delta)));
  }, [map, zoomAction]);

  // Pan & zoom smoothly to GPS or RTK fix (reveals live satellite imagery over current location)
  useEffect(() => {
    if (!map || !panTarget || panTarget.seq <= 0) return;
    map.panTo({ lat: panTarget.lat, lng: panTarget.lng });
    if (panTarget.zoom) {
      map.setZoom(panTarget.zoom);
    }
  }, [map, panTarget]);

  return null;
};

/**
 * Only mounts Google Maps AdvancedMarkers AFTER both the map instance AND
 * the Google Maps `marker` library are genuinely loaded and tiles are ready.
 * Prevents raw stacked marker badges from ever appearing if Maps is loading or unavailable.
 */
const MapReadyMarkers: React.FC<{
  mapReady: boolean;
  mapZoom: number;
  showCornerPins: boolean;
  showControlPoints: boolean;
  subdivisionLots: SubdivisionLot[] | null;
  edges: CornerEdgeRow[];
  isMultiRing: boolean;
  nearbyPoints: SurveyPointRecord[];
  drawMode: boolean;
  drawPoints: Position[];
  draftEdges: DraftEdgeSummary[];
  lengthUnit: LengthUnit;
  onMoveDrawPoint?: (index: number, pos: Position) => void;
  onInsertDrawPoint?: (insertAtIndex: number, pos: Position) => void;
  liveGps: { lat: number; lng: number; accuracyM: number } | null;
  rtkFix: NmeaFixSummary | null;
}> = ({
  mapReady,
  mapZoom,
  showCornerPins,
  showControlPoints,
  subdivisionLots,
  edges,
  isMultiRing,
  nearbyPoints,
  drawMode,
  drawPoints,
  draftEdges,
  lengthUnit,
  onMoveDrawPoint,
  onInsertDrawPoint,
  liveGps,
  rtkFix,
}) => {
  const map = useMap();
  const markerLib = useMapsLibrary('marker');

  if (!map || !markerLib || !mapReady) {
    return null;
  }

  return (
    <>
      {/* Corner Beacon Markers (visible at zoom >= 13 so Pins toggle always gives immediate feedback) */}
      {showCornerPins &&
        !subdivisionLots &&
        !drawMode &&
        mapZoom >= 13 &&
        edges.slice(0, 60).map((edge) => (
          <AdvancedMarker
            key={edge.id}
            position={{ lat: edge.latitude, lng: edge.longitude }}
            title={`Corner ${formatCornerBadge(edge, isMultiRing)} (${edge.longitude.toFixed(6)}, ${edge.latitude.toFixed(6)})`}
          >
            <div
              className={`min-w-5 h-5 px-1 flex items-center justify-center text-[9.5px] font-mono font-semibold shadow-sm ${
                edge.ringKind === 'hole'
                  ? 'bg-amber-200 text-amber-950'
                  : 'bg-ms-surface text-ms-ink'
              }`}
            >
              {formatCornerBadge(edge, isMultiRing)}
            </div>
          </AdvancedMarker>
        ))}

      {/* Nearby / Linked Survey Control Points & Beacons */}
      {showControlPoints &&
        nearbyPoints.slice(0, 50).map((pt) => (
          <AdvancedMarker
            key={pt.id}
            position={{ lat: pt.lat, lng: pt.lon }}
            title={`${pt.code} (${pt.pointType}) — ${pt.monumentType}`}
          >
            <div className="px-1.5 py-0.5 bg-ms-brand text-white text-[9.5px] font-mono font-semibold shadow-sm">
              ◆ {pt.code}
            </div>
          </AdvancedMarker>
        ))}

      {/* Remote Plotting: Live Edge Length Labels + Click-to-Insert Midpoint Vertex */}
      {drawMode &&
        draftEdges.map((edge) => (
          <AdvancedMarker
            key={`draft-edge-${edge.index}`}
            position={{ lat: edge.midLat, lng: edge.midLng }}
            title={`Edge ${edge.fromLabel}→${edge.toLabel}: ${formatLength(edge.distanceM, lengthUnit)} (${formatBearing(edge.bearingDeg)}) — click to insert corner here`}
            onClick={() => onInsertDrawPoint?.(edge.index + 1, [edge.midLng, edge.midLat])}
          >
            <div
              className={`px-1.5 py-0.5 text-[10px] font-semibold tabular-nums shadow-sm cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                edge.isClosing
                  ? 'bg-ms-ink/90 text-amber-200 hover:bg-ms-ink'
                  : 'bg-ms-surface/95 text-ms-ink hover:bg-amber-100'
              }`}
            >
              <span>{formatLength(edge.distanceM, lengthUnit)}</span>
              <span className="text-ms-brand font-bold">+</span>
            </div>
          </AdvancedMarker>
        ))}

      {/* Remote Plotting: Draggable Corner Point Markers (P1..Pn) */}
      {drawPoints.map((pt, idx) => (
        <AdvancedMarker
          key={`draft-${idx}`}
          position={{ lat: pt[1], lng: pt[0] }}
          draggable
          title={`Corner P${idx + 1} (${pt[1].toFixed(6)}, ${pt[0].toFixed(6)}) — drag to align on satellite imagery`}
          onDragEnd={(ev) => {
            const ll = ev.latLng;
            if (!ll || !onMoveDrawPoint) return;
            onMoveDrawPoint(idx, [ll.lng(), ll.lat()]);
          }}
        >
          <div className="px-1.5 h-5 bg-amber-600 text-white ring-2 ring-white flex items-center justify-center text-[10px] font-bold shadow-md cursor-grab active:cursor-grabbing whitespace-nowrap">
            P{idx + 1}
          </div>
        </AdvancedMarker>
      ))}

      {/* Live Browser GPS Marker (visible over current satellite location) */}
      {liveGps && (
        <AdvancedMarker
          position={{ lat: liveGps.lat, lng: liveGps.lng }}
          title={`Your Current Location (±${liveGps.accuracyM.toFixed(1)} m)`}
        >
          <div className="flex flex-col items-center gap-0.5 pointer-events-none">
            <div className="px-2 py-0.5 bg-blue-700 text-white text-[10px] font-semibold shadow-md whitespace-nowrap">
              You · ±{liveGps.accuracyM.toFixed(0)}m
            </div>
            <div className="w-3.5 h-3.5 rounded-full bg-blue-600 ring-4 ring-blue-400/50 shadow-md" />
          </div>
        </AdvancedMarker>
      )}

      {/* External RTK NMEA Beacon Marker */}
      {rtkFix && (
        <AdvancedMarker
          position={{ lat: rtkFix.lat, lng: rtkFix.lon }}
          title={`${rtkFix.fixQuality} · ${rtkFix.satellites} SV`}
        >
          <div className="px-2 py-0.5 bg-ms-brand text-white text-[10px] font-mono font-semibold shadow-sm">
            {rtkFix.fixQuality}
          </div>
        </AdvancedMarker>
      )}
    </>
  );
};

export const SatelliteGisMap: React.FC<SatelliteGisMapProps> = ({
  parcels,
  selectedParcelId,
  selectedAnalysis,
  compareRevision = null,
  subdivisionLots = null,
  mapLayers = [],
  surveyPoints = [],
  areaUnit,
  lengthUnit,
  startRemotePlotNonce = 0,
  onSelectParcel,
  onClickAddCorner,
  onCreateDrawnParcel,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();

  const [mapType, setMapType] = useState<GoogleMapType>('hybrid');
  const [fillOpacity, setFillOpacity] = useState(0.28);
  const [showCornerPins, setShowCornerPins] = useState(true);
  const [showNeighbors, setShowNeighbors] = useState(true);
  const [showControlPoints, setShowControlPoints] = useState(true);
  const [showLegend, setShowLegend] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [crsMode, setCrsMode] = useState<CrsReadoutMode>('utm');
  const [mapZoom, setMapZoom] = useState(17);

  const [mapLoadState, setMapLoadState] = useState<MapLoadState>(() =>
    apiKey ? 'loading' : 'fallback'
  );
  const [retryKey, setRetryKey] = useState(0);
  const [overlapDismissed, setOverlapDismissed] = useState(false);

  const [setbackM, setSetbackM] = useState<number>(0);
  const [rulerMode, setRulerMode] = useState(false);
  const [rulerPoints, setRulerPoints] = useState<Position[]>([]);
  const [drawMode, setDrawMode] = useState(false);
  const [drawPoints, setDrawPoints] = useState<Position[]>([]);
  const [remotePlotAlias, setRemotePlotAlias] = useState('');
  const [remotePlotRef, setRemotePlotRef] = useState('');
  const [remotePlotLocation, setRemotePlotLocation] = useState('');
  const [remotePlotTenure, setRemotePlotTenure] = useState<PropertyMetadata['tenure']>('');
  const [remotePlotNotes, setRemotePlotNotes] = useState('');
  const [fitTrigger, setFitTrigger] = useState(0);
  const [fitAllTrigger, setFitAllTrigger] = useState(0);
  const [zoomAction, setZoomAction] = useState({ seq: 0, delta: 0 });
  const [panTarget, setPanTarget] = useState<{
    seq: number;
    lat: number;
    lng: number;
    zoom?: number;
  } | null>(null);
  const [layerOverrides, setLayerOverrides] = useState<Record<string, boolean>>({});
  const [copiedCoords, setCopiedCoords] = useState(false);

  // Live Browser GNSS & External NMEA-0183 RTK Receiver State
  const [gpsActive, setGpsActive] = useState(false);
  const [liveGps, setLiveGps] = useState<{ lat: number; lng: number; accuracyM: number } | null>(
    null
  );
  const [gpsError, setGpsError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const hasAutoCenteredGpsRef = useRef(false);

  const [showRtkDrawer, setShowRtkDrawer] = useState(false);
  const [nmeaInput, setNmeaInput] = useState(SAMPLE_RTK_NMEA);
  const [rtkFix, setRtkFix] = useState<NmeaFixSummary | null>(null);

  const effectiveLayers = useMemo(
    () =>
      mapLayers.map((l) => ({
        ...l,
        visible: layerOverrides[l.id] ?? l.visible,
      })),
    [mapLayers, layerOverrides]
  );

  const toggleLayerVisibility = (layerId: string, currentVisible: boolean) => {
    setLayerOverrides((prev) => ({ ...prev, [layerId]: !currentVisible }));
  };

  const selectedParcel = useMemo(
    () => parcels.find((p) => p.id === selectedParcelId) ?? parcels[0] ?? null,
    [parcels, selectedParcelId]
  );

  const defaultCenter = useMemo(() => {
    if (!selectedParcel) return { lat: 0.3456, lng: 32.5825 };
    return computePolygonCentroid(normalizeGeometryToParts(selectedParcel.revision.geometry));
  }, [selectedParcel]);

  const overlaps = useMemo(() => detectPortfolioOverlaps(parcels), [parcels]);
  const overlapParcelIds = useMemo(() => {
    const s = new Set<string>();
    for (const o of overlaps) {
      s.add(o.parcelAId);
      s.add(o.parcelBId);
    }
    return s;
  }, [overlaps]);

  // Reset overlap banner dismiss state when overlap count changes
  useEffect(() => {
    setOverlapDismissed(false);
  }, [overlaps.length]);

  // Detect Google Maps quota/auth failure or load timeout without clobbering global listeners
  useEffect(() => {
    if (!apiKey) {
      setMapLoadState('fallback');
      return;
    }
    if (mapLoadState !== 'loading') return;

    const handleQuota = () => setMapLoadState('fallback');
    window.addEventListener('gmp-quota-exceeded', handleQuota);

    const timeoutId = window.setTimeout(() => {
      setMapLoadState((prev) => (prev === 'loading' ? 'fallback' : prev));
    }, 12000);

    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('gmp-quota-exceeded', handleQuota);
    };
  }, [apiKey, mapLoadState, retryKey]);

  const nearbySurveyPoints = useMemo(() => {
    if (!surveyPoints.length) return [];
    return surveyPoints.filter(
      (pt) =>
        pt.parcelId === selectedParcel?.id ||
        approxKmBetween(defaultCenter.lat, defaultCenter.lng, pt.lat, pt.lon) <= 15
    );
  }, [surveyPoints, selectedParcel?.id, defaultCenter.lat, defaultCenter.lng]);

  const isMultiRing = useMemo(() => {
    if (!selectedAnalysis) return false;
    return (
      selectedAnalysis.parts.length > 1 ||
      selectedAnalysis.parts.some((p) => p.holes.length > 0)
    );
  }, [selectedAnalysis]);

  const setbackResult = useMemo(() => {
    if (!selectedParcel || setbackM <= 0 || subdivisionLots) {
      return { ring: [] as Position[], areaM2: 0 };
    }
    const parts = normalizeGeometryToParts(selectedParcel.revision.geometry);
    const ext = parts[0]?.[0] ?? [];
    return computeInwardSetbackRing(ext, setbackM);
  }, [selectedParcel, setbackM, subdivisionLots]);

  const rulerMeasurement = useMemo(() => {
    if (rulerPoints.length !== 2) return null;
    return computeGeodesicLeg(rulerPoints[0], rulerPoints[1]);
  }, [rulerPoints]);

  const draftStats = useMemo(() => {
    if (drawPoints.length < 3) return null;
    const closed = [...drawPoints, drawPoints[0]];
    const g = computeRingGeodesic(closed);
    return { areaM2: g.absAreaM2, perimeterM: g.perimeterM };
  }, [drawPoints]);

  const draftEdges = useMemo<DraftEdgeSummary[]>(() => {
    if (drawPoints.length < 2) return [];
    const list: DraftEdgeSummary[] = [];
    const total = drawPoints.length >= 3 ? drawPoints.length : drawPoints.length - 1;
    for (let i = 0; i < total; i++) {
      const from = drawPoints[i];
      const nextIdx = (i + 1) % drawPoints.length;
      const to = drawPoints[nextIdx];
      const leg = computeGeodesicLeg(from, to);
      list.push({
        index: i,
        fromLabel: `P${i + 1}`,
        toLabel: `P${nextIdx + 1}`,
        from,
        to,
        distanceM: leg.distanceM,
        bearingDeg: leg.bearingDeg,
        midLat: (from[1] + to[1]) / 2,
        midLng: (from[0] + to[0]) / 2,
        isClosing: drawPoints.length >= 3 && i === drawPoints.length - 1,
      });
    }
    return list;
  }, [drawPoints]);

  // Allow external buttons ("Plot from Satellite" in Plots header or New Capture) to start remote plotting immediately
  useEffect(() => {
    if (startRemotePlotNonce <= 0 || !onCreateDrawnParcel || subdivisionLots) return;
    setDrawMode(true);
    setRulerMode(false);
    setMapType((prev) => (prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev));
    if (!remotePlotAlias) {
      setRemotePlotAlias(`Remote Plot ${parcels.length + 1}`);
    }
  }, [startRemotePlotNonce]);

  const draftOverlaps = useMemo(() => {
    if (drawPoints.length < 3) return [];
    try {
      const closed = [...drawPoints, drawPoints[0]];
      const built = buildRevisionFromParts({
        alias: 'New Drawn Parcel',
        parts: [[closed]],
        methods: ['map'],
        parcelId: '__draft_sat__',
      });
      const candidate: LocalParcelRecord = {
        id: '__draft_sat__',
        origin: 'local-draft',
        sourceLabel: 'Map digitizing draft',
        revision: built.revision,
        history: [built.revision],
      };
      return detectPortfolioOverlaps([...parcels, candidate]).filter(
        (o) => o.parcelAId === '__draft_sat__' || o.parcelBId === '__draft_sat__'
      );
    } catch {
      return [];
    }
  }, [drawPoints, parcels]);

  const centroidUtm = useMemo(
    () => wgs84ToUtm(defaultCenter.lng, defaultCenter.lat),
    [defaultCenter]
  );
  const centroidArc = useMemo(
    () => wgs84ToArc1960Utm(defaultCenter.lng, defaultCenter.lat),
    [defaultCenter]
  );

  // Approximate dynamic geodesic scale bar in metres at current zoom & latitude
  const scaleBar = useMemo(() => {
    const mPerPx =
      (156543.03392 * Math.cos((defaultCenter.lat * Math.PI) / 180)) / Math.pow(2, mapZoom);
    const targetM = mPerPx * 90;
    const niceSteps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
    const chosenM =
      niceSteps.find((s) => s >= targetM * 0.7) ?? niceSteps[niceSteps.length - 1];
    const px = Math.max(36, Math.min(130, Math.round(chosenM / Math.max(0.01, mPerPx))));
    return {
      label: chosenM >= 1000 ? `${chosenM / 1000} km` : `${chosenM} m`,
      px,
    };
  }, [defaultCenter.lat, mapZoom]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const centerOnPoint = (lat: number, lng: number, zoom = 18) => {
    setPanTarget((prev) => ({ seq: (prev?.seq ?? 0) + 1, lat, lng, zoom }));
  };

  const useSimulatedFieldFix = () => {
    const simLat = defaultCenter.lat + 0.00009;
    const simLng = defaultCenter.lng + 0.00011;
    setGpsError(null);
    setGpsActive(true);
    setLiveGps({ lat: simLat, lng: simLng, accuracyM: 2.4 });
    centerOnPoint(simLat, simLng, 18);
  };

  const toggleLiveGps = () => {
    if (gpsActive) {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      hasAutoCenteredGpsRef.current = false;
      setGpsActive(false);
      setLiveGps(null);
      setGpsError(null);
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsError('Browser Geolocation API is unavailable in this environment.');
      return;
    }
    setGpsError(null);
    setGpsActive(true);
    hasAutoCenteredGpsRef.current = false;
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const nextFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        };
        setGpsError(null);
        setLiveGps(nextFix);
        // Automatically fly the live satellite map directly over the user's current location on first fix
        if (!hasAutoCenteredGpsRef.current) {
          hasAutoCenteredGpsRef.current = true;
          centerOnPoint(nextFix.lat, nextFix.lng, 18);
        }
      },
      (err) => {
        setGpsError(err.message || 'Location access denied.');
        setGpsActive(false);
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 }
    );
  };

  const handleParseNmea = () => {
    const parsed = parseNmeaSentence(nmeaInput);
    if (!parsed) {
      setGpsError('Invalid NMEA-0183 GGA sentence or checksum mismatch.');
      return;
    }
    setGpsError(null);
    setRtkFix(parsed);
    centerOnPoint(parsed.lat, parsed.lon, 18);
  };

  const startOrToggleRemotePlot = () => {
    if (drawMode) {
      setDrawMode(false);
      setDrawPoints([]);
      return;
    }
    setDrawMode(true);
    setRulerMode(false);
    setMapType((prev) => (prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev));
    setRemotePlotAlias((prev) => prev.trim() || `Remote Plot ${parcels.length + 1}`);
  };

  const handleMoveDrawPoint = (index: number, pos: Position) => {
    setDrawPoints((prev) => prev.map((pt, i) => (i === index ? pos : pt)));
  };

  const handleInsertDrawPoint = (insertAtIndex: number, pos: Position) => {
    setDrawPoints((prev) => {
      const next = [...prev];
      next.splice(Math.min(insertAtIndex, next.length), 0, pos);
      return next;
    });
  };

  const handleRemoveDrawPoint = (index: number) => {
    setDrawPoints((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCommitDrawnParcel = () => {
    if (drawPoints.length < 3 || !onCreateDrawnParcel) return;
    onCreateDrawnParcel([...drawPoints, drawPoints[0]], {
      alias: remotePlotAlias.trim() || `Remote Plot ${parcels.length + 1}`,
      reference: remotePlotRef.trim() || undefined,
      location: remotePlotLocation.trim() || undefined,
      tenure: remotePlotTenure || undefined,
      notes:
        remotePlotNotes.trim() ||
        'Remote plotting: corners and edges digitized directly over live Google Satellite imagery (indicative WGS84 boundary; ground beacon verification required for legal cadastre).',
      sourceLabel: 'Remote Satellite Plotting',
    });
    setDrawPoints([]);
    setDrawMode(false);
    setRemotePlotAlias('');
    setRemotePlotRef('');
    setRemotePlotNotes('');
  };

  const handleCopyCrs = () => {
    const text =
      crsMode === 'utm'
        ? `EPSG:${centroidUtm.epsg} ${centroidUtm.zone}${centroidUtm.hemisphere} ${centroidUtm.easting.toFixed(1)}E ${centroidUtm.northing.toFixed(1)}N`
        : crsMode === 'arc1960'
          ? `Arc1960 ${centroidArc.zone}${centroidArc.hemisphere} ${centroidArc.easting.toFixed(1)}E ${centroidArc.northing.toFixed(1)}N`
          : crsMode === 'dd'
            ? `${defaultCenter.lat.toFixed(6)}, ${defaultCenter.lng.toFixed(6)}`
            : `${formatDms(defaultCenter.lat, true)} / ${formatDms(defaultCenter.lng, false)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedCoords(true);
    window.setTimeout(() => setCopiedCoords(false), 1800);
  };

  const handleRetrySatellite = () => {
    if (!apiKey) return;
    setMapLoadState('loading');
    setRetryKey((k) => k + 1);
  };

  // Seamless interactive offline CAD Vector Survey Map whenever satellite tiles cannot load
  if (!apiKey || mapLoadState === 'fallback') {
    return (
      <div className="flex flex-col bg-ms-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-ms-surface-secondary text-[11.5px]">
          <div className="flex items-center gap-2 text-ms-secondary min-w-0">
            <Layers className="w-3.5 h-3.5 text-ms-brand shrink-0" />
            <span className="truncate">
              {!apiKey
                ? 'Offline CAD Survey Map active (connect a Google Maps key to overlay satellite tiles).'
                : 'Satellite imagery could not be loaded — displaying interactive CAD Survey Map.'}
            </span>
          </div>
          {apiKey && (
            <button
              type="button"
              onClick={handleRetrySatellite}
              className="inline-flex items-center gap-1 px-2.5 h-7 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover font-medium whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              Retry Satellite
            </button>
          )}
        </div>
        <ParcelVectorCanvas
          parcels={parcels}
          selectedParcelId={selectedParcelId}
          selectedAnalysis={selectedAnalysis}
          compareRevision={compareRevision}
          mapLayers={effectiveLayers}
          surveyPoints={surveyPoints}
          selectedEdgeId={null}
          focusPartIndex={null}
          areaUnit={areaUnit}
          lengthUnit={lengthUnit}
          onSelectParcel={(id) => onSelectParcel?.(id)}
          onSelectEdge={() => {}}
          onClearFocusPart={() => {}}
          onCreateDrawnParcel={onCreateDrawnParcel}
        />
      </div>
    );
  }

  const visibleLayerCount = effectiveLayers.filter((l) => l.visible).length;

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-ms-surface'
          : 'flex flex-col bg-ms-surface overflow-hidden'
      }
    >
      {/* Satellite & GIS Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-2 bg-ms-surface-secondary">
        <div
          className="flex items-center gap-0.5 bg-ms-surface p-0.5"
          role="group"
          aria-label="Satellite basemap"
        >
          {(
            [
              { id: 'satellite', label: 'Satellite' },
              { id: 'hybrid', label: 'Hybrid' },
              { id: 'terrain', label: 'Terrain' },
              { id: 'roadmap', label: 'Roadmap' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMapType(m.id)}
              className={`px-2 py-1 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                mapType === m.id
                  ? 'bg-ms-brand text-white'
                  : 'text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {!subdivisionLots && (
            <label className="inline-flex items-center gap-1 px-2 h-7 text-[11px] text-ms-ink bg-ms-surface">
              <Shield className="w-3.5 h-3.5 text-ms-brand" />
              <span>Setback</span>
              <select
                aria-label="Architectural setback envelope"
                value={setbackM}
                onChange={(e) => setSetbackM(Number(e.target.value))}
                className="bg-transparent font-mono font-medium focus:outline-none"
              >
                <option value={0}>Off</option>
                <option value={3}>3 m</option>
                <option value={5}>5 m</option>
                <option value={10}>10 m</option>
              </select>
            </label>
          )}

          <button
            type="button"
            onClick={() => setShowNeighbors((v) => !v)}
            title={
              showNeighbors
                ? 'Showing all portfolio blocks — click to focus selected parcel only'
                : 'Showing selected parcel only — click to reveal all portfolio blocks'
            }
            className={`inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
              showNeighbors
                ? 'bg-ms-brand text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            {showNeighbors ? 'All Blocks' : 'Focused'}
          </button>

          <button
            type="button"
            onClick={() => setShowCornerPins((v) => !v)}
            title="Show or hide numbered parcel corner pins"
            className={`inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
              showCornerPins
                ? 'bg-ms-ink text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            Pins
          </button>

          <button
            type="button"
            onClick={() => setShowControlPoints((v) => !v)}
            title="Show or hide nearby survey control beacons and monuments"
            className={`inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
              showControlPoints
                ? 'bg-ms-brand text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            Beacons ({nearbySurveyPoints.length})
          </button>

          {onCreateDrawnParcel && !subdivisionLots && (
            <button
              type="button"
              onClick={startOrToggleRemotePlot}
              title="Plot from Satellite (Remote Plotting): search or zoom to visible plots, place & drag corners, inspect edges, and save as a plot"
              className={`inline-flex items-center gap-1 px-2.5 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
                drawMode
                  ? 'bg-ms-warning text-white'
                  : 'bg-ms-brand text-white hover:bg-ms-brand-hover'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              {drawMode ? 'Remote Plotting' : 'Plot from Satellite'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setRulerMode((m) => !m);
              if (rulerMode) setRulerPoints([]);
              setDrawMode(false);
            }}
            title="Measure WGS84 geodesic distance and bearing between two map points"
            className={`inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
              rulerMode
                ? 'bg-ms-warning text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            {rulerMode ? 'Ruler On' : 'Ruler'}
          </button>

          <button
            type="button"
            onClick={toggleLiveGps}
            title="Plot your live device GPS position and accuracy circle on the map"
            className={`inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
              gpsActive
                ? 'bg-ms-info text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <LocateFixed className="w-3.5 h-3.5" />
            {gpsActive ? 'GPS Live' : 'My GPS'}
          </button>

          <button
            type="button"
            onClick={() => setShowRtkDrawer((v) => !v)}
            title="Open external GNSS / RTK NMEA-0183 receiver decoder"
            className={`inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
              showRtkDrawer || rtkFix
                ? 'bg-ms-brand text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            RTK
          </button>

          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            title="Toggle map legend and GIS overlay layers"
            className={`inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
              showLegend
                ? 'bg-ms-ink text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Legend{visibleLayerCount > 0 ? ` (${visibleLayerCount})` : ''}
          </button>

          <button
            type="button"
            onClick={() => setFitTrigger((n) => n + 1)}
            className="inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
            title="Fit selected parcel boundary"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Fit
          </button>

          {parcels.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setShowNeighbors(true);
                setFitAllTrigger((n) => n + 1);
              }}
              className="inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
              title="Fit all portfolio blocks in view"
            >
              <Scan className="w-3.5 h-3.5" />
              Fit All
            </button>
          )}

          <div className="inline-flex items-center bg-ms-surface">
            <button
              type="button"
              onClick={() => setZoomAction((z) => ({ seq: z.seq + 1, delta: -1 }))}
              className="px-1.5 h-7 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomAction((z) => ({ seq: z.seq + 1, delta: 1 }))}
              className="px-1.5 h-7 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Expand className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Always-visible Live GPS Status / Satellite Location Strip */}
      {(gpsActive || liveGps || gpsError) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-ms-info-subtle/60 text-[11.5px]">
          <div className="flex items-center gap-2 min-w-0">
            <LocateFixed className="w-3.5 h-3.5 text-ms-info shrink-0" />
            {liveGps ? (
              <span className="text-ms-ink tabular-nums">
                <strong>Satellite Centered on Your Location:</strong> {liveGps.lat.toFixed(6)}°N,{' '}
                {liveGps.lng.toFixed(6)}°E · Accuracy ±{liveGps.accuracyM.toFixed(1)} m
              </span>
            ) : gpsError ? (
              <span className="text-ms-error">{gpsError}</span>
            ) : (
              <span className="text-ms-secondary">
                Acquiring your live GPS location to center satellite imagery…
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {liveGps && (
              <>
                <button
                  type="button"
                  onClick={() => centerOnPoint(liveGps.lat, liveGps.lng, 18)}
                  className="px-2 h-6 bg-ms-brand text-white hover:bg-ms-brand-hover text-[11px] font-medium"
                >
                  Center on Me
                </button>
                {onCreateDrawnParcel && !subdivisionLots && !drawMode && (
                  <button
                    type="button"
                    onClick={() => {
                      centerOnPoint(liveGps.lat, liveGps.lng, 19);
                      setDrawMode(true);
                      setRulerMode(false);
                    }}
                    className="px-2 h-6 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover text-[11px] font-medium"
                  >
                    Draw Parcel Here
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFitTrigger((n) => n + 1)}
                  className="px-2 h-6 bg-ms-surface text-ms-secondary hover:text-ms-ink text-[11px]"
                >
                  Back to Parcel
                </button>
              </>
            )}
            {(!liveGps || gpsError) && (
              <button
                type="button"
                onClick={useSimulatedFieldFix}
                className="px-2 h-6 bg-ms-brand text-white hover:bg-ms-brand-hover text-[11px] font-medium"
              >
                Use Simulated Field Fix
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (watchIdRef.current !== null && 'geolocation' in navigator) {
                  navigator.geolocation.clearWatch(watchIdRef.current);
                  watchIdRef.current = null;
                }
                hasAutoCenteredGpsRef.current = false;
                setGpsActive(false);
                setLiveGps(null);
                setGpsError(null);
              }}
              className="px-2 h-6 bg-ms-surface text-ms-secondary hover:text-ms-ink text-[11px]"
            >
              Stop
            </button>
          </div>
        </div>
      )}

      {/* Optional RTK / NMEA-0183 Drawer */}
      {showRtkDrawer && (
        <div className="px-3.5 py-2.5 bg-ms-surface-secondary/70 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-ms-ink">
              External GNSS / RTK NMEA-0183 Receiver Decoder ($GPGGA / $GNGGA)
            </div>
            <div className="flex items-center gap-2 text-[11px] text-ms-secondary">
              <span>Fill opacity:</span>
              <input
                type="range"
                min={0.08}
                max={0.65}
                step={0.05}
                value={fillOpacity}
                onChange={(e) => setFillOpacity(Number(e.target.value))}
                className="w-20 accent-ms-brand"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-1.5">
            <input
              type="text"
              value={nmeaInput}
              onChange={(e) => setNmeaInput(e.target.value)}
              placeholder="$GNGGA,..."
              className="flex-1 h-8 px-2.5 bg-ms-surface font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={handleParseNmea}
              className="px-3 h-8 bg-ms-brand text-white font-medium hover:bg-ms-brand-hover whitespace-nowrap shrink-0"
            >
              Decode &amp; Plot Fix
            </button>
            <button
              type="button"
              onClick={() => setNmeaInput(SAMPLE_RTK_NMEA)}
              className="px-2.5 h-8 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
            >
              Load Sample Fix
            </button>
            {rtkFix && (
              <>
                <button
                  type="button"
                  onClick={() => centerOnPoint(rtkFix.lat, rtkFix.lon, 18)}
                  className="px-2.5 h-8 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
                >
                  Center
                </button>
                <button
                  type="button"
                  onClick={() => setRtkFix(null)}
                  className="px-2.5 h-8 bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              </>
            )}
          </div>

          {rtkFix && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1 text-[11px] tabular-nums">
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted">Fix Mode</div>
                <div className="font-semibold text-ms-brand">{rtkFix.fixQuality}</div>
              </div>
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted">Satellites / HDOP</div>
                <div className="font-semibold text-ms-ink">
                  {rtkFix.satellites} SV · {rtkFix.hdop ?? '—'}
                </div>
              </div>
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted">Est. Horiz. σ</div>
                <div className="font-semibold text-ms-ink">±{rtkFix.estimatedAccuracyM} m</div>
              </div>
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted">Altitude (MSL)</div>
                <div className="font-semibold text-ms-ink">
                  {rtkFix.altitudeM !== null ? `${rtkFix.altitudeM.toFixed(2)} m` : '—'}
                </div>
              </div>
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted">WGS84 Position</div>
                <div className="font-semibold text-ms-ink truncate">
                  {rtkFix.lat.toFixed(6)}, {rtkFix.lon.toFixed(6)}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Explicit-Height Map Viewport wrapped in APIProvider so Places (New) search bar & GoogleMap share context */}
      <APIProvider
        key={retryKey}
        apiKey={apiKey}
        language="en"
        region="UG"
        onError={() => setMapLoadState('fallback')}
      >
        {/* Remote Plotting Location Finder Bar (visible when Plot from Satellite is active) */}
        {drawMode && (
          <div className="px-3.5 py-2 bg-ms-warning-subtle/45 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center gap-1.5 font-semibold text-ms-ink">
                <PenTool className="w-3.5 h-3.5 text-ms-warning" />
                <span>Plot from Satellite (Remote Plotting)</span>
                <span className="font-normal text-ms-secondary hidden sm:inline">
                  — Navigate to visible plots, click to create points &amp; edges, drag pins to refine, then save.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawPoints([]);
                  setDrawMode(false);
                }}
                className="inline-flex items-center gap-1 px-2 h-6 bg-ms-surface text-ms-secondary hover:text-ms-ink text-[11px]"
              >
                <X className="w-3 h-3" />
                Exit
              </button>
            </div>
            <SatellitePlaceSearch
              onSelectLocation={({ lat, lng, label, zoom }) => {
                centerOnPoint(lat, lng, zoom ?? 19);
                setMapType((prev) => (prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev));
                if (label) setRemotePlotLocation(label);
              }}
              onLocateMe={() => {
                if (liveGps) {
                  centerOnPoint(liveGps.lat, liveGps.lng, 19);
                } else {
                  toggleLiveGps();
                }
              }}
              onZoomCloseUp={() => {
                setMapType((prev) => (prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev));
                const target =
                  drawPoints.length > 0
                    ? { lat: drawPoints[drawPoints.length - 1][1], lng: drawPoints[drawPoints.length - 1][0] }
                    : liveGps
                      ? { lat: liveGps.lat, lng: liveGps.lng }
                      : defaultCenter;
                centerOnPoint(target.lat, target.lng, 19);
              }}
            />
          </div>
        )}

        <div
          className={`relative w-full bg-ms-surface-secondary ${
            isFullscreen ? 'flex-1 min-h-0' : 'h-[520px]'
          }`}
        >
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={defaultCenter}
            defaultZoom={17}
            mapTypeId={mapType}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            style={{ width: '100%', height: '100%' }}
            onClick={(ev) => {
              const latLng = ev.detail.latLng;
              if (!latLng) return;
              const pos: Position = [latLng.lng, latLng.lat];
              if (drawMode) {
                setDrawPoints((prev) => [...prev, pos]);
              } else if (rulerMode) {
                setRulerPoints((prev) => (prev.length >= 2 ? [pos] : [...prev, pos]));
              } else if (onClickAddCorner) {
                onClickAddCorner(pos);
              }
            }}
          >
            <MapGeometryOverlays
              parcels={
                showNeighbors
                  ? parcels
                  : selectedParcel
                    ? [selectedParcel]
                    : parcels
              }
              selectedParcelId={selectedParcelId}
              compareRevision={compareRevision}
              subdivisionLots={subdivisionLots}
              mapLayers={effectiveLayers}
              overlapParcelIds={overlapParcelIds}
              setbackRing={setbackResult.ring}
              fillOpacity={fillOpacity}
              rulerPoints={rulerPoints}
              drawMode={drawMode}
              drawPoints={drawPoints}
              liveGps={liveGps}
              mapType={mapType}
              fitTrigger={fitTrigger}
              fitAllTrigger={fitAllTrigger}
              zoomAction={zoomAction}
              panTarget={panTarget}
              onSelectParcel={onSelectParcel}
              onZoomChange={setMapZoom}
              onMapReady={() => setMapLoadState('ready')}
            />

            <MapReadyMarkers
              mapReady={mapLoadState === 'ready'}
              mapZoom={mapZoom}
              showCornerPins={showCornerPins}
              showControlPoints={showControlPoints}
              subdivisionLots={subdivisionLots}
              edges={selectedAnalysis?.edges ?? []}
              isMultiRing={isMultiRing}
              nearbyPoints={nearbySurveyPoints}
              drawMode={drawMode}
              drawPoints={drawPoints}
              draftEdges={draftEdges}
              lengthUnit={lengthUnit}
              onMoveDrawPoint={handleMoveDrawPoint}
              onInsertDrawPoint={handleInsertDrawPoint}
              liveGps={liveGps}
              rtkFix={rtkFix}
            />
          </GoogleMap>

        {/* Calm Loading State Overlay while Satellite Tiles Initialize */}
        {mapLoadState === 'loading' && (
          <div className="absolute inset-0 z-20 bg-ms-surface-secondary flex flex-col items-center justify-center gap-2.5 p-6 text-center">
            <Loader2 className="w-5 h-5 text-ms-brand animate-spin" />
            <div className="text-[12.5px] font-semibold text-ms-ink">
              Loading satellite basemap…
            </div>
            <p className="text-[11.5px] text-ms-secondary max-w-xs">
              Initializing WGS84 parcel overlays and control markers.
            </p>
            <button
              type="button"
              onClick={() => setMapLoadState('fallback')}
              className="mt-1 px-3 h-7 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover text-[11.5px] font-medium"
            >
              Switch to Offline CAD Vector
            </button>
          </div>
        )}

        {/* Map HUD Overlays (only visible once satellite canvas is ready) */}
        {mapLoadState === 'ready' && (
          <>
            {/* Top-Right North Arrow + Dynamic Scale Bar */}
            <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5 pointer-events-none">
              <div className="bg-ms-surface/95 px-2 py-1.5 flex flex-col items-center text-ms-ink">
                <span className="text-[10px] font-mono font-bold leading-none">N</span>
                <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
                  <polygon points="8,1 13,16 8,12 3,16" fill="currentColor" />
                </svg>
              </div>
              <div className="bg-ms-surface/95 px-2 py-1 text-[10px] font-mono text-ms-ink flex flex-col items-end">
                <span>{scaleBar.label}</span>
                <div
                  style={{ width: `${scaleBar.px}px` }}
                  className="h-1.5 bg-ms-ink mt-0.5"
                />
              </div>
            </div>

            {/* Overlap / Encroachment Alert Banner (real/user parcels only, dismissible) */}
            {overlaps.length > 0 && !overlapDismissed && !subdivisionLots && !drawMode && !rulerMode && (
              <div className="absolute top-3 left-3 max-w-sm bg-ms-error-subtle text-ms-error px-3 py-2 text-[11px] flex items-start gap-2 shadow-sm">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    {overlaps.length} Portfolio Overlap{overlaps.length === 1 ? '' : 's'} Detected
                  </div>
                  <div className="text-[10.5px] opacity-90">{overlaps[0].detail}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setOverlapDismissed(true)}
                  aria-label="Dismiss overlap notice"
                  className="p-0.5 hover:bg-black/10 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Interactive Map Legend Overlay */}
            {showLegend && (
              <div className="absolute bottom-14 right-3 w-64 bg-ms-surface/95 p-3 text-[11px] space-y-1.5 text-ms-ink shadow-sm">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <span className="font-semibold text-ms-ink">Map Legend &amp; Layers</span>
                  <button
                    type="button"
                    onClick={() => setShowLegend(false)}
                    aria-label="Close legend"
                    className="p-0.5 text-ms-muted hover:text-ms-ink"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 bg-[#2f6f55] inline-block shrink-0" />
                  <span>Active Parcel Boundary</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 bg-[#6b7280] inline-block shrink-0" />
                  <span>Neighbor Portfolio Parcels</span>
                </div>
                {overlaps.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 bg-[#dc2626] inline-block shrink-0" />
                    <span>Overlap / Encroachment Alert</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 bg-ms-brand inline-block shrink-0" />
                  <span>Control Beacons ({nearbySurveyPoints.length})</span>
                </div>
                {effectiveLayers.length > 0 && (
                  <div className="pt-1.5 mt-1 space-y-1">
                    <div className="text-[10px] font-semibold text-ms-muted uppercase tracking-wide">
                      GIS Overlays (toggle)
                    </div>
                    {effectiveLayers.map((l) => (
                      <label
                        key={l.id}
                        className="flex items-center gap-2 cursor-pointer hover:text-ms-brand"
                      >
                        <input
                          type="checkbox"
                          checked={l.visible}
                          onChange={() => toggleLayerVisibility(l.id, l.visible)}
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

            {/* Compact On-Map Quick Status HUD during Remote Plotting */}
            {drawMode && (
              <div className="absolute top-3 left-3 bg-ms-surface/95 px-3 py-2 text-xs space-y-1 max-w-sm shadow-sm">
                <div className="font-semibold text-ms-ink flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-ms-warning" />
                  <span>
                    {drawPoints.length} Point{drawPoints.length === 1 ? '' : 's'} ·{' '}
                    {draftEdges.length} Edge{draftEdges.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="text-[11px] text-ms-secondary">
                  {draftStats ? (
                    <span className="tabular-nums text-ms-ink font-medium">
                      Area: {formatArea(draftStats.areaM2, areaUnit)} · Perimeter:{' '}
                      {formatLength(draftStats.perimeterM, lengthUnit)}
                    </span>
                  ) : (
                    'Click corners directly on visible plot boundaries. Drag any P-pin to adjust.'
                  )}
                </div>
                {draftOverlaps.length > 0 && (
                  <div className="flex items-center gap-1.5 px-2 py-1 bg-ms-error-subtle text-ms-error text-[10.5px]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{draftOverlaps[0].detail}</span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={drawPoints.length < 3}
                    onClick={handleCommitDrawnParcel}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-ms-brand text-white text-[11px] font-medium disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save as Plot
                  </button>
                  <button
                    type="button"
                    disabled={drawPoints.length === 0}
                    onClick={() => setDrawPoints((prev) => prev.slice(0, -1))}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-ms-surface-secondary text-ms-ink text-[11px] disabled:opacity-40"
                  >
                    <Undo2 className="w-3 h-3" />
                    Undo
                  </button>
                  {drawPoints.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDrawPoints([])}
                      className="inline-flex items-center gap-1 px-2 py-1 bg-ms-surface-secondary text-ms-secondary hover:text-ms-error text-[11px]"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Ruler Readout */}
            {rulerMode && !drawMode && (
              <div className="absolute top-3 left-3 px-3 py-2 bg-ms-warning-subtle text-ms-warning text-xs flex items-center gap-3 shadow-sm">
                <div className="space-y-0.5">
                  <div className="font-semibold">Satellite Geodesic Ruler</div>
                  {rulerMeasurement ? (
                    <div className="tabular-nums text-[11px] font-medium">
                      Distance: {formatLength(rulerMeasurement.distanceM, lengthUnit)} · Bearing:{' '}
                      {formatBearing(rulerMeasurement.bearingDeg)}
                    </div>
                  ) : (
                    <div className="text-[11px]">
                      {rulerPoints.length === 0
                        ? 'Click two points on the satellite map to measure a WGS84 geodesic leg.'
                        : 'Click a second point to complete measurement.'}
                    </div>
                  )}
                </div>
                {rulerPoints.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRulerPoints([])}
                    className="p-1 hover:bg-ms-surface/50"
                    title="Clear ruler"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Bottom-left CRS Readout & Datum HUD */}
            <div className="absolute bottom-3 left-3 px-2.5 py-1.5 bg-ms-surface/95 text-[11px] text-ms-ink flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCrsMode((m) =>
                    m === 'utm' ? 'arc1960' : m === 'arc1960' ? 'dd' : m === 'dd' ? 'dms' : 'utm'
                  )
                }
                className="inline-flex items-center gap-1.5 tabular-nums hover:text-ms-brand"
                title="Click to cycle CRS display (UTM / Arc 1960 / DD / DMS)"
              >
                <Compass className="w-3.5 h-3.5 text-ms-brand" />
                {crsMode === 'utm' &&
                  `EPSG:${centroidUtm.epsg} · ${centroidUtm.zone}${centroidUtm.hemisphere} ${centroidUtm.easting.toFixed(1)}E ${centroidUtm.northing.toFixed(1)}N`}
                {crsMode === 'arc1960' &&
                  `Arc1960 ${centroidArc.zone}${centroidArc.hemisphere} · ${centroidArc.easting.toFixed(1)}E ${centroidArc.northing.toFixed(1)}N`}
                {crsMode === 'dd' &&
                  `WGS84 ${defaultCenter.lng.toFixed(6)}°E, ${defaultCenter.lat.toFixed(6)}°N`}
                {crsMode === 'dms' &&
                  `${formatDms(defaultCenter.lat, true)} / ${formatDms(defaultCenter.lng, false)}`}
              </button>
              <button
                type="button"
                onClick={handleCopyCrs}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink text-[10.5px]"
                title="Copy centroid coordinates"
              >
                {copiedCoords ? (
                  <>
                    <Check className="w-3 h-3 text-ms-brand" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copy
                  </>
                )}
              </button>
              {setbackM > 0 && setbackResult.areaM2 > 0 && (
                <span className="tabular-nums text-ms-info">
                  | {setbackM}m setback: {formatArea(setbackResult.areaM2, areaUnit)}
                </span>
              )}
              <span className="text-ms-muted hidden md:inline">
                | Basemap reference only — boundaries remain indicative WGS84
              </span>
            </div>
          </>
        )}
        </div>
      </APIProvider>

      {/* Remote Plotting Studio Drawer: Live Points & Geodesic Edges Table + Save as Plot Form */}
      {drawMode && (
        <div className="bg-ms-surface-secondary p-3.5 grid grid-cols-1 xl:grid-cols-12 gap-3 text-[11.5px]">
          {/* Created Points & Geodesic Edges Table */}
          <div className="xl:col-span-7 bg-ms-surface p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-ms-ink">
                  Created Points &amp; Geodesic Edges ({drawPoints.length} points · {draftEdges.length} edges)
                </div>
                <div className="text-[11px] text-ms-secondary">
                  Click satellite imagery to add corners · Drag any P-pin to fine-tune · Click an edge length badge (+) to split an edge.
                </div>
              </div>
              {draftStats && (
                <div className="text-right tabular-nums">
                  <div className="font-semibold text-ms-brand">
                    {formatArea(draftStats.areaM2, areaUnit)}
                  </div>
                  <div className="text-[10.5px] text-ms-secondary">
                    Perimeter {formatLength(draftStats.perimeterM, lengthUnit)}
                  </div>
                </div>
              )}
            </div>

            {drawPoints.length === 0 ? (
              <div className="p-4 bg-ms-surface-secondary text-ms-secondary text-center text-[11.5px]">
                No corner points placed yet. Zoom to a clearly visible plot on the satellite map above and click each boundary corner in order (clockwise or counter-clockwise).
              </div>
            ) : (
              <div className="max-h-52 overflow-y-auto">
                <table className="w-full text-left tabular-nums">
                  <thead className="bg-ms-surface-secondary text-[10.5px] text-ms-muted uppercase">
                    <tr>
                      <th className="py-1.5 px-2">Point</th>
                      <th className="py-1.5 px-2">Latitude, Longitude</th>
                      <th className="py-1.5 px-2">Outgoing Edge</th>
                      <th className="py-1.5 px-2">Length</th>
                      <th className="py-1.5 px-2">Bearing</th>
                      <th className="py-1.5 px-2 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ms-surface-secondary">
                    {drawPoints.map((pt, idx) => {
                      const edge = draftEdges[idx];
                      return (
                        <tr key={`row-${idx}`} className="hover:bg-ms-surface-hover/50">
                          <td className="py-1.5 px-2 font-semibold text-ms-ink">P{idx + 1}</td>
                          <td className="py-1.5 px-2 text-ms-secondary">
                            {pt[1].toFixed(6)}, {pt[0].toFixed(6)}
                          </td>
                          <td className="py-1.5 px-2 text-ms-ink">
                            {edge ? `${edge.fromLabel} → ${edge.toLabel}` : '—'}
                          </td>
                          <td className="py-1.5 px-2 font-medium text-ms-ink">
                            {edge ? formatLength(edge.distanceM, lengthUnit) : '—'}
                          </td>
                          <td className="py-1.5 px-2 text-ms-secondary">
                            {edge ? formatBearing(edge.bearingDeg) : '—'}
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveDrawPoint(idx)}
                              title={`Remove point P${idx + 1}`}
                              className="p-1 text-ms-muted hover:text-ms-error"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Save as Plot Form */}
          <div className="xl:col-span-5 bg-ms-surface p-3 space-y-2.5 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="font-semibold text-ms-ink">Save Remote Plot</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[10.5px] font-medium text-ms-secondary">Plot Name</span>
                  <input
                    type="text"
                    value={remotePlotAlias}
                    onChange={(e) => setRemotePlotAlias(e.target.value)}
                    placeholder={`Remote Plot ${parcels.length + 1}`}
                    className="w-full h-8 px-2.5 bg-ms-surface-secondary text-ms-ink text-[11.5px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10.5px] font-medium text-ms-secondary">
                    Reference / Plot No.
                  </span>
                  <input
                    type="text"
                    value={remotePlotRef}
                    onChange={(e) => setRemotePlotRef(e.target.value)}
                    placeholder="e.g. BLK-E-14"
                    className="w-full h-8 px-2.5 bg-ms-surface-secondary text-ms-ink text-[11.5px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10.5px] font-medium text-ms-secondary">
                    Locality / Area
                  </span>
                  <input
                    type="text"
                    value={remotePlotLocation}
                    onChange={(e) => setRemotePlotLocation(e.target.value)}
                    placeholder="e.g. Ntinda, Kampala"
                    className="w-full h-8 px-2.5 bg-ms-surface-secondary text-ms-ink text-[11.5px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10.5px] font-medium text-ms-secondary">Tenure</span>
                  <select
                    value={remotePlotTenure ?? ''}
                    onChange={(e) =>
                      setRemotePlotTenure(e.target.value as PropertyMetadata['tenure'])
                    }
                    className="w-full h-8 px-2 bg-ms-surface-secondary text-ms-ink text-[11.5px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                  >
                    <option value="">Unspecified</option>
                    <option value="Freehold">Freehold</option>
                    <option value="Mailo">Mailo</option>
                    <option value="Leasehold">Leasehold</option>
                    <option value="Customary">Customary</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[10.5px] font-medium text-ms-secondary">
                  Remote Plotting Notes
                </span>
                <input
                  type="text"
                  value={remotePlotNotes}
                  onChange={(e) => setRemotePlotNotes(e.target.value)}
                  placeholder="Optional boundary notes (e.g. perimeter wall & gate visible on satellite)"
                  className="w-full h-8 px-2.5 bg-ms-surface-secondary text-ms-ink text-[11.5px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                />
              </label>
              <div className="text-[10.5px] text-ms-muted">
                Saved as an indicative WGS84 remote satellite plot (<code>map</code> method). Satellite imagery does not establish a legal boundary without ground beacon verification.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setDrawPoints([]);
                  setDrawMode(false);
                }}
                className="px-3 h-8 bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={drawPoints.length < 3}
                onClick={handleCommitDrawnParcel}
                className="inline-flex items-center gap-1.5 px-4 h-8 bg-ms-brand text-white hover:bg-ms-brand-hover font-medium disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" />
                Save as Plot ({drawPoints.length} pts)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
