import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Download,
  FileArchive,
  LayoutGrid,
  Map as MapIcon,
  PlusCircle,
  Route,
} from 'lucide-react';
import {
  runSubdivisionPlanner,
  type SubdivisionParams,
} from '../engine/advancedSurvey';
import { exportSubdivisionToShapefileZip } from '../engine/shapefileEngine';
import {
  buildRevisionFromParts,
  formatArea,
  formatLength,
  METRES_PER_FOOT,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import type { AreaUnit, LengthUnit, LocalParcelRecord, Position } from '../types/parcel';
import { SatelliteGisMap } from './SatelliteGisMap';

interface SubdivisionWorkspaceProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  onSelectParcel: (id: string) => void;
  onCommitLotsToPortfolio?: (records: LocalParcelRecord[], summary: string) => void;
  onShapefileExported?: () => void;
}

const CANVAS_W = 760;
const CANVAS_H = 520;

export const SubdivisionWorkspace: React.FC<SubdivisionWorkspaceProps> = ({
  parcels,
  selectedParcelId,
  areaUnit,
  lengthUnit,
  onSelectParcel,
  onCommitLotsToPortfolio,
  onShapefileExported,
}) => {
  const activeParcel =
    parcels.find((p) => p.id === selectedParcelId) ?? parcels[0] ?? null;

  const [viewMode, setViewMode] = useState<'diagram' | 'satellite'>('diagram');
  const [mode, setMode] = useState<'rectangular' | 'equal-area'>('rectangular');
  const [roadNetworkMode, setRoadNetworkMode] = useState<'auto-network' | 'perimeter-only'>(
    'auto-network'
  );
  const [lotWidthFt, setLotWidthFt] = useState(50);
  const [lotDepthFt, setLotDepthFt] = useState(100);
  const [targetCount, setTargetCount] = useState(6);
  const [orientation, setOrientation] = useState<'east-west' | 'north-south'>('east-west');
  const [roadSide, setRoadSide] = useState<SubdivisionParams['roadSide']>('west');
  const [spineRoadWidthFt, setSpineRoadWidthFt] = useState(30); // ~9.14 m collector
  const [feederRoadWidthFt, setFeederRoadWidthFt] = useState(20); // ~6.10 m local lane
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const result = useMemo(() => {
    if (!activeParcel) return null;
    return runSubdivisionPlanner(activeParcel.revision.geometry, {
      mode,
      lotWidthM: lotWidthFt * METRES_PER_FOOT,
      lotDepthM: lotDepthFt * METRES_PER_FOOT,
      targetCount,
      roadWidthM: spineRoadWidthFt * METRES_PER_FOOT,
      feederRoadWidthM: feederRoadWidthFt * METRES_PER_FOOT,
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
  ]);

  const applyPreset = (wFt: number, dFt: number) => {
    setMode('rectangular');
    setLotWidthFt(wFt);
    setLotDepthFt(dFt);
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
          kind: lot.kind,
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

  const handleSaveLotsAsParcels = () => {
    if (!activeParcel || !result || !onCommitLotsToPortfolio) return;
    const buildable = result.lots.filter((l) => l.kind === 'lot').slice(0, 24);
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
      `Added ${newRecords.length} subdivided lots from "${activeParcel.revision.alias}" to your Local Portfolio.`
    );
    setStatusMsg(`Saved ${newRecords.length} full lots into your Local Portfolio.`);
  };

  if (!activeParcel || !result) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-600">
        No parcels available for subdivision planning.
      </div>
    );
  }

  const fullLots = result.lots.filter((l) => l.kind === 'lot');
  const residualLots = result.lots.filter((l) => l.kind === 'residual');
  const roadLots = result.lots.filter((l) => l.kind === 'road');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_minmax(0,1fr)] gap-4 h-full">
      {/* Left: Universal Road-Access Controls & Reconciliation Audit */}
      <div className="flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-[#122E26]">
            Subdivision & Universal Road Planner
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Routes spine & double-loaded feeder lanes so every plot gets direct road frontage.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 text-xs">
          {/* Parent Selection */}
          <div className="p-4 space-y-2">
            <label className="block space-y-1">
              <span className="font-semibold text-[#122E26]">Locked Parent Parcel</span>
              <select
                value={activeParcel.id}
                onChange={(e) => onSelectParcel(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white text-slate-800"
              >
                {parcels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.revision.alias} ({formatArea(p.revision.metrics.netM2, areaUnit)})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Access Road Network Architecture */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#122E26]">Road Network Mode</span>
              <Route className="w-3.5 h-3.5 text-[#00634F]" />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => {
                  setRoadNetworkMode('auto-network');
                  if (roadSide === 'none') setRoadSide('west');
                }}
                className={`flex-1 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                  roadNetworkMode === 'auto-network'
                    ? 'bg-white text-[#122E26] shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Universal Access
              </button>
              <button
                type="button"
                onClick={() => setRoadNetworkMode('perimeter-only')}
                className={`flex-1 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                  roadNetworkMode === 'perimeter-only'
                    ? 'bg-white text-[#122E26] shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Single Edge (V15)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-slate-600">
                  {roadNetworkMode === 'auto-network' ? 'Main Spine Entry' : 'Perimeter Edge'}
                </span>
                <select
                  value={roadSide}
                  onChange={(e) => setRoadSide(e.target.value as SubdivisionParams['roadSide'])}
                  className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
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
                <span className="text-slate-600">
                  {roadNetworkMode === 'auto-network' ? 'Spine Width (ft)' : 'Road Width (ft)'}
                </span>
                <input
                  type="number"
                  min={roadNetworkMode === 'auto-network' ? 12 : 0}
                  step={2}
                  disabled={roadSide === 'none'}
                  value={spineRoadWidthFt}
                  onChange={(e) => setSpineRoadWidthFt(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono tabular-nums disabled:bg-slate-50"
                />
              </label>
            </div>

            {roadNetworkMode === 'auto-network' && mode === 'rectangular' && (
              <label className="block space-y-1">
                <span className="text-slate-600">Internal Feeder Lane Width (ft)</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={12}
                    step={2}
                    value={feederRoadWidthFt}
                    onChange={(e) => setFeederRoadWidthFt(Number(e.target.value) || 20)}
                    className="w-28 px-2.5 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                  <span className="text-[11px] font-mono text-slate-500">
                    ({(feederRoadWidthFt * METRES_PER_FOOT).toFixed(2)} m · double-loaded lanes)
                  </span>
                </div>
              </label>
            )}
          </div>

          {/* Partition Strategy & Presets */}
          <div className="p-4 space-y-3">
            <div className="font-semibold text-[#122E26]">Partition Strategy</div>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setMode('rectangular')}
                className={`flex-1 py-1.5 text-xs font-medium rounded ${
                  mode === 'rectangular' ? 'bg-white text-[#122E26] shadow-xs' : 'text-slate-600'
                }`}
              >
                Rectangular Lots
              </button>
              <button
                type="button"
                onClick={() => setMode('equal-area')}
                className={`flex-1 py-1.5 text-xs font-medium rounded ${
                  mode === 'equal-area' ? 'bg-white text-[#122E26] shadow-xs' : 'text-slate-600'
                }`}
              >
                Equal-Area Split
              </button>
            </div>

            {mode === 'rectangular' ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPreset(50, 100)}
                    className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-mono text-[11px]"
                  >
                    50 × 100 ft
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(100, 100)}
                    className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-mono text-[11px]"
                  >
                    100 × 100 ft
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(49.2126, 98.4252)}
                    className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-mono text-[11px]"
                  >
                    15 × 30 m
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(65.6168, 131.2336)}
                    className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-mono text-[11px]"
                  >
                    20 × 40 m
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-slate-600">Lot Width (ft)</span>
                    <input
                      type="number"
                      min={15}
                      step={5}
                      value={lotWidthFt}
                      onChange={(e) => setLotWidthFt(Number(e.target.value) || 50)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">Lot Depth (ft)</span>
                    <input
                      type="number"
                      min={15}
                      step={5}
                      value={lotDepthFt}
                      onChange={(e) => setLotDepthFt(Number(e.target.value) || 100)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-600">Target Lots (2–24)</span>
                  <input
                    type="number"
                    min={2}
                    max={24}
                    value={targetCount}
                    onChange={(e) => setTargetCount(Number(e.target.value) || 2)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Sweep Axis</span>
                  <select
                    value={orientation}
                    disabled={roadNetworkMode === 'auto-network'}
                    onChange={(e) => setOrientation(e.target.value as 'east-west' | 'north-south')}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white disabled:bg-slate-50"
                  >
                    <option value="east-west">East–West Strips</option>
                    <option value="north-south">North–South Strips</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          {/* Road Access Compliance & Reconciliation Audit */}
          <div className="p-4 space-y-2.5">
            <div className="font-semibold text-[#122E26]">Road Access & Reconciliation Audit</div>

            <div
              className={`p-2.5 rounded-md border flex items-start gap-2 ${
                result.accessAudit.allLotsServed
                  ? 'bg-[#E6F4EE] border-[#00634F]/25 text-[#122E26]'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              {result.accessAudit.allLotsServed ? (
                <CheckCircle2 className="w-4 h-4 text-[#00634F] shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              )}
              <div className="text-[11px]">
                <div className="font-semibold">
                  {result.accessAudit.allLotsServed
                    ? `100% Road Access Verified (${result.accessAudit.lotsWithRoadAccess}/${result.accessAudit.totalBuildableLots} plots)`
                    : `${result.accessAudit.landlockedCount} Landlocked Plot${result.accessAudit.landlockedCount === 1 ? '' : 's'} Detected`}
                </div>
                <div className="font-mono tabular-nums mt-0.5 text-slate-700">
                  {result.accessAudit.roadSegmentCount} road corridor
                  {result.accessAudit.roadSegmentCount === 1 ? '' : 's'} ·{' '}
                  {result.accessAudit.roadSharePct.toFixed(1)}% road reserve
                </div>
              </div>
            </div>

            <dl className="space-y-1.5 text-[11px]">
              <div className="flex justify-between">
                <dt className="text-slate-600">Parent Envelope</dt>
                <dd className="font-mono font-medium tabular-nums">
                  {formatArea(result.parentAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Road Network ({roadLots.length} segments)</dt>
                <dd className="font-mono tabular-nums">
                  {formatArea(result.roadAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Net Developable Area</dt>
                <dd className="font-mono tabular-nums">
                  {formatArea(result.developableAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Full Lots ({fullLots.length})</dt>
                <dd className="font-mono font-semibold tabular-nums text-[#00634F]">
                  {formatArea(result.allocatedLotsAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Residuals ({residualLots.length})</dt>
                <dd className="font-mono tabular-nums text-amber-800">
                  {formatArea(result.residualAreaM2, areaUnit)}
                </dd>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-100">
                <dt className="text-slate-600">Area Reconciliation Delta</dt>
                <dd className="font-mono tabular-nums text-[#00634F]">
                  {result.reconciliationDiffM2.toFixed(4)} m² ({result.reconciled ? 'PASS' : 'CHECK'})
                </dd>
              </div>
            </dl>

            {result.warnings.length > 0 && (
              <div className="p-2 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                {result.warnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={handleExportShapefile}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md bg-[#00634F] text-white font-medium hover:bg-[#004D3D] whitespace-nowrap"
              >
                <FileArchive className="w-3.5 h-3.5" />
                Shapefile (.zip)
              </button>
              <button
                type="button"
                onClick={handleExportGeoJson}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md border border-slate-300 bg-white text-[#122E26] font-medium hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                GeoJSON
              </button>
            </div>

            {onCommitLotsToPortfolio && fullLots.length > 0 && (
              <button
                type="button"
                onClick={handleSaveLotsAsParcels}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md border border-[#00634F]/30 bg-[#E6F4EE] text-[#122E26] font-medium hover:bg-[#D4F4E4]"
              >
                <PlusCircle className="w-3.5 h-3.5 text-[#00634F]" />
                Save {Math.min(24, fullLots.length)} Full Lots to Local Portfolio
              </button>
            )}

            {statusMsg && (
              <div className="text-[11px] text-[#00634F] font-medium">{statusMsg}</div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Dual Viewport (ENU Engineering Plan / Google Satellite GIS) + Lot Register */}
      <div className="flex flex-col gap-4 min-w-0">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-semibold text-[#122E26] inline-flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-[#00634F]" />
              <span>
                {fullLots.length} Full Lots · {roadLots.length} Access Roads
                {residualLots.length > 0 ? ` · ${residualLots.length} Residuals` : ''}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setViewMode('diagram')}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                    viewMode === 'diagram'
                      ? 'bg-white text-[#122E26] shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Survey Plan
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('satellite')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                    viewMode === 'satellite'
                      ? 'bg-white text-[#122E26] shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  <MapIcon className="w-3 h-3" />
                  Satellite GIS
                </button>
              </div>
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
            <div className="relative bg-[#F1F5F0] min-h-[420px]">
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
                    <line x1="0" y1="0" x2="0" y2="8" stroke="#64748b" strokeWidth="1.25" />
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

                  const fill =
                    lot.kind === 'road'
                      ? lot.roadRole === 'spine'
                        ? '#cbd5e1'
                        : 'url(#roadHatch)'
                      : lot.kind === 'residual'
                        ? 'rgba(251, 191, 36, 0.25)'
                        : !lot.hasRoadAccess
                          ? 'rgba(239, 68, 68, 0.22)'
                          : isSel
                            ? 'rgba(0, 99, 79, 0.36)'
                            : 'rgba(0, 99, 79, 0.16)';
                  const stroke =
                    lot.kind === 'road'
                      ? '#475569'
                      : lot.kind === 'residual'
                        ? '#b45309'
                        : !lot.hasRoadAccess
                          ? '#dc2626'
                          : '#00634f';

                  // Only show text if polygon box is wide enough
                  const minPxX = Math.min(...pts.map((p) => p[0]));
                  const maxPxX = Math.max(...pts.map((p) => p[0]));
                  const minPxY = Math.min(...pts.map((p) => p[1]));
                  const maxPxY = Math.max(...pts.map((p) => p[1]));
                  const showLabel = maxPxX - minPxX > 26 && maxPxY - minPxY > 14;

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
                      {showLabel && (
                        <text
                          x={cx}
                          y={cy + 3}
                          textAnchor="middle"
                          fontSize={lot.kind === 'road' ? 9 : 9.5}
                          fontWeight={600}
                          fill={lot.kind === 'road' ? '#1e293b' : '#122e26'}
                          className="font-mono"
                        >
                          {lot.kind === 'road'
                            ? lot.roadRole === 'spine'
                              ? 'SPINE'
                              : 'LANE'
                            : lot.label.replace('Residual ', 'R')}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              <div className="absolute top-3 right-3 px-2.5 py-1.5 rounded-md bg-white/95 border border-slate-200 text-[11px] font-mono text-slate-700 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-[#00634F]" />
                <span>Local ENU Metric Frame · Proposed</span>
              </div>

              <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-md bg-white/95 border border-slate-200 text-[11px] text-slate-700 flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-[#D4F4E4] border border-[#00634F]" />
                  Served Lot
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-slate-300 border border-slate-600" />
                  Spine / Feeder Road
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-amber-100 border border-amber-600 border-dashed" />
                  Residual
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Lot, Road Frontage & Residual Schedule Table */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#122E26]">
              Subdivision Lot & Road Frontage Register
            </span>
            <span className="text-slate-500 font-mono tabular-nums">
              {result.lots.length} total polygons
            </span>
          </div>
          <div className="max-h-60 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2 px-3.5 font-medium">Allocation</th>
                  <th className="py-2 px-3.5 font-medium">Type</th>
                  <th className="py-2 px-3.5 font-medium">Road Access</th>
                  <th className="py-2 px-3.5 font-medium text-right">Frontage</th>
                  <th className="py-2 px-3.5 font-medium text-right">Dimensions</th>
                  <th className="py-2 px-3.5 font-medium text-right">Area</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.lots.map((lot) => (
                  <tr
                    key={lot.id}
                    onClick={() => setSelectedLotId(lot.id)}
                    className={`cursor-pointer ${
                      selectedLotId === lot.id ? 'bg-[#D4F4E4]/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 px-3.5 font-medium text-[#122E26]">{lot.label}</td>
                    <td className="py-2 px-3.5 text-slate-600 capitalize">
                      {lot.kind === 'road' ? `${lot.roadRole ?? 'access'} road` : lot.kind}
                    </td>
                    <td className="py-2 px-3.5">
                      {lot.kind === 'road' ? (
                        <span className="text-slate-500">Public corridor</span>
                      ) : lot.hasRoadAccess ? (
                        <span className="text-[#00634F] font-medium">
                          {lot.accessRoadLabel}
                        </span>
                      ) : (
                        <span className="text-red-700 font-medium">Landlocked</span>
                      )}
                    </td>
                    <td className="py-2 px-3.5 text-right font-mono tabular-nums text-slate-700">
                      {lot.kind === 'road' ? '—' : formatLength(lot.roadFrontageM, lengthUnit)}
                    </td>
                    <td className="py-2 px-3.5 text-right font-mono tabular-nums text-slate-700">
                      {formatLength(lot.widthM, lengthUnit)} × {formatLength(lot.depthM, lengthUnit)}
                    </td>
                    <td className="py-2 px-3.5 text-right font-mono tabular-nums font-medium text-[#122E26]">
                      {formatArea(lot.areaM2, areaUnit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
