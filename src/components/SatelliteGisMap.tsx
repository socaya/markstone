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
  Crosshair,
  Expand,
  Layers,
  Loader2,
  LocateFixed,
  Maximize2,
  Minimize2,
  PenTool,
  Radio,
  RefreshCw,
  Ruler,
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
  SubdivisionLot,
  SurveyAnalysis,
  SurveyPointRecord,
} from '../types/parcel';
import { ParcelVectorCanvas } from './ParcelVectorCanvas';

type GoogleMapType = 'satellite' | 'hybrid' | 'terrain' | 'roadmap';
type CrsReadoutMode = 'utm' | 'arc1960' | 'dd' | 'dms';
type MapLoadState = 'loading' | 'ready' | 'fallback';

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
  onSelectParcel?: (parcelId: string) => void;
  onClickAddCorner?: (pt: Position) => void;
  onCreateDrawnParcel?: (ring: Position[]) => void;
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
  drawPoints: Position[];
  liveGps: { lat: number; lng: number; accuracyM: number } | null;
  fitTrigger: number;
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
  drawPoints,
  liveGps,
  fitTrigger,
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

  // Fit bounds when selected parcel or fit trigger changes
  useEffect(() => {
    if (!map || !coreLib) return;
    const active = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0];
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
  }, [map, coreLib, selectedParcelId, fitTrigger, parcels]);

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
  drawPoints: Position[];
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
  drawPoints,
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
      {/* Corner Beacon Markers (only at detailed zoom >= 15 to avoid visual clutter) */}
      {showCornerPins &&
        !subdivisionLots &&
        mapZoom >= 15 &&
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

      {/* Drawn Parcel Draft Vertex Pins */}
      {drawPoints.map((pt, idx) => (
        <AdvancedMarker key={`draft-${idx}`} position={{ lat: pt[1], lng: pt[0] }}>
          <div className="w-5 h-5 bg-amber-600 text-white flex items-center justify-center text-[10px] font-mono font-bold shadow-sm">
            {idx + 1}
          </div>
        </AdvancedMarker>
      ))}

      {/* Live Browser GPS Marker */}
      {liveGps && (
        <AdvancedMarker
          position={{ lat: liveGps.lat, lng: liveGps.lng }}
          title={`Live GNSS (±${liveGps.accuracyM.toFixed(1)} m)`}
        >
          <div className="px-2 py-0.5 bg-blue-700 text-white text-[10px] font-mono font-semibold shadow-sm">
            GPS ±{liveGps.accuracyM.toFixed(1)}m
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
  onSelectParcel,
  onClickAddCorner,
  onCreateDrawnParcel,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();

  const [mapType, setMapType] = useState<GoogleMapType>('hybrid');
  const [fillOpacity, setFillOpacity] = useState(0.28);
  const [showCornerPins, setShowCornerPins] = useState(true);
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
  const [fitTrigger, setFitTrigger] = useState(0);

  // Live Browser GNSS & External NMEA-0183 RTK Receiver State
  const [gpsActive, setGpsActive] = useState(false);
  const [liveGps, setLiveGps] = useState<{ lat: number; lng: number; accuracyM: number } | null>(
    null
  );
  const [gpsError, setGpsError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const [showRtkDrawer, setShowRtkDrawer] = useState(false);
  const [nmeaInput, setNmeaInput] = useState(SAMPLE_RTK_NMEA);
  const [rtkFix, setRtkFix] = useState<NmeaFixSummary | null>(null);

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

  // Detect Google Maps auth failure or silent load timeout and switch seamlessly to offline CAD Vector
  useEffect(() => {
    if (!apiKey) {
      setMapLoadState('fallback');
      return;
    }
    if (mapLoadState !== 'loading') return;

    const win = window as unknown as { gm_authFailure?: () => void };
    const prevAuthFailure = win.gm_authFailure;
    win.gm_authFailure = () => {
      setMapLoadState('fallback');
      prevAuthFailure?.();
    };

    const timeoutId = window.setTimeout(() => {
      setMapLoadState((prev) => (prev === 'loading' ? 'fallback' : prev));
    }, 6500);

    return () => {
      window.clearTimeout(timeoutId);
      win.gm_authFailure = prevAuthFailure;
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

  const toggleLiveGps = () => {
    if (gpsActive) {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setGpsActive(false);
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsError('Browser Geolocation API is unavailable in this environment.');
      return;
    }
    setGpsError(null);
    setGpsActive(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setLiveGps({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        });
      },
      (err) => {
        setGpsError(err.message || 'Location access denied.');
        setGpsActive(false);
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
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
  };

  const handleCommitDrawnParcel = () => {
    if (drawPoints.length < 3 || !onCreateDrawnParcel) return;
    onCreateDrawnParcel([...drawPoints, drawPoints[0]]);
    setDrawPoints([]);
    setDrawMode(false);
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
          selectedEdgeId={null}
          focusPartIndex={null}
          lengthUnit={lengthUnit}
          onSelectParcel={(id) => onSelectParcel?.(id)}
          onSelectEdge={() => {}}
          onClearFocusPart={() => {}}
        />
      </div>
    );
  }

  const visibleLayerCount = mapLayers.filter((l) => l.visible).length;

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
            onClick={() => setShowCornerPins((v) => !v)}
            className={`px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
              showCornerPins
                ? 'bg-ms-ink text-white'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            Pins
          </button>

          {nearbySurveyPoints.length > 0 && (
            <button
              type="button"
              onClick={() => setShowControlPoints((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
                showControlPoints
                  ? 'bg-ms-brand text-white'
                  : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              Beacons ({nearbySurveyPoints.length})
            </button>
          )}

          {onCreateDrawnParcel && !subdivisionLots && (
            <button
              type="button"
              onClick={() => {
                setDrawMode((d) => !d);
                if (drawMode) setDrawPoints([]);
                setRulerMode(false);
              }}
              className={`inline-flex items-center gap-1 px-2 h-7 text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
                drawMode
                  ? 'bg-ms-warning text-white'
                  : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
              }`}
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
            title="Fit parcel boundary"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Fit
          </button>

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
            {rtkFix && (
              <button
                type="button"
                onClick={() => setRtkFix(null)}
                className="px-2.5 h-8 bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          {rtkFix && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1 font-mono text-[11px] tabular-nums">
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted font-sans">Fix Mode</div>
                <div className="font-semibold text-ms-brand">{rtkFix.fixQuality}</div>
              </div>
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted font-sans">Satellites / HDOP</div>
                <div className="font-semibold text-ms-ink">
                  {rtkFix.satellites} SV · {rtkFix.hdop ?? '—'}
                </div>
              </div>
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted font-sans">Est. Horiz. σ</div>
                <div className="font-semibold text-ms-ink">±{rtkFix.estimatedAccuracyM} m</div>
              </div>
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted font-sans">Altitude (MSL)</div>
                <div className="font-semibold text-ms-ink">
                  {rtkFix.altitudeM !== null ? `${rtkFix.altitudeM.toFixed(2)} m` : '—'}
                </div>
              </div>
              <div className="p-2 bg-ms-surface">
                <div className="text-ms-muted font-sans">WGS84 Position</div>
                <div className="font-semibold text-ms-ink truncate">
                  {rtkFix.lat.toFixed(6)}, {rtkFix.lon.toFixed(6)}
                </div>
              </div>
            </div>
          )}

          {gpsError && <div className="text-ms-error text-[11px]">{gpsError}</div>}
        </div>
      )}

      {/* Explicit-Height Map Viewport */}
      <div
        className={`relative w-full bg-ms-surface-secondary ${
          isFullscreen ? 'flex-1 min-h-0' : 'h-[520px]'
        }`}
      >
        <APIProvider
          key={retryKey}
          apiKey={apiKey}
          language="en"
          region="UG"
          onError={() => setMapLoadState('fallback')}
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
              parcels={parcels}
              selectedParcelId={selectedParcelId}
              compareRevision={compareRevision}
              subdivisionLots={subdivisionLots}
              mapLayers={mapLayers}
              overlapParcelIds={overlapParcelIds}
              setbackRing={setbackResult.ring}
              fillOpacity={fillOpacity}
              rulerPoints={rulerPoints}
              drawPoints={drawPoints}
              liveGps={liveGps}
              fitTrigger={fitTrigger}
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
              drawPoints={drawPoints}
              liveGps={liveGps}
              rtkFix={rtkFix}
            />
          </GoogleMap>
        </APIProvider>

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

            {/* Map Legend Overlay */}
            {showLegend && (
              <div className="absolute bottom-14 right-3 w-56 bg-ms-surface/95 p-2.5 text-[11px] space-y-1.5 text-ms-ink shadow-sm">
                <div className="font-semibold text-ms-ink">Map Legend</div>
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
                {mapLayers
                  .filter((l) => l.visible)
                  .map((l) => (
                    <div key={l.id} className="flex items-center gap-2 truncate">
                      <span
                        className="w-3 h-3 inline-block shrink-0"
                        style={{ backgroundColor: l.color }}
                      />
                      <span className="truncate">{l.name}</span>
                    </div>
                  ))}
              </div>
            )}

            {/* Direct Polygon Draw HUD */}
            {drawMode && (
              <div className="absolute top-3 left-3 bg-ms-surface/95 px-3 py-2 text-xs space-y-1.5 max-w-md shadow-sm">
                <div className="font-semibold text-ms-ink flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-ms-warning" />
                  Direct Map Parcel Digitizing ({drawPoints.length} corners)
                </div>
                <div className="text-[11px] text-ms-secondary">
                  {draftStats ? (
                    <span className="font-mono text-ms-ink">
                      Area: {formatArea(draftStats.areaM2, areaUnit)} · Perimeter:{' '}
                      {formatLength(draftStats.perimeterM, lengthUnit)}
                    </span>
                  ) : (
                    'Click at least 3 corners on the satellite map to form a parcel.'
                  )}
                </div>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={drawPoints.length < 3}
                    onClick={handleCommitDrawnParcel}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-ms-brand text-white text-[11px] font-medium disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save Parcel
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
                  <button
                    type="button"
                    onClick={() => {
                      setDrawPoints([]);
                      setDrawMode(false);
                    }}
                    className="px-2 py-1 bg-ms-surface-secondary text-ms-secondary text-[11px]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Ruler Readout */}
            {rulerMode && !drawMode && (
              <div className="absolute top-3 left-3 px-3 py-2 bg-ms-warning-subtle text-ms-warning text-xs flex items-center gap-3 shadow-sm">
                <div className="space-y-0.5">
                  <div className="font-semibold">Satellite Geodesic Ruler</div>
                  {rulerMeasurement ? (
                    <div className="font-mono tabular-nums text-[11px]">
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
            <div className="absolute bottom-3 left-3 px-2.5 py-1.5 bg-ms-surface/95 text-[11px] text-ms-ink flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setCrsMode((m) =>
                    m === 'utm' ? 'arc1960' : m === 'arc1960' ? 'dd' : m === 'dd' ? 'dms' : 'utm'
                  )
                }
                className="inline-flex items-center gap-1.5 font-mono hover:text-ms-brand"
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
              {setbackM > 0 && setbackResult.areaM2 > 0 && (
                <span className="font-mono tabular-nums text-ms-info">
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
    </div>
  );
};
