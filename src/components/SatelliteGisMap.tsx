import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Layers,
  LocateFixed,
  Maximize2,
  Radio,
  Ruler,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  computeInwardSetbackRing,
  parseNmeaSentence,
  wgs84ToUtm,
} from '../engine/advancedSurvey';
import {
  computeGeodesicLeg,
  formatArea,
  formatBearing,
  formatLength,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import type {
  AreaUnit,
  LengthUnit,
  LocalParcelRecord,
  NmeaFixSummary,
  ParcelRevision,
  Position,
  SubdivisionLot,
  SurveyAnalysis,
} from '../types/parcel';

type GoogleMapType = 'satellite' | 'hybrid' | 'terrain' | 'roadmap';

interface SatelliteGisMapProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  selectedAnalysis: SurveyAnalysis | null;
  compareRevision?: ParcelRevision | null;
  subdivisionLots?: SubdivisionLot[] | null;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  onSelectParcel?: (parcelId: string) => void;
  onClickAddCorner?: (pt: Position) => void;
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

interface OverlayRendererProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  compareRevision: ParcelRevision | null;
  subdivisionLots: SubdivisionLot[] | null;
  setbackRing: Position[];
  fillOpacity: number;
  rulerPoints: Position[];
  liveGps: { lat: number; lng: number; accuracyM: number } | null;
  fitTrigger: number;
  onSelectParcel?: (id: string) => void;
}

const MapGeometryOverlays: React.FC<OverlayRendererProps> = ({
  parcels,
  selectedParcelId,
  compareRevision,
  subdivisionLots,
  setbackRing,
  fillOpacity,
  rulerPoints,
  liveGps,
  fitTrigger,
  onSelectParcel,
}) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const coreLib = useMapsLibrary('core');

  const overlaysRef = useRef<
    (google.maps.Polygon | google.maps.Polyline | google.maps.Circle)[]
  >([]);
  const onSelectRef = useRef(onSelectParcel);
  onSelectRef.current = onSelectParcel;

  // Render parcel polygons, holes, compare revision, setback envelope, subdivision lots & ruler
  useEffect(() => {
    if (!map || !mapsLib) return;

    // Clear previous imperative overlays
    overlaysRef.current.forEach((ov) => ov.setMap(null));
    overlaysRef.current = [];

    const created: (google.maps.Polygon | google.maps.Polyline | google.maps.Circle)[] = [];

    if (subdivisionLots && subdivisionLots.length > 0) {
      for (const lot of subdivisionLots) {
        const path = lot.corners.slice(0, -1).map(([lng, lat]) => ({ lat, lng }));
        const isRoad = lot.kind === 'road';
        const isRes = lot.kind === 'residual';
        const poly = new mapsLib.Polygon({
          paths: [path],
          map,
          strokeColor: isRoad ? '#334155' : isRes ? '#d97706' : '#10b981',
          strokeOpacity: 0.95,
          strokeWeight: isRoad ? 2 : 1.75,
          fillColor: isRoad ? '#94a3b8' : isRes ? '#fbbf24' : '#059669',
          fillOpacity: isRoad ? Math.min(0.75, fillOpacity + 0.25) : fillOpacity,
          clickable: false,
        });
        created.push(poly);
      }
    } else {
      // Unselected parcels
      for (const p of parcels) {
        if (p.id === selectedParcelId) continue;
        const parts = normalizeGeometryToParts(p.revision.geometry);
        for (const polyParts of parts) {
          const paths = polyParts.map((ring) =>
            ring.slice(0, -1).map(([lng, lat]) => ({ lat, lng }))
          );
          const gPoly = new mapsLib.Polygon({
            paths,
            map,
            strokeColor: '#cbd5e1',
            strokeOpacity: 0.85,
            strokeWeight: 1.5,
            fillColor: '#64748b',
            fillOpacity: Math.max(0.08, fillOpacity * 0.5),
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
          const gPoly = new mapsLib.Polygon({
            paths,
            map,
            strokeColor: '#60a5fa',
            strokeOpacity: 0.95,
            strokeWeight: 2,
            fillColor: '#3b82f6',
            fillOpacity: 0.12,
            clickable: false,
          });
          created.push(gPoly);
        }
      }

      // Selected active parcel (with genuine hole cut-outs)
      const active = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0];
      if (active) {
        const parts = normalizeGeometryToParts(active.revision.geometry);
        for (const polyParts of parts) {
          const paths = polyParts.map((ring) =>
            ring.slice(0, -1).map(([lng, lat]) => ({ lat, lng }))
          );
          const gPoly = new mapsLib.Polygon({
            paths,
            map,
            strokeColor: '#34d399',
            strokeOpacity: 1,
            strokeWeight: 2.75,
            fillColor: '#00634f',
            fillOpacity,
            clickable: false,
          });
          created.push(gPoly);

          // Highlight internal exclusion holes with amber outline
          for (let h = 1; h < polyParts.length; h++) {
            const holePath = polyParts[h].map(([lng, lat]) => ({ lat, lng }));
            const holeLine = new mapsLib.Polyline({
              path: holePath,
              map,
              strokeColor: '#fbbf24',
              strokeOpacity: 1,
              strokeWeight: 2.25,
              clickable: false,
            });
            created.push(holeLine);
          }
        }
      }

      // Architectural setback / buildable envelope ring
      if (setbackRing.length >= 4) {
        const setbackPath = setbackRing.map(([lng, lat]) => ({ lat, lng }));
        const setbackLine = new mapsLib.Polyline({
          path: setbackPath,
          map,
          strokeColor: '#38bdf8',
          strokeOpacity: 0.95,
          strokeWeight: 2.25,
          clickable: false,
        });
        created.push(setbackLine);
      }
    }

    // Geodesic satellite ruler line
    if (rulerPoints.length === 2) {
      const line = new mapsLib.Polyline({
        path: rulerPoints.map(([lng, lat]) => ({ lat, lng })),
        map,
        geodesic: true,
        strokeColor: '#f59e0b',
        strokeOpacity: 1,
        strokeWeight: 3,
        clickable: false,
      });
      created.push(line);
    }

    // Live GPS accuracy circle
    if (liveGps) {
      const circle = new mapsLib.Circle({
        center: { lat: liveGps.lat, lng: liveGps.lng },
        radius: Math.max(1, liveGps.accuracyM),
        map,
        strokeColor: '#2563eb',
        strokeOpacity: 0.85,
        strokeWeight: 1.5,
        fillColor: '#3b82f6',
        fillOpacity: 0.18,
        clickable: false,
      });
      created.push(circle);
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
    setbackRing,
    fillOpacity,
    rulerPoints,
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

export const SatelliteGisMap: React.FC<SatelliteGisMapProps> = ({
  parcels,
  selectedParcelId,
  selectedAnalysis,
  compareRevision = null,
  subdivisionLots = null,
  areaUnit,
  lengthUnit,
  onSelectParcel,
  onClickAddCorner,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const [mapType, setMapType] = useState<GoogleMapType>('hybrid');
  const [fillOpacity, setFillOpacity] = useState(0.28);
  const [showCornerPins, setShowCornerPins] = useState(true);
  const [setbackM, setSetbackM] = useState<number>(0);
  const [rulerMode, setRulerMode] = useState(false);
  const [rulerPoints, setRulerPoints] = useState<Position[]>([]);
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

  const centroidUtm = useMemo(() => {
    return wgs84ToUtm(defaultCenter.lng, defaultCenter.lat);
  }, [defaultCenter]);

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

  if (!apiKey) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[460px] bg-slate-50 border border-slate-200 rounded-lg p-8 text-center space-y-2">
        <Layers className="w-6 h-6 text-slate-400" />
        <div className="text-sm font-semibold text-[#122E26]">
          Google Maps Satellite Key Not Configured
        </div>
        <p className="text-xs text-slate-600 max-w-md">
          Satellite imagery requires <code>VITE_GOOGLE_MAPS_API_KEY</code>. Switch to the offline
          Survey Grid vector plan to inspect boundaries without network tiles.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Satellite & GIS Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md" role="group" aria-label="Satellite basemap">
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
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                mapType === m.id
                  ? 'bg-white text-[#122E26] shadow-xs'
                  : 'text-slate-600 hover:text-[#122E26]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {!subdivisionLots && (
            <label className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] border border-slate-200 rounded-md text-slate-700 bg-white">
              <Shield className="w-3.5 h-3.5 text-sky-700" />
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
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${
              showCornerPins
                ? 'bg-[#122E26] text-white border-[#122E26]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Pins
          </button>

          <button
            type="button"
            onClick={() => {
              setRulerMode((m) => !m);
              if (rulerMode) setRulerPoints([]);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${
              rulerMode
                ? 'bg-amber-700 text-white border-amber-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            {rulerMode ? 'Ruler On' : 'Ruler'}
          </button>

          <button
            type="button"
            onClick={toggleLiveGps}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${
              gpsActive
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <LocateFixed className="w-3.5 h-3.5" />
            {gpsActive ? 'GPS Live' : 'My GPS'}
          </button>

          <button
            type="button"
            onClick={() => setShowRtkDrawer((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${
              showRtkDrawer || rtkFix
                ? 'bg-[#00634F] text-white border-[#00634F]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            RTK / NMEA
          </button>

          <button
            type="button"
            onClick={() => setFitTrigger((n) => n + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            title="Fit parcel boundary"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Fit
          </button>
        </div>
      </div>

      {/* Optional RTK / NMEA-0183 GNSS Telemetry Drawer */}
      {showRtkDrawer && (
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-[#122E26]">
              External GNSS / RTK NMEA-0183 Receiver Decoder ($GPGGA / $GNGGA)
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-600">
              <span>Fill opacity:</span>
              <input
                type="range"
                min={0.08}
                max={0.65}
                step={0.05}
                value={fillOpacity}
                onChange={(e) => setFillOpacity(Number(e.target.value))}
                className="w-20 accent-[#00634F]"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={nmeaInput}
              onChange={(e) => setNmeaInput(e.target.value)}
              placeholder="$GNGGA,..."
              className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded bg-white font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={handleParseNmea}
              className="px-3 py-1.5 rounded bg-[#00634F] text-white font-medium hover:bg-[#004D3D] whitespace-nowrap shrink-0"
            >
              Decode & Plot Fix
            </button>
            {rtkFix && (
              <button
                type="button"
                onClick={() => setRtkFix(null)}
                className="px-2.5 py-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          {rtkFix && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 font-mono text-[11px] tabular-nums">
              <div className="p-2 bg-white border border-slate-200 rounded">
                <div className="text-slate-500">Fix Mode</div>
                <div className="font-semibold text-[#00634F]">{rtkFix.fixQuality}</div>
              </div>
              <div className="p-2 bg-white border border-slate-200 rounded">
                <div className="text-slate-500">Satellites / HDOP</div>
                <div className="font-semibold text-[#122E26]">
                  {rtkFix.satellites} SV · {rtkFix.hdop ?? '—'}
                </div>
              </div>
              <div className="p-2 bg-white border border-slate-200 rounded">
                <div className="text-slate-500">Est. Horiz. σ</div>
                <div className="font-semibold text-[#122E26]">±{rtkFix.estimatedAccuracyM} m</div>
              </div>
              <div className="p-2 bg-white border border-slate-200 rounded">
                <div className="text-slate-500">Altitude (MSL)</div>
                <div className="font-semibold text-[#122E26]">
                  {rtkFix.altitudeM !== null ? `${rtkFix.altitudeM.toFixed(2)} m` : '—'}
                </div>
              </div>
              <div className="p-2 bg-white border border-slate-200 rounded">
                <div className="text-slate-500">WGS84 Position</div>
                <div className="font-semibold text-[#122E26] truncate">
                  {rtkFix.lat.toFixed(6)}, {rtkFix.lon.toFixed(6)}
                </div>
              </div>
            </div>
          )}

          {gpsError && <div className="text-red-700 text-[11px]">{gpsError}</div>}
        </div>
      )}

      {/* Map Viewport (explicit min-height per CF2) */}
      <div className="relative flex-1 min-h-[460px] w-full">
        <APIProvider apiKey={apiKey} language="en" region="UG">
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
            style={{ width: '100%', height: '100%', minHeight: '460px' }}
            onClick={(ev) => {
              const latLng = ev.detail.latLng;
              if (!latLng) return;
              const pos: Position = [latLng.lng, latLng.lat];
              if (rulerMode) {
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
              setbackRing={setbackResult.ring}
              fillOpacity={fillOpacity}
              rulerPoints={rulerPoints}
              liveGps={liveGps}
              fitTrigger={fitTrigger}
              onSelectParcel={onSelectParcel}
            />

            {/* Corner Beacon AdvancedMarkers */}
            {showCornerPins &&
              !subdivisionLots &&
              selectedAnalysis?.edges.slice(0, 60).map((edge) => (
                <AdvancedMarker
                  key={edge.id}
                  position={{ lat: edge.latitude, lng: edge.longitude }}
                  title={`Corner ${edge.sequence} (${edge.longitude.toFixed(6)}, ${edge.latitude.toFixed(6)})`}
                >
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[9.5px] font-mono font-semibold border shadow-xs ${
                      edge.ringKind === 'hole'
                        ? 'bg-amber-100 border-amber-700 text-amber-950'
                        : 'bg-white border-[#00634F] text-[#122E26]'
                    }`}
                  >
                    {edge.sequence}
                  </div>
                </AdvancedMarker>
              ))}

            {/* Live Browser GPS AdvancedMarker */}
            {liveGps && (
              <AdvancedMarker
                position={{ lat: liveGps.lat, lng: liveGps.lng }}
                title={`Live GNSS (±${liveGps.accuracyM.toFixed(1)} m)`}
              >
                <div className="px-2 py-0.5 rounded bg-blue-700 text-white text-[10px] font-mono font-semibold border border-white shadow-sm">
                  GPS ±{liveGps.accuracyM.toFixed(1)}m
                </div>
              </AdvancedMarker>
            )}

            {/* External RTK NMEA Beacon AdvancedMarker */}
            {rtkFix && (
              <AdvancedMarker
                position={{ lat: rtkFix.lat, lng: rtkFix.lon }}
                title={`${rtkFix.fixQuality} · ${rtkFix.satellites} SV`}
              >
                <div className="px-2 py-0.5 rounded bg-[#00634F] text-white text-[10px] font-mono font-semibold border border-white shadow-sm">
                  {rtkFix.fixQuality}
                </div>
              </AdvancedMarker>
            )}
          </GoogleMap>
        </APIProvider>

        {/* Bottom-left GIS Datum & Setback HUD */}
        <div className="absolute bottom-3 left-3 px-3 py-2 rounded-md bg-white/95 border border-slate-200 text-[11px] text-[#122E26] flex flex-wrap items-center gap-3 shadow-xs">
          <span className="inline-flex items-center gap-1.5 font-mono">
            <Compass className="w-3.5 h-3.5 text-[#00634F]" />
            EPSG:{centroidUtm.epsg} · Zone {centroidUtm.zone}
            {centroidUtm.hemisphere}
          </span>
          {setbackM > 0 && setbackResult.areaM2 > 0 && (
            <>
              <span className="text-slate-300">|</span>
              <span className="font-mono tabular-nums text-sky-900">
                {setbackM} m setback buildable: {formatArea(setbackResult.areaM2, areaUnit)}
              </span>
            </>
          )}
          <span className="text-slate-300">|</span>
          <span className="text-slate-600">
            Satellite basemap reference only — boundaries remain indicative WGS84
          </span>
        </div>

        {/* Ruler Readout */}
        {rulerMode && (
          <div className="absolute top-3 left-3 px-3 py-2 rounded-md border border-amber-300 bg-amber-50 text-amber-950 text-xs flex items-center gap-3 shadow-xs">
            <div className="space-y-0.5">
              <div className="font-medium">Satellite Geodesic Ruler</div>
              {rulerMeasurement ? (
                <div className="font-mono tabular-nums text-[11px]">
                  Distance: {formatLength(rulerMeasurement.distanceM, lengthUnit)} · Bearing:{' '}
                  {formatBearing(rulerMeasurement.bearingDeg)}
                </div>
              ) : (
                <div className="text-[11px] text-amber-800">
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
                className="p-1 rounded hover:bg-amber-200/60 text-amber-900"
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
