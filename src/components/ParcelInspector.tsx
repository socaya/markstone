import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Fence,
  Focus,
  History,
  Landmark,
  Printer,
  Share2,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  exportRevisionToCsv,
  exportRevisionToGeoJson,
  exportRevisionToKml,
  formatDms,
  wgs84ToUtm,
} from '../engine/advancedSurvey';
import { exportParcelsToDxf, wgs84ToArc1960Utm } from '../engine/geodesyTools';
import { exportParcelsToShapefileZip } from '../engine/shapefileEngine';
import {
  formatArea,
  formatBearing,
  formatLength,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import type {
  AreaUnit,
  LengthUnit,
  LocalParcelRecord,
  ParcelRevision,
  PropertyMetadata,
  PropertyRecord,
  SurveyAnalysis,
  SurveyPointRecord,
} from '../types/parcel';
import { UgandaLandBoardPanel } from './UgandaLandBoardPanel';
import { ContextMenuButton, type ContextMenuItem } from './ui/ContextMenu';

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
  linkedProperty?: PropertyRecord | null;
  surveyPoints?: SurveyPointRecord[];
  hasOverlap?: boolean;
  overlapAreaM2?: number;
  onAreaUnitChange: (unit: AreaUnit) => void;
  onLengthUnitChange: (unit: LengthUnit) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onFocusPart: (partIndex: number | null) => void;
  onSelectRevision: (revisionId: string) => void;
  onToggleCompareRevision: (revisionId: string | null) => void;
  onEditInField: (parcel: LocalParcelRecord) => void;
  onOpenPrintPlan: (parcel: LocalParcelRecord) => void;
  onUpdateParcelMetadata?: (parcelId: string, nextMeta: PropertyMetadata) => void;
  onShareParcel?: (parcel: LocalParcelRecord) => void;
  onDeleteParcel?: (parcelId: string) => void;
  onOpenPrimaryMarkstones?: () => void;
  onOpenProperty?: (propertyId: string) => void;
  onShapefileExported?: () => void;
  onDxfExported?: () => void;
}

function countVertices(rev: ParcelRevision): number {
  const parts = normalizeGeometryToParts(rev.geometry);
  return parts.reduce(
    (sum, poly) => sum + poly.reduce((rSum, ring) => rSum + Math.max(0, ring.length - 1), 0),
    0
  );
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
  linkedProperty = null,
  surveyPoints = [],
  hasOverlap = false,
  overlapAreaM2 = 0,
  onAreaUnitChange,
  onLengthUnitChange,
  onSelectEdge,
  onFocusPart,
  onSelectRevision,
  onToggleCompareRevision,
  onEditInField,
  onOpenPrintPlan,
  onUpdateParcelMetadata,
  onShareParcel,
  onDeleteParcel,
  onOpenPrimaryMarkstones,
  onOpenProperty,
  onShapefileExported,
  onDxfExported,
}) => {
  const [showParts, setShowParts] = useState(true);
  const [showUgandaBoard, setShowUgandaBoard] = useState(false);
  const [showFence, setShowFence] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [coordDisplay, setCoordDisplay] = useState<'dd' | 'dms' | 'utm' | 'arc1960'>(
    defaultCoordFormat
  );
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

  const centroidArc = useMemo(() => {
    if (!analysis.centroid) return null;
    return wgs84ToArc1960Utm(analysis.centroid[0], analysis.centroid[1]);
  }, [analysis.centroid]);

  const revisionDiff = useMemo(() => {
    const compareRev = compareRevisionId
      ? parcel.history.find((r) => r.revisionId === compareRevisionId) ?? null
      : null;
    const activeIdx = parcel.history.findIndex(
      (r) => r.revisionId === activeRevision.revisionId
    );
    const baseline =
      compareRev ?? (activeIdx > 0 ? parcel.history[activeIdx - 1] : null);
    if (!baseline || baseline.revisionId === activeRevision.revisionId) return null;

    const deltaNetM2 = activeRevision.metrics.netM2 - baseline.metrics.netM2;
    const deltaPct =
      baseline.metrics.netM2 > 0 ? (deltaNetM2 / baseline.metrics.netM2) * 100 : 0;
    const deltaPerimM = activeRevision.metrics.outerM - baseline.metrics.outerM;
    const deltaVertices = countVertices(activeRevision) - countVertices(baseline);
    return {
      baseline,
      isExplicitCompare: Boolean(compareRev),
      deltaNetM2,
      deltaPct,
      deltaPerimM,
      deltaVertices,
    };
  }, [parcel.history, activeRevision, compareRevisionId]);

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
      className="flex flex-col h-full bg-ms-surface overflow-hidden"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-ms-surface-secondary space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-ms-ink truncate">
              {activeRevision.alias}
            </h2>
            <p className="mt-0.5 text-[11px] text-ms-muted">
              {originText} · Schema v{activeRevision.schemaVersion} · {activeRevision.geometry.type}
              {parcel.metadata?.reference ? ` · ${parcel.metadata.reference}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onEditInField(parcel)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11.5px] font-medium bg-ms-surface text-ms-ink hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
              title="Open in Field Editor"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => onOpenPrintPlan(parcel)}
              disabled={!analysis.valid}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11.5px] font-medium bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover disabled:opacity-40 whitespace-nowrap shrink-0"
              title="Open A4/A3 Vector Print Sheet"
            >
              <Printer className="w-3.5 h-3.5" />
              Plan
            </button>
            <ContextMenuButton
              ariaLabel={`Actions for ${activeRevision.alias}`}
              items={
                [
                  {
                    id: 'edit-field',
                    label: 'Edit Boundary in Field Studio',
                    icon: <Edit3 className="w-3.5 h-3.5" />,
                    onSelect: () => onEditInField(parcel),
                  },
                  {
                    id: 'uganda-land-board',
                    label: 'Primary Markstone & Land Board',
                    icon: <Landmark className="w-3.5 h-3.5" />,
                    onSelect: () => setShowUgandaBoard(true),
                  },
                  {
                    id: 'print-plan',
                    label: 'Print Deed Plan (A4/A3)',
                    icon: <Printer className="w-3.5 h-3.5" />,
                    disabled: !analysis.valid,
                    onSelect: () => onOpenPrintPlan(parcel),
                  },
                  ...(onShareParcel
                    ? [
                        {
                          id: 'share-plot',
                          label: 'Share Plot / Client Access',
                          icon: <Share2 className="w-3.5 h-3.5" />,
                          dividerBefore: true,
                          onSelect: () => onShareParcel(parcel),
                        },
                      ]
                    : []),
                  {
                    id: 'copy-coords',
                    label: 'Copy Corner & Bearing Table',
                    icon: <Copy className="w-3.5 h-3.5" />,
                    dividerBefore: !onShareParcel,
                    onSelect: () => void handleCopyCoords(),
                  },
                  {
                    id: 'export-geojson',
                    label: 'Export GeoJSON',
                    icon: <Download className="w-3.5 h-3.5" />,
                    disabled: !analysis.valid,
                    onSelect: () =>
                      triggerDownload(
                        exportRevisionToGeoJson(activeRevision),
                        `${slug}.geojson`,
                        'application/geo+json'
                      ),
                  },
                  {
                    id: 'export-dxf',
                    label: 'Export AutoCAD DXF (UTM)',
                    icon: <Download className="w-3.5 h-3.5" />,
                    disabled: !analysis.valid,
                    onSelect: () => {
                      const dxf = exportParcelsToDxf([{ ...parcel, revision: activeRevision }]);
                      triggerDownload(dxf.dxfText, `${slug}-utm.dxf`, 'application/dxf');
                      onDxfExported?.();
                    },
                  },
                  ...(onDeleteParcel
                    ? [
                        {
                          id: 'delete-parcel',
                          label: 'Archive / Delete Plot',
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          danger: true,
                          dividerBefore: true,
                          onSelect: () => onDeleteParcel(parcel.id),
                        },
                      ]
                    : []),
                ] as ContextMenuItem[]
              }
            />
          </div>
        </div>

        {linkedProperty && onOpenProperty && (
          <div className="flex items-center justify-between gap-2 bg-ms-surface px-2.5 py-1.5 text-[11px]">
            <div className="min-w-0 truncate text-ms-secondary">
              <Building className="w-3 h-3 inline mr-1 text-ms-link" />
              <span className="font-medium text-ms-ink">{linkedProperty.title}</span>
              {linkedProperty.volumeNumber ? ` · ${linkedProperty.volumeNumber}` : ''}
            </div>
            <button
              type="button"
              onClick={() => onOpenProperty(linkedProperty.id)}
              className="text-ms-link font-semibold hover:underline shrink-0 whitespace-nowrap"
            >
              Open Dossier →
            </button>
          </div>
        )}

        <p className="text-[11px] text-ms-secondary leading-snug">
          Status: <span className="font-medium text-ms-ink">Indicative measurement</span> — not an
          official cadastral determination.
        </p>
      </div>

      {/* Scrollable Inspector Content */}
      <div className="flex-1 overflow-y-auto divide-y divide-ms-border">
        {/* Verification Status */}
        <div className="px-3.5 py-2.5">
          {analysis.valid && analysis.metricsMatch ? (
            <div className="flex items-start gap-2 text-[11.5px] text-ms-ink bg-ms-brand-subtle px-2.5 py-2">
              <CheckCircle2 className="w-4 h-4 text-ms-link shrink-0 mt-0.5" />
              <div>
                <div className="font-medium">Topology &amp; geodesic totals verified</div>
                <div className="text-ms-secondary mt-0.5">
                  Independent <span className="font-mono">wgs84-geodesic-v1</span> check matches
                  stored metrics within tolerance.
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-[11.5px] text-ms-warning bg-ms-warning-subtle px-2.5 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-medium">
                  {analysis.valid
                    ? 'Verification warning: metric discrepancy'
                    : 'Topology or schema validation failed'}
                </div>
                <ul className="space-y-0.5">
                  {analysis.issues.map((issue, i) => (
                    <li key={`${issue.code}-${i}`}>{issue.message}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Numeric Revision Diff Summary */}
        {revisionDiff && (
          <div className="px-3.5 py-2 bg-ms-info-subtle text-[11px] space-y-1">
            <div className="flex items-center justify-between font-semibold text-ms-info">
              <span>
                {revisionDiff.isExplicitCompare
                  ? 'Active Diff Overlay Summary'
                  : 'Delta vs Previous Revision'}
              </span>
              <span className="font-mono text-[10px]">
                vs {revisionDiff.baseline.savedAt.slice(0, 10)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-ms-ink">
              <div>
                <span className="text-ms-muted block font-sans text-[10px]">Δ Net Area</span>
                <span className="font-semibold">
                  {revisionDiff.deltaNetM2 >= 0 ? '+' : ''}
                  {revisionDiff.deltaNetM2.toFixed(2)} m² ({revisionDiff.deltaPct >= 0 ? '+' : ''}
                  {revisionDiff.deltaPct.toFixed(2)}%)
                </span>
              </div>
              <div>
                <span className="text-ms-muted block font-sans text-[10px]">Δ Perimeter</span>
                <span className="font-semibold">
                  {revisionDiff.deltaPerimM >= 0 ? '+' : ''}
                  {revisionDiff.deltaPerimM.toFixed(2)} m
                </span>
              </div>
              <div>
                <span className="text-ms-muted block font-sans text-[10px]">Δ Corners</span>
                <span className="font-semibold">
                  {revisionDiff.deltaVertices >= 0 ? '+' : ''}
                  {revisionDiff.deltaVertices}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Explicit Revision Comparison Panel — side-by-side attribute table */}
        {revisionDiff?.isExplicitCompare && (
          <div className="px-3.5 py-2.5 bg-ms-surface-secondary border-y border-ms-border text-[11px] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ms-ink">Revision Comparison</span>
              <button
                type="button"
                onClick={() => onToggleCompareRevision(null)}
                className="text-[10.5px] text-ms-secondary hover:text-ms-ink underline"
                aria-label="Close revision comparison"
              >
                Clear
              </button>
            </div>
            <table
              className="w-full border-collapse text-[11px]"
              role="table"
              aria-label="Side-by-side revision comparison"
            >
              <thead>
                <tr className="text-ms-muted text-[10px] uppercase tracking-wide">
                  <th scope="col" className="text-left font-medium pb-1">
                    Attribute
                  </th>
                  <th scope="col" className="text-right font-medium pb-1">
                    Baseline
                  </th>
                  <th scope="col" className="text-right font-medium pb-1">
                    Active
                  </th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                <tr>
                  <td className="py-0.5 font-sans text-ms-secondary">Saved</td>
                  <td className="text-right text-ms-ink">
                    {revisionDiff.baseline.savedAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="text-right text-ms-ink">
                    {activeRevision.savedAt.slice(0, 19).replace('T', ' ')}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-sans text-ms-secondary">Methods</td>
                  <td className="text-right text-ms-ink font-sans">
                    {revisionDiff.baseline.methods.join(', ') || '—'}
                  </td>
                  <td className="text-right text-ms-ink font-sans">
                    {activeRevision.methods.join(', ') || '—'}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-sans text-ms-secondary">Net Area</td>
                  <td className="text-right text-ms-ink">
                    {formatArea(revisionDiff.baseline.metrics.netM2, areaUnit)}
                  </td>
                  <td className="text-right text-ms-ink font-semibold">
                    {formatArea(activeRevision.metrics.netM2, areaUnit)}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-sans text-ms-secondary">Outer Perimeter</td>
                  <td className="text-right text-ms-ink">
                    {formatLength(revisionDiff.baseline.metrics.outerM, lengthUnit)}
                  </td>
                  <td className="text-right text-ms-ink font-semibold">
                    {formatLength(activeRevision.metrics.outerM, lengthUnit)}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-sans text-ms-secondary">All Edges</td>
                  <td className="text-right text-ms-ink">
                    {formatLength(revisionDiff.baseline.metrics.allEdgesM, lengthUnit)}
                  </td>
                  <td className="text-right text-ms-ink font-semibold">
                    {formatLength(activeRevision.metrics.allEdgesM, lengthUnit)}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-sans text-ms-secondary">Vertices</td>
                  <td className="text-right text-ms-ink">{countVertices(revisionDiff.baseline)}</td>
                  <td className="text-right text-ms-ink font-semibold">
                    {countVertices(activeRevision)}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-sans text-ms-secondary">Parts</td>
                  <td className="text-right text-ms-ink">
                    {normalizeGeometryToParts(revisionDiff.baseline.geometry).length}
                  </td>
                  <td className="text-right text-ms-ink font-semibold">
                    {normalizeGeometryToParts(activeRevision.geometry).length}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 font-sans text-ms-secondary">Alias</td>
                  <td className="text-right text-ms-ink font-sans truncate max-w-[110px]">
                    {revisionDiff.baseline.alias}
                  </td>
                  <td className="text-right text-ms-ink font-semibold font-sans truncate max-w-[110px]">
                    {activeRevision.alias}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Unit Switchers & Metrics Summary */}
        <div className="px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-ms-ink">Geodesic Totals</span>
            <div className="flex items-center gap-1">
              <select
                aria-label="Area display unit"
                value={areaUnit}
                onChange={(e) => onAreaUnitChange(e.target.value as AreaUnit)}
                className="text-[11px] h-7 px-1.5 bg-ms-surface-secondary text-ms-ink"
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
                className="text-[11px] h-7 px-1.5 bg-ms-surface-secondary text-ms-ink"
              >
                <option value="m">Metres (m)</option>
                <option value="ft">Feet (ft)</option>
                <option value="yd">Yards (yd)</option>
                <option value="km">Km</option>
                <option value="mi">Miles (mi)</option>
              </select>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
            <div>
              <dt className="text-ms-muted text-[11px]">Net Area</dt>
              <dd className="mt-0.5 text-[15px] font-semibold font-mono tabular-nums text-ms-ink">
                {formatArea(displayMetrics.netM2, areaUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-ms-muted text-[11px]">Gross Area</dt>
              <dd className="mt-0.5 text-[13px] font-medium font-mono tabular-nums text-ms-ink">
                {formatArea(displayMetrics.grossM2, areaUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-ms-muted text-[11px]">Excluded Area</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-ms-secondary">
                {formatArea(displayMetrics.excludedM2, areaUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-ms-muted text-[11px]">Outer Perimeter</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-ms-secondary">
                {formatLength(displayMetrics.outerM, lengthUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-ms-muted text-[11px]">All Boundary Edges</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-ms-secondary">
                {formatLength(displayMetrics.allEdgesM, lengthUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-ms-muted text-[11px]">Parts / Holes</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-ms-secondary">
                {analysis.parts.length} part{analysis.parts.length === 1 ? '' : 's'} ·{' '}
                {analysis.parts.reduce((acc, p) => acc + p.holes.length, 0)} hole
                {analysis.parts.reduce((acc, p) => acc + p.holes.length, 0) === 1 ? '' : 's'}
              </dd>
            </div>
          </dl>

          {/* Reference Frame & Centroid */}
          {analysis.centroid && centroidUtm && (
            <div className="pt-2 bg-ms-surface-secondary/70 p-2 text-[11px] space-y-1">
              <div className="flex items-center justify-between text-ms-muted">
                <span>Centroid (WGS84)</span>
                <span className="font-mono tabular-nums text-ms-ink">
                  {analysis.centroid[0].toFixed(6)}°E, {analysis.centroid[1].toFixed(6)}°N
                </span>
              </div>
              <div className="flex items-center justify-between text-ms-muted">
                <span>UTM (EPSG:{centroidUtm.epsg})</span>
                <span className="font-mono tabular-nums text-ms-ink">
                  {centroidUtm.zone}
                  {centroidUtm.hemisphere} · {centroidUtm.easting.toFixed(1)}E,{' '}
                  {centroidUtm.northing.toFixed(1)}N
                </span>
              </div>
              {centroidArc && (
                <div className="flex items-center justify-between text-ms-muted">
                  <span>Arc 1960 UTM</span>
                  <span className="font-mono tabular-nums text-ms-secondary">
                    {centroidArc.zone}
                    {centroidArc.hemisphere} · {centroidArc.easting.toFixed(1)}E,{' '}
                    {centroidArc.northing.toFixed(1)}N
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Multi-Format Local Export Strip (JSON, GeoJSON, SHP, DXF, KML, CSV) */}
        <div className="px-3.5 py-2.5 space-y-1.5">
          <div className="text-[11.5px] font-semibold text-ms-ink">Local File Exchange</div>
          <div className="grid grid-cols-6 gap-1">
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
              className="inline-flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10.5px] font-medium bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 whitespace-nowrap"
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
              className="inline-flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10.5px] font-medium bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              Geo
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
              className="inline-flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10.5px] font-medium bg-ms-brand-subtle text-ms-link hover:bg-ms-brand hover:text-ms-brand-fg disabled:opacity-40 whitespace-nowrap"
              title="Download ESRI Shapefile Archive (.shp, .shx, .dbf, .prj)"
            >
              <Download className="w-3 h-3" />
              SHP
            </button>
            <button
              type="button"
              disabled={!analysis.valid}
              onClick={() => {
                const dxf = exportParcelsToDxf([{ ...parcel, revision: activeRevision }]);
                triggerDownload(dxf.dxfText, `${slug}-utm.dxf`, 'application/dxf');
                onDxfExported?.();
              }}
              className="inline-flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10.5px] font-medium bg-ms-brand-subtle text-ms-link hover:bg-ms-brand hover:text-ms-brand-fg disabled:opacity-40 whitespace-nowrap"
              title="Download AutoCAD DXF (Projected UTM)"
            >
              <Download className="w-3 h-3" />
              DXF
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
              className="inline-flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10.5px] font-medium bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 whitespace-nowrap"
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
              className="inline-flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10.5px] font-medium bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>
          </div>
        </div>

        {/* Uganda Survey Database, Primary Markstone Tie & District Land Board Alignment */}
        <div className="px-3.5 py-2.5 text-xs">
          <button
            type="button"
            onClick={() => setShowUgandaBoard((v) => !v)}
            className="w-full flex items-center justify-between font-semibold text-ms-ink"
          >
            <span className="inline-flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-ms-link" />
              Primary Markstone &amp; Uganda Land Board
            </span>
            {showUgandaBoard ? (
              <ChevronDown className="w-4 h-4 text-ms-muted" />
            ) : (
              <ChevronRight className="w-4 h-4 text-ms-muted" />
            )}
          </button>

          {showUgandaBoard && (
            <div className="mt-2">
              <UgandaLandBoardPanel
                parcel={{ ...parcel, revision: activeRevision }}
                analysis={analysis}
                surveyPoints={surveyPoints}
                hasOverlap={hasOverlap}
                overlapAreaM2={overlapAreaM2}
                onSaveMetadata={onUpdateParcelMetadata}
                onOpenPrimaryMarkstones={onOpenPrimaryMarkstones}
              />
            </div>
          )}
        </div>

        {/* Provenance & Revision History */}
        <div className="px-3.5 py-2.5 text-xs space-y-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="w-full flex items-center justify-between font-semibold text-ms-ink"
          >
            <span className="inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-ms-muted" />
              Revision Lineage ({parcel.history.length})
            </span>
            {showHistory ? (
              <ChevronDown className="w-4 h-4 text-ms-muted" />
            ) : (
              <ChevronRight className="w-4 h-4 text-ms-muted" />
            )}
          </button>

          <div className="grid grid-cols-[95px_1fr] gap-y-1 text-ms-secondary text-[11px]">
            <span>Saved UTC</span>
            <span className="font-mono tabular-nums text-ms-ink">{activeRevision.savedAt}</span>
            <span>Methods</span>
            <span className="text-ms-ink">{activeRevision.methods.join(', ')}</span>
            {parcel.metadata?.tenure && (
              <>
                <span>Tenure</span>
                <span className="text-ms-ink">{parcel.metadata.tenure}</span>
              </>
            )}
            {parcel.metadata?.location && (
              <>
                <span>Location</span>
                <span className="text-ms-ink">{parcel.metadata.location}</span>
              </>
            )}
          </div>

          {showHistory && (
            <div className="pt-1 space-y-1">
              {parcel.history.map((rev, idx) => {
                const isCurrent = rev.revisionId === activeRevision.revisionId;
                const isCompared = rev.revisionId === compareRevisionId;
                const prev = idx > 0 ? parcel.history[idx - 1] : null;
                const deltaM2 = prev ? rev.metrics.netM2 - prev.metrics.netM2 : 0;
                return (
                  <div
                    key={rev.revisionId}
                    className={`px-2.5 py-2 text-[11px] transition-colors ${
                      isCurrent
                        ? 'bg-ms-brand-subtle text-ms-ink'
                        : isCompared
                          ? 'bg-ms-info-subtle text-ms-info'
                          : 'bg-ms-surface-secondary hover:bg-ms-surface-hover text-ms-secondary'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectRevision(rev.revisionId)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between font-medium text-ms-ink">
                        <span>
                          Rev #{idx + 1} · {rev.methods.join(', ')}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatArea(rev.metrics.netM2, areaUnit)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-ms-muted mt-0.5 font-mono">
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
                      <div className="mt-1.5 pt-1 flex items-center justify-between">
                        <span className="text-[10px] text-ms-muted">
                          Δ vs active:{' '}
                          <span className="font-mono tabular-nums text-ms-ink">
                            {activeRevision.metrics.netM2 - rev.metrics.netM2 >= 0 ? '+' : ''}
                            {(activeRevision.metrics.netM2 - rev.metrics.netM2).toFixed(2)} m²
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onToggleCompareRevision(isCompared ? null : rev.revisionId)
                          }
                          className={`px-2 py-0.5 text-[10px] font-medium ${
                            isCompared
                              ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                              : 'bg-ms-surface text-ms-link hover:bg-ms-brand-subtle'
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

        {/* Fencing & Materials Estimator */}
        <div className="px-3.5 py-2.5 text-xs">
          <button
            type="button"
            onClick={() => setShowFence((v) => !v)}
            className="w-full flex items-center justify-between font-semibold text-ms-ink"
          >
            <span className="inline-flex items-center gap-1.5">
              <Fence className="w-3.5 h-3.5 text-ms-muted" />
              Fencing &amp; Post Estimator
            </span>
            {showFence ? (
              <ChevronDown className="w-4 h-4 text-ms-muted" />
            ) : (
              <ChevronRight className="w-4 h-4 text-ms-muted" />
            )}
          </button>

          {showFence && (
            <div className="mt-2 space-y-2 text-[11px]">
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-1">
                  <span className="text-ms-secondary">Boundary scope</span>
                  <select
                    value={fenceScope}
                    onChange={(e) => setFenceScope(e.target.value as 'outer' | 'all')}
                    className="w-full h-7 px-2 bg-ms-surface-secondary text-ms-ink"
                  >
                    <option value="outer">Outer perimeter only</option>
                    <option value="all">Outer + exclusion holes</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Gate deduction (m)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={gateDeductionM}
                    onChange={(e) => setGateDeductionM(Number(e.target.value) || 0)}
                    className="w-full h-7 px-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Post spacing (m)</span>
                  <input
                    type="number"
                    min={0.5}
                    step={0.25}
                    value={postSpacingM}
                    onChange={(e) => setPostSpacingM(Number(e.target.value) || 2.5)}
                    className="w-full h-7 px-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Waste allowance (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={1}
                    value={wastePct}
                    onChange={(e) => setWastePct(Number(e.target.value) || 0)}
                    className="w-full h-7 px-2 font-mono tabular-nums"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-1.5 bg-ms-surface-secondary p-2">
                <div>
                  <div className="text-ms-muted">Net Run</div>
                  <div className="font-mono font-semibold tabular-nums text-ms-ink">
                    {formatLength(fenceStats.netRun, lengthUnit)}
                  </div>
                </div>
                <div>
                  <div className="text-ms-muted">With Waste</div>
                  <div className="font-mono font-semibold tabular-nums text-ms-ink">
                    {formatLength(fenceStats.materialLen, lengthUnit)}
                  </div>
                </div>
                <div>
                  <div className="text-ms-muted">Est. Posts</div>
                  <div className="font-mono font-semibold tabular-nums text-ms-ink">
                    {fenceStats.posts} posts
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Multipart & Hole Breakdown */}
        <div className="px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setShowParts((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-ms-ink"
          >
            <span>Parts &amp; Exclusions ({analysis.parts.length})</span>
            {showParts ? (
              <ChevronDown className="w-4 h-4 text-ms-muted" />
            ) : (
              <ChevronRight className="w-4 h-4 text-ms-muted" />
            )}
          </button>

          {showParts && (
            <div className="mt-2 space-y-1.5">
              {analysis.parts.map((part) => {
                const isFocused = focusPartIndex === part.partIndex;
                return (
                  <div
                    key={part.partIndex}
                    className="p-2 text-xs space-y-1 bg-ms-surface-secondary"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ms-ink">
                        Part {part.partIndex} ({part.exteriorVertexCount} corners)
                      </span>
                      <button
                        type="button"
                        onClick={() => onFocusPart(isFocused ? null : part.partIndex)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                          isFocused
                            ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                            : 'bg-ms-surface text-ms-ink hover:bg-ms-surface-hover'
                        }`}
                      >
                        <Focus className="w-3 h-3" />
                        {isFocused ? 'All Parts' : 'Focus'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-ms-secondary font-mono tabular-nums text-[11px]">
                      <span>Net: {formatArea(part.netAreaM2, areaUnit)}</span>
                      <span>Outer: {formatLength(part.exteriorPerimeterM, lengthUnit)}</span>
                    </div>
                    {part.holes.map((hole) => (
                      <div
                        key={hole.holeIndex}
                        className="pt-1 flex items-center justify-between text-[11px] text-ms-warning font-mono tabular-nums"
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
        <div className="px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-xs font-semibold text-ms-ink">Corner &amp; Bearing Register</h3>
              <p className="text-[11px] text-ms-muted">
                Select row to highlight vertex &amp; outgoing leg.
              </p>
            </div>
            <div className="flex items-center gap-1">
              <select
                aria-label="Coordinate display format"
                value={coordDisplay}
                onChange={(e) =>
                  setCoordDisplay(e.target.value as 'dd' | 'dms' | 'utm' | 'arc1960')
                }
                className="text-[11px] h-7 px-1.5 bg-ms-surface-secondary text-ms-ink"
              >
                <option value="dd">DD</option>
                <option value="dms">DMS</option>
                <option value="utm">UTM</option>
                <option value="arc1960">Arc 1960</option>
              </select>
              <button
                type="button"
                onClick={handleCopyCoords}
                className="inline-flex items-center gap-1 px-2 h-7 text-[11px] font-medium bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover whitespace-nowrap shrink-0"
              >
                <Copy className="w-3 h-3" />
                {copiedId ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {analysis.edges.length === 0 ? (
            <div className="py-5 text-center text-xs text-ms-muted flex flex-col items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-ms-muted" />
              <span>No valid boundary edges available.</span>
            </div>
          ) : (
            <div className="overflow-x-auto bg-ms-surface-secondary/40">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-ms-surface-secondary text-ms-secondary">
                    <th className="py-1.5 px-2 font-medium">Ref</th>
                    <th className="py-1.5 px-2 font-medium text-right">
                      {coordDisplay === 'dd'
                        ? 'Lon / Lat'
                        : coordDisplay === 'dms'
                          ? 'DMS'
                          : coordDisplay === 'arc1960'
                            ? 'Arc 1960 E / N'
                            : 'UTM E / N'}
                    </th>
                    <th className="py-1.5 px-2 font-medium text-right">Leg</th>
                    <th className="py-1.5 px-2 font-medium text-right">Bearing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ms-border">
                  {analysis.edges.map((edge) => {
                    const isSelected = edge.id === selectedEdgeId;
                    const utm =
                      coordDisplay === 'utm' ? wgs84ToUtm(edge.longitude, edge.latitude) : null;
                    const arc =
                      coordDisplay === 'arc1960'
                        ? wgs84ToArc1960Utm(edge.longitude, edge.latitude)
                        : null;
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
                        className={`cursor-pointer transition-colors focus:outline-none ${
                          isSelected
                            ? 'bg-ms-brand-subtle text-ms-ink font-medium'
                            : 'hover:bg-ms-surface-hover text-ms-secondary'
                        }`}
                      >
                        <td className="py-1.5 px-2 whitespace-nowrap font-mono text-ms-ink">
                          P{edge.partIndex}·
                          {edge.ringKind === 'exterior' ? 'E' : `H${edge.ringIndex}`}#
                          {edge.sequence}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {coordDisplay === 'dd' &&
                            `${edge.longitude.toFixed(5)}, ${edge.latitude.toFixed(5)}`}
                          {coordDisplay === 'dms' &&
                            `${formatDms(edge.latitude, true)} / ${formatDms(edge.longitude, false)}`}
                          {coordDisplay === 'utm' &&
                            utm &&
                            `${utm.easting.toFixed(1)}E, ${utm.northing.toFixed(1)}N`}
                          {coordDisplay === 'arc1960' &&
                            arc &&
                            `${arc.easting.toFixed(1)}E, ${arc.northing.toFixed(1)}N`}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatLength(edge.outgoingLengthM, lengthUnit)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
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
