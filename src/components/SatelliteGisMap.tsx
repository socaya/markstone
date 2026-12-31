import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Crosshair,
  Edit3,
  Expand,
  Hand,
  Layers,
  LayoutGrid,
  Loader2,
  LocateFixed,
  Lock,
  Magnet,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Navigation,
  PenTool,
  Plus,
  Radio,
  RefreshCw,
  RotateCw,
  Route,
  Ruler,
  Scan,
  Scissors,
  Shield,
  ShieldCheck,
  Square,
  Trash2,
  Triangle,
  Undo2,
  X,
} from 'lucide-react';
import {
  computeInwardSetbackRing,
  formatDms,
  parseNmeaSentence,
  wgs84ToUtm,
} from '../engine/advancedSurvey';
import {
  analyzePortfolioOverlaps,
  wgs84ToArc1960Utm,
  type ParcelOverlapFinding,
} from '../engine/geodesyTools';
import {
  buildSavedRevisionFromSession,
  clearEditorRecoveryDraft,
  commitDragGesture,
  createBoundaryEditSession,
  insertPointOnBoundaryEdge,
  loadEditorRecoveryDraft,
  offsetBoundaryEdgeParallel,
  projectPointerToEdgeOffset,
  saveEditorRecoveryDraft,
  snapshotToParts,
  type BoundaryEdgeRef,
  type BoundaryEditSession,
  type EditableVertexSnapshot,
  type PersistedVertexLockMeta,
} from '../engine/boundaryEditor';
import {
  formatAccuracyLabel,
  formatFixAge,
  isLocationFixApproximate,
  isLocationFixStale,
  loadLocationStartupPreference,
  loadSavedMapView,
  queryBrowserLocationPermission,
  resolveInitialCameraIntent,
  saveLocationStartupPreference,
  saveMapView,
  sharedGeolocationController,
  shouldMoveCameraForFix,
  zoomForFixAccuracy,
  type CameraIntent,
  type LiveLocationFix,
  type LocationFailureInfo,
  type LocationMode,
  type LocationPermissionState,
  type LocationStartupPreference,
} from '../engine/locationService';
import {
  UGANDA_PLOT_PRESETS,
  UGANDA_ROAD_WIDTHS,
  buildRoadCorridorFromCenterline,
  checkCandidateRingOverlaps,
  generateStandardPlotRing,
  snapPointToNeighborBoundaries,
  trimOverlapAgainstPortfolio,
} from '../engine/plotStandards';
import {
  computePrimaryMarkstoneTie,
  isPrimaryMarkstonePoint,
} from '../engine/ugandaSurveyStandards';
import {
  METRES_PER_FOOT,
  computeGeodesicLeg,
  computeRingGeodesic,
  formatArea,
  formatBearing,
  formatLength,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import { ContextMenuButton, type ContextMenuItem } from './ui/ContextMenu';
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
import { BoundaryEditorPanel } from './BoundaryEditorPanel';
import { ParcelVectorCanvas } from './ParcelVectorCanvas';
import { SatellitePlaceSearch } from './SatellitePlaceSearch';
import { InfoHint } from './ui/DesignSystem';

type GoogleMapType = 'satellite' | 'hybrid' | 'terrain' | 'roadmap';
type CrsReadoutMode = 'utm' | 'arc1960' | 'dd' | 'dms';
type MapLoadState = 'loading' | 'ready' | 'fallback';
type RemotePlotToolMode = 'trace' | 'standard' | 'road';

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
  /** True when opened from a specific plot/parcel/survey deep-link (explicit target wins over auto-location — L01/L07) */
  hasExplicitTarget?: boolean;
  workspaceId?: string;
  accountKey?: string;
  onSelectParcel?: (parcelId: string) => void;
  onClickAddCorner?: (pt: Position) => void;
  onCreateDrawnParcel?: (ring: Position[], meta?: RemotePlotMetadata) => void;
  onSaveRoadLayer?: (layer: MapLayerRecord) => void;
  onSaveEditedParcel?: (
    parcelId: string,
    revision: ParcelRevision,
    vertexMeta: PersistedVertexLockMeta[]
  ) => void;
  selectedEdgeId?: string | null;
  onSelectEdge?: (edgeId: string | null) => void;
  embeddedExplorer?: boolean;
  darkTheme?: boolean;
  showCornerLabels?: boolean;
  externalMapType?: GoogleMapType;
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
  overlapFindings: ParcelOverlapFinding[];
  editSession: BoundaryEditSession | null;
  setbackRing: Position[];
  fillOpacity: number;
  rulerPoints: Position[];
  drawMode: boolean;
  drawPoints: Position[];
  roadPoints: Position[];
  roadCorridorRing: Position[];
  mapLockedForEdit: boolean;
  mapInteractionMode: 'select' | 'pan' | 'edit';
  selectedEdges: CornerEdgeRow[];
  selectedEdgeId?: string | null;
  onSelectBoundaryEdge?: (edge: CornerEdgeRow) => void;
  primaryTie?: { from: Position; to: Position; code: string } | null;
  liveGps: LiveLocationFix | null;
  mapType: GoogleMapType;
  fitTrigger: number;
  fitAllTrigger: number;
  allowInitialParcelFit: boolean;
  zoomAction: { seq: number; delta: number };
  panTarget: { seq: number; lat: number; lng: number; zoom?: number } | null;
  onSelectParcel?: (id: string) => void;
  onZoomChange?: (zoom: number) => void;
  onUserPan?: (center: { lat: number; lng: number }, zoom: number) => void;
  onMapReady?: () => void;
}

const MapGeometryOverlays: React.FC<OverlayRendererProps> = ({
  parcels,
  selectedParcelId,
  compareRevision,
  subdivisionLots,
  mapLayers,
  overlapParcelIds,
  overlapFindings,
  editSession,
  setbackRing,
  fillOpacity,
  rulerPoints,
  drawMode,
  drawPoints,
  roadPoints,
  roadCorridorRing,
  mapLockedForEdit,
  mapInteractionMode,
  selectedEdges,
  selectedEdgeId = null,
  onSelectBoundaryEdge,
  primaryTie,
  liveGps,
  mapType,
  fitTrigger,
  fitAllTrigger,
  allowInitialParcelFit,
  zoomAction,
  panTarget,
  onSelectParcel,
  onZoomChange,
  onUserPan,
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
  const onUserPanRef = useRef(onUserPan);
  onUserPanRef.current = onUserPan;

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
    const dragListener = map.addListener('dragstart', () => {
      const c = map.getCenter();
      const z = map.getZoom() ?? 17;
      if (c && onUserPanRef.current) {
        onUserPanRef.current({ lat: c.lat(), lng: c.lng() }, z);
      }
    });
    const dragEndListener = map.addListener('dragend', () => {
      const c = map.getCenter();
      const z = map.getZoom() ?? 17;
      if (c && onUserPanRef.current) {
        onUserPanRef.current({ lat: c.lat(), lng: c.lng() }, z);
      }
    });
    return () => {
      tilesListener.remove();
      idleListener.remove();
      zoomListener.remove();
      dragListener.remove();
      dragEndListener.remove();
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
              strokeColor: layer.color || '#2354AC',
              strokeOpacity: Math.min(1, layer.opacity + 0.25),
              strokeWeight: 1.75,
              fillColor: layer.color || '#2354AC',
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
              strokeColor: layer.color || '#2354AC',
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
              strokeColor: layer.color || '#2354AC',
              strokeOpacity: 1,
              strokeWeight: 1.5,
              fillColor: layer.color || '#2354AC',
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
            strokeColor: isRoad ? '#374151' : isRes ? '#B44200' : '#35662C',
            strokeOpacity: 0.95,
            strokeWeight: isRoad ? 2 : 1.75,
            fillColor: isRoad ? '#9ca3af' : isRes ? '#FF6500' : '#35662C',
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
              fillColor: '#2354AC',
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
              fillColor: isOverlapping ? '#AD2637' : '#35662C',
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

      // Active interactive boundary edit preview (live rings replace selected parcel while editing)
      if (editSession) {
        const editParts = snapshotToParts(editSession.present);
        for (const polyParts of editParts) {
          const paths = polyParts.map((ring) =>
            ring.slice(0, -1).map(([lng, lat]) => ({ lat, lng }))
          );
          created.push(
            new mapsLib.Polygon({
              paths,
              map,
              strokeColor: '#2354AC',
              strokeOpacity: 1,
              strokeWeight: 3,
              fillColor: '#2354AC',
              fillOpacity: 0.2,
              clickable: false,
            })
          );
        }
      }

      // Restrained exact clipped overlap intersection highlight (V3.0 G03/G14)
      for (const f of overlapFindings) {
        for (const polyParts of f.intersectionParts) {
          const paths = polyParts.map((ring) =>
            ring.slice(0, -1).map(([lng, lat]) => ({ lat, lng }))
          );
          if (paths.length === 0 || paths[0].length < 3) continue;
          created.push(
            new mapsLib.Polygon({
              paths,
              map,
              strokeColor: '#dc2626',
              strokeOpacity: 0.95,
              strokeWeight: 2,
              fillColor: '#dc2626',
              fillOpacity: 0.32,
              clickable: false,
              zIndex: 25,
            })
          );
        }
      }

      // Setback ring
      if (setbackRing.length >= 4) {
        created.push(
          new mapsLib.Polyline({
            path: setbackRing.map(([lng, lat]) => ({ lat, lng })),
            map,
            strokeColor: '#2354AC',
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
            strokeColor: '#FF6500',
            strokeOpacity: 1,
            strokeWeight: 2.5,
            fillColor: '#FF6500',
            fillOpacity: 0.25,
            clickable: false,
          })
        );
      } else {
        created.push(
          new mapsLib.Polyline({
            path,
            map,
            strokeColor: '#FF6500',
            strokeOpacity: 1,
            strokeWeight: 2.5,
            clickable: false,
          })
        );
      }
    }

    // Active Marked Road Reserve Draft (Polygon corridor + centerline)
    if (roadCorridorRing.length >= 4) {
      created.push(
        new mapsLib.Polygon({
          paths: [roadCorridorRing.slice(0, -1).map(([lng, lat]) => ({ lat, lng }))],
          map,
          strokeColor: '#334155',
          strokeOpacity: 0.95,
          strokeWeight: 2,
          fillColor: '#475569',
          fillOpacity: 0.45,
          clickable: false,
          zIndex: 20,
        })
      );
    }
    if (roadPoints.length >= 2) {
      created.push(
        new mapsLib.Polyline({
          path: roadPoints.map(([lng, lat]) => ({ lat, lng })),
          map,
          strokeColor: '#FF6500',
          strokeOpacity: 1,
          strokeWeight: 2.5,
          clickable: false,
          zIndex: 22,
        })
      );
    }

    // Primary Markstone Reference Tie Line (geodesic tie from official control station to parcel P1)
    if (primaryTie && !subdivisionLots) {
      created.push(
        new mapsLib.Polyline({
          path: [
            { lat: primaryTie.from[1], lng: primaryTie.from[0] },
            { lat: primaryTie.to[1], lng: primaryTie.to[0] },
          ],
          map,
          geodesic: true,
          strokeColor: '#191F24',
          strokeOpacity: 0.9,
          strokeWeight: 2,
          icons: [
            {
              icon: {
                path: 'M 0,-1 0,1',
                strokeOpacity: 1,
                strokeColor: '#2354AC',
                scale: 2.5,
              },
              offset: '0',
              repeat: '12px',
            },
          ],
          clickable: false,
          zIndex: 18,
        })
      );
    }

    // Geodesic satellite ruler line
    if (rulerPoints.length === 2) {
      created.push(
        new mapsLib.Polyline({
          path: rulerPoints.map(([lng, lat]) => ({ lat, lng })),
          map,
          geodesic: true,
          strokeColor: '#FF6500',
          strokeOpacity: 1,
          strokeWeight: 3,
          clickable: false,
        })
      );
    }

    // Selectable Boundary Edge Overlays for Selected Parcel (clickable in Select & Pan modes)
    if (!drawMode && !editSession && !subdivisionLots && selectedEdges.length > 0) {
      const edgesByRing = new Map<string, CornerEdgeRow[]>();
      for (const e of selectedEdges) {
        const key = `${e.partIndex}:${e.ringIndex}`;
        const list = edgesByRing.get(key) ?? [];
        list.push(e);
        edgesByRing.set(key, list);
      }
      for (const ringEdges of edgesByRing.values()) {
        for (let i = 0; i < ringEdges.length; i++) {
          const from = ringEdges[i];
          const to = ringEdges[(i + 1) % ringEdges.length];
          const isSelectedEdge = Boolean(selectedEdgeId && from.id === selectedEdgeId);
          const edgePoly = new mapsLib.Polyline({
            path: [
              { lat: from.latitude, lng: from.longitude },
              { lat: to.latitude, lng: to.longitude },
            ],
            map,
            geodesic: true,
            strokeColor: isSelectedEdge ? '#FF6500' : '#2354AC',
            strokeOpacity: isSelectedEdge ? 1 : mapInteractionMode === 'select' ? 0.55 : 0.01,
            strokeWeight: isSelectedEdge ? 4.5 : 8,
            clickable: true,
            zIndex: isSelectedEdge ? 26 : 16,
          });
          edgePoly.addListener('click', () => {
            onSelectBoundaryEdge?.(from);
          });
          created.push(edgePoly);
        }
      }
    }

    // Live GPS accuracy circle in metres (L02/L03)
    if (liveGps) {
      const isApprox = isLocationFixApproximate(liveGps);
      created.push(
        new mapsLib.Circle({
          center: { lat: liveGps.lat, lng: liveGps.lng },
          radius: Math.max(1, liveGps.accuracyM),
          map,
          strokeColor: isApprox ? '#FF6500' : '#2354AC',
          strokeOpacity: 0.85,
          strokeWeight: 1.5,
          fillColor: isApprox ? '#FF6500' : '#2354AC',
          fillOpacity: isApprox ? 0.14 : 0.18,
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
    overlapFindings,
    editSession,
    setbackRing,
    fillOpacity,
    rulerPoints,
    drawMode,
    drawPoints,
    roadPoints,
    roadCorridorRing,
    liveGps,
    mapInteractionMode,
    selectedEdges,
    selectedEdgeId,
    onSelectBoundaryEdge,
  ]);

  // Keep Google Maps tile layer (satellite / hybrid / terrain / roadmap) strictly synced
  useEffect(() => {
    if (!map) return;
    map.setMapTypeId(mapType);
  }, [map, mapType]);

  // Enforce Select vs Pan vs Edit/Draw drag behavior cleanly so Select never stays stuck in Pan mode
  useEffect(() => {
    if (!map) return;
    const isSelectMode = mapInteractionMode === 'select' && !drawMode && !editSession;
    map.setOptions({
      draggable: !mapLockedForEdit && !isSelectMode,
      scrollwheel: true,
      draggableCursor: drawMode
        ? 'crosshair'
        : isSelectMode || mapLockedForEdit
          ? 'default'
          : 'grab',
      disableDoubleClickZoom: mapLockedForEdit || drawMode,
    });
    return () => {
      map.setOptions({
        draggable: true,
        draggableCursor: null,
        disableDoubleClickZoom: false,
      });
    };
  }, [map, drawMode, editSession, mapLockedForEdit, mapInteractionMode]);

  // Auto-zoom & center selected plot cleanly within screen (with comfortable padding & zoom <= 20 cap)
  const lastFitParcelRef = useRef<string | null>(null);
  useEffect(() => {
    if (!map || !coreLib) return;
    const isExplicitFitClick = fitTrigger > 0;
    const parcelChanged = lastFitParcelRef.current !== null && lastFitParcelRef.current !== selectedParcelId;
    const isInitialMount = lastFitParcelRef.current === null;
    lastFitParcelRef.current = selectedParcelId;
    if (!isExplicitFitClick && !parcelChanged && !(isInitialMount && allowInitialParcelFit)) {
      return;
    }
    const currentParcels = parcelsRef.current;
    const active = currentParcels.find((p) => p.id === selectedParcelId);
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
      map.fitBounds(bounds, { top: 64, right: 64, bottom: 64, left: 64 });
      const idleClamp = map.addListener('idle', () => {
        idleClamp.remove();
        const z = map.getZoom();
        if (typeof z === 'number' && z > 20) {
          map.setZoom(20);
        }
      });
    }
  }, [map, coreLib, selectedParcelId, fitTrigger, allowInitialParcelFit]);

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
  roadPoints: Position[];
  editSession: BoundaryEditSession | null;
  lengthUnit: LengthUnit;
  onMoveDrawPoint?: (index: number, pos: Position) => void;
  onInsertDrawPoint?: (insertAtIndex: number, pos: Position) => void;
  onMoveRoadPoint?: (index: number, pos: Position) => void;
  onEditVertexDragEnd?: (vertexId: string, lon: number, lat: number) => void;
  onEditVertexSelect?: (vertexId: string) => void;
  onEditEdgeInsert?: (edge: BoundaryEdgeRef, pos: Position) => void;
  onEditEdgeDragEnd?: (edge: BoundaryEdgeRef, pos: Position) => void;
  liveGps: LiveLocationFix | null;
  onClickLiveGps?: () => void;
  rtkFix: NmeaFixSummary | null;
  selectedEdgeId?: string | null;
  onSelectCorner?: (edge: CornerEdgeRow) => void;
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
  roadPoints,
  editSession,
  lengthUnit,
  onMoveDrawPoint,
  onInsertDrawPoint,
  onMoveRoadPoint,
  onEditVertexDragEnd,
  onEditVertexSelect,
  onEditEdgeInsert,
  onEditEdgeDragEnd,
  liveGps,
  onClickLiveGps,
  rtkFix,
  selectedEdgeId = null,
  onSelectCorner,
}) => {
  const map = useMap();
  const markerLib = useMapsLibrary('marker');

  if (!map || !markerLib || !mapReady) {
    return null;
  }

  const editVertices = editSession?.present.parts[0]?.rings[0]?.vertices ?? [];
  const selectedEditIds = new Set(editSession?.selectedVertexIds ?? []);

  return (
    <>
      {/* Clickable Corner Beacon Markers (inspect corner coordinates & outgoing boundary edge in Select mode) */}
      {showCornerPins &&
        !subdivisionLots &&
        !drawMode &&
        !editSession &&
        mapZoom >= 13 &&
        edges.slice(0, 60).map((edge) => {
          const isSelectedCorner = Boolean(selectedEdgeId && edge.id === selectedEdgeId);
          return (
            <AdvancedMarker
              key={edge.id}
              position={{ lat: edge.latitude, lng: edge.longitude }}
              title={`Click to inspect Corner ${formatCornerBadge(edge, isMultiRing)} (${edge.latitude.toFixed(6)}, ${edge.longitude.toFixed(6)})`}
              onClick={() => onSelectCorner?.(edge)}
            >
              <div
                className={`min-w-5 h-5 px-1 flex items-center justify-center text-[11px] font-mono font-semibold shadow-sm cursor-pointer transition-transform ${
                  isSelectedCorner
                    ? 'bg-[#FF6500] text-white scale-110 ring-2 ring-white'
                    : edge.ringKind === 'hole'
                      ? 'bg-ms-warning-subtle text-ms-warning hover:scale-105'
                      : 'bg-ms-surface text-ms-ink hover:bg-[#2354AC] hover:text-white'
                }`}
              >
                {formatCornerBadge(edge, isMultiRing)}
              </div>
            </AdvancedMarker>
          );
        })}

      {/* Interactive Boundary Editor: Vertex Markers (Draggable when unlocked; monument-locked when locked — G07/G11) */}
      {editSession &&
        editVertices.map((v, idx) => {
          const isSel = selectedEditIds.has(v.vertexId);
          return (
            <AdvancedMarker
              key={`edit-vtx-${v.vertexId}`}
              position={{ lat: v.lat, lng: v.lon }}
              draggable={!v.locked}
              title={
                v.locked
                  ? `P${idx + 1} (LOCKED) — unlock before moving`
                  : `P${idx + 1} (${v.lat.toFixed(6)}, ${v.lon.toFixed(6)}) — drag to move`
              }
              onClick={() => onEditVertexSelect?.(v.vertexId)}
              onDragEnd={(ev) => {
                if (v.locked || !ev.latLng || !onEditVertexDragEnd) return;
                onEditVertexDragEnd(v.vertexId, ev.latLng.lng(), ev.latLng.lat());
              }}
            >
              <div
                className={`px-1.5 h-5 flex items-center justify-center gap-0.5 text-[11px] font-bold shadow-md whitespace-nowrap ring-2 ${
                  v.locked
                    ? 'bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border ring-ms-warning cursor-not-allowed'
                    : isSel
                      ? 'bg-ms-brand text-ms-brand-fg font-semibold ring-white cursor-grab active:cursor-grabbing'
                      : 'bg-ms-brand text-ms-brand-fg font-semibold ring-white cursor-grab active:cursor-grabbing'
                }`}
              >
                {v.locked && <Lock className="w-2.5 h-2.5" />}
                <span>P{idx + 1}</span>
              </div>
            </AdvancedMarker>
          );
        })}

      {/* Interactive Boundary Editor: Edge Midpoint Insert (+) or Parallel Resize Drag Handle (G08/G09/G10) */}
      {editSession &&
        editVertices.length >= 3 &&
        editVertices.map((v, idx) => {
          const nextV = editVertices[(idx + 1) % editVertices.length];
          const midLat = (v.lat + nextV.lat) / 2;
          const midLng = (v.lon + nextV.lon) / 2;
          const edgeRef: BoundaryEdgeRef = { partIndex: 0, ringIndex: 0, edgeIndex: idx };
          const edgeLocked = v.locked || nextV.locked;
          const isMoveTool = editSession.tool === 'move_edge';
          const leg = computeGeodesicLeg([v.lon, v.lat], [nextV.lon, nextV.lat]);

          return (
            <AdvancedMarker
              key={`edit-edge-${v.vertexId}`}
              position={{ lat: midLat, lng: midLng }}
              draggable={isMoveTool && !edgeLocked}
              title={
                isMoveTool
                  ? edgeLocked
                    ? `Edge P${idx + 1}→P${((idx + 1) % editVertices.length) + 1} locked (endpoint locked)`
                    : `Drag parallel to resize edge P${idx + 1}→P${((idx + 1) % editVertices.length) + 1} (${formatLength(leg.distanceM, lengthUnit)})`
                  : `Click to insert point on edge P${idx + 1}→P${((idx + 1) % editVertices.length) + 1}`
              }
              onClick={() => {
                if (!isMoveTool) {
                  onEditEdgeInsert?.(edgeRef, [midLng, midLat]);
                }
              }}
              onDragEnd={(ev) => {
                if (!isMoveTool || edgeLocked || !ev.latLng || !onEditEdgeDragEnd) return;
                onEditEdgeDragEnd(edgeRef, [ev.latLng.lng(), ev.latLng.lat()]);
              }}
            >
              <div
                className={`px-1.5 py-0.5 text-[11px] font-semibold tabular-nums shadow-sm whitespace-nowrap flex items-center gap-1 ${
                  isMoveTool
                    ? edgeLocked
                      ? 'bg-ms-surface-secondary text-ms-muted cursor-not-allowed'
                      : 'bg-ms-brand text-ms-brand-fg font-semibold ring-1 ring-white cursor-move'
                    : 'bg-ms-surface/95 text-ms-ink hover:bg-ms-brand-subtle cursor-pointer'
                }`}
              >
                <span>{formatLength(leg.distanceM, lengthUnit)}</span>
                <span>{isMoveTool ? (edgeLocked ? '🔒' : '⇔') : '+'}</span>
              </div>
            </AdvancedMarker>
          );
        })}

      {/* Nearby / Linked Survey Control Points, Primary Markstones & Global 2026 IGS20 / UGRF Stations */}
      {showControlPoints &&
        nearbyPoints.slice(0, 100).map((pt) => {
          const isNationalNet = pt.id.startsWith('geo-net-') || pt.id.startsWith('ug-net-');
          const isPublishedNational = isNationalNet && Boolean(pt.isOfficialPrimary && pt.status === 'verified');
          const isPrimary = isPrimaryMarkstonePoint(pt);
          const handleInspectControl = () => {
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
          };
          return (
            <AdvancedMarker
              key={pt.id}
              position={{ lat: pt.lat, lng: pt.lon }}
              onClick={handleInspectControl}
              title={
                isNationalNet
                  ? `${pt.code} — ${pt.name} (${isPublishedNational ? 'Published IGS / UGRF Site Log' : 'UGRF Regional Hub · Verify at ugrf.mlhud.go.ug'})`
                  : isPrimary
                    ? `Primary Markstone ${pt.code} (${pt.controlOrder ?? 'Control'}) — ${pt.name}${pt.authority ? ` · ${pt.authority}` : ''}`
                    : `${pt.code} (${pt.pointType}) — ${pt.monumentType}`
              }
            >
              {isNationalNet ? (
                <div
                  className={`px-2 py-0.5 text-white ring-2 ring-white text-[11px] font-mono font-bold shadow-md whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                    isPublishedNational ? 'bg-[#2354AC]' : 'bg-[#B44200]'
                  }`}
                >
                  <span>{isPublishedNational ? '▲' : '△'}</span>
                  <span>{pt.code}</span>
                </div>
              ) : isPrimary ? (
                <div className="px-2 py-0.5 bg-[#2354AC] text-white ring-2 ring-white text-[11px] font-mono font-bold shadow-md whitespace-nowrap flex items-center gap-1 cursor-pointer">
                  <span>▲</span>
                  <span>{pt.code}</span>
                </div>
              ) : (
                <div className="px-1.5 py-0.5 bg-[#FF6500] text-[#191F24] font-semibold text-[11px] font-mono shadow-sm whitespace-nowrap cursor-pointer">
                  ◆ {pt.code}
                </div>
              )}
            </AdvancedMarker>
          );
        })}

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
              className={`px-1.5 py-0.5 text-[11px] font-semibold tabular-nums shadow-sm cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                edge.isClosing
                  ? 'bg-ms-ink/90 text-ms-warning hover:bg-ms-ink'
                  : 'bg-ms-surface/95 text-ms-ink hover:bg-ms-warning-subtle'
              }`}
            >
              <span>{formatLength(edge.distanceM, lengthUnit)}</span>
              <span className="text-ms-link font-bold">+</span>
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
          <div className="px-1.5 h-5 bg-ms-brand text-ms-brand-fg border border-ms-brand-edge ring-2 ring-white flex items-center justify-center text-[11px] font-bold shadow-md cursor-grab active:cursor-grabbing whitespace-nowrap">
            P{idx + 1}
          </div>
        </AdvancedMarker>
      ))}

      {/* Satellite Road Marking: Draggable Road Centerline Pins (R1..Rn) */}
      {drawMode &&
        roadPoints.map((pt, idx) => (
          <AdvancedMarker
            key={`road-pt-${idx}`}
            position={{ lat: pt[1], lng: pt[0] }}
            draggable
            title={`Road centerline R${idx + 1} (${pt[1].toFixed(6)}, ${pt[0].toFixed(6)}) — drag to adjust road alignment`}
            onDragEnd={(ev) => {
              const ll = ev.latLng;
              if (!ll || !onMoveRoadPoint) return;
              onMoveRoadPoint(idx, [ll.lng(), ll.lat()]);
            }}
          >
            <div className="px-1.5 h-5 bg-ms-ink text-ms-warning ring-2 ring-white flex items-center justify-center text-[11px] font-bold shadow-md cursor-grab active:cursor-grabbing whitespace-nowrap">
              R{idx + 1}
            </div>
          </AdvancedMarker>
        ))}

      {/* Live Browser Location Marker — distinct from parcel pins, clickable for coordinate readout (L02/L03) */}
      {liveGps && (
        <AdvancedMarker
          position={{ lat: liveGps.lat, lng: liveGps.lng }}
          title={`Device location (${liveGps.lat.toFixed(6)}, ${liveGps.lng.toFixed(6)} · ${formatAccuracyLabel(liveGps)})`}
          onClick={() => onClickLiveGps?.()}
        >
          <div className="flex flex-col items-center gap-0.5 cursor-pointer">
            <div
              className={`px-2 py-0.5 text-white text-[11px] font-semibold shadow-md whitespace-nowrap ${
                isLocationFixApproximate(liveGps) ? 'bg-ms-warning' : 'bg-ms-brand'
              }`}
            >
              You · {formatAccuracyLabel(liveGps)}
            </div>
            <div
              className={`w-3.5 h-3.5 rounded-full ring-4 shadow-md ${
                isLocationFixApproximate(liveGps)
                  ? 'bg-ms-warning ring-ms-warning/40'
                  : 'bg-ms-brand ring-ms-brand/40'
              }`}
            />
          </div>
        </AdvancedMarker>
      )}

      {/* External RTK NMEA Beacon Marker */}
      {rtkFix && (
        <AdvancedMarker
          position={{ lat: rtkFix.lat, lng: rtkFix.lon }}
          title={`${rtkFix.fixQuality} · ${rtkFix.satellites} SV`}
        >
          <div className="px-2 py-0.5 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-mono font-semibold shadow-sm">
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
  hasExplicitTarget = false,
  workspaceId = 'default',
  accountKey = 'local',
  onSelectParcel,
  onClickAddCorner,
  onCreateDrawnParcel,
  onSaveRoadLayer,
  onSaveEditedParcel,
  selectedEdgeId = null,
  onSelectEdge,
  embeddedExplorer = false,
  darkTheme = false,
  showCornerLabels,
  externalMapType,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();

  const [mapType, setMapType] = useState<GoogleMapType>(externalMapType ?? 'hybrid');
  useEffect(() => {
    if (externalMapType) {
      setMapType(externalMapType);
    }
  }, [externalMapType]);
  const [fillOpacity, setFillOpacity] = useState(0.28);
  const [showCornerPins, setShowCornerPins] = useState(true);
  const [showNeighbors, setShowNeighbors] = useState(true);
  const [showControlPoints, setShowControlPoints] = useState(true);
  const [showLegend, setShowLegend] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [ribbonCollapsed, setRibbonCollapsed] = useState(false);
  const [crsMode, setCrsMode] = useState<CrsReadoutMode>('utm');
  const [mapZoom, setMapZoom] = useState(() => loadSavedMapView()?.zoom ?? 17);

  const [mapLoadState, setMapLoadState] = useState<MapLoadState>(() =>
    apiKey ? 'loading' : 'fallback'
  );
  const [retryKey, setRetryKey] = useState(0);
  const [dismissedOverlapSig, setDismissedOverlapSig] = useState<string | null>(null);

  const [setbackM, setSetbackM] = useState<number>(0);
  const [rulerMode, setRulerMode] = useState(false);
  const [rulerPoints, setRulerPoints] = useState<Position[]>([]);
  const [drawMode, setDrawMode] = useState(false);
  const [plotToolMode, setPlotToolMode] = useState<RemotePlotToolMode>('trace');
  const [drawPoints, setDrawPoints] = useState<Position[]>([]);
  const [stdPresetId, setStdPresetId] = useState<string>(UGANDA_PLOT_PRESETS[0].id);
  const [stdDimUnit, setStdDimUnit] = useState<'ft' | 'm'>('ft');
  const [stdWidthFt, setStdWidthFt] = useState<number>(50);
  const [stdLengthFt, setStdLengthFt] = useState<number>(100);
  const [stdBearingDeg, setStdBearingDeg] = useState<number>(0);
  const [stdCenter, setStdCenter] = useState<Position | null>(null);
  const [roadPoints, setRoadPoints] = useState<Position[]>([]);
  const [roadWidthM, setRoadWidthM] = useState<number>(9);
  const [roadName, setRoadName] = useState<string>('Access Road');
  const [roadNotice, setRoadNotice] = useState<string | null>(null);
  const [mapInteractionMode, setMapInteractionMode] = useState<'select' | 'pan' | 'edit'>(
    embeddedExplorer ? 'select' : 'pan'
  );
  const [snapToNeighbors, setSnapToNeighbors] = useState<boolean>(true);
  const [preventOverlap, setPreventOverlap] = useState<boolean>(true);
  const [snapHint, setSnapHint] = useState<string | null>(null);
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
  const [showPrimaryTie, setShowPrimaryTie] = useState(true);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [copiedLiveGps, setCopiedLiveGps] = useState(false);

  // Priority 1 (L01–L08): Live Browser Geolocation State Machine & Camera Intent
  const [permissionState, setPermissionState] = useState<LocationPermissionState>('unknown');
  const [locationMode, setLocationMode] = useState<LocationMode>('idle');
  const [liveGps, setLiveGps] = useState<LiveLocationFix | null>(
    () => sharedGeolocationController.latestFix
  );
  const [locationFailure, setLocationFailure] = useState<LocationFailureInfo | null>(null);
  const [followPausedByPan, setFollowPausedByPan] = useState(false);
  const [startupPref, setStartupPref] = useState<LocationStartupPreference>(() =>
    loadLocationStartupPreference()
  );
  const [showLocationPopover, setShowLocationPopover] = useState(false);
  const [showPlaceSearchBar, setShowPlaceSearchBar] = useState(false);
  const [showManualCoordJump, setShowManualCoordJump] = useState(false);
  const [manualLatInput, setManualLatInput] = useState('');
  const [manualLngInput, setManualLngInput] = useState('');
  const [manualCoordErr, setManualCoordErr] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  const cameraIntentRef = useRef<CameraIntent>(
    hasExplicitTarget ? 'explicit_target' : 'device_init'
  );
  const locationModeRef = useRef<LocationMode>('idle');
  const followPausedRef = useRef(false);
  const watchUnsubRef = useRef<(() => void) | null>(null);
  const locateRequestSeqRef = useRef(0);
  const watchSubIdRef = useRef(`sat-map-${Math.random().toString(36).slice(2, 9)}`);

  // Priority 2 (G07–G16): Shared Interactive Plot Boundary Editor State
  const [editSession, setEditSession] = useState<BoundaryEditSession | null>(null);
  const [recoveryCandidate, setRecoveryCandidate] = useState<{
    savedAtUtc: string;
    baseRevisionId: string;
    present: EditableVertexSnapshot;
  } | null>(null);
  const [pendingLeaveConfirm, setPendingLeaveConfirm] = useState<
    | { kind: 'cancel' }
    | { kind: 'switch_parcel'; nextParcelId: string }
    | null
  >(null);
  const [editorSaveError, setEditorSaveError] = useState<string | null>(null);

  // External NMEA-0183 RTK Receiver Drawer State
  const [showRtkDrawer, setShowRtkDrawer] = useState(false);
  const [nmeaInput, setNmeaInput] = useState(SAMPLE_RTK_NMEA);
  const [rtkFix, setRtkFix] = useState<NmeaFixSummary | null>(null);
  const [rtkError, setRtkError] = useState<string | null>(null);

  // Keep refs in sync for async geolocation callbacks
  useEffect(() => {
    locationModeRef.current = locationMode;
  }, [locationMode]);

  useEffect(() => {
    followPausedRef.current = followPausedByPan;
  }, [followPausedByPan]);

  // Refresh fix age label every 10 seconds when a live fix exists
  useEffect(() => {
    if (!liveGps) return;
    const id = window.setInterval(() => setNowTickMs(Date.now()), 10_000);
    return () => window.clearInterval(id);
  }, [liveGps]);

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

  // Initial camera center: explicit target wins -> saved view -> neutral fallback (never forces parcel 0 on general map)
  const initialViewport = useMemo(() => {
    if (hasExplicitTarget && selectedParcel) {
      return {
        center: computePolygonCentroid(normalizeGeometryToParts(selectedParcel.revision.geometry)),
        zoom: 17,
      };
    }
    const saved = loadSavedMapView();
    if (saved) {
      return { center: { lat: saved.lat, lng: saved.lng }, zoom: saved.zoom };
    }
    if (selectedParcel) {
      return {
        center: computePolygonCentroid(normalizeGeometryToParts(selectedParcel.revision.geometry)),
        zoom: 17,
      };
    }
    return { center: { lat: 0.3456, lng: 32.5825 }, zoom: 12 };
    // Intentionally evaluated once per explicit target / parcel set mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasExplicitTarget, selectedParcel?.id]);

  const defaultCenter = useMemo(() => {
    if (liveGps && !hasExplicitTarget && !selectedParcel) {
      return { lat: liveGps.lat, lng: liveGps.lng };
    }
    if (!selectedParcel) return initialViewport.center;
    return computePolygonCentroid(normalizeGeometryToParts(selectedParcel.revision.geometry));
  }, [selectedParcel, liveGps, hasExplicitTarget, initialViewport.center]);

  // Priority 2 (G01–G06, G14, G18): Exact polygon clipping overlap analysis
  const overlapAnalysis = useMemo(
    () => analyzePortfolioOverlaps(parcels, { workspaceId }),
    [parcels, workspaceId]
  );
  const overlaps = overlapAnalysis.findings;
  const overlapDismissed =
    dismissedOverlapSig !== null && dismissedOverlapSig === overlapAnalysis.findingSignature;

  const overlapParcelIds = useMemo(() => {
    const s = new Set<string>();
    for (const o of overlaps) {
      s.add(o.parcelAId);
      s.add(o.parcelBId);
    }
    return s;
  }, [overlaps]);

  // Detect Google Maps quota/auth failure or load timeout (imagery status strictly separated from positioning)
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

  const centerOnPoint = (lat: number, lng: number, zoom = 18) => {
    setPanTarget((prev) => ({ seq: (prev?.seq ?? 0) + 1, lat, lng, zoom }));
  };

  // Priority 1 (L01, L04, L07): Deterministic startup permission probe & one-shot auto-locate
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const perm = await queryBrowserLocationPermission();
      if (cancelled) return;
      setPermissionState(perm);

      const resolution = resolveInitialCameraIntent({
        hasExplicitTarget,
        permission: perm,
        startupPreference: startupPref,
      });
      cameraIntentRef.current = resolution.intent;

      if (resolution.shouldAutoRequestLocation) {
        const reqSeq = ++locateRequestSeqRef.current;
        setLocationMode('locating');
        const res = await sharedGeolocationController.requestSingleFix({ timeoutMs: 10_000 });
        if (cancelled || reqSeq !== locateRequestSeqRef.current) return;
        setLocationMode('idle');
        if (res.ok) {
          setLiveGps(res.fix);
          setLocationFailure(null);
          setNowTickMs(Date.now());
          // Only move camera if the user has not panned/searched/edited in the meantime (L07)
          if (
            shouldMoveCameraForFix({
              intent: cameraIntentRef.current,
              mode: locationModeRef.current,
              followPausedByPan: followPausedRef.current,
              isManualLocateResponse: false,
            })
          ) {
            centerOnPoint(res.fix.lat, res.fix.lng, zoomForFixAccuracy(res.fix.accuracyM));
          }
        } else {
          setLocationFailure(res.failure);
          if (res.failure.kind === 'permission_denied' || res.failure.kind === 'embedded_blocked') {
            setPermissionState('denied');
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // Only run on mount / target mode change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasExplicitTarget]);

  // Clean up deduplicated watch subscription on unmount (L08)
  useEffect(() => {
    return () => {
      if (watchUnsubRef.current) {
        watchUnsubRef.current();
        watchUnsubRef.current = null;
      }
    };
  }, []);

  // Check for local recovery draft whenever selectedParcel changes (G16)
  useEffect(() => {
    if (!selectedParcel || editSession) {
      setRecoveryCandidate(null);
      return;
    }
    const draft = loadEditorRecoveryDraft(accountKey, workspaceId, selectedParcel.id);
    if (draft) {
      setRecoveryCandidate(draft);
    } else {
      setRecoveryCandidate(null);
    }
  }, [selectedParcel?.id, workspaceId, accountKey, editSession]);

  // Persist dirty boundary edits to scoped local recovery storage (G16)
  useEffect(() => {
    if (!editSession) return;
    if (editSession.dirty) {
      saveEditorRecoveryDraft(accountKey, workspaceId, editSession);
    } else {
      clearEditorRecoveryDraft(accountKey, workspaceId, editSession.parcelId);
    }
  }, [editSession, workspaceId, accountKey]);

  const stopFollowing = () => {
    if (watchUnsubRef.current) {
      watchUnsubRef.current();
      watchUnsubRef.current = null;
    }
    setLocationMode('idle');
    setFollowPausedByPan(false);
  };

  // Explicit one-shot "My location" action: requests a fresh fix and recenters; never toggles Follow off (L02, L06)
  const handleLocateMeOnce = async () => {
    const reqSeq = ++locateRequestSeqRef.current;
    cameraIntentRef.current = 'user_locating';
    setLocationFailure(null);
    setLocationNotice(null);
    if (locationMode !== 'following') {
      setLocationMode('locating');
    }
    const res = await sharedGeolocationController.requestSingleFix({ timeoutMs: 12_000 });
    if (reqSeq !== locateRequestSeqRef.current) return;
    if (locationModeRef.current !== 'following') {
      setLocationMode('idle');
    }
    if (res.ok) {
      setPermissionState('granted');
      setLiveGps(res.fix);
      setLocationFailure(null);
      setFollowPausedByPan(false);
      setNowTickMs(Date.now());
      centerOnPoint(res.fix.lat, res.fix.lng, zoomForFixAccuracy(res.fix.accuracyM));
    } else {
      setLocationFailure(res.failure);
      if (res.failure.kind === 'permission_denied' || res.failure.kind === 'embedded_blocked') {
        setPermissionState('denied');
      }
    }
  };

  // Continuous foreground "Follow me" toggle using deduplicated controller (L06, L08)
  const handleToggleFollowMe = () => {
    if (locationMode === 'following') {
      stopFollowing();
      return;
    }
    setLocationFailure(null);
    setLocationNotice(null);
    setFollowPausedByPan(false);
    setLocationMode('following');
    cameraIntentRef.current = 'following';

    if (watchUnsubRef.current) {
      watchUnsubRef.current();
    }
    watchUnsubRef.current = sharedGeolocationController.subscribeWatch({
      id: watchSubIdRef.current,
      onFix: (fix) => {
        setPermissionState('granted');
        setLiveGps(fix);
        setLocationFailure(null);
        setNowTickMs(Date.now());
        if (
          shouldMoveCameraForFix({
            intent: cameraIntentRef.current,
            mode: 'following',
            followPausedByPan: followPausedRef.current,
            isManualLocateResponse: false,
          })
        ) {
          centerOnPoint(fix.lat, fix.lng, zoomForFixAccuracy(fix.accuracyM));
        }
      },
      onError: (failure) => {
        setLocationFailure(failure);
        if (failure.kind === 'permission_denied' || failure.kind === 'embedded_blocked') {
          setPermissionState('denied');
          stopFollowing();
        }
      },
    });
  };

  const handleUserMapPan = (center: { lat: number; lng: number }, zoom: number) => {
    cameraIntentRef.current = 'user_panned';
    saveMapView({ lat: center.lat, lng: center.lng, zoom });
    if (locationModeRef.current === 'following' && !followPausedRef.current) {
      setFollowPausedByPan(true);
    }
  };

  const handleChangeStartupPref = (pref: LocationStartupPreference) => {
    setStartupPref(pref);
    saveLocationStartupPreference(pref);
  };

  const handleCopyLiveGps = () => {
    if (!liveGps) return;
    const text = `${liveGps.lat.toFixed(6)}, ${liveGps.lng.toFixed(6)} (±${liveGps.accuracyM.toFixed(1)} m)`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedLiveGps(true);
    window.setTimeout(() => setCopiedLiveGps(false), 1800);
  };

  // Intentional "Use as point" during Remote Plotting or Boundary Editing (L06 — never auto-saves)
  const handleUseLocationAsPoint = () => {
    if (!liveGps) return;
    const pos: Position = [liveGps.lng, liveGps.lat];
    if (drawMode) {
      setDrawPoints((prev) => [...prev, pos]);
      setLocationNotice(`Added point P${drawPoints.length + 1} from current location.`);
      window.setTimeout(() => setLocationNotice(null), 3000);
    } else if (editSession) {
      const targetEdge: BoundaryEdgeRef = editSession.selectedEdge ?? {
        partIndex: 0,
        ringIndex: 0,
        edgeIndex: Math.max(0, (editSession.present.parts[0]?.rings[0]?.vertices.length ?? 1) - 1),
      };
      const outcome = insertPointOnBoundaryEdge(editSession, targetEdge, pos);
      if (outcome.ok) {
        setEditSession(outcome.session);
        setLocationNotice('Inserted boundary point at current location (unsaved draft).');
        window.setTimeout(() => setLocationNotice(null), 3000);
      } else {
        setEditorSaveError(outcome.error);
      }
    }
  };

  const handleManualCoordJump = () => {
    const lat = Number(manualLatInput.trim());
    const lng = Number(manualLngInput.trim());
    if (
      !manualLatInput.trim() ||
      !manualLngInput.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setManualCoordErr('Enter valid WGS84 latitude (-90..90) and longitude (-180..180).');
      return;
    }
    setManualCoordErr(null);
    cameraIntentRef.current = 'user_panned';
    centerOnPoint(lat, lng, 18);
    setShowManualCoordJump(false);
  };

  const mapLockedForEdit = Boolean((editSession || drawMode) && mapInteractionMode === 'edit');

  const flashSnapHint = (msg: string) => {
    setSnapHint(msg);
    window.setTimeout(() => setSnapHint((curr) => (curr === msg ? null : curr)), 2400);
  };

  const roadCorridor = useMemo(
    () =>
      buildRoadCorridorFromCenterline(
        roadPoints,
        roadWidthM,
        roadName.trim() || 'Marked Road Reserve'
      ),
    [roadPoints, roadWidthM, roadName]
  );

  // Boundary Editor lifecycle & handlers (G07–G16)
  const startBoundaryEditing = (
    resumeDraft?: { savedAtUtc: string; baseRevisionId: string; present: EditableVertexSnapshot } | null
  ) => {
    if (!selectedParcel || !onSaveEditedParcel) return;
    setDrawMode(false);
    setRulerMode(false);
    setEditorSaveError(null);
    setPendingLeaveConfirm(null);
    setMapInteractionMode('edit');
    const baseSession = createBoundaryEditSession(selectedParcel);
    if (resumeDraft) {
      setEditSession({
        ...baseSession,
        present: resumeDraft.present,
        dirty: true,
      });
      setRecoveryCandidate(null);
      cameraIntentRef.current = 'fit_plot';
      setFitTrigger((n) => n + 1);
      return;
    }
    setEditSession(baseSession);
    setRecoveryCandidate(null);
    cameraIntentRef.current = 'fit_plot';
    setFitTrigger((n) => n + 1);
  };

  const handleSelectParcelSafe = (nextParcelId: string) => {
    if (editSession?.dirty && nextParcelId !== editSession.parcelId) {
      setPendingLeaveConfirm({ kind: 'switch_parcel', nextParcelId });
      return;
    }
    if (editSession && nextParcelId !== editSession.parcelId) {
      setEditSession(null);
      setMapInteractionMode('pan');
    }
    onSelectParcel?.(nextParcelId);
  };

  const handleCancelBoundaryEdit = () => {
    if (editSession?.dirty) {
      setPendingLeaveConfirm({ kind: 'cancel' });
      return;
    }
    if (editSession) {
      clearEditorRecoveryDraft(accountKey, workspaceId, editSession.parcelId);
    }
    setEditSession(null);
    setMapInteractionMode('pan');
    setEditorSaveError(null);
  };

  const confirmDiscardEditSession = () => {
    if (!pendingLeaveConfirm) return;
    if (editSession) {
      clearEditorRecoveryDraft(accountKey, workspaceId, editSession.parcelId);
    }
    const nextAction = pendingLeaveConfirm;
    setEditSession(null);
    setMapInteractionMode('pan');
    setPendingLeaveConfirm(null);
    setEditorSaveError(null);
    if (nextAction.kind === 'switch_parcel') {
      onSelectParcel?.(nextAction.nextParcelId);
    }
  };

  const handleSaveBoundaryEdit = () => {
    if (!editSession || !selectedParcel || !onSaveEditedParcel) return;
    if (preventOverlap) {
      const openCoords: Position[] = (editSession.present.parts[0]?.rings[0]?.vertices ?? []).map(
        (v) => [v.lon, v.lat]
      );
      const ov = checkCandidateRingOverlaps(openCoords, parcels, {
        excludeParcelId: editSession.parcelId,
        mapLayers: effectiveLayers,
      });
      if (ov.hasOverlap) {
        setEditorSaveError(
          `Boundary overlaps ${ov.overlappingNames.slice(0, 2).join(', ')} by ${ov.totalOverlapM2.toFixed(1)} m². Click Auto-Trim Overlap or disable No Overlap to save.`
        );
        return;
      }
    }
    const result = buildSavedRevisionFromSession({
      session: editSession,
      baseParcel: selectedParcel,
    });
    if (!result.ok) {
      setEditorSaveError(result.error);
      return;
    }
    setEditorSaveError(null);
    onSaveEditedParcel(selectedParcel.id, result.revision, result.vertexMeta);
    clearEditorRecoveryDraft(accountKey, workspaceId, selectedParcel.id);
    setEditSession(null);
    setMapInteractionMode('pan');
  };

  const handleEditVertexDragEnd = (vertexId: string, lon: number, lat: number) => {
    let targetLon = lon;
    let targetLat = lat;
    if (snapToNeighbors && editSession) {
      const snap = snapPointToNeighborBoundaries([lon, lat], parcels, 2.0, editSession.parcelId);
      if (snap.snapped) {
        targetLon = snap.position[0];
        targetLat = snap.position[1];
        flashSnapHint(`Snapped to ${snap.snapKind} of ${snap.neighborAlias}`);
      }
    }
    setEditSession((prev) => {
      if (!prev) return prev;
      const res = commitDragGesture(prev, vertexId, targetLon, targetLat);
      if (res.ok) return res.session;
      setEditorSaveError(res.error);
      return prev;
    });
  };

  const handleEditVertexSelect = (vertexId: string) => {
    setEditSession((prev) =>
      prev ? { ...prev, selectedVertexIds: [vertexId], selectedEdge: null } : prev
    );
  };

  const handleEditEdgeInsert = (edge: BoundaryEdgeRef, pos: Position) => {
    setEditSession((prev) => {
      if (!prev) return prev;
      const res = insertPointOnBoundaryEdge(prev, edge, pos);
      if (res.ok) return res.session;
      setEditorSaveError(res.error);
      return prev;
    });
  };

  const handleEditEdgeDragEnd = (edge: BoundaryEdgeRef, pos: Position) => {
    setEditSession((prev) => {
      if (!prev) return prev;
      const proj = projectPointerToEdgeOffset(prev, edge, pos);
      if (!proj || proj.distanceM < 0.05) return prev;
      const res = offsetBoundaryEdgeParallel(prev, edge, proj.distanceM, proj.direction);
      if (res.ok) return res.session;
      setEditorSaveError(res.error);
      return prev;
    });
  };

  const activePrimaryTie = useMemo(
    () => (selectedParcel ? computePrimaryMarkstoneTie(selectedParcel, surveyPoints) : null),
    [selectedParcel, surveyPoints]
  );

  const nearbySurveyPoints = useMemo(() => {
    if (!surveyPoints.length) return [];
    const linkedPrimaryId = selectedParcel?.metadata?.primaryMarkstoneId;
    return surveyPoints.filter((pt) => {
      if (pt.id.startsWith('geo-net-') || pt.id.startsWith('ug-net-')) return true;
      if (pt.parcelId === selectedParcel?.id) return true;
      if (linkedPrimaryId && pt.id === linkedPrimaryId) return true;
      if (activePrimaryTie && pt.id === activePrimaryTie.station.id) return true;
      const distKm = approxKmBetween(defaultCenter.lat, defaultCenter.lng, pt.lat, pt.lon);
      return isPrimaryMarkstonePoint(pt) ? distKm <= 60 : distKm <= 15;
    });
  }, [surveyPoints, selectedParcel?.id, selectedParcel?.metadata?.primaryMarkstoneId, activePrimaryTie, defaultCenter.lat, defaultCenter.lng]);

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

  useEffect(() => {
    if (startRemotePlotNonce <= 0 || !onCreateDrawnParcel || subdivisionLots) return;
    setDrawMode(true);
    setMapInteractionMode('edit');
    setRulerMode(false);
    setEditSession(null);
    setMapType((prev) => (prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev));
    if (!remotePlotAlias) {
      setRemotePlotAlias(`Plot ${parcels.length + 1}`);
    }
  }, [startRemotePlotNonce]);

  const draftOverlapSummary = useMemo(
    () =>
      checkCandidateRingOverlaps(drawPoints, parcels, {
        mapLayers: effectiveLayers,
      }),
    [drawPoints, parcels, effectiveLayers]
  );

  const centroidUtm = useMemo(
    () => wgs84ToUtm(defaultCenter.lng, defaultCenter.lat),
    [defaultCenter]
  );
  const centroidArc = useMemo(
    () => wgs84ToArc1960Utm(defaultCenter.lng, defaultCenter.lat),
    [defaultCenter]
  );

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

  const handleParseNmea = () => {
    const parsed = parseNmeaSentence(nmeaInput);
    if (!parsed) {
      setRtkError('Invalid NMEA-0183 GGA sentence or checksum mismatch.');
      return;
    }
    setRtkError(null);
    setRtkFix(parsed);
    cameraIntentRef.current = 'user_panned';
    centerOnPoint(parsed.lat, parsed.lon, 19);
  };

  const startOrToggleRemotePlot = () => {
    if (drawMode) {
      setDrawMode(false);
      setDrawPoints([]);
      setStdCenter(null);
      setRoadPoints([]);
      setRoadNotice(null);
      setMapInteractionMode('pan');
      return;
    }
    if (editSession?.dirty) {
      setPendingLeaveConfirm({ kind: 'cancel' });
      return;
    }
    setEditSession(null);
    setDrawMode(true);
    setMapInteractionMode('edit');
    setRulerMode(false);
    setMapType((prev) => (prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev));
    setRemotePlotAlias((prev) => prev.trim() || `Plot ${parcels.length + 1}`);
  };

  const placeStandardPlotAt = (
    center: Position,
    widthFt = stdWidthFt,
    lengthFt = stdLengthFt,
    bearingDeg = stdBearingDeg
  ) => {
    const snapped = snapToNeighbors
      ? snapPointToNeighborBoundaries(center, parcels, 2.0)
      : { position: center, snapped: false, snapKind: 'none' as const };
    const origin = snapped.position;
    if (snapped.snapped && snapped.neighborAlias) {
      flashSnapHint(`Aligned near ${snapped.neighborAlias}`);
    }
    setStdCenter(origin);
    const ring = generateStandardPlotRing(
      origin,
      Math.max(10, widthFt) * METRES_PER_FOOT,
      Math.max(10, lengthFt) * METRES_PER_FOOT,
      bearingDeg
    );
    setDrawPoints(ring);
    if (!remotePlotAlias.trim()) {
      setRemotePlotAlias(`Plot ${parcels.length + 1} (${widthFt}×${lengthFt} ft)`);
    }
  };

  const handleApplyStandardPreset = (presetId: string) => {
    const preset = UGANDA_PLOT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setStdPresetId(preset.id);
    setStdWidthFt(preset.widthFt);
    setStdLengthFt(preset.lengthFt);
    if (stdCenter) {
      placeStandardPlotAt(stdCenter, preset.widthFt, preset.lengthFt, stdBearingDeg);
    }
  };

  const handleUpdateStandardDimensions = (nextW: number, nextL: number, nextBearing: number) => {
    setStdWidthFt(nextW);
    setStdLengthFt(nextL);
    setStdBearingDeg(nextBearing);
    if (stdCenter) {
      placeStandardPlotAt(stdCenter, nextW, nextL, nextBearing);
    }
  };

  const handleMoveDrawPoint = (index: number, pos: Position) => {
    let target = pos;
    if (snapToNeighbors) {
      const snap = snapPointToNeighborBoundaries(pos, parcels, 2.0);
      if (snap.snapped) {
        target = snap.position;
        flashSnapHint(`Snapped P${index + 1} to ${snap.snapKind} of ${snap.neighborAlias}`);
      }
    }
    setDrawPoints((prev) => prev.map((pt, i) => (i === index ? target : pt)));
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

  const handleMoveRoadPoint = (index: number, pos: Position) => {
    setRoadPoints((prev) => prev.map((pt, i) => (i === index ? pos : pt)));
  };

  const handleAutoTrimDraftOverlap = (): Position[] | null => {
    const trimmed = trimOverlapAgainstPortfolio(drawPoints, parcels, {
      mapLayers: effectiveLayers,
    });
    if (!trimmed.ok) {
      setRoadNotice(trimmed.error);
      window.setTimeout(() => setRoadNotice(null), 4000);
      return null;
    }
    setDrawPoints(trimmed.trimmedOpenRing);
    setRoadNotice(
      `Trimmed ${trimmed.removedAreaM2.toFixed(1)} m² overlap — boundary now sits flush (0.0 m² overlap).`
    );
    window.setTimeout(() => setRoadNotice(null), 3500);
    return trimmed.trimmedOpenRing;
  };

  const handleSaveMarkedRoad = () => {
    if (!roadCorridor || !onSaveRoadLayer) return;
    const cleanName = roadName.trim() || `Marked Road (${roadWidthM}m)`;
    const layer: MapLayerRecord = {
      id: `layer-road-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceId,
      name: `${cleanName} (${roadWidthM} m)`,
      layerType: 'geojson',
      sourceUrl: '',
      visible: true,
      opacity: 0.55,
      color: '#475569',
      offlineCachedTiles: 0,
      createdAtUtc: new Date().toISOString(),
      geojson: roadCorridor.geojson,
    };
    onSaveRoadLayer(layer);
    setRoadPoints([]);
    setRoadNotice(
      `Saved road reserve "${layer.name}" (${roadCorridor.lengthM.toFixed(1)} m · ${roadCorridor.areaM2.toFixed(0)} m²). Future plots will check against it.`
    );
    window.setTimeout(() => setRoadNotice(null), 4500);
  };

  const handleCommitDrawnParcel = (overrideOpenRing?: Position[]) => {
    const activeRing = overrideOpenRing ?? drawPoints;
    if (activeRing.length < 3 || !onCreateDrawnParcel) return;
    if (preventOverlap && !overrideOpenRing) {
      const ov = checkCandidateRingOverlaps(activeRing, parcels, { mapLayers: effectiveLayers });
      if (ov.hasOverlap) {
        setRoadNotice(
          `Blocked save: overlaps ${ov.overlappingNames.slice(0, 2).join(', ')} by ${ov.totalOverlapM2.toFixed(1)} m². Use Auto-Trim & Save or turn off No Overlap.`
        );
        return;
      }
    }
    const modeNote =
      plotToolMode === 'standard'
        ? `Uganda standard ${stdWidthFt}×${stdLengthFt} ft satellite plot (${stdBearingDeg}° bearing). `
        : '';
    onCreateDrawnParcel([...activeRing, activeRing[0]], {
      alias: remotePlotAlias.trim() || `Plot ${parcels.length + 1}`,
      reference: remotePlotRef.trim() || undefined,
      location: remotePlotLocation.trim() || undefined,
      tenure: remotePlotTenure || undefined,
      notes:
        remotePlotNotes.trim() ||
        `${modeNote}Remote satellite plot (indicative WGS84 boundary; ground beacon verification required for legal cadastre).`,
      sourceLabel:
        plotToolMode === 'standard'
          ? `Satellite Standard Plot (${stdWidthFt}×${stdLengthFt} ft)`
          : 'Remote Satellite Plotting',
    });
    setDrawPoints([]);
    setStdCenter(null);
    setDrawMode(false);
    setMapInteractionMode('pan');
    setRemotePlotAlias('');
    setRemotePlotRef('');
    setRemotePlotNotes('');
    setRoadNotice(null);
    cameraIntentRef.current = 'fit_plot';
    setFitTrigger((n) => n + 1);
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

  // Keep latest handlers in a ref so MapExplorerWorkspace ribbon/floating controls always drive SatelliteGisMap accurately
  const externalCmdHandlersRef = useRef<{
    zoom: (delta: number) => void;
    fitPlot: () => void;
    fitAll: () => void;
    panTo: (lat: number, lng: number, zoom?: number) => void;
    toggleRuler: (active?: boolean) => void;
    toggleEdit: () => void;
    locateMe: () => void;
    toggleFollow: () => void;
    setSetback: (m: number) => void;
    toggleNeighbors: (active?: boolean) => void;
    togglePins: (active?: boolean) => void;
    toggleLegend: (active?: boolean) => void;
    toggleRtk: (active?: boolean) => void;
    setFillOpacityVal: (val: number) => void;
    togglePrimaryTie: (active?: boolean) => void;
    startPlot: (mode?: RemotePlotToolMode) => void;
    toggleDraw: (active?: boolean) => void;
  }>({
    zoom: () => {},
    fitPlot: () => {},
    fitAll: () => {},
    panTo: () => {},
    toggleRuler: () => {},
    toggleEdit: () => {},
    locateMe: () => {},
    toggleFollow: () => {},
    setSetback: () => {},
    toggleNeighbors: () => {},
    togglePins: () => {},
    toggleLegend: () => {},
    toggleRtk: () => {},
    setFillOpacityVal: () => {},
    togglePrimaryTie: () => {},
    startPlot: () => {},
    toggleDraw: () => {},
  });
  externalCmdHandlersRef.current = {
    zoom: (delta) => setZoomAction((z) => ({ seq: z.seq + 1, delta })),
    fitPlot: () => {
      cameraIntentRef.current = 'fit_plot';
      setFitTrigger((n) => n + 1);
    },
    fitAll: () => {
      cameraIntentRef.current = 'fit_all';
      setShowNeighbors(true);
      setFitAllTrigger((n) => n + 1);
    },
    panTo: (lat, lng, zoom) => {
      cameraIntentRef.current = 'user_panned';
      centerOnPoint(lat, lng, zoom ?? 18);
    },
    toggleRuler: (active) => {
      setRulerMode((prev) => {
        const next = typeof active === 'boolean' ? active : !prev;
        if (!next) setRulerPoints([]);
        return next;
      });
      setDrawMode(false);
    },
    toggleEdit: () => {
      if (!selectedParcel || !onSaveEditedParcel || subdivisionLots) return;
      if (editSession) {
        handleCancelBoundaryEdit();
      } else {
        startBoundaryEditing();
      }
    },
    locateMe: () => {
      void handleLocateMeOnce();
    },
    toggleFollow: () => {
      handleToggleFollowMe();
    },
    setSetback: (m) => {
      setSetbackM(Number.isFinite(m) && m >= 0 ? m : 0);
    },
    toggleNeighbors: (active) => {
      setShowNeighbors((prev) => (typeof active === 'boolean' ? active : !prev));
    },
    togglePins: (active) => {
      setShowCornerPins((prev) => (typeof active === 'boolean' ? active : !prev));
    },
    toggleLegend: (active) => {
      setShowLegend((prev) => (typeof active === 'boolean' ? active : !prev));
    },
    toggleRtk: (active) => {
      setShowRtkDrawer((prev) => (typeof active === 'boolean' ? active : !prev));
    },
    setFillOpacityVal: (val) => {
      if (Number.isFinite(val)) {
        setFillOpacity(Math.max(0, Math.min(0.85, val)));
      }
    },
    togglePrimaryTie: (active) => {
      setShowPrimaryTie((prev) => (typeof active === 'boolean' ? active : !prev));
    },
    startPlot: (mode = 'trace') => {
      if (!onCreateDrawnParcel || subdivisionLots) return;
      setEditSession(null);
      setRulerMode(false);
      setDrawMode(true);
      setPlotToolMode(mode);
      setMapInteractionMode('edit');
      setRoadNotice(null);
      setMapType((prev) => (prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev));
      if (!remotePlotAlias) {
        setRemotePlotAlias(`Plot ${parcels.length + 1}`);
      }
    },
    toggleDraw: (active) => {
      setDrawMode((prev) => {
        const next = typeof active === 'boolean' ? active : !prev;
        if (!next) {
          setDrawPoints([]);
          setRoadPoints([]);
          setMapInteractionMode(embeddedExplorer ? 'select' : 'pan');
        }
        return next;
      });
    },
  };

  useEffect(() => {
    if (!embeddedExplorer) return;
    const onZoom = (e: Event) => {
      const dir = (e as CustomEvent<number>).detail;
      if (typeof dir === 'number') externalCmdHandlersRef.current.zoom(dir > 0 ? 1 : -1);
    };
    const onFitPlot = () => externalCmdHandlersRef.current.fitPlot();
    const onFitAll = () => externalCmdHandlersRef.current.fitAll();
    const onPanTo = (e: Event) => {
      const detail = (e as CustomEvent<{ lat: number; lng: number; zoom?: number }>).detail;
      if (detail && Number.isFinite(detail.lat) && Number.isFinite(detail.lng)) {
        externalCmdHandlersRef.current.panTo(detail.lat, detail.lng, detail.zoom);
      }
    };
    const onToggleRuler = (e: Event) => {
      const detail = (e as CustomEvent<boolean | undefined>).detail;
      externalCmdHandlersRef.current.toggleRuler(typeof detail === 'boolean' ? detail : undefined);
    };
    const onToggleEdit = () => externalCmdHandlersRef.current.toggleEdit();
    const onLocateMe = () => externalCmdHandlersRef.current.locateMe();
    const onToggleFollow = () => externalCmdHandlersRef.current.toggleFollow();
    const onSetback = (e: Event) => {
      const m = (e as CustomEvent<number>).detail;
      if (typeof m === 'number') externalCmdHandlersRef.current.setSetback(m);
    };
    const onToggleNeighbors = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      externalCmdHandlersRef.current.toggleNeighbors(typeof d === 'boolean' ? d : undefined);
    };
    const onTogglePins = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      externalCmdHandlersRef.current.togglePins(typeof d === 'boolean' ? d : undefined);
    };
    const onToggleLegend = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      externalCmdHandlersRef.current.toggleLegend(typeof d === 'boolean' ? d : undefined);
    };
    const onToggleRtk = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      externalCmdHandlersRef.current.toggleRtk(typeof d === 'boolean' ? d : undefined);
    };
    const onFillOpacity = (e: Event) => {
      const val = (e as CustomEvent<number>).detail;
      if (typeof val === 'number') externalCmdHandlersRef.current.setFillOpacityVal(val);
    };
    const onTogglePrimaryTie = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      externalCmdHandlersRef.current.togglePrimaryTie(typeof d === 'boolean' ? d : undefined);
    };
    const onStartPlot = (e: Event) => {
      const mode = (e as CustomEvent<RemotePlotToolMode | undefined>).detail;
      externalCmdHandlersRef.current.startPlot(mode ?? 'trace');
    };
    const onToggleDraw = (e: Event) => {
      const d = (e as CustomEvent<boolean | undefined>).detail;
      externalCmdHandlersRef.current.toggleDraw(typeof d === 'boolean' ? d : undefined);
    };
    const onInteractionMode = (e: Event) => {
      const mode = (e as CustomEvent<'select' | 'pan'>).detail;
      if (mode === 'select' || mode === 'pan') {
        setMapInteractionMode(mode);
      }
    };

    window.addEventListener('markstone:map-zoom', onZoom);
    window.addEventListener('markstone:map-fit-plot', onFitPlot);
    window.addEventListener('markstone:map-fit-all', onFitAll);
    window.addEventListener('markstone:map-pan-to', onPanTo);
    window.addEventListener('markstone:map-toggle-ruler', onToggleRuler);
    window.addEventListener('markstone:map-toggle-edit', onToggleEdit);
    window.addEventListener('markstone:map-locate-me', onLocateMe);
    window.addEventListener('markstone:map-toggle-follow', onToggleFollow);
    window.addEventListener('markstone:map-setback', onSetback);
    window.addEventListener('markstone:map-toggle-neighbors', onToggleNeighbors);
    window.addEventListener('markstone:map-toggle-pins', onTogglePins);
    window.addEventListener('markstone:map-toggle-legend', onToggleLegend);
    window.addEventListener('markstone:map-toggle-rtk', onToggleRtk);
    window.addEventListener('markstone:map-fill-opacity', onFillOpacity);
    window.addEventListener('markstone:map-toggle-primary-tie', onTogglePrimaryTie);
    window.addEventListener('markstone:map-start-plot', onStartPlot);
    window.addEventListener('markstone:map-toggle-draw', onToggleDraw);
    window.addEventListener('markstone:map-interaction-mode', onInteractionMode);
    return () => {
      window.removeEventListener('markstone:map-zoom', onZoom);
      window.removeEventListener('markstone:map-fit-plot', onFitPlot);
      window.removeEventListener('markstone:map-fit-all', onFitAll);
      window.removeEventListener('markstone:map-pan-to', onPanTo);
      window.removeEventListener('markstone:map-toggle-ruler', onToggleRuler);
      window.removeEventListener('markstone:map-toggle-edit', onToggleEdit);
      window.removeEventListener('markstone:map-locate-me', onLocateMe);
      window.removeEventListener('markstone:map-toggle-follow', onToggleFollow);
      window.removeEventListener('markstone:map-setback', onSetback);
      window.removeEventListener('markstone:map-toggle-neighbors', onToggleNeighbors);
      window.removeEventListener('markstone:map-toggle-pins', onTogglePins);
      window.removeEventListener('markstone:map-toggle-legend', onToggleLegend);
      window.removeEventListener('markstone:map-toggle-rtk', onToggleRtk);
      window.removeEventListener('markstone:map-fill-opacity', onFillOpacity);
      window.removeEventListener('markstone:map-toggle-primary-tie', onTogglePrimaryTie);
      window.removeEventListener('markstone:map-start-plot', onStartPlot);
      window.removeEventListener('markstone:map-toggle-draw', onToggleDraw);
      window.removeEventListener('markstone:map-interaction-mode', onInteractionMode);
    };
  }, [embeddedExplorer]);

  // Sync active tool state with Map Explorer right Details Pane so tool panels dock cleanly without shrinking the map
  useEffect(() => {
    if (!embeddedExplorer) return;
    if (drawMode) {
      window.dispatchEvent(
        new CustomEvent('markstone:explorer-tool-panel', {
          detail: {
            active: true,
            title: plotToolMode === 'road' ? 'Mark Road Corridor' : 'Plot on Map',
          },
        })
      );
    } else if (editSession) {
      window.dispatchEvent(
        new CustomEvent('markstone:explorer-tool-panel', {
          detail: { active: true, title: 'Edit Boundary' },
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
    } else {
      window.dispatchEvent(
        new CustomEvent('markstone:explorer-tool-panel', {
          detail: { active: false, title: null },
        })
      );
    }
  }, [embeddedExplorer, drawMode, plotToolMode, editSession, showRtkDrawer, rulerMode]);

  const handleSelectCornerPin = (edge: CornerEdgeRow) => {
    onSelectEdge?.(edge.id);
    window.dispatchEvent(
      new CustomEvent('markstone:map-selected-feature', {
        detail: {
          kind: 'corner',
          label: `Corner ${formatCornerBadge(edge, isMultiRing)}`,
          lat: edge.latitude,
          lon: edge.longitude,
          lengthM: edge.outgoingLengthM,
          bearingDeg: edge.trueBearingDeg,
          edgeId: edge.id,
          parcelAlias: selectedParcel?.revision.alias,
        },
      })
    );
  };

  const handleSelectBoundaryEdge = (edge: CornerEdgeRow) => {
    onSelectEdge?.(edge.id);
    window.dispatchEvent(
      new CustomEvent('markstone:map-selected-feature', {
        detail: {
          kind: 'edge',
          label: `Boundary from Corner ${formatCornerBadge(edge, isMultiRing)}`,
          lat: edge.latitude,
          lon: edge.longitude,
          lengthM: edge.outgoingLengthM,
          bearingDeg: edge.trueBearingDeg,
          edgeId: edge.id,
          parcelAlias: selectedParcel?.revision.alias,
        },
      })
    );
  };

  const renderInExplorerPortal = (node: React.ReactNode) => {
    if (embeddedExplorer && typeof document !== 'undefined') {
      const target = document.getElementById('ms-explorer-tool-portal');
      if (target) return createPortal(node, target);
    }
    return node;
  };

  const fixIsStale = isLocationFixStale(liveGps, nowTickMs);
  const fixIsApprox = isLocationFixApproximate(liveGps);

  // Seamless interactive offline CAD Vector Survey Map whenever satellite tiles cannot load
  // Keeps active BoundaryEditorPanel mounted so switching to Vector never discards edits (G16)
  if (!apiKey || mapLoadState === 'fallback') {
    return (
      <div className={embeddedExplorer ? 'h-full flex flex-col bg-ms-surface overflow-hidden' : 'flex flex-col bg-ms-surface overflow-hidden'}>
        {!embeddedExplorer && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-ms-surface-secondary text-[12px]">
          <div className="flex items-center gap-2 text-ms-secondary min-w-0">
            <Layers className="w-3.5 h-3.5 text-ms-link shrink-0" />
            <span className="truncate">
              {!apiKey
                ? 'Offline CAD Vector Map (no Google Maps key configured).'
                : 'Satellite imagery unavailable — CAD Vector Map active.'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {selectedParcel && onSaveEditedParcel && !subdivisionLots && !editSession && (
              <button
                type="button"
                onClick={() => startBoundaryEditing()}
                className="inline-flex items-center gap-1 px-2.5 h-7 bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover font-medium whitespace-nowrap"
              >
                <Edit3 className="w-3 h-3" />
                Edit boundary
              </button>
            )}
            {apiKey && (
              <button
                type="button"
                onClick={handleRetrySatellite}
                className="inline-flex items-center gap-1 px-2.5 h-7 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover font-medium whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                Retry satellite
              </button>
            )}
          </div>
        </div>
        )}
        <ParcelVectorCanvas
          parcels={parcels}
          selectedParcelId={selectedParcelId}
          selectedAnalysis={selectedAnalysis}
          compareRevision={compareRevision}
          mapLayers={effectiveLayers}
          surveyPoints={surveyPoints}
          selectedEdgeId={selectedEdgeId}
          focusPartIndex={null}
          areaUnit={areaUnit}
          lengthUnit={lengthUnit}
          onSelectParcel={handleSelectParcelSafe}
          onSelectEdge={(edgeId) => onSelectEdge?.(edgeId)}
          onClearFocusPart={() => {}}
          onCreateDrawnParcel={onCreateDrawnParcel}
          embeddedExplorer={embeddedExplorer}
          darkTheme={darkTheme}
          showCornerLabels={showCornerLabels}
        />
        {editSession &&
          renderInExplorerPortal(
            <BoundaryEditorPanel
              session={editSession}
              portfolioParcels={parcels}
              mapLayers={effectiveLayers}
              workspaceId={workspaceId}
              areaUnit={areaUnit}
              lengthUnit={lengthUnit}
              mapLockedForEdit={mapLockedForEdit}
              onToggleMapLock={() =>
                setMapInteractionMode((m) => (m === 'edit' ? 'pan' : 'edit'))
              }
              snapToNeighbors={snapToNeighbors}
              onToggleSnapToNeighbors={setSnapToNeighbors}
              preventOverlap={preventOverlap}
              onTogglePreventOverlap={setPreventOverlap}
              onChangeSession={setEditSession}
              onSaveRevision={handleSaveBoundaryEdit}
              onCancel={handleCancelBoundaryEdit}
            />
          )}
      </div>
    );
  }

  const visibleLayerCount = effectiveLayers.filter((l) => l.visible).length;

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-ms-surface'
          : embeddedExplorer
            ? 'h-full flex flex-col bg-ms-surface overflow-hidden'
            : 'flex flex-col bg-ms-surface overflow-hidden'
      }
    >
      {/* Compact GIS Ribbon — hidden when hosted inside MapExplorerWorkspace (except in Fullscreen) to prevent double ribbons */}
      {(!embeddedExplorer || isFullscreen) && (
      <div
        className={`flex flex-wrap items-center gap-1 bg-ms-surface-secondary border-b border-ms-border transition-[padding] ${
          ribbonCollapsed ? 'px-2 py-0.5' : 'px-2 py-1'
        }`}
        role="toolbar"
        aria-label="Map Explorer GIS Ribbon"
      >
        {/* Collapse / expand ribbon — reclaims vertical space for the map */}
        <button
          type="button"
          onClick={() => setRibbonCollapsed((v) => !v)}
          title={ribbonCollapsed ? 'Expand GIS ribbon' : 'Collapse GIS ribbon (frees map space)'}
          aria-label={ribbonCollapsed ? 'Expand GIS ribbon' : 'Collapse GIS ribbon'}
          className="inline-flex items-center justify-center w-6 h-6 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover shrink-0"
        >
          {ribbonCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </button>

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
              title={`${m.label} basemap`}
              className={`px-1.5 h-5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                mapType === m.id
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {!ribbonCollapsed && <span className="h-5 w-px bg-ms-border mx-0.5" aria-hidden />}

        <div className={`${ribbonCollapsed ? 'hidden' : 'flex'} items-center gap-0.5 flex-wrap`}>
          {!subdivisionLots && (
            <label className="inline-flex items-center gap-1 px-1.5 h-6 text-[11px] text-ms-ink bg-ms-surface">
              <Shield className="w-3.5 h-3.5 text-ms-link" />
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
            title={showNeighbors ? 'Showing all blocks' : 'Showing selected parcel only'}
            className={`inline-flex items-center gap-1 px-1.5 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              showNeighbors
                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            {showNeighbors ? 'All Blocks' : 'Focused'}
          </button>

          <button
            type="button"
            onClick={() => setShowCornerPins((v) => !v)}
            title="Toggle corner pins"
            className={`inline-flex items-center gap-1 px-1.5 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              showCornerPins
                ? 'bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            Pins
          </button>

          <button
            type="button"
            onClick={() => setShowControlPoints((v) => !v)}
            title="Toggle survey control beacons and Primary Markstones"
            className={`inline-flex items-center gap-1 px-1.5 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              showControlPoints
                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            Beacons ({nearbySurveyPoints.length})
          </button>

          {activePrimaryTie && !subdivisionLots && (
            <button
              type="button"
              onClick={() => setShowPrimaryTie((v) => !v)}
              title={`Primary Markstone tie: ${activePrimaryTie.station.code} (${activePrimaryTie.tieDistanceM.toFixed(1)} m @ ${formatBearing(activePrimaryTie.forwardBearingDeg)})`}
              className={`inline-flex items-center gap-1 px-1.5 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                showPrimaryTie
                  ? 'bg-ms-info text-white'
                  : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
              }`}
            >
              <Triangle className="w-3 h-3" />
              Tie {activePrimaryTie.station.code}
            </button>
          )}

          {selectedParcel && onSaveEditedParcel && !subdivisionLots && (
            <button
              type="button"
              onClick={() => (editSession ? handleCancelBoundaryEdit() : startBoundaryEditing())}
              title="Edit plot vertices, locked points, parallel edges, and coordinates"
              className={`inline-flex items-center gap-1 px-2 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                editSession
                  ? 'bg-ms-info-subtle text-ms-info border border-ms-info'
                  : 'bg-ms-surface text-ms-ink border border-ms-border hover:bg-ms-surface-hover'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              {editSession ? 'Editing Boundary' : 'Edit Boundary'}
            </button>
          )}

          {onCreateDrawnParcel && !subdivisionLots && (
            <button
              type="button"
              onClick={startOrToggleRemotePlot}
              title="Digitize a new plot, place a Uganda 50×100 ft standard plot, or mark a road from satellite imagery"
              className={`inline-flex items-center gap-1 px-2 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                drawMode
                  ? 'bg-ms-brand text-ms-brand-fg border border-ms-brand-edge'
                  : 'bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              {drawMode ? 'Plotting Active' : 'Plot from Satellite'}
            </button>
          )}

          {(editSession || drawMode) && (
            <button
              type="button"
              onClick={() =>
                setMapInteractionMode((m) => (m === 'edit' ? 'pan' : 'edit'))
              }
              title={
                mapLockedForEdit
                  ? 'Map dragging is locked for editing — click to temporarily pan the satellite map'
                  : 'Pan mode active — click to lock the map while placing or dragging corners'
              }
              className={`inline-flex items-center gap-1 px-2 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                mapLockedForEdit
                  ? 'bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border'
                  : 'bg-ms-brand text-ms-brand-fg border border-ms-brand-edge'
              }`}
            >
              {mapLockedForEdit ? <Lock className="w-3.5 h-3.5" /> : <Hand className="w-3.5 h-3.5" />}
              {mapLockedForEdit ? 'Edit Lock' : 'Pan Map'}
            </button>
          )}

          <span className="h-5 w-px bg-ms-border mx-0.5" aria-hidden />

          <button
            type="button"
            onClick={() => {
              setRulerMode((m) => !m);
              if (rulerMode) setRulerPoints([]);
              setDrawMode(false);
            }}
            title="Measure WGS84 distance and bearing"
            className={`inline-flex items-center gap-1 px-1.5 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              rulerMode
                ? 'bg-ms-brand text-ms-brand-fg border border-ms-brand-edge'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            {rulerMode ? 'Ruler On' : 'Ruler'}
          </button>

          <span className="h-5 w-px bg-ms-border mx-0.5" aria-hidden />

          {/* Priority 1: Separate My location (one-shot) vs Follow me (continuous watch) */}
          <button
            type="button"
            onClick={() => void handleLocateMeOnce()}
            title="Locate and center map on your current position once"
            className={`inline-flex items-center gap-1 px-1.5 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              locationMode === 'locating'
                ? 'bg-ms-info-subtle text-ms-info border border-ms-info'
                : 'bg-ms-surface text-ms-ink hover:bg-ms-surface-hover'
            }`}
          >
            {locationMode === 'locating' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5" />
            )}
            My location
          </button>

          <button
            type="button"
            onClick={handleToggleFollowMe}
            title={
              locationMode === 'following'
                ? 'Stop continuous location tracking'
                : 'Follow your position while moving'
            }
            className={`inline-flex items-center gap-1 px-1.5 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              locationMode === 'following'
                ? 'bg-ms-info-subtle text-ms-info border border-ms-info'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            {locationMode === 'following' ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                Stop follow
              </>
            ) : (
              <>
                <Navigation className="w-3.5 h-3.5" />
                Follow me
              </>
            )}
          </button>

          <span className="h-5 w-px bg-ms-border mx-0.5" aria-hidden />

          <button
            type="button"
            onClick={() => setShowRtkDrawer((v) => !v)}
            title="External GNSS / RTK NMEA-0183 decoder"
            className={`inline-flex items-center gap-1 px-1.5 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              showRtkDrawer || rtkFix
                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            RTK
          </button>

          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            title="Legend and GIS overlay layers"
            className={`inline-flex items-center gap-1 px-1.5 h-6 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              showLegend
                ? 'bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border'
                : 'bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Legend{visibleLayerCount > 0 ? ` (${visibleLayerCount})` : ''}
          </button>

          <span className="h-5 w-px bg-ms-border mx-0.5" aria-hidden />

          <button
            type="button"
            onClick={() => {
              cameraIntentRef.current = 'fit_plot';
              setFitTrigger((n) => n + 1);
            }}
            className="inline-flex items-center justify-center w-6 h-6 bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover shrink-0"
            title="Fit selected plot in view"
            aria-label="Fit selected plot in view"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          {parcels.length > 1 && (
            <button
              type="button"
              onClick={() => {
                cameraIntentRef.current = 'fit_all';
                setShowNeighbors(true);
                setFitAllTrigger((n) => n + 1);
              }}
              className="inline-flex items-center justify-center w-6 h-6 bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover shrink-0"
              title="Fit all portfolio blocks"
              aria-label="Fit all portfolio blocks"
            >
              <Scan className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="inline-flex items-center bg-ms-surface">
            <button
              type="button"
              onClick={() => setZoomAction((z) => ({ seq: z.seq + 1, delta: -1 }))}
              className="px-1 h-6 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomAction((z) => ({ seq: z.seq + 1, delta: 1 }))}
              className="px-1 h-6 text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="inline-flex items-center justify-center w-6 h-6 bg-ms-surface text-ms-secondary hover:bg-ms-surface-hover shrink-0"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Expand className="w-3.5 h-3.5" />}
          </button>

          <ContextMenuButton
            ariaLabel="Satellite map actions"
            items={
              [
                {
                  id: 'center-plot',
                  label: 'Auto-Zoom & Center Plot',
                  icon: <Maximize2 className="w-3.5 h-3.5" />,
                  disabled: !selectedParcel,
                  onSelect: () => {
                    cameraIntentRef.current = 'fit_plot';
                    setFitTrigger((n) => n + 1);
                  },
                },
                ...(selectedParcel && onSaveEditedParcel && !subdivisionLots
                  ? [
                      {
                        id: 'edit-boundary',
                        label: editSession ? 'Finish / Exit Boundary Edit' : 'Edit Boundary (Map Locked)',
                        icon: <Edit3 className="w-3.5 h-3.5" />,
                        onSelect: () =>
                          editSession ? handleCancelBoundaryEdit() : startBoundaryEditing(),
                      },
                    ]
                  : []),
                ...(onCreateDrawnParcel && !subdivisionLots
                  ? [
                      {
                        id: 'plot-standard-50x100',
                        label: 'Plot Uganda 50×100 ft Standard',
                        icon: <PenTool className="w-3.5 h-3.5" />,
                        onSelect: () => {
                          setEditSession(null);
                          setDrawMode(true);
                          setPlotToolMode('standard');
                          setMapInteractionMode('edit');
                          setRulerMode(false);
                          setMapType((prev) =>
                            prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev
                          );
                        },
                      },
                      {
                        id: 'mark-road',
                        label: 'Mark Road from Satellite',
                        icon: <Route className="w-3.5 h-3.5" />,
                        onSelect: () => {
                          setEditSession(null);
                          setDrawMode(true);
                          setPlotToolMode('road');
                          setMapInteractionMode('edit');
                          setRulerMode(false);
                          setMapType((prev) =>
                            prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev
                          );
                        },
                      },
                    ]
                  : []),
                {
                  id: 'toggle-primary-tie',
                  label: showPrimaryTie ? 'Hide Primary Markstone Tie' : 'Show Primary Markstone Tie',
                  icon: <Triangle className="w-3.5 h-3.5" />,
                  dividerBefore: true,
                  disabled: !activePrimaryTie,
                  onSelect: () => setShowPrimaryTie((v) => !v),
                },
                {
                  id: 'copy-coords',
                  label: 'Copy Map Coordinates',
                  icon: <Copy className="w-3.5 h-3.5" />,
                  onSelect: handleCopyCrs,
                },
                {
                  id: 'fit-all',
                  label: 'Fit All Portfolio Plots',
                  icon: <Scan className="w-3.5 h-3.5" />,
                  disabled: parcels.length <= 1,
                  onSelect: () => {
                    cameraIntentRef.current = 'fit_all';
                    setShowNeighbors(true);
                    setFitAllTrigger((n) => n + 1);
                  },
                },
              ] as ContextMenuItem[]
            }
          />

          <InfoHint
            label="Satellite map & positioning"
            content="My location requests a single fresh fix. Follow me tracks movement until stopped or paused by panning. Satellite imagery is a visual basemap and does not establish legal boundaries."
          />
        </div>
      </div>
      )}

      {/* Inline Unsaved Boundary Edit Confirmation Bar (never window.confirm) */}
      {pendingLeaveConfirm && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-ms-warning-subtle/70 border-y border-ms-warning/40 text-[12px]">
          <span className="font-medium text-ms-ink">
            Unsaved boundary changes exist. Discard changes or continue editing?
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPendingLeaveConfirm(null)}
              className="px-2.5 h-7 bg-ms-surface text-ms-ink border border-ms-border font-medium"
            >
              Continue editing
            </button>
            <button
              type="button"
              onClick={confirmDiscardEditSession}
              className="px-2.5 h-7 bg-ms-danger text-ms-danger-fg font-medium"
            >
              Discard changes
            </button>
          </div>
        </div>
      )}

      {/* Local Recovery Draft Banner (G16) */}
      {recoveryCandidate && !editSession && onSaveEditedParcel && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-ms-info-subtle/60 border-y border-ms-border text-[12px]">
          <span className="text-ms-ink">
            Unsaved local boundary draft found for <strong>{selectedParcel?.revision.alias}</strong>.
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => startBoundaryEditing(recoveryCandidate)}
              className="px-2.5 h-7 bg-ms-brand text-ms-brand-fg font-semibold"
            >
              Resume draft
            </button>
            <button
              type="button"
              onClick={() => {
                if (selectedParcel) {
                  clearEditorRecoveryDraft(accountKey, workspaceId, selectedParcel.id);
                }
                setRecoveryCandidate(null);
              }}
              className="px-2.5 h-7 bg-ms-surface text-ms-secondary border border-ms-border"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {editorSaveError && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-ms-error-subtle text-ms-error text-[12px]">
          <span>{editorSaveError}</span>
          <button
            type="button"
            onClick={() => setEditorSaveError(null)}
            className="p-0.5 hover:bg-black/10"
            aria-label="Dismiss save error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Compact Prompt Action on General Map when Permission Not Yet Granted (L01, L04) */}
      {!hasExplicitTarget &&
        !liveGps &&
        !locationFailure &&
        locationMode === 'idle' &&
        (permissionState === 'prompt' || permissionState === 'unknown') && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 bg-ms-surface border-b border-ms-border text-[12px]">
            <span className="text-ms-secondary">
              Center satellite map on your device location or search any area.
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleLocateMeOnce()}
                className="inline-flex items-center gap-1 px-2.5 h-6 bg-ms-brand text-ms-brand-fg font-semibold"
              >
                <LocateFixed className="w-3 h-3" />
                Use my location
              </button>
              <button
                type="button"
                onClick={() => setShowPlaceSearchBar((v) => !v)}
                className="px-2 h-6 bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover"
              >
                Search place
              </button>
            </div>
          </div>
        )}

      {/* Live Location Readout, Diagnostics & Controls Strip (L02, L03, L05, L06) */}
      {(locationMode !== 'idle' || liveGps || locationFailure || locationNotice) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-ms-border text-[12px] ${
            locationFailure ? 'bg-ms-error-subtle/70' : 'bg-ms-surface'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <LocateFixed
              className={`w-3.5 h-3.5 shrink-0 ${
                locationFailure ? 'text-ms-error' : 'text-ms-info'
              }`}
            />
            {locationFailure ? (
              <div className="min-w-0">
                <span className="font-semibold text-ms-error">{locationFailure.title}: </span>
                <span className="text-ms-ink">{locationFailure.detail}</span>
              </div>
            ) : liveGps ? (
              <div className="flex items-center gap-2 flex-wrap tabular-nums text-ms-ink">
                <span className="font-mono">
                  {liveGps.lat.toFixed(6)}, {liveGps.lng.toFixed(6)}
                </span>
                <span
                  className={
                    fixIsApprox ? 'text-ms-warning font-semibold' : 'text-ms-secondary'
                  }
                >
                  {formatAccuracyLabel(liveGps)}
                </span>
                <span className="text-ms-muted">
                  {liveGps.source === 'browser-gps' ? 'GPS' : 'Network'} ·{' '}
                  {formatFixAge(liveGps, nowTickMs)}
                </span>
                {fixIsStale && (
                  <span className="px-1.5 py-0.5 bg-ms-warning-subtle text-ms-warning text-[11px] font-medium">
                    Stale
                  </span>
                )}
                {locationMode === 'following' && followPausedByPan && (
                  <span className="px-1.5 py-0.5 bg-ms-surface-secondary text-ms-secondary text-[11px]">
                    Follow paused
                  </span>
                )}
                {locationNotice && (
                  <span className="text-ms-link font-medium">{locationNotice}</span>
                )}
              </div>
            ) : (
              <span className="text-ms-secondary">Acquiring current device location…</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {liveGps && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setFollowPausedByPan(false);
                    centerOnPoint(liveGps.lat, liveGps.lng, zoomForFixAccuracy(liveGps.accuracyM));
                  }}
                  className="px-2 h-6 bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover text-[11px] font-medium"
                >
                  {followPausedByPan ? 'Resume follow' : 'Recenter'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyLiveGps}
                  className="inline-flex items-center gap-1 px-2 h-6 bg-ms-surface-secondary text-ms-ink text-[11px]"
                >
                  {copiedLiveGps ? <Check className="w-3 h-3 text-ms-link" /> : <Copy className="w-3 h-3" />}
                  {copiedLiveGps ? 'Copied' : 'Copy'}
                </button>
                {(drawMode || editSession) && (
                  <button
                    type="button"
                    onClick={handleUseLocationAsPoint}
                    className="px-2 h-6 bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border text-[11px] font-medium"
                    title="Intentionally add your current location as a boundary point"
                  >
                    Use as point
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowLocationPopover((v) => !v)}
                  className="px-2 h-6 bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink text-[11px]"
                >
                  On open: {startupPref === 'my-location' ? 'My location' : 'Last view'}
                </button>
              </>
            )}

            {locationFailure && (
              <>
                {locationFailure.canRetry && (
                  <button
                    type="button"
                    onClick={() => void handleLocateMeOnce()}
                    className="px-2 h-6 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPlaceSearchBar(true)}
                  className="px-2 h-6 bg-ms-surface text-ms-ink border border-ms-border text-[11px]"
                >
                  Search place
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualCoordJump((v) => !v)}
                  className="px-2 h-6 bg-ms-surface text-ms-ink border border-ms-border text-[11px]"
                >
                  Enter coordinates
                </button>
                <button
                  type="button"
                  onClick={() => setLocationFailure(null)}
                  className="p-0.5 text-ms-secondary hover:text-ms-ink"
                  aria-label="Dismiss location notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {locationMode === 'following' && (
              <button
                type="button"
                onClick={stopFollowing}
                className="px-2 h-6 bg-ms-surface-secondary text-ms-ink text-[11px] font-medium"
              >
                Stop
              </button>
            )}
          </div>
        </div>
      )}

      {/* Startup Preference & Location Detail Popover */}
      {showLocationPopover && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-ms-surface-secondary border-b border-ms-border text-[11px]">
          <div className="flex items-center gap-2">
            <span className="font-medium text-ms-ink">General map startup:</span>
            <button
              type="button"
              onClick={() => handleChangeStartupPref('my-location')}
              className={`px-2 py-0.5 ${
                startupPref === 'my-location'
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'bg-ms-surface text-ms-secondary'
              }`}
            >
              My location
            </button>
            <button
              type="button"
              onClick={() => handleChangeStartupPref('last-view')}
              className={`px-2 py-0.5 ${
                startupPref === 'last-view'
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'bg-ms-surface text-ms-secondary'
              }`}
            >
              Last view
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowLocationPopover(false)}
            className="text-ms-muted hover:text-ms-ink"
          >
            Close
          </button>
        </div>
      )}

      {/* Manual Coordinate Jump Fallback (L05) */}
      {showManualCoordJump && (
        <div className="flex flex-wrap items-center gap-2 px-3.5 py-2 bg-ms-surface-secondary border-b border-ms-border text-[12px]">
          <span className="font-medium text-ms-ink">Go to WGS84:</span>
          <input
            type="text"
            value={manualLatInput}
            onChange={(e) => setManualLatInput(e.target.value)}
            placeholder="Latitude (e.g. 0.3456)"
            className="w-36 h-7 px-2 bg-ms-surface border border-ms-border font-mono text-[11px]"
          />
          <input
            type="text"
            value={manualLngInput}
            onChange={(e) => setManualLngInput(e.target.value)}
            placeholder="Longitude (e.g. 32.5825)"
            className="w-36 h-7 px-2 bg-ms-surface border border-ms-border font-mono text-[11px]"
          />
          <button
            type="button"
            onClick={handleManualCoordJump}
            className="px-2.5 h-7 bg-ms-brand text-ms-brand-fg font-semibold"
          >
            Go
          </button>
          <button
            type="button"
            onClick={() => {
              setShowManualCoordJump(false);
              setManualCoordErr(null);
            }}
            className="px-2 h-7 bg-ms-surface text-ms-secondary"
          >
            Cancel
          </button>
          {manualCoordErr && <span className="text-ms-error text-[11px]">{manualCoordErr}</span>}
        </div>
      )}

      {/* Optional RTK / NMEA-0183 Drawer (docked into Right Details Pane in Map Explorer) */}
      {showRtkDrawer &&
        renderInExplorerPortal(
          <div className="p-3 bg-ms-surface-secondary text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-ms-ink">
                GNSS / RTK NMEA-0183 Decoder ($GPGGA / $GNGGA)
              </div>
              <button
                type="button"
                onClick={() => setShowRtkDrawer(false)}
                className="inline-flex items-center gap-1 px-2 h-6 bg-ms-surface text-ms-secondary hover:text-ms-ink text-[11px] cursor-pointer"
              >
                <X className="w-3 h-3" />
                Close
              </button>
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
                className="w-24 accent-ms-brand"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <input
                type="text"
                value={nmeaInput}
                onChange={(e) => setNmeaInput(e.target.value)}
                placeholder="$GNGGA,..."
                className="w-full h-8 px-2.5 bg-ms-surface font-mono text-[11px]"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleParseNmea}
                  className="px-3 h-8 bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Decode &amp; Plot Fix
                </button>
                <button
                  type="button"
                  onClick={() => setNmeaInput(SAMPLE_RTK_NMEA)}
                  className="px-2.5 h-8 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sample Fix
                </button>
                {rtkFix && (
                  <>
                    <button
                      type="button"
                      onClick={() => centerOnPoint(rtkFix.lat, rtkFix.lon, 19)}
                      className="px-2.5 h-8 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover whitespace-nowrap shrink-0 cursor-pointer"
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

            {rtkError && <div className="text-[11px] text-ms-error">{rtkError}</div>}

            {rtkFix && (
              <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] tabular-nums">
                <div className="p-2 bg-ms-surface">
                  <div className="text-ms-muted">Fix Mode</div>
                  <div className="font-semibold text-ms-link">{rtkFix.fixQuality}</div>
                </div>
                <div className="p-2 bg-ms-surface">
                  <div className="text-ms-muted">Satellites / HDOP</div>
                  <div className="font-semibold text-ms-ink">
                    {rtkFix.satellites} SV · {rtkFix.hdop ?? '—'}
                  </div>
                </div>
                <div className="p-2 bg-ms-surface">
                  <div className="text-ms-muted">Est. Horiz. σ</div>
                  <div className="font-semibold text-ms-ink">±{rtkFix.estimatedAccuracyM} meters</div>
                </div>
                <div className="p-2 bg-ms-surface">
                  <div className="text-ms-muted">Altitude (MSL)</div>
                  <div className="font-semibold text-ms-ink">
                    {rtkFix.altitudeM !== null ? `${rtkFix.altitudeM.toFixed(2)} meters` : '—'}
                  </div>
                </div>
                <div className="p-2 bg-ms-surface col-span-2">
                  <div className="text-ms-muted">WGS84 Position</div>
                  <div className="font-semibold text-ms-ink truncate">
                    {rtkFix.lat.toFixed(6)}, {rtkFix.lon.toFixed(6)}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

      {/* Map Viewport wrapped in APIProvider */}
      <APIProvider
        key={retryKey}
        apiKey={apiKey}
        language="en"
        region="UG"
        onError={() => setMapLoadState('fallback')}
      >
        {(drawMode || showPlaceSearchBar) &&
          renderInExplorerPortal(
            <div
              data-testid="remote-plot-bar"
              className="p-3 bg-ms-surface-secondary space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="flex items-center gap-1.5 font-semibold text-ms-ink">
                  <PenTool className="w-3.5 h-3.5 text-ms-link" />
                  <span>{drawMode ? 'Plot on Map' : 'Find Location'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (drawMode) {
                      setDrawPoints([]);
                      setStdCenter(null);
                      setRoadPoints([]);
                      setRoadNotice(null);
                      setDrawMode(false);
                      setMapInteractionMode(embeddedExplorer ? 'select' : 'pan');
                    }
                    setShowPlaceSearchBar(false);
                  }}
                  className="inline-flex items-center gap-1 px-2 h-6 bg-ms-surface text-ms-secondary hover:text-ms-ink text-[11px] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Close
                </button>
              </div>

              {drawMode && (
                <div className="grid grid-cols-3 bg-ms-surface p-0.5 text-[11px] gap-0.5">
                  {(
                    [
                      { id: 'trace', label: 'Trace Corners' },
                      { id: 'standard', label: 'Custom Size' },
                      { id: 'road', label: 'Mark Road' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setPlotToolMode(tab.id);
                        setRoadNotice(null);
                      }}
                      className={`px-2 py-1 font-medium whitespace-nowrap cursor-pointer ${
                        plotToolMode === tab.id
                          ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                          : 'text-ms-secondary hover:text-ms-ink'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {drawMode && plotToolMode !== 'road' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSnapToNeighbors((v) => !v)}
                    title="Magnetically snap corners to neighboring plot boundaries within 2 meters"
                    className={`inline-flex items-center gap-1 px-2 h-6 text-[11px] font-medium cursor-pointer ${
                      snapToNeighbors
                        ? 'bg-ms-brand-subtle text-ms-link'
                        : 'bg-ms-surface text-ms-secondary'
                    }`}
                  >
                    <Magnet className="w-3 h-3" />
                    Snap {snapToNeighbors ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreventOverlap((v) => !v)}
                    title="Prevent saving plots that overlap neighboring parcels or marked road reserves"
                    className={`inline-flex items-center gap-1 px-2 h-6 text-[11px] font-medium cursor-pointer ${
                      preventOverlap
                        ? 'bg-ms-brand-subtle text-ms-link'
                        : 'bg-ms-surface text-ms-secondary'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    No Overlap {preventOverlap ? 'On' : 'Off'}
                  </button>
                </div>
              )}

              <SatellitePlaceSearch
                onSelectLocation={({ lat, lng, label, zoom }) => {
                  cameraIntentRef.current = 'user_panned';
                  centerOnPoint(lat, lng, zoom ?? 19);
                  setMapType((prev) => (prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev));
                  if (label) setRemotePlotLocation(label);
                }}
                onLocateMe={() => void handleLocateMeOnce()}
                onZoomCloseUp={() => {
                  setMapType((prev) => (prev === 'roadmap' || prev === 'terrain' ? 'hybrid' : prev));
                  const target =
                    drawPoints.length > 0
                      ? { lat: drawPoints[drawPoints.length - 1][1], lng: drawPoints[drawPoints.length - 1][0] }
                      : liveGps
                        ? { lat: liveGps.lat, lng: liveGps.lng }
                        : defaultCenter;
                  cameraIntentRef.current = 'user_panned';
                  centerOnPoint(target.lat, target.lng, 19);
                }}
              />
            </div>
          )}

        <div
          className={`relative w-full bg-ms-surface-secondary ${
            isFullscreen || embeddedExplorer ? 'flex-1 min-h-0 h-full' : 'h-[520px]'
          }`}
        >
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={initialViewport.center}
            defaultZoom={initialViewport.zoom}
            mapTypeId={mapType}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            zoomControl={!embeddedExplorer}
            fullscreenControl={!embeddedExplorer}
            style={{ width: '100%', height: '100%' }}
            onClick={(ev) => {
              const latLng = ev.detail.latLng;
              if (!latLng) return;
              const rawPos: Position = [latLng.lng, latLng.lat];
              if (drawMode) {
                if (plotToolMode === 'road') {
                  setRoadPoints((prev) => [...prev, rawPos]);
                } else if (plotToolMode === 'standard') {
                  placeStandardPlotAt(rawPos);
                } else {
                  let target = rawPos;
                  if (snapToNeighbors) {
                    const snap = snapPointToNeighborBoundaries(rawPos, parcels, 2.0);
                    if (snap.snapped) {
                      target = snap.position;
                      flashSnapHint(`Snapped corner to ${snap.snapKind} of ${snap.neighborAlias}`);
                    }
                  }
                  setDrawPoints((prev) => [...prev, target]);
                }
              } else if (rulerMode) {
                setRulerPoints((prev) => (prev.length >= 2 ? [rawPos] : [...prev, rawPos]));
              } else if (editSession?.tool === 'add_point') {
                const targetEdge: BoundaryEdgeRef = editSession.selectedEdge ?? {
                  partIndex: 0,
                  ringIndex: 0,
                  edgeIndex: Math.max(
                    0,
                    (editSession.present.parts[0]?.rings[0]?.vertices.length ?? 1) - 1
                  ),
                };
                setEditSession((prev) => {
                  if (!prev) return prev;
                  const res = insertPointOnBoundaryEdge(prev, targetEdge, rawPos);
                  if (res.ok) return res.session;
                  setEditorSaveError(res.error);
                  return prev;
                });
              } else if (onClickAddCorner) {
                onClickAddCorner(rawPos);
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
              overlapFindings={overlaps}
              editSession={editSession}
              setbackRing={setbackResult.ring}
              fillOpacity={fillOpacity}
              rulerPoints={rulerPoints}
              drawMode={drawMode}
              drawPoints={drawPoints}
              roadPoints={roadPoints}
              roadCorridorRing={roadCorridor?.corridorRing ?? []}
              mapLockedForEdit={mapLockedForEdit}
              mapInteractionMode={mapInteractionMode}
              selectedEdges={selectedAnalysis?.edges ?? []}
              selectedEdgeId={selectedEdgeId}
              onSelectBoundaryEdge={handleSelectBoundaryEdge}
              primaryTie={
                showPrimaryTie && activePrimaryTie
                  ? {
                      from: [activePrimaryTie.station.lon, activePrimaryTie.station.lat],
                      to: activePrimaryTie.anchorCornerPos,
                      code: activePrimaryTie.station.code,
                    }
                  : null
              }
              liveGps={liveGps}
              mapType={mapType}
              fitTrigger={fitTrigger}
              fitAllTrigger={fitAllTrigger}
              allowInitialParcelFit={Boolean(
                selectedParcel &&
                  (hasExplicitTarget ||
                    permissionState !== 'granted' ||
                    startupPref !== 'my-location')
              )}
              zoomAction={zoomAction}
              panTarget={panTarget}
              onSelectParcel={handleSelectParcelSafe}
              onZoomChange={setMapZoom}
              onUserPan={handleUserMapPan}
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
              roadPoints={roadPoints}
              editSession={editSession}
              lengthUnit={lengthUnit}
              onMoveDrawPoint={handleMoveDrawPoint}
              onInsertDrawPoint={handleInsertDrawPoint}
              onMoveRoadPoint={handleMoveRoadPoint}
              onEditVertexDragEnd={handleEditVertexDragEnd}
              onEditVertexSelect={handleEditVertexSelect}
              onEditEdgeInsert={handleEditEdgeInsert}
              onEditEdgeDragEnd={handleEditEdgeDragEnd}
              liveGps={liveGps}
              onClickLiveGps={() => setShowLocationPopover((v) => !v)}
              rtkFix={rtkFix}
              selectedEdgeId={selectedEdgeId}
              onSelectCorner={handleSelectCornerPin}
            />
          </GoogleMap>

          {/* Calm Loading Overlay while Satellite Tiles Initialize */}
          {mapLoadState === 'loading' && (
            <div className="absolute inset-0 z-20 bg-ms-surface-secondary flex flex-col items-center justify-center gap-2.5 p-6 text-center">
              <Loader2 className="w-5 h-5 text-ms-link animate-spin" />
              <div className="text-[13px] font-semibold text-ms-ink">
                Loading satellite basemap…
              </div>
              <button
                type="button"
                onClick={() => setMapLoadState('fallback')}
                className="mt-1 px-3 h-7 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover text-[12px] font-medium"
              >
                Switch to CAD Vector
              </button>
            </div>
          )}

          {/* Map HUD Overlays */}
          {mapLoadState === 'ready' && (
            <>
              {/* Top-Right North Arrow + Scale Bar */}
              <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5 pointer-events-none">
                <div className="bg-ms-surface/95 px-2 py-1.5 flex flex-col items-center text-ms-ink">
                  <span className="text-[11px] font-mono font-bold leading-none">N</span>
                  <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
                    <polygon points="8,1 13,16 8,12 3,16" fill="currentColor" />
                  </svg>
                </div>
                <div className="bg-ms-surface/95 px-2 py-1 text-[11px] font-mono text-ms-ink flex flex-col items-end">
                  <span>{scaleBar.label}</span>
                  <div
                    style={{ width: `${scaleBar.px}px` }}
                    className="h-1.5 bg-ms-ink mt-0.5"
                  />
                </div>
              </div>

              {/* Exact Overlap Alert Banner (re-appears whenever findingSignature changes — G14) */}
              {overlaps.length > 0 &&
                !overlapDismissed &&
                !subdivisionLots &&
                !drawMode &&
                !rulerMode &&
                !editSession && (
                  <div className="absolute top-3 left-3 max-w-sm bg-ms-error-subtle text-ms-error px-3 py-2 text-[11px] flex items-start gap-2 shadow-sm">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">
                        {overlaps.length} Exact Overlap{overlaps.length === 1 ? '' : 's'} (
                        {formatArea(overlapAnalysis.multiplyCoveredAreaM2, areaUnit)} shared)
                      </div>
                      <div className="text-[11px] opacity-90">{overlaps[0].detail}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDismissedOverlapSig(overlapAnalysis.findingSignature)}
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
                    <span className="font-semibold text-ms-ink">Legend &amp; Layers</span>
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
                    <span className="w-3 h-3 bg-[#35662C] inline-block shrink-0" />
                    <span>Selected Parcel</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 bg-[#6b7280] inline-block shrink-0" />
                    <span>Portfolio Parcels</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 bg-[#2354AC] text-white text-[8px] flex items-center justify-center shrink-0">
                      ▲
                    </span>
                    <span>Published IGS20 / ITRF2020 (2026) Station</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-0 border-t-2 border-dotted border-[#2354AC] inline-block shrink-0" />
                    <span>Control tie line (P1 to linked station)</span>
                  </div>
                  {overlaps.length > 0 && (
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 bg-[#dc2626] inline-block shrink-0" />
                        <span>Exact Overlap Footprint ({overlaps.length})</span>
                      </div>
                      <div className="pl-5 text-[11px] text-ms-secondary tabular-nums">
                        Unique coverage: {formatArea(overlapAnalysis.uniqueCoveredAreaM2, areaUnit)} ·
                        Shared: {formatArea(overlapAnalysis.multiplyCoveredAreaM2, areaUnit)}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 bg-ms-brand inline-block shrink-0" />
                    <span>Control Beacons ({nearbySurveyPoints.length})</span>
                  </div>
                  {editSession && (
                    <div className="flex items-center gap-2">
                      <Lock className="w-3 h-3 text-ms-ink shrink-0" />
                      <span>Locked vertex (fixed monument)</span>
                    </div>
                  )}
                  {effectiveLayers.length > 0 && (
                    <div className="pt-1.5 mt-1 space-y-1">
                      <div className="text-[11px] font-semibold text-ms-muted uppercase tracking-wide">
                        GIS Overlays
                      </div>
                      {effectiveLayers.map((l) => (
                        <label
                          key={l.id}
                          className="flex items-center gap-2 cursor-pointer hover:text-ms-link"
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

              {/* Snap feedback toast */}
              {snapHint && (
                <div className="absolute bottom-14 left-3 bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border px-2.5 py-1 text-[11px] font-medium shadow-sm flex items-center gap-1.5">
                  <Magnet className="w-3 h-3 text-ms-warning" />
                  <span>{snapHint}</span>
                </div>
              )}

              {/* Compact On-Map HUD during Remote Plotting / Standard Plot / Mark Road */}
              {drawMode && (
                <div className="absolute top-3 left-3 bg-ms-surface/95 px-3 py-2 text-xs space-y-1.5 max-w-sm shadow-sm">
                  {plotToolMode === 'road' ? (
                    <>
                      <div className="font-semibold text-ms-ink flex items-center gap-1.5">
                        <Route className="w-3.5 h-3.5 text-ms-link" />
                        <span>
                          Mark Road ({roadPoints.length} pt{roadPoints.length === 1 ? '' : 's'} ·{' '}
                          {roadWidthM} m wide)
                        </span>
                      </div>
                      <div className="text-[11px] text-ms-secondary">
                        {roadCorridor ? (
                          <span className="tabular-nums text-ms-ink font-medium">
                            Length {formatLength(roadCorridor.lengthM, lengthUnit)} · Reserve{' '}
                            {formatArea(roadCorridor.areaM2, areaUnit)}
                          </span>
                        ) : (
                          'Click 2+ points along the visible road centerline on satellite imagery.'
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                        {onSaveRoadLayer && (
                          <button
                            type="button"
                            disabled={!roadCorridor}
                            onClick={handleSaveMarkedRoad}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium disabled:opacity-40"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Save Road
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={roadPoints.length === 0}
                          onClick={() => setRoadPoints((prev) => prev.slice(0, -1))}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-ms-surface-secondary text-ms-ink text-[11px] disabled:opacity-40"
                        >
                          <Undo2 className="w-3 h-3" />
                          Undo
                        </button>
                        {roadPoints.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setRoadPoints([])}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-ms-surface-secondary text-ms-secondary hover:text-ms-error text-[11px]"
                          >
                            <Trash2 className="w-3 h-3" />
                            Clear
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="font-semibold text-ms-ink flex items-center gap-1.5">
                        <PenTool className="w-3.5 h-3.5 text-ms-warning" />
                        <span>
                          {plotToolMode === 'standard'
                            ? `Standard ${stdWidthFt}×${stdLengthFt} ft (${stdBearingDeg}°)`
                            : `${drawPoints.length} Point${drawPoints.length === 1 ? '' : 's'} · ${draftEdges.length} Edge${draftEdges.length === 1 ? '' : 's'}`}
                        </span>
                      </div>
                      <div className="text-[11px] text-ms-secondary">
                        {draftStats ? (
                          <span className="tabular-nums text-ms-ink font-medium">
                            {formatArea(draftStats.areaM2, areaUnit)} ·{' '}
                            {formatLength(draftStats.perimeterM, lengthUnit)}
                          </span>
                        ) : plotToolMode === 'standard' ? (
                          'Click on satellite imagery to place a standard Uganda plot.'
                        ) : (
                          'Click corners on satellite view (map locked). Drag pins to refine.'
                        )}
                      </div>
                      {draftOverlapSummary.hasOverlap && (
                        <div className="flex flex-col gap-1 px-2 py-1.5 bg-ms-error-subtle text-ms-error text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Overlaps {draftOverlapSummary.overlappingNames.slice(0, 2).join(', ')}{' '}
                              ({draftOverlapSummary.totalOverlapM2.toFixed(1)} m²)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAutoTrimDraftOverlap()}
                            className="self-start inline-flex items-center gap-1 px-2 py-0.5 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium"
                          >
                            <Scissors className="w-3 h-3" />
                            Auto-Trim Overlap
                          </button>
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                        <button
                          type="button"
                          disabled={
                            drawPoints.length < 3 ||
                            (preventOverlap && draftOverlapSummary.hasOverlap)
                          }
                          onClick={() => handleCommitDrawnParcel()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium disabled:opacity-40"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Save Plot
                        </button>
                        {draftOverlapSummary.hasOverlap && (
                          <button
                            type="button"
                            onClick={() => {
                              const trimmed = handleAutoTrimDraftOverlap();
                              if (trimmed) handleCommitDrawnParcel(trimmed);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border text-[11px] font-medium"
                          >
                            <Scissors className="w-3 h-3" />
                            Trim &amp; Save
                          </button>
                        )}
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
                            onClick={() => {
                              setDrawPoints([]);
                              setStdCenter(null);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-ms-surface-secondary text-ms-secondary hover:text-ms-error text-[11px]"
                          >
                            <Trash2 className="w-3 h-3" />
                            Clear
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Ruler Readout (docked into Right Details Pane in Map Explorer) */}
              {rulerMode &&
                !drawMode &&
                renderInExplorerPortal(
                  <div
                    data-testid="ruler-bar"
                    className={
                      embeddedExplorer
                        ? 'p-3 bg-ms-warning-subtle text-ms-warning text-xs flex items-center justify-between gap-3'
                        : 'absolute top-3 left-3 px-3 py-2 bg-ms-warning-subtle text-ms-warning text-xs flex items-center gap-3 shadow-sm'
                    }
                  >
                    <div className="space-y-0.5">
                      <div className="font-semibold">Geodesic Ruler</div>
                      {rulerMeasurement ? (
                        <div className="tabular-nums text-[12px] font-bold">
                          {formatLength(rulerMeasurement.distanceM, lengthUnit)} ·{' '}
                          {formatBearing(rulerMeasurement.bearingDeg)}
                        </div>
                      ) : (
                        <div className="text-[11px]">
                          {rulerPoints.length === 0
                            ? 'Click first point on the map.'
                            : 'Click second point on the map.'}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {rulerPoints.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setRulerPoints([])}
                          className="p-1.5 hover:bg-ms-surface/50 cursor-pointer"
                          title="Clear ruler points"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {embeddedExplorer && (
                        <button
                          type="button"
                          onClick={() => {
                            setRulerPoints([]);
                            setRulerMode(false);
                          }}
                          className="p-1.5 hover:bg-ms-surface/50 cursor-pointer"
                          title="Close ruler"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

              {/* Bottom-left CRS Readout HUD */}
              <div className="absolute bottom-3 left-3 px-2.5 py-1.5 bg-ms-surface/95 text-[11px] text-ms-ink flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCrsMode((m) =>
                      m === 'utm' ? 'arc1960' : m === 'arc1960' ? 'dd' : m === 'dd' ? 'dms' : 'utm'
                    )
                  }
                  className="inline-flex items-center gap-1.5 tabular-nums hover:text-ms-link"
                  title="Cycle CRS (UTM / Arc 1960 / DD / DMS)"
                >
                  <Compass className="w-3.5 h-3.5 text-ms-link" />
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
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink text-[11px]"
                  title="Copy coordinates"
                >
                  {copiedCoords ? (
                    <>
                      <Check className="w-3 h-3 text-ms-link" />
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
                    | {setbackM} meters setback: {formatArea(setbackResult.areaM2, areaUnit)}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </APIProvider>

      {/* Priority 2 (G07–G16): Shared Interactive Plot Boundary Editor Panel (docked in Right Details Pane in Map Explorer) */}
      {editSession &&
        renderInExplorerPortal(
          <BoundaryEditorPanel
            session={editSession}
            portfolioParcels={parcels}
            mapLayers={effectiveLayers}
            workspaceId={workspaceId}
            areaUnit={areaUnit}
            lengthUnit={lengthUnit}
            mapLockedForEdit={mapLockedForEdit}
            onToggleMapLock={() =>
              setMapInteractionMode((m) => (m === 'edit' ? 'pan' : 'edit'))
            }
            snapToNeighbors={snapToNeighbors}
            onToggleSnapToNeighbors={setSnapToNeighbors}
            preventOverlap={preventOverlap}
            onTogglePreventOverlap={setPreventOverlap}
            onChangeSession={setEditSession}
            onSaveRevision={handleSaveBoundaryEdit}
            onCancel={handleCancelBoundaryEdit}
            onSelectVertexFocus={(lon, lat) => {
              cameraIntentRef.current = 'user_panned';
              centerOnPoint(lat, lon, Math.max(mapZoom, 19));
            }}
          />
        )}

      {/* Remote Plotting / Custom Size Plot / Road Corridor Panel (docked in Right Details Pane in Map Explorer so Map stays 100% visible) */}
      {drawMode &&
        renderInExplorerPortal(
          <div className="bg-ms-surface-secondary p-3 space-y-2.5 text-[12px]">
            {roadNotice && (
              <div className="px-3 py-2 bg-ms-surface text-ms-ink flex items-center justify-between gap-2">
                <span>{roadNotice}</span>
                <button
                  type="button"
                  onClick={() => setRoadNotice(null)}
                  className="text-ms-muted hover:text-ms-ink cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {plotToolMode === 'road' ? (
              <div className={embeddedExplorer ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 xl:grid-cols-12 gap-3'}>
                <div className={embeddedExplorer ? 'bg-ms-surface p-3 space-y-2' : 'xl:col-span-7 bg-ms-surface p-3 space-y-2'}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-ms-ink flex items-center gap-1.5">
                    <Route className="w-3.5 h-3.5 text-ms-link" />
                    <span>
                      Road Centerline Points ({roadPoints.length} pt
                      {roadPoints.length === 1 ? '' : 's'})
                    </span>
                  </div>
                  {roadCorridor && (
                    <div className="text-right tabular-nums">
                      <div className="font-semibold text-ms-link">
                        {formatLength(roadCorridor.lengthM, lengthUnit)} · {roadWidthM} m wide
                      </div>
                      <div className="text-[11px] text-ms-secondary">
                        Road reserve {formatArea(roadCorridor.areaM2, areaUnit)}
                      </div>
                    </div>
                  )}
                </div>

                {roadPoints.length === 0 ? (
                  <div className="p-4 bg-ms-surface-secondary text-ms-secondary text-center">
                    Click two or more points along a visible road on the satellite map above to mark
                    its corridor. Drag R1..Rn pins to refine alignment.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto">
                    <table className="w-full text-left tabular-nums">
                      <thead className="bg-ms-surface-secondary text-[11px] text-ms-muted uppercase">
                        <tr>
                          <th className="py-1.5 px-2">Node</th>
                          <th className="py-1.5 px-2">Lat, Lon</th>
                          <th className="py-1.5 px-2 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ms-surface-secondary">
                        {roadPoints.map((pt, idx) => (
                          <tr key={`road-row-${idx}`}>
                            <td className="py-1.5 px-2 font-semibold text-ms-ink">R{idx + 1}</td>
                            <td className="py-1.5 px-2 text-ms-secondary">
                              {pt[1].toFixed(6)}, {pt[0].toFixed(6)}
                            </td>
                            <td className="py-1.5 px-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setRoadPoints((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 text-ms-muted hover:text-ms-error"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className={embeddedExplorer ? 'bg-ms-surface p-3 space-y-2.5 flex flex-col justify-between' : 'xl:col-span-5 bg-ms-surface p-3 space-y-2.5 flex flex-col justify-between'}>
                <div className="space-y-2">
                  <div className="font-semibold text-ms-ink">Save Road Reserve Layer</div>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-ms-secondary">Road Name</span>
                    <input
                      type="text"
                      value={roadName}
                      onChange={(e) => setRoadName(e.target.value)}
                      placeholder="e.g. Estate Access Road"
                      className="w-full h-8 px-2.5 bg-ms-surface-secondary text-ms-ink text-[12px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                    />
                  </label>
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-ms-secondary">
                      Road Reserve Width
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {UGANDA_ROAD_WIDTHS.map((rw) => (
                        <button
                          key={rw.id}
                          type="button"
                          onClick={() => setRoadWidthM(rw.widthM)}
                          className={`px-2 py-1.5 text-[11px] font-medium text-left cursor-pointer ${
                            roadWidthM === rw.widthM
                              ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                              : 'bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover'
                          }`}
                        >
                          {rw.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="text-[11px] text-ms-muted">
                    Saved as a GIS road reserve layer visible on Satellite &amp; Vector maps and
                    enforced by No Overlap checks.
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRoadPoints([])}
                    className="px-3 h-8 bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink font-medium cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={!roadCorridor || !onSaveRoadLayer}
                    onClick={handleSaveMarkedRoad}
                    className="inline-flex items-center gap-1.5 px-4 h-8 bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover font-medium disabled:opacity-40 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save Road Layer
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className={embeddedExplorer ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 xl:grid-cols-12 gap-3'}>
              <div className={embeddedExplorer ? 'bg-ms-surface p-3 space-y-2.5' : 'xl:col-span-7 bg-ms-surface p-3 space-y-2.5'}>
                {plotToolMode === 'standard' && (
                  <div data-testid="custom-plot-size-panel" className="p-2.5 bg-ms-surface-secondary space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ms-ink">
                        Custom Plot Dimensions (Any Size)
                      </span>
                      <div className="inline-flex items-center gap-1">
                        <div className="inline-flex bg-ms-surface p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setStdDimUnit('ft')}
                            className={`px-2 py-0.5 cursor-pointer ${
                              stdDimUnit === 'ft'
                                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                                : 'text-ms-secondary hover:text-ms-ink'
                            }`}
                          >
                            Feet
                          </button>
                          <button
                            type="button"
                            onClick={() => setStdDimUnit('m')}
                            className={`px-2 py-0.5 cursor-pointer ${
                              stdDimUnit === 'm'
                                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                                : 'text-ms-secondary hover:text-ms-ink'
                            }`}
                          >
                            Meters
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => placeStandardPlotAt([defaultCenter.lng, defaultCenter.lat])}
                          className="px-2.5 h-6 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] hover:bg-ms-brand-hover cursor-pointer"
                        >
                          Place at Center
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-0.5">
                        <span className="text-[11px] text-ms-secondary">
                          Width ({stdDimUnit === 'ft' ? 'feet' : 'meters'})
                        </span>
                        <input
                          type="number"
                          aria-label="Custom plot width"
                          min={1}
                          step={stdDimUnit === 'ft' ? 5 : 1}
                          value={
                            stdDimUnit === 'ft'
                              ? Number(stdWidthFt.toFixed(2))
                              : Number((stdWidthFt * METRES_PER_FOOT).toFixed(2))
                          }
                          onChange={(e) => {
                            const raw = Math.max(1, Number(e.target.value) || 1);
                            const nextFt = stdDimUnit === 'ft' ? raw : raw / METRES_PER_FOOT;
                            handleUpdateStandardDimensions(nextFt, stdLengthFt, stdBearingDeg);
                          }}
                          className="w-full h-8 px-2 bg-ms-surface font-mono text-[12px]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[11px] text-ms-secondary">
                          Depth ({stdDimUnit === 'ft' ? 'feet' : 'meters'})
                        </span>
                        <input
                          type="number"
                          aria-label="Custom plot depth"
                          min={1}
                          step={stdDimUnit === 'ft' ? 5 : 1}
                          value={
                            stdDimUnit === 'ft'
                              ? Number(stdLengthFt.toFixed(2))
                              : Number((stdLengthFt * METRES_PER_FOOT).toFixed(2))
                          }
                          onChange={(e) => {
                            const raw = Math.max(1, Number(e.target.value) || 1);
                            const nextFt = stdDimUnit === 'ft' ? raw : raw / METRES_PER_FOOT;
                            handleUpdateStandardDimensions(stdWidthFt, nextFt, stdBearingDeg);
                          }}
                          className="w-full h-8 px-2 bg-ms-surface font-mono text-[12px]"
                        />
                      </label>
                      <label className="space-y-0.5 col-span-2">
                        <span className="text-[11px] text-ms-secondary inline-flex items-center gap-1">
                          <RotateCw className="w-3 h-3" />
                          Orientation bearing ({stdBearingDeg}°)
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={359}
                          step={1}
                          value={stdBearingDeg}
                          onChange={(e) =>
                            handleUpdateStandardDimensions(
                              stdWidthFt,
                              stdLengthFt,
                              Number(e.target.value)
                            )
                          }
                          className="w-full h-6 accent-ms-brand"
                        />
                      </label>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] text-ms-secondary">Quick-fill common sizes (optional)</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {UGANDA_PLOT_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleApplyStandardPreset(preset.id)}
                            className={`px-2 py-1.5 text-[11px] font-medium text-left cursor-pointer ${
                              stdPresetId === preset.id
                                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                                : 'bg-ms-surface text-ms-ink hover:bg-ms-surface-hover'
                            }`}
                          >
                            <div className="font-mono font-semibold">
                              {preset.widthFt}×{preset.lengthFt} feet
                            </div>
                            <div className="text-[11px] opacity-80">
                              ~{preset.decimals.toFixed(1)} decimals
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-ms-ink">
                    Points &amp; Geodesic Edges ({drawPoints.length} points · {draftEdges.length}{' '}
                    edges)
                  </div>
                  {draftStats && (
                    <div className="text-right tabular-nums">
                      <div className="font-semibold text-ms-link">
                        {formatArea(draftStats.areaM2, areaUnit)}
                      </div>
                      <div className="text-[11px] text-ms-secondary">
                        Perimeter {formatLength(draftStats.perimeterM, lengthUnit)}
                      </div>
                    </div>
                  )}
                </div>

                {drawPoints.length === 0 ? (
                  <div className="p-4 bg-ms-surface-secondary text-ms-secondary text-center text-[12px]">
                    {plotToolMode === 'standard'
                      ? 'Click anywhere on the satellite view above (or click "Drop at Map Center") to place a 50×100 ft plot.'
                      : 'Click corners on the satellite map above to start plotting.'}
                  </div>
                ) : (
                  <div className="max-h-52 overflow-y-auto">
                    <table className="w-full text-left tabular-nums">
                      <thead className="bg-ms-surface-secondary text-[11px] text-ms-muted uppercase">
                        <tr>
                          <th className="py-1.5 px-2">Point</th>
                          <th className="py-1.5 px-2">Lat, Lon</th>
                          <th className="py-1.5 px-2">Edge</th>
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

              <div className={embeddedExplorer ? 'bg-ms-surface p-3 space-y-2.5 flex flex-col justify-between' : 'xl:col-span-5 bg-ms-surface p-3 space-y-2.5 flex flex-col justify-between'}>
                <div className="space-y-2">
                  <div className="font-semibold text-ms-ink">Save Remote Plot</div>
                  {draftOverlapSummary.hasOverlap && (
                    <div className="p-2 bg-ms-warning-subtle text-ms-ink text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong>
                          Overlap: {draftOverlapSummary.totalOverlapM2.toFixed(1)} sq m
                        </strong>{' '}
                        with {draftOverlapSummary.overlappingNames.slice(0, 2).join(', ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAutoTrimDraftOverlap()}
                        className="inline-flex items-center gap-1 px-2 h-6 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium cursor-pointer"
                      >
                        <Scissors className="w-3 h-3" />
                        Auto-Trim
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-ms-secondary">Plot Name</span>
                      <input
                        type="text"
                        value={remotePlotAlias}
                        onChange={(e) => setRemotePlotAlias(e.target.value)}
                        placeholder={`Plot ${parcels.length + 1}`}
                        className="w-full h-8 px-2.5 bg-ms-surface-secondary text-ms-ink text-[12px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-ms-secondary">
                        Reference / Plot No.
                      </span>
                      <input
                        type="text"
                        value={remotePlotRef}
                        onChange={(e) => setRemotePlotRef(e.target.value)}
                        placeholder="e.g. BLK-E-14"
                        className="w-full h-8 px-2.5 bg-ms-surface-secondary text-ms-ink text-[12px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-ms-secondary">Locality</span>
                      <input
                        type="text"
                        value={remotePlotLocation}
                        onChange={(e) => setRemotePlotLocation(e.target.value)}
                        placeholder="e.g. Ntinda, Kampala"
                        className="w-full h-8 px-2.5 bg-ms-surface-secondary text-ms-ink text-[12px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-ms-secondary">Tenure</span>
                      <select
                        value={remotePlotTenure ?? ''}
                        onChange={(e) =>
                          setRemotePlotTenure(e.target.value as PropertyMetadata['tenure'])
                        }
                        className="w-full h-8 px-2 bg-ms-surface-secondary text-ms-ink text-[12px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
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
                    <span className="text-[11px] font-medium text-ms-secondary">Notes</span>
                    <input
                      type="text"
                      value={remotePlotNotes}
                      onChange={(e) => setRemotePlotNotes(e.target.value)}
                      placeholder="Optional boundary notes"
                      className="w-full h-8 px-2.5 bg-ms-surface-secondary text-ms-ink text-[12px] focus:outline-none focus:ring-1 focus:ring-ms-brand"
                    />
                  </label>
                  <div className="text-[11px] text-ms-muted">
                    Saved as indicative WGS84 (<code>map</code>). Ground verification required for
                    legal cadastre.
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawPoints([]);
                      setStdCenter(null);
                      setDrawMode(false);
                      setMapInteractionMode(embeddedExplorer ? 'select' : 'pan');
                    }}
                    className="px-3 h-8 bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  {draftOverlapSummary.hasOverlap && (
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = handleAutoTrimDraftOverlap();
                        if (trimmed) handleCommitDrawnParcel(trimmed);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 h-8 bg-ms-rail-bg text-ms-rail-text font-medium cursor-pointer"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      Auto-Trim &amp; Save
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={
                      drawPoints.length < 3 ||
                      (preventOverlap && draftOverlapSummary.hasOverlap)
                    }
                    onClick={() => handleCommitDrawnParcel()}
                    className="inline-flex items-center gap-1.5 px-4 h-8 bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover font-medium disabled:opacity-40 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save Plot ({drawPoints.length} points)
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        )}
    </div>
  );
};
