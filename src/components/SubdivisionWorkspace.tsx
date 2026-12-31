import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  Compass,
  Download,
  FileArchive,
  LayoutGrid,
  Map as MapIcon,
  PlusCircle,
  Route,
  Shield,
} from 'lucide-react';
import {
  computeInwardSetbackRing,
  runSubdivisionPlanner,
  type SubdivisionParams,
} from '../engine/advancedSurvey';
import { exportParcelsToDxf } from '../engine/geodesyTools';
import { exportSubdivisionToShapefileZip } from '../engine/shapefileEngine';
import {
  buildRevisionFromParts,
  formatArea,
  formatLength,
  METRES_PER_FOOT,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import type {
  AreaUnit,
  LengthUnit,
  LocalParcelRecord,
  Position,
  PropertyRecord,
} from '../types/parcel';
import { SatelliteGisMap } from './SatelliteGisMap';
import { GuidedSubdivisionPanel } from './GuidedSubdivisionPanel';
import { Table } from './ui/Table';

interface SubdivisionWorkspaceProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  properties?: PropertyRecord[];
  onSelectParcel: (id: string) => void;
  onCommitLotsToPortfolio?: (
    records: LocalParcelRecord[],
    summary: string,
    parentPropertyId?: string
  ) => void;
  onShapefileExported?: () => void;
}

const CANVAS_W = 760;
const CANVAS_H = 520;

export const SubdivisionWorkspace: React.FC<SubdivisionWorkspaceProps> = ({
  parcels,
  selectedParcelId,
  areaUnit,
  lengthUnit,
  properties = [],
  onSelectParcel,
  onCommitLotsToPortfolio,
  onShapefileExported,
}) => {
  const activeParcel =
    parcels.find((p) => p.id === selectedParcelId) ?? parcels[0] ?? null;

  const [plannerTab, setPlannerTab] = useState<'guided' | 'cad'>('guided');
  const [viewMode, setViewMode] = useState<'diagram' | 'satellite'>('diagram');
  const [mode, setMode] = useState<'rectangular' | 'equal-area'>('rectangular');
  const [roadNetworkMode, setRoadNetworkMode] = useState<'auto-network' | 'perimeter-only'>(
    'auto-network'
  );
  const [layoutPreset, setLayoutPreset] = useState<'standard' | 'cul-de-sac' | 'perimeter-loop'>(
    'standard'
  );
  const [lotWidthFt, setLotWidthFt] = useState(50);
  const [lotDepthFt, setLotDepthFt] = useState(100);
  const [targetCount, setTargetCount] = useState(6);
  const [orientation, setOrientation] = useState<'east-west' | 'north-south'>('east-west');
  const [roadSide, setRoadSide] = useState<SubdivisionParams['roadSide']>('west');
  const [spineRoadWidthFt, setSpineRoadWidthFt] = useState(30); // ~9.14 m collector
  const [feederRoadWidthFt, setFeederRoadWidthFt] = useState(20); // ~6.10 m local lane
  const [lotSetbackM, setLotSetbackM] = useState<number>(0);
  const [excludedLotIds, setExcludedLotIds] = useState<Set<string>>(new Set());
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const parentProperty = useMemo(() => {
    if (!activeParcel) return null;
    return (
      properties.find((pr) =>
        pr.linkedParcelIds.includes(activeParcel.revision.parcelId)
      ) ?? null
    );
  }, [properties, activeParcel]);

  const result = useMemo(() => {
    if (!activeParcel) return null;
    const effectiveSpineFt =
      layoutPreset === 'cul-de-sac'
        ? Math.max(spineRoadWidthFt, 32)
        : layoutPreset === 'perimeter-loop'
          ? Math.max(spineRoadWidthFt, 26)
          : spineRoadWidthFt;
    const effectiveFeederFt =
      layoutPreset === 'cul-de-sac'
        ? Math.max(feederRoadWidthFt, 24)
        : feederRoadWidthFt;

    return runSubdivisionPlanner(activeParcel.revision.geometry, {
      mode,
      lotWidthM: lotWidthFt * METRES_PER_FOOT,
      lotDepthM: lotDepthFt * METRES_PER_FOOT,
      targetCount,
      roadWidthM: effectiveSpineFt * METRES_PER_FOOT,
      feederRoadWidthM: effectiveFeederFt * METRES_PER_FOOT,
      roadSide,
      roadNetworkMode,
      orientation,
    });
  }, [
    activeParcel,
    mode,
    lotWidthFt,
    lotDepthFt,
    targetCount,
    spineRoadWidthFt,
    feederRoadWidthFt,
    roadSide,
    roadNetworkMode,
    orientation,
    layoutPreset,
  ]);

  const applyPreset = (wFt: number, dFt: number) => {
    setMode('rectangular');
    setLotWidthFt(wFt);
    setLotDepthFt(dFt);
    setExcludedLotIds(new Set());
  };

  const bounds = useMemo(() => {
    if (!activeParcel) return null;
    const parts = normalizeGeometryToParts(activeParcel.revision.geometry);
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    parts.forEach((poly) =>
      poly.forEach((ring) =>
        ring.forEach(([lon, lat]) => {
          minLon = Math.min(minLon, lon);
          maxLon = Math.max(maxLon, lon);
          minLat = Math.min(minLat, lat);
          maxLat = Math.max(maxLat, lat);
        })
      )
    );
    if (!Number.isFinite(minLon)) return null;
    return { minLon, maxLon, minLat, maxLat };
  }, [activeParcel]);

  const toScreen = (pt: Position): [number, number] => {
    if (!bounds) return [CANVAS_W / 2, CANVAS_H / 2];
    const midLat = (bounds.minLat + bounds.maxLat) / 2;
    const cosL = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
    const spanLon = Math.max((bounds.maxLon - bounds.minLon) * cosL, 0.0001);
    const spanLat = Math.max(bounds.maxLat - bounds.minLat, 0.0001);
    const scale = Math.min((CANVAS_W * 0.8) / spanLon, (CANVAS_H * 0.8) / spanLat);
    const cx = (bounds.minLon + bounds.maxLon) / 2;
    const cy = (bounds.minLat + bounds.maxLat) / 2;
    return [
      CANVAS_W / 2 + (pt[0] - cx) * cosL * scale,
      CANVAS_H / 2 - (pt[1] - cy) * scale,
    ];
  };

  const toggleExcludeLot = (lotId: string) => {
    setExcludedLotIds((prev) => {
      const next = new Set(prev);
      if (next.has(lotId)) next.delete(lotId);
      else next.add(lotId);
      return next;
    });
  };

  const handleExportGeoJson = () => {
    if (!activeParcel || !result) return;
    const fc = {
      type: 'FeatureCollection',
      properties: {
        parentParcelId: activeParcel.revision.parcelId,
        parentRevisionId: activeParcel.revision.revisionId,
        parentAlias: activeParcel.revision.alias,
        status: 'proposed-subdivision-indicative',
        roadNetworkMode,
        layoutPreset,
        allLotsServedByRoad: result.accessAudit.allLotsServed,
        reconciled: result.reconciled,
        parentAreaM2: Number(result.parentAreaM2.toFixed(4)),
        allocatedLotsAreaM2: Number(result.allocatedLotsAreaM2.toFixed(4)),
        roadAreaM2: Number(result.roadAreaM2.toFixed(4)),
        residualAreaM2: Number(result.residualAreaM2.toFixed(4)),
      },
      features: result.lots.map((lot) => ({
        type: 'Feature',
        id: lot.id,
        properties: {
          label: lot.label,
          kind: excludedLotIds.has(lot.id) ? 'green_reserve' : lot.kind,
          roadRole: lot.roadRole ?? null,
          areaM2: Number(lot.areaM2.toFixed(4)),
          widthM: Number(lot.widthM.toFixed(3)),
          depthM: Number(lot.depthM.toFixed(3)),
          hasRoadAccess: lot.hasRoadAccess,
          roadFrontageM: lot.roadFrontageM,
          accessRoadLabel: lot.accessRoadLabel,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [lot.corners],
        },
      })),
    };

    const blob = new Blob([JSON.stringify(fc, null, 2)], {
      type: 'application/geo+json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeParcel.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-subdivision.geojson`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Exported proposed subdivision GeoJSON with road frontage attributes.');
  };

  const handleExportShapefile = async () => {
    if (!activeParcel || !result) return;
    const { zipBytes, fileName, featureCount } = await exportSubdivisionToShapefileZip(
      activeParcel.revision.alias,
      result
    );
    const blob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    onShapefileExported?.();
    setStatusMsg(`Exported ESRI Shapefile (${fileName}) with ${featureCount} lots & road polygons.`);
  };

  const handleExportDxf = () => {
    if (!activeParcel || !result) return;
    const pseudoParcels: LocalParcelRecord[] = result.lots.map((lot) => {
      const open = lot.corners.slice(0, -1);
      const { revision } = buildRevisionFromParts({
        alias: lot.label,
        parts: [[open]],
        methods: ['manual'],
      });
      return {
        id: lot.id,
        origin: 'local-draft',
        sourceLabel: 'Subdivision CAD',
        revision,
        history: [revision],
      };
    });
    const dxf = exportParcelsToDxf(pseudoParcels);
    const blob = new Blob([dxf.dxfText], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeParcel.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-subdivision.dxf`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`Exported AutoCAD DXF with ${result.lots.length} lots & road reserves.`);
  };

  const handleSaveLotsAsParcels = () => {
    if (!activeParcel || !result || !onCommitLotsToPortfolio) return;
    const buildable = result.lots.filter(
      (l) => l.kind === 'lot' && !excludedLotIds.has(l.id)
    );
    if (buildable.length === 0) return;

    const newRecords: LocalParcelRecord[] = buildable.map((lot) => {
      const open = lot.corners.slice(0, -1);
      const { revision } = buildRevisionFromParts({
        alias: `${activeParcel.revision.alias} — ${lot.label}`,
        parts: [[open]],
        methods: ['manual'],
      });
      return {
        id: revision.parcelId,
        workspaceId: activeParcel.workspaceId,
        origin: 'local-draft',
        sourceLabel: `Subdivided from ${activeParcel.revision.alias}`,
        revision,
        history: [revision],
        metadata: {
          reference: `${activeParcel.metadata?.reference || 'SUB'}-${lot.id.toUpperCase()}`,
          location: activeParcel.metadata?.location || '',
          tenure: activeParcel.metadata?.tenure || '',
          notes: `Proposed lot with ${lot.roadFrontageM} m frontage on ${lot.accessRoadLabel ?? 'access road'}.`,
        },
      };
    });

    onCommitLotsToPortfolio(
      newRecords,
      `Added all ${newRecords.length} subdivided lots from "${activeParcel.revision.alias}" to portfolio${parentProperty ? ` and linked to "${parentProperty.title}"` : ''}.`,
      parentProperty?.id
    );
    setStatusMsg(
      `Saved all ${newRecords.length} full lots into portfolio${parentProperty ? ` (linked to ${parentProperty.title})` : ''}.`
    );
  };

  if (!activeParcel || !result) {
    return (
      <div className="bg-ms-surface p-10 text-center text-sm text-ms-secondary">
        No parcels available for subdivision planning.
      </div>
    );
  }

  const fullLots = result.lots.filter((l) => l.kind === 'lot');
  const activeFullLots = fullLots.filter((l) => !excludedLotIds.has(l.id));
  const residualLots = result.lots.filter((l) => l.kind === 'residual');
  const roadLots = result.lots.filter((l) => l.kind === 'road');

  return (
    <div className="space-y-3 h-full">
      <div className="bg-ms-surface border border-ms-border rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Subdivision planner mode">
          <button
            type="button"
            role="tab"
            aria-selected={plannerTab === 'guided'}
            onClick={() => setPlannerTab('guided')}
            className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              plannerTab === 'guided'
                ? 'bg-ms-brand text-ms-brand-on border border-ms-brand-edge'
                : 'bg-ms-subtle text-ms-text-secondary hover:text-ms-text'
            }`}
          >
            Guided Subdivision &amp; Road Access (L01–L08)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={plannerTab === 'cad'}
            onClick={() => setPlannerTab('cad')}
            className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              plannerTab === 'cad'
                ? 'bg-ms-brand text-ms-brand-on border border-ms-brand-edge'
                : 'bg-ms-subtle text-ms-text-secondary hover:text-ms-text'
            }`}
          >
            CAD / DXF / Shapefile Studio
          </button>
        </div>
        <span className="text-[11px] text-ms-text-secondary">
          Connected-graph access validation · Parent holding preserved without area double-counting
        </span>
      </div>

      {plannerTab === 'guided' ? (
        <GuidedSubdivisionPanel
          parcels={parcels}
          selectedParcelId={selectedParcelId}
          areaUnit={areaUnit}
          lengthUnit={lengthUnit}
          onSelectParcel={onSelectParcel}
          onCommitLotsToPortfolio={
            onCommitLotsToPortfolio
              ? (recs, sum) => onCommitLotsToPortfolio(recs, sum, parentProperty?.id)
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-3 h-full">
          {/* Left: Road-Access Controls & Reconciliation Audit */}
      <div className="flex flex-col bg-ms-surface overflow-hidden">
        <div className="px-3.5 py-2.5 bg-ms-surface-secondary">
          <h2 className="text-[14px] font-semibold text-ms-ink">
            Subdivision &amp; Universal Road Planner
          </h2>
          <p className="mt-0.5 text-[11px] text-ms-muted">
            Routes spine &amp; double-loaded feeder lanes so every plot gets direct road frontage.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-ms-border text-xs">
          {/* Parent Selection */}
          <div className="p-3.5 space-y-2">
            <label className="block space-y-1">
              <span className="font-semibold text-ms-ink">Locked Parent Parcel</span>
              <select
                value={activeParcel.id}
                onChange={(e) => {
                  onSelectParcel(e.target.value);
                  setExcludedLotIds(new Set());
                }}
                className="w-full h-8 px-2 bg-ms-surface-secondary text-ms-ink"
              >
                {parcels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.revision.alias} ({formatArea(p.revision.metrics.netM2, areaUnit)})
                  </option>
                ))}
              </select>
            </label>
            {parentProperty && (
              <div className="px-2 py-1.5 bg-ms-brand-subtle text-[11px] text-ms-ink flex items-center gap-1.5">
                <Building className="w-3.5 h-3.5 text-ms-link shrink-0" />
                <span className="truncate">
                  Auto-links committed lots to <strong>{parentProperty.title}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Access Road Network Architecture */}
          <div className="p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ms-ink">Road Network &amp; Layout Preset</span>
              <Route className="w-3.5 h-3.5 text-ms-link" />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-ms-surface-secondary">
              <button
                type="button"
                onClick={() => {
                  setRoadNetworkMode('auto-network');
                  if (roadSide === 'none') setRoadSide('west');
                }}
                className={`flex-1 py-1 text-[11.5px] font-medium whitespace-nowrap ${
                  roadNetworkMode === 'auto-network'
                    ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                    : 'text-ms-secondary hover:text-ms-ink'
                }`}
              >
                Universal Access
              </button>
              <button
                type="button"
                onClick={() => setRoadNetworkMode('perimeter-only')}
                className={`flex-1 py-1 text-[11.5px] font-medium whitespace-nowrap ${
                  roadNetworkMode === 'perimeter-only'
                    ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                    : 'text-ms-secondary hover:text-ms-ink'
                }`}
              >
                Single Edge (V15)
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'standard', label: 'Spine+Grid' },
                  { id: 'cul-de-sac', label: 'Cul-de-sac' },
                  { id: 'perimeter-loop', label: 'Loop Reserve' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setLayoutPreset(p.id)}
                  className={`py-1 text-[11px] font-medium ${
                    layoutPreset === p.id
                      ? 'bg-ms-ink text-white'
                      : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-ms-secondary">
                  {roadNetworkMode === 'auto-network' ? 'Main Spine Entry' : 'Perimeter Edge'}
                </span>
                <select
                  value={roadSide}
                  onChange={(e) => setRoadSide(e.target.value as SubdivisionParams['roadSide'])}
                  className="w-full h-8 px-2 bg-ms-surface-secondary text-ms-ink"
                >
                  {roadNetworkMode === 'perimeter-only' && (
                    <option value="none">No Road Reserve</option>
                  )}
                  <option value="west">West Spine (E–W Feeders)</option>
                  <option value="east">East Spine (E–W Feeders)</option>
                  <option value="south">South Spine (N–S Feeders)</option>
                  <option value="north">North Spine (N–S Feeders)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-ms-secondary">
                  {roadNetworkMode === 'auto-network' ? 'Spine Width (ft)' : 'Road Width (ft)'}
                </span>
                <input
                  type="number"
                  min={roadNetworkMode === 'auto-network' ? 12 : 0}
                  step={2}
                  disabled={roadSide === 'none'}
                  value={spineRoadWidthFt}
                  onChange={(e) => setSpineRoadWidthFt(Number(e.target.value) || 0)}
                  className="w-full h-8 px-2 font-mono tabular-nums"
                />
              </label>
            </div>

            {roadNetworkMode === 'auto-network' && mode === 'rectangular' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-ms-secondary">Feeder Width (ft)</span>
                  <input
                    type="number"
                    min={12}
                    step={2}
                    value={feederRoadWidthFt}
                    onChange={(e) => setFeederRoadWidthFt(Number(e.target.value) || 20)}
                    className="w-full h-8 px-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary flex items-center gap-1">
                    <Shield className="w-3 h-3 text-ms-link" />
                    Lot Setback
                  </span>
                  <select
                    value={lotSetbackM}
                    onChange={(e) => setLotSetbackM(Number(e.target.value))}
                    className="w-full h-8 px-2 bg-ms-surface-secondary font-mono text-ms-ink"
                  >
                    <option value={0}>Off</option>
                    <option value={2}>2 m</option>
                    <option value={3}>3 m</option>
                    <option value={5}>5 m</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          {/* Partition Strategy & Presets */}
          <div className="p-3.5 space-y-2.5">
            <div className="font-semibold text-ms-ink">Partition Strategy</div>
            <div className="flex items-center gap-1 p-0.5 bg-ms-surface-secondary">
              <button
                type="button"
                onClick={() => setMode('rectangular')}
                className={`flex-1 py-1 text-[11.5px] font-medium ${
                  mode === 'rectangular' ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                }`}
              >
                Rectangular Lots
              </button>
              <button
                type="button"
                onClick={() => setMode('equal-area')}
                className={`flex-1 py-1 text-[11.5px] font-medium ${
                  mode === 'equal-area' ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                }`}
              >
                Equal-Area Split
              </button>
            </div>

            {mode === 'rectangular' ? (
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => applyPreset(50, 100)}
                    className="py-1 bg-ms-surface-secondary hover:bg-ms-surface-hover font-mono text-[10.5px]"
                  >
                    50×100ft
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(100, 100)}
                    className="py-1 bg-ms-surface-secondary hover:bg-ms-surface-hover font-mono text-[10.5px]"
                  >
                    100×100ft
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(49.2126, 98.4252)}
                    className="py-1 bg-ms-surface-secondary hover:bg-ms-surface-hover font-mono text-[10.5px]"
                  >
                    15×30m
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(65.6168, 131.2336)}
                    className="py-1 bg-ms-surface-secondary hover:bg-ms-surface-hover font-mono text-[10.5px]"
                  >
                    20×40m
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-ms-secondary">Lot Width (ft)</span>
                    <input
                      type="number"
                      min={15}
                      step={5}
                      value={lotWidthFt}
                      onChange={(e) => setLotWidthFt(Number(e.target.value) || 50)}
                      className="w-full h-8 px-2 font-mono tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-ms-secondary">Lot Depth (ft)</span>
                    <input
                      type="number"
                      min={15}
                      step={5}
                      value={lotDepthFt}
                      onChange={(e) => setLotDepthFt(Number(e.target.value) || 100)}
                      className="w-full h-8 px-2 font-mono tabular-nums"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-ms-secondary">Target Lots (2–24)</span>
                  <input
                    type="number"
                    min={2}
                    max={24}
                    value={targetCount}
                    onChange={(e) => setTargetCount(Number(e.target.value) || 2)}
                    className="w-full h-8 px-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Sweep Axis</span>
                  <select
                    value={orientation}
                    disabled={roadNetworkMode === 'auto-network'}
                    onChange={(e) => setOrientation(e.target.value as 'east-west' | 'north-south')}
                    className="w-full h-8 px-2 bg-ms-surface-secondary text-ms-ink"
                  >
                    <option value="east-west">East–West Strips</option>
                    <option value="north-south">North–South Strips</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          {/* Road Access Compliance & Reconciliation Audit */}
          <div className="p-3.5 space-y-2.5">
            <div className="font-semibold text-ms-ink">Road Access &amp; Reconciliation Audit</div>

            <div
              className={`p-2.5 flex items-start gap-2 ${
                result.accessAudit.allLotsServed
                  ? 'bg-ms-brand-subtle text-ms-ink'
                  : 'bg-ms-warning-subtle text-ms-warning'
              }`}
            >
              {result.accessAudit.allLotsServed ? (
                <CheckCircle2 className="w-4 h-4 text-ms-link shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="text-[11px]">
                <div className="font-semibold">
                  {result.accessAudit.allLotsServed
                    ? `100% Road Access Verified (${result.accessAudit.lotsWithRoadAccess}/${result.accessAudit.totalBuildableLots} plots)`
                    : `${result.accessAudit.landlockedCount} Landlocked Plot${result.accessAudit.landlockedCount === 1 ? '' : 's'} Detected`}
                </div>
                <div className="font-mono tabular-nums mt-0.5 text-ms-secondary">
                  {result.accessAudit.roadSegmentCount} road corridor
                  {result.accessAudit.roadSegmentCount === 1 ? '' : 's'} ·{' '}
                  {result.accessAudit.roadSharePct.toFixed(1)}% road reserve
                </div>
              </div>
            </div>

            <dl className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <dt className="text-ms-secondary">Parent Envelope</dt>
                <dd className="font-mono font-medium tabular-nums">
                  {formatArea(result.parentAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ms-secondary">Road Network ({roadLots.length} segments)</dt>
                <dd className="font-mono tabular-nums">
                  {formatArea(result.roadAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ms-secondary">Net Developable Area</dt>
                <dd className="font-mono tabular-nums">
                  {formatArea(result.developableAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ms-secondary">
                  Active Saleable Lots ({activeFullLots.length}/{fullLots.length})
                </dt>
                <dd className="font-mono font-semibold tabular-nums text-ms-link">
                  {formatArea(result.allocatedLotsAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ms-secondary">Residuals ({residualLots.length})</dt>
                <dd className="font-mono tabular-nums text-ms-warning">
                  {formatArea(result.residualAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between pt-1">
                <dt className="text-ms-secondary">Reconciliation Delta</dt>
                <dd className="font-mono tabular-nums text-ms-link">
                  {result.reconciliationDiffM2.toFixed(4)} m² ({result.reconciled ? 'PASS' : 'CHECK'})
                </dd>
              </div>
            </dl>

            {result.warnings.length > 0 && (
              <div className="p-2 bg-ms-warning-subtle text-[11px] text-ms-warning space-y-1">
                {result.warnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-3 gap-1 pt-1">
              <button
                type="button"
                onClick={handleExportShapefile}
                className="inline-flex items-center justify-center gap-1 py-1.5 px-2 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium hover:bg-ms-brand-hover whitespace-nowrap"
              >
                <FileArchive className="w-3.5 h-3.5" />
                SHP
              </button>
              <button
                type="button"
                onClick={handleExportDxf}
                className="inline-flex items-center justify-center gap-1 py-1.5 px-2 bg-ms-brand-subtle text-ms-link text-[11px] font-medium hover:bg-ms-brand hover:text-ms-brand-fg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                DXF
              </button>
              <button
                type="button"
                onClick={handleExportGeoJson}
                className="inline-flex items-center justify-center gap-1 py-1.5 px-2 bg-ms-surface-secondary text-ms-ink text-[11px] font-medium hover:bg-ms-surface-hover whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                GeoJSON
              </button>
            </div>

            {onCommitLotsToPortfolio && activeFullLots.length > 0 && (
              <button
                type="button"
                onClick={handleSaveLotsAsParcels}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-ms-brand text-ms-brand-fg font-semibold font-medium hover:bg-ms-brand-hover"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Commit All {activeFullLots.length} Active Lots to Portfolio
              </button>
            )}

            {statusMsg && (
              <div className="text-[11px] text-ms-link font-medium">{statusMsg}</div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Dual Viewport + Lot Register */}
      <div className="flex flex-col gap-3 min-w-0">
        <div className="bg-ms-surface overflow-hidden flex flex-col">
          <div className="px-3.5 py-2 bg-ms-surface-secondary flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-semibold text-ms-ink inline-flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-ms-link" />
              <span>
                {activeFullLots.length} Saleable Lots
                {excludedLotIds.size > 0 ? ` (${excludedLotIds.size} Green Reserve)` : ''} ·{' '}
                {roadLots.length} Access Roads
                {residualLots.length > 0 ? ` · ${residualLots.length} Residuals` : ''}
              </span>
            </div>

            <div className="flex items-center gap-1 bg-ms-surface p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('diagram')}
                className={`px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap ${
                  viewMode === 'diagram'
                    ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                    : 'text-ms-secondary hover:text-ms-ink'
                }`}
              >
                Survey Plan
              </button>
              <button
                type="button"
                onClick={() => setViewMode('satellite')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap ${
                  viewMode === 'satellite'
                    ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                    : 'text-ms-secondary hover:text-ms-ink'
                }`}
              >
                <MapIcon className="w-3 h-3" />
                Satellite GIS
              </button>
            </div>
          </div>

          {viewMode === 'satellite' ? (
            <div className="min-h-[460px]">
              <SatelliteGisMap
                parcels={[activeParcel]}
                selectedParcelId={activeParcel.id}
                selectedAnalysis={null}
                subdivisionLots={result.lots}
                areaUnit={areaUnit}
                lengthUnit={lengthUnit}
              />
            </div>
          ) : (
            <div className="relative bg-ms-canvas min-h-[420px]">
              <svg
                viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
                className="w-full h-full block"
                role="img"
                aria-label={`Proposed subdivision diagram for ${activeParcel.revision.alias}`}
              >
                <defs>
                  <pattern
                    id="roadHatch"
                    width="8"
                    height="8"
                    patternTransform="rotate(45 0 0)"
                    patternUnits="userSpaceOnUse"
                  >
                    <line x1="0" y1="0" x2="0" y2="8" stroke="#6b7280" strokeWidth="1.25" />
                  </pattern>
                </defs>

                {result.lots.map((lot) => {
                  const pts = lot.corners.map((c) => toScreen(c));
                  const d = `M ${pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L ')} Z`;
                  const cx =
                    pts.slice(0, -1).reduce((a, p) => a + p[0], 0) / Math.max(1, pts.length - 1);
                  const cy =
                    pts.slice(0, -1).reduce((a, p) => a + p[1], 0) / Math.max(1, pts.length - 1);
                  const isSel = selectedLotId === lot.id;
                  const isGreen = excludedLotIds.has(lot.id);

                  const fill =
                    lot.kind === 'road'
                      ? lot.roadRole === 'spine'
                        ? '#cbd5e1'
                        : 'url(#roadHatch)'
                      : isGreen
                        ? 'rgba(21, 128, 61, 0.25)'
                        : lot.kind === 'residual'
                          ? 'rgba(180, 83, 9, 0.2)'
                          : !lot.hasRoadAccess
                            ? 'rgba(185, 28, 28, 0.2)'
                            : isSel
                              ? 'rgba(47, 111, 85, 0.34)'
                              : 'rgba(47, 111, 85, 0.14)';
                  const stroke =
                    lot.kind === 'road'
                      ? '#4b5563'
                      : isGreen
                        ? '#15803d'
                        : lot.kind === 'residual'
                          ? '#b45309'
                          : !lot.hasRoadAccess
                            ? '#b91c1c'
                            : '#2f6f55';

                  const minPxX = Math.min(...pts.map((p) => p[0]));
                  const maxPxX = Math.max(...pts.map((p) => p[0]));
                  const minPxY = Math.min(...pts.map((p) => p[1]));
                  const maxPxY = Math.max(...pts.map((p) => p[1]));
                  const showLabel = maxPxX - minPxX > 26 && maxPxY - minPxY > 14;

                  // Optional per-lot building setback preview
                  let setbackPath: string | null = null;
                  if (lotSetbackM > 0 && lot.kind === 'lot' && !isGreen) {
                    const sb = computeInwardSetbackRing(lot.corners, lotSetbackM);
                    if (sb.ring.length >= 4) {
                      const sbPts = sb.ring.map((c) => toScreen(c));
                      setbackPath = `M ${sbPts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L ')} Z`;
                    }
                  }

                  return (
                    <g
                      key={lot.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedLotId(isSel ? null : lot.id)}
                    >
                      <path
                        d={d}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSel ? 2.5 : 1.25}
                        strokeDasharray={lot.kind === 'residual' ? '5 3' : undefined}
                      />
                      {setbackPath && (
                        <path
                          d={setbackPath}
                          fill="none"
                          stroke="#0284c7"
                          strokeWidth={0.9}
                          strokeDasharray="3 2"
                        />
                      )}
                      {showLabel && (
                        <g pointerEvents="none">
                          <text
                            x={cx}
                            y={maxPxY - minPxY > 28 && lot.kind !== 'road' ? cy - 2 : cy + 3}
                            textAnchor="middle"
                            fontSize={lot.kind === 'road' ? 9 : 9.5}
                            fontWeight={700}
                            fill="#141c27"
                          >
                            {lot.kind === 'road'
                              ? lot.roadRole === 'spine'
                                ? 'SPINE ROAD'
                                : 'ACCESS LANE'
                              : isGreen
                                ? 'PARK'
                                : lot.label.replace('Residual ', 'R')}
                          </text>
                          {lot.kind !== 'road' && maxPxX - minPxX > 44 && maxPxY - minPxY > 28 && (
                            <text
                              x={cx}
                              y={cy + 9.5}
                              textAnchor="middle"
                              fontSize={8}
                              fill="#4c5a6b"
                            >
                              {Math.round(lot.areaM2).toLocaleString()} m²
                            </text>
                          )}
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>

              <div className="absolute top-2.5 right-2.5 px-2.5 py-1 bg-ms-surface/95 text-[11px] font-medium text-ms-secondary flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-ms-link" />
                <span>Local ENU Metric Frame · Proposed</span>
              </div>

              <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 bg-ms-surface/95 text-[11px] text-ms-secondary flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#2f6f55]/30 inline-block" />
                  Served Lot
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#cbd5e1] inline-block" />
                  Road Corridor
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#15803d]/30 inline-block" />
                  Park / Utility
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#b45309]/25 inline-block" />
                  Residual
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Lot, Road Frontage & Residual Schedule Table */}
        <div className="bg-ms-surface overflow-hidden">
          <div className="px-3.5 py-2 bg-ms-surface-secondary flex items-center justify-between text-xs">
            <span className="font-semibold text-ms-ink">
              Subdivision Lot &amp; Road Frontage Register
            </span>
            <span className="text-ms-muted font-mono tabular-nums">
              {result.lots.length} total polygons (click Toggle Reserve to set park/utility lots)
            </span>
          </div>
          <Table<(typeof result.lots)[number]>
            dense
            maxHeightClass="max-h-60"
            rows={result.lots}
            rowKey={(lot) => lot.id}
            onRowClick={(lot) => setSelectedLotId(lot.id)}
            isRowSelected={(lot) => selectedLotId === lot.id}
            columns={[
              {
                id: 'allocation',
                header: 'Allocation',
                sortable: true,
                sortKey: (lot) => lot.label,
                cell: (lot) => <span className="font-medium text-ms-ink">{lot.label}</span>,
              },
              {
                id: 'type',
                header: 'Type',
                sortable: true,
                sortKey: (lot) => lot.kind,
                cell: (lot) => {
                  const isGreen = excludedLotIds.has(lot.id);
                  return (
                    <span className="text-ms-secondary capitalize">
                      {lot.kind === 'road'
                        ? `${lot.roadRole ?? 'access'} road`
                        : isGreen
                          ? 'green / utility reserve'
                          : lot.kind}
                    </span>
                  );
                },
              },
              {
                id: 'roadAccess',
                header: 'Road Access',
                cell: (lot) =>
                  lot.kind === 'road' ? (
                    <span className="text-ms-muted">Public corridor</span>
                  ) : lot.hasRoadAccess ? (
                    <span className="text-ms-link font-medium">{lot.accessRoadLabel}</span>
                  ) : (
                    <span className="text-ms-error font-medium">Landlocked</span>
                  ),
              },
              {
                id: 'frontage',
                header: 'Frontage',
                numeric: true,
                sortable: true,
                sortKey: (lot) => lot.roadFrontageM,
                cell: (lot) =>
                  lot.kind === 'road' ? '—' : formatLength(lot.roadFrontageM, lengthUnit),
              },
              {
                id: 'dims',
                header: 'Dimensions',
                numeric: true,
                cell: (lot) => (
                  <>
                    {formatLength(lot.widthM, lengthUnit)} × {formatLength(lot.depthM, lengthUnit)}
                  </>
                ),
              },
              {
                id: 'area',
                header: 'Area',
                numeric: true,
                sortable: true,
                sortKey: (lot) => lot.areaM2,
                cell: (lot) => (
                  <span className="font-medium text-ms-ink">
                    {formatArea(lot.areaM2, areaUnit)}
                  </span>
                ),
              },
              {
                id: 'use',
                header: 'Use',
                align: 'right',
                cell: (lot) => {
                  const isGreen = excludedLotIds.has(lot.id);
                  return (
                    lot.kind === 'lot' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExcludeLot(lot.id);
                        }}
                        className="text-[11px] font-medium text-ms-link hover:underline"
                      >
                        {isGreen ? 'Restore Lot' : 'Set Park'}
                      </button>
                    )
                  );
                },
              },
            ]}
          />
        </div>
        </div>
      </div>
      )}
    </div>
  );
};
