import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Fence,
  Focus,
  History,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import {
  exportRevisionToCsv,
  exportRevisionToGeoJson,
  exportRevisionToKml,
  formatDms,
  wgs84ToUtm,
} from '../engine/advancedSurvey';
import { exportParcelsToShapefileZip } from '../engine/shapefileEngine';
import {
  formatArea,
  formatBearing,
  formatLength,
} from '../engine/surveyEngine';
import type {
  AreaUnit,
  LengthUnit,
  LocalParcelRecord,
  ParcelRevision,
  SurveyAnalysis,
} from '../types/parcel';

interface ParcelInspectorProps {
  parcel: LocalParcelRecord;
  activeRevision: ParcelRevision;
  compareRevisionId: string | null;
  analysis: SurveyAnalysis;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  defaultCoordFormat?: 'dd' | 'dms' | 'utm';
  selectedEdgeId: string | null;
  focusPartIndex: number | null;
  onAreaUnitChange: (unit: AreaUnit) => void;
  onLengthUnitChange: (unit: LengthUnit) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onFocusPart: (partIndex: number | null) => void;
  onSelectRevision: (revisionId: string) => void;
  onToggleCompareRevision: (revisionId: string | null) => void;
  onEditInField: (parcel: LocalParcelRecord) => void;
  onOpenPrintPlan: (parcel: LocalParcelRecord) => void;
  onShapefileExported?: () => void;
}

export const ParcelInspector: React.FC<ParcelInspectorProps> = ({
  parcel,
  activeRevision,
  compareRevisionId,
  analysis,
  areaUnit,
  lengthUnit,
  defaultCoordFormat = 'dd',
  selectedEdgeId,
  focusPartIndex,
  onAreaUnitChange,
  onLengthUnitChange,
  onSelectEdge,
  onFocusPart,
  onSelectRevision,
  onToggleCompareRevision,
  onEditInField,
  onOpenPrintPlan,
  onShapefileExported,
}) => {
  const [showParts, setShowParts] = useState(true);
  const [showFence, setShowFence] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [coordDisplay, setCoordDisplay] = useState<'dd' | 'dms' | 'utm'>(defaultCoordFormat);
  const [copiedId, setCopiedId] = useState(false);

  // Fencing estimator state (MET01)
  const [fenceScope, setFenceScope] = useState<'outer' | 'all'>('outer');
  const [gateDeductionM, setGateDeductionM] = useState(4);
  const [postSpacingM, setPostSpacingM] = useState(2.5);
  const [wastePct, setWastePct] = useState(5);

  const displayMetrics = analysis.computedMetrics ?? activeRevision.metrics;

  const centroidUtm = useMemo(() => {
    if (!analysis.centroid) return null;
    return wgs84ToUtm(analysis.centroid[0], analysis.centroid[1]);
  }, [analysis.centroid]);

  const fenceStats = useMemo(() => {
    const baseLen = fenceScope === 'outer' ? displayMetrics.outerM : displayMetrics.allEdgesM;
    const netRun = Math.max(0, baseLen - Math.max(0, gateDeductionM));
    const materialLen = netRun * (1 + Math.max(0, wastePct) / 100);
    const posts = netRun > 0 ? Math.ceil(netRun / Math.max(0.5, postSpacingM)) + 1 : 0;
    return { baseLen, netRun, materialLen, posts };
  }, [fenceScope, displayMetrics, gateDeductionM, postSpacingM, wastePct]);

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const slug = activeRevision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'parcel';

  const handleCopyCoords = async () => {
    const lines = analysis.edges.map((e) => {
      const utm = wgs84ToUtm(e.longitude, e.latitude);
      return `P${e.partIndex} ${e.ringKind === 'exterior' ? 'Ext' : `Hole${e.ringIndex}`} #${e.sequence}: ${e.longitude.toFixed(6)}, ${e.latitude.toFixed(6)} (UTM ${utm.zone}${utm.hemisphere} ${utm.easting.toFixed(2)}E ${utm.northing.toFixed(2)}N) | ${e.outgoingLengthM.toFixed(3)} m @ ${e.trueBearingDeg.toFixed(1)}°`;
    });
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const originText =
    parcel.origin === 'synthetic-fixture'
      ? 'Synthetic fixture'
      : parcel.origin === 'local-import'
        ? 'Local file import'
        : 'Saved on device';

  return (
    <aside
      aria-label="Parcel inspector"
      className="flex flex-col h-full bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#122E26] truncate">
              {activeRevision.alias}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {originText} · Schema v{activeRevision.schemaVersion} · {activeRevision.geometry.type}
              {parcel.metadata?.reference ? ` · ${parcel.metadata.reference}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onEditInField(parcel)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white text-[#122E26] hover:bg-slate-50 whitespace-nowrap shrink-0"
              title="Open in Field Editor"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => onOpenPrintPlan(parcel)}
              disabled={!analysis.valid}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#00634F] text-white hover:bg-[#004D3D] disabled:opacity-40 whitespace-nowrap shrink-0"
              title="Open A4/A3 Vector Print Sheet"
            >
              <Printer className="w-3.5 h-3.5" />
              Plan
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Status: <span className="font-medium text-[#122E26]">Indicative measurement</span> — not an
          official cadastral determination.
        </p>
      </div>

      {/* Scrollable Inspector Content */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
        {/* Verification Status */}
        <div className="px-4 py-3">
          {analysis.valid && analysis.metricsMatch ? (
            <div className="flex items-start gap-2 text-xs text-[#122E26] bg-[#E6F4EE] border border-[#00634F]/25 rounded-md px-3 py-2">
              <CheckCircle2 className="w-4 h-4 text-[#00634F] shrink-0 mt-0.5" />
              <div>
                <div className="font-medium">Topology & geodesic totals verified</div>
                <div className="text-slate-700 mt-0.5">
                  Independent <span className="font-mono">wgs84-geodesic-v1</span> check matches
                  stored metrics within tolerance.
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-medium">
                  {analysis.valid
                    ? 'Verification warning: metric discrepancy'
                    : 'Topology or schema validation failed'}
                </div>
                <ul className="space-y-0.5 text-amber-900">
                  {analysis.issues.map((issue, i) => (
                    <li key={`${issue.code}-${i}`}>{issue.message}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Unit Switchers & Metrics Summary (Full MET02) */}
        <div className="px-4 py-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#122E26]">Geodesic Totals</span>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Area display unit"
                value={areaUnit}
                onChange={(e) => onAreaUnitChange(e.target.value as AreaUnit)}
                className="text-xs border border-slate-200 rounded px-2 py-1 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#00634F]"
              >
                <option value="m2">m²</option>
                <option value="ha">Hectares (ha)</option>
                <option value="acres">Acres (ac)</option>
                <option value="decimals">Decimals (dec)</option>
                <option value="ft2">Sq Feet (ft²)</option>
                <option value="yd2">Sq Yards (yd²)</option>
                <option value="km2">Sq Km (km²)</option>
              </select>
              <select
                aria-label="Length display unit"
                value={lengthUnit}
                onChange={(e) => onLengthUnitChange(e.target.value as LengthUnit)}
                className="text-xs border border-slate-200 rounded px-2 py-1 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#00634F]"
              >
                <option value="m">Metres (m)</option>
                <option value="ft">Feet (ft)</option>
                <option value="yd">Yards (yd)</option>
                <option value="km">Km</option>
                <option value="mi">Miles (mi)</option>
              </select>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
            <div>
              <dt className="text-slate-500">Net Area</dt>
              <dd className="mt-0.5 text-base font-semibold font-mono tabular-nums text-[#122E26]">
                {formatArea(displayMetrics.netM2, areaUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Gross Area</dt>
              <dd className="mt-0.5 text-sm font-medium font-mono tabular-nums text-slate-800">
                {formatArea(displayMetrics.grossM2, areaUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Excluded Area</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-slate-800">
                {formatArea(displayMetrics.excludedM2, areaUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Outer Perimeter</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-slate-800">
                {formatLength(displayMetrics.outerM, lengthUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">All Boundary Edges</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-slate-800">
                {formatLength(displayMetrics.allEdgesM, lengthUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Parts / Holes</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-slate-800">
                {analysis.parts.length} part{analysis.parts.length === 1 ? '' : 's'} ·{' '}
                {analysis.parts.reduce((acc, p) => acc + p.holes.length, 0)} hole
                {analysis.parts.reduce((acc, p) => acc + p.holes.length, 0) === 1 ? '' : 's'}
              </dd>
            </div>
          </dl>

          {/* Reference Frame & Centroid */}
          {analysis.centroid && centroidUtm && (
            <div className="pt-2.5 border-t border-slate-100 text-[11px] space-y-1">
              <div className="flex items-center justify-between text-slate-500">
                <span>Weighted Centroid (WGS84)</span>
                <span className="font-mono tabular-nums text-slate-800">
                  {analysis.centroid[0].toFixed(6)}°E, {analysis.centroid[1].toFixed(6)}°N
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-500">
                <span>WGS84 UTM (EPSG:{centroidUtm.epsg})</span>
                <span className="font-mono tabular-nums text-slate-800">
                  {centroidUtm.zone}
                  {centroidUtm.hemisphere} · {centroidUtm.easting.toFixed(1)} E,{' '}
                  {centroidUtm.northing.toFixed(1)} N
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Multi-Format Local Export Strip (IO01, IO02, IO04, ESRI SHP) */}
        <div className="px-4 py-3 space-y-2">
          <div className="text-xs font-semibold text-[#122E26]">Local File Exchange</div>
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              disabled={!analysis.valid}
              onClick={() =>
                triggerDownload(
                  JSON.stringify(activeRevision, null, 2),
                  `${slug}-markstone-v1.json`,
                  'application/json'
                )
              }
              className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-medium rounded border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              JSON
            </button>
            <button
              type="button"
              disabled={!analysis.valid}
              onClick={() =>
                triggerDownload(
                  exportRevisionToGeoJson(activeRevision),
                  `${slug}.geojson`,
                  'application/geo+json'
                )
              }
              className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-medium rounded border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              GeoJSON
            </button>
            <button
              type="button"
              disabled={!analysis.valid}
              onClick={async () => {
                const { zipBytes, fileName } = await exportParcelsToShapefileZip(
                  [{ ...parcel, revision: activeRevision }],
                  slug
                );
                const blob = new Blob([zipBytes as unknown as BlobPart], {
                  type: 'application/zip',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = fileName;
                a.click();
                URL.revokeObjectURL(url);
                onShapefileExported?.();
              }}
              className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-medium rounded border border-[#00634F]/40 bg-[#E6F4EE]/60 text-[#122E26] hover:bg-[#E6F4EE] disabled:opacity-40 whitespace-nowrap"
              title="Download ESRI Shapefile Archive (.shp, .shx, .dbf, .prj)"
            >
              <Download className="w-3 h-3" />
              SHP
            </button>
            <button
              type="button"
              disabled={!analysis.valid}
              onClick={() =>
                triggerDownload(
                  exportRevisionToKml(activeRevision),
                  `${slug}.kml`,
                  'application/vnd.google-earth.kml+xml'
                )
              }
              className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-medium rounded border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              KML
            </button>
            <button
              type="button"
              disabled={!analysis.valid}
              onClick={() =>
                triggerDownload(
                  exportRevisionToCsv(activeRevision, analysis.edges),
                  `${slug}-register.csv`,
                  'text/csv'
                )
              }
              className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-medium rounded border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>
          </div>
        </div>

        {/* Provenance & Revision History (LAND04) */}
        <div className="px-4 py-3 text-xs space-y-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="w-full flex items-center justify-between font-semibold text-[#122E26]"
          >
            <span className="inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-slate-500" />
              Revision Lineage ({parcel.history.length})
            </span>
            {showHistory ? (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500" />
            )}
          </button>

          <div className="grid grid-cols-[105px_1fr] gap-y-1 text-slate-600 text-[11px]">
            <span>Saved UTC</span>
            <span className="font-mono tabular-nums text-slate-800">{activeRevision.savedAt}</span>
            <span>Methods</span>
            <span className="text-slate-800">{activeRevision.methods.join(', ')}</span>
            {parcel.metadata?.tenure && (
              <>
                <span>Tenure</span>
                <span className="text-slate-800">{parcel.metadata.tenure}</span>
              </>
            )}
            {parcel.metadata?.location && (
              <>
                <span>Location</span>
                <span className="text-slate-800">{parcel.metadata.location}</span>
              </>
            )}
          </div>

          {showHistory && (
            <div className="pt-1 space-y-1.5">
              {parcel.history.map((rev, idx) => {
                const isCurrent = rev.revisionId === activeRevision.revisionId;
                const isCompared = rev.revisionId === compareRevisionId;
                const prev = idx > 0 ? parcel.history[idx - 1] : null;
                const deltaM2 = prev ? rev.metrics.netM2 - prev.metrics.netM2 : 0;
                return (
                  <div
                    key={rev.revisionId}
                    className={`px-2.5 py-2 rounded-md border text-[11px] transition-colors ${
                      isCurrent
                        ? 'bg-[#E6F4EE] border-[#00634F]/40 text-[#122E26]'
                        : isCompared
                          ? 'bg-blue-50 border-blue-300 text-blue-950'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectRevision(rev.revisionId)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between font-medium">
                        <span>
                          Rev #{idx + 1} · {rev.methods.join(', ')}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatArea(rev.metrics.netM2, areaUnit)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-500 mt-0.5 font-mono">
                        <span>{rev.savedAt.slice(0, 19).replace('T', ' ')}</span>
                        {prev && (
                          <span>
                            {deltaM2 >= 0 ? '+' : ''}
                            {deltaM2.toFixed(2)} m²
                          </span>
                        )}
                      </div>
                    </button>
                    {!isCurrent && (
                      <div className="mt-1.5 pt-1 border-t border-slate-200/70 flex items-center justify-between">
                        <span className="text-[10px] text-slate-500">
                          Δ vs active:{' '}
                          <span className="font-mono tabular-nums">
                            {activeRevision.metrics.netM2 - rev.metrics.netM2 >= 0 ? '+' : ''}
                            {(activeRevision.metrics.netM2 - rev.metrics.netM2).toFixed(2)} m²
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onToggleCompareRevision(isCompared ? null : rev.revisionId)
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                            isCompared
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-white text-blue-800 border-blue-200 hover:bg-blue-50'
                          }`}
                        >
                          {isCompared ? 'Hide Diff' : 'Overlay Diff'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Fencing & Materials Estimator (MET01) */}
        <div className="px-4 py-3 text-xs">
          <button
            type="button"
            onClick={() => setShowFence((v) => !v)}
            className="w-full flex items-center justify-between font-semibold text-[#122E26]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Fence className="w-3.5 h-3.5 text-slate-500" />
              Fencing & Post Estimator
            </span>
            {showFence ? (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {showFence && (
            <div className="mt-2.5 space-y-2.5 text-[11px]">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-600">Boundary scope</span>
                  <select
                    value={fenceScope}
                    onChange={(e) => setFenceScope(e.target.value as 'outer' | 'all')}
                    className="w-full border border-slate-200 rounded px-2 py-1 bg-white"
                  >
                    <option value="outer">Outer perimeter only</option>
                    <option value="all">Outer + exclusion holes</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Gate deduction (m)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={gateDeductionM}
                    onChange={(e) => setGateDeductionM(Number(e.target.value) || 0)}
                    className="w-full border border-slate-200 rounded px-2 py-1 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Post spacing (m)</span>
                  <input
                    type="number"
                    min={0.5}
                    step={0.25}
                    value={postSpacingM}
                    onChange={(e) => setPostSpacingM(Number(e.target.value) || 2.5)}
                    className="w-full border border-slate-200 rounded px-2 py-1 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Waste allowance (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={1}
                    value={wastePct}
                    onChange={(e) => setWastePct(Number(e.target.value) || 0)}
                    className="w-full border border-slate-200 rounded px-2 py-1 font-mono tabular-nums"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                <div>
                  <div className="text-slate-500">Net Run</div>
                  <div className="font-mono font-semibold tabular-nums text-[#122E26]">
                    {formatLength(fenceStats.netRun, lengthUnit)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">With Waste</div>
                  <div className="font-mono font-semibold tabular-nums text-[#122E26]">
                    {formatLength(fenceStats.materialLen, lengthUnit)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Est. Posts</div>
                  <div className="font-mono font-semibold tabular-nums text-[#122E26]">
                    {fenceStats.posts} posts
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Multipart & Hole Breakdown */}
        <div className="px-4 py-3">
          <button
            type="button"
            onClick={() => setShowParts((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-[#122E26]"
          >
            <span>Parts & Exclusions ({analysis.parts.length})</span>
            {showParts ? (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {showParts && (
            <div className="mt-2.5 space-y-2">
              {analysis.parts.map((part) => {
                const isFocused = focusPartIndex === part.partIndex;
                return (
                  <div
                    key={part.partIndex}
                    className="border border-slate-200 rounded-md p-2.5 text-xs space-y-1.5 bg-slate-50/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#122E26]">
                        Part {part.partIndex} ({part.exteriorVertexCount} corners)
                      </span>
                      <button
                        type="button"
                        onClick={() => onFocusPart(isFocused ? null : part.partIndex)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap shrink-0 ${
                          isFocused
                            ? 'bg-[#00634F] text-white border-[#00634F]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Focus className="w-3 h-3" />
                        {isFocused ? 'All Parts' : 'Focus'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 font-mono tabular-nums">
                      <span>Net: {formatArea(part.netAreaM2, areaUnit)}</span>
                      <span>Outer: {formatLength(part.exteriorPerimeterM, lengthUnit)}</span>
                    </div>
                    {part.holes.map((hole) => (
                      <div
                        key={hole.holeIndex}
                        className="pt-1.5 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-amber-900 font-mono tabular-nums"
                      >
                        <span>
                          Hole {hole.holeIndex} ({hole.vertexCount} corners)
                        </span>
                        <span>−{formatArea(hole.areaM2, areaUnit)}</span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Accessible Corner & Outgoing Edge Table */}
        <div className="px-4 py-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-xs font-semibold text-[#122E26]">Corner & Bearing Register</h3>
              <p className="text-[11px] text-slate-500">
                Select row to highlight vertex & outgoing leg.
              </p>
            </div>
            <div className="flex items-center gap-1">
              <select
                aria-label="Coordinate display format"
                value={coordDisplay}
                onChange={(e) => setCoordDisplay(e.target.value as 'dd' | 'dms' | 'utm')}
                className="text-[11px] border border-slate-200 rounded px-1.5 py-1 bg-white text-slate-700"
              >
                <option value="dd">DD</option>
                <option value="dms">DMS</option>
                <option value="utm">UTM</option>
              </select>
              <button
                type="button"
                onClick={handleCopyCoords}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Copy className="w-3 h-3" />
                {copiedId ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {analysis.edges.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 flex flex-col items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-slate-400" />
              <span>No valid boundary edges available.</span>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2 px-2 font-medium">Ref</th>
                    <th className="py-2 px-2 font-medium text-right">
                      {coordDisplay === 'dd'
                        ? 'Lon / Lat'
                        : coordDisplay === 'dms'
                          ? 'DMS'
                          : 'UTM E / N'}
                    </th>
                    <th className="py-2 px-2 font-medium text-right">Leg</th>
                    <th className="py-2 px-2 font-medium text-right">Bearing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysis.edges.map((edge) => {
                    const isSelected = edge.id === selectedEdgeId;
                    const utm =
                      coordDisplay === 'utm' ? wgs84ToUtm(edge.longitude, edge.latitude) : null;
                    return (
                      <tr
                        key={edge.id}
                        tabIndex={0}
                        onClick={() => onSelectEdge(isSelected ? null : edge.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectEdge(isSelected ? null : edge.id);
                          }
                        }}
                        className={`cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00634F] ${
                          isSelected
                            ? 'bg-[#D4F4E4]/70 text-[#122E26] font-medium'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <td className="py-2 px-2 whitespace-nowrap font-mono">
                          P{edge.partIndex}·
                          {edge.ringKind === 'exterior' ? 'E' : `H${edge.ringIndex}`}#
                          {edge.sequence}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {coordDisplay === 'dd' &&
                            `${edge.longitude.toFixed(5)}, ${edge.latitude.toFixed(5)}`}
                          {coordDisplay === 'dms' &&
                            `${formatDms(edge.latitude, true)} / ${formatDms(edge.longitude, false)}`}
                          {coordDisplay === 'utm' &&
                            utm &&
                            `${utm.easting.toFixed(1)}E, ${utm.northing.toFixed(1)}N`}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatLength(edge.outgoingLengthM, lengthUnit)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBearing(edge.trueBearingDeg)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
