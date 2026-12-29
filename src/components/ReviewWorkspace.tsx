import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  FileCheck2,
  Printer,
  Settings,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { VALIDATION_SUITE_CASES } from '../data/fixtures';
import {
  buildV15BenchmarkParcel,
  runSubdivisionPlanner,
  wgs84ToUtm,
} from '../engine/advancedSurvey';
import {
  createVerifiedBackupArchive,
  estimateLocalStorageBytes,
  verifyAndParseBackupArchive,
  type UserPreferences,
} from '../engine/localStore';
import {
  computeRingGeodesic,
  formatArea,
  formatBearing,
  formatLength,
  METRES_PER_FOOT,
  normalizeGeometryToParts,
  validateAndAnalyzeRevision,
} from '../engine/surveyEngine';
import type {
  AreaUnit,
  LengthUnit,
  LocalParcelRecord,
  ParcelRevision,
  Position,
  SurveyAnalysis,
} from '../types/parcel';

interface ReviewWorkspaceProps {
  parcel: LocalParcelRecord;
  allParcels: LocalParcelRecord[];
  analysis: SurveyAnalysis;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  preferences: UserPreferences;
  onUpdatePreferences: (next: UserPreferences) => void;
  onRestoreBackup: (restored: LocalParcelRecord[], summary: string) => void;
  initialTab?: 'print' | 'validation' | 'specs' | 'settings';
}

export const ReviewWorkspace: React.FC<ReviewWorkspaceProps> = ({
  parcel,
  allParcels,
  analysis,
  areaUnit,
  lengthUnit,
  preferences,
  onUpdatePreferences,
  onRestoreBackup,
  initialTab = 'print',
}) => {
  const [subTab, setSubTab] = useState<'print' | 'validation' | 'specs' | 'settings'>(initialTab);
  const [paperSize, setPaperSize] = useState<'A4' | 'A3'>('A4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [expandedCase, setExpandedCase] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const { revision } = parcel;

  const handleExportBackup = async () => {
    try {
      const archive = await createVerifiedBackupArchive(allParcels);
      const blob = new Blob([JSON.stringify(archive, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `markstone-backup-${new Date().toISOString().slice(0, 10)}.markstone.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupStatus({
        kind: 'ok',
        text: `Exported verified backup (${archive.parcelCount} parcels, ${archive.revisionCount} revisions · SHA-256 ${archive.sha256.slice(0, 12)}…).`,
      });
    } catch {
      setBackupStatus({ kind: 'error', text: 'Unable to generate SHA-256 backup archive.' });
    }
  };

  const handleRestoreFile: React.ChangeEventHandler<HTMLInputElement> = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const verified = await verifyAndParseBackupArchive(text);
      if (!verified.ok) {
        setBackupStatus({ kind: 'error', text: verified.error });
        return;
      }
      const msg = `SHA-256 verified · Restored ${verified.validParcels.length} parcel${verified.validParcels.length === 1 ? '' : 's'}${verified.skippedCount > 0 ? ` (${verified.skippedCount} invalid skipped)` : ''}.`;
      setBackupStatus({ kind: 'ok', text: msg });
      onRestoreBackup(verified.validParcels, msg);
    } catch {
      setBackupStatus({ kind: 'error', text: 'Failed to read backup archive file.' });
    }
  };

  // Run deterministic DATA-01 + T01 + V15 suite
  const suiteResults = useMemo(() => {
    const schemaTests = VALIDATION_SUITE_CASES.map((tc) => {
      const res = validateAndAnalyzeRevision(tc.payload);
      const passed = res.valid === tc.expectedValid;
      return {
        id: tc.id,
        name: tc.name,
        ticketRef: tc.ticketRef,
        description: tc.description,
        expectedLabel: tc.expectedValid ? 'Valid & Verified' : 'Rejected with Error',
        actualLabel: res.valid
          ? `Valid (${res.metricsMatch ? 'metrics match' : 'metric delta'})`
          : `Rejected (${res.issues.filter((i) => i.severity === 'error').length} error${res.issues.filter((i) => i.severity === 'error').length === 1 ? '' : 's'})`,
        passed,
        issues: res.issues,
        payload: tc.payload,
      };
    });

    // T01: Winding reversal preserves exact geodesic magnitudes
    const eg = VALIDATION_SUITE_CASES[0].payload as ParcelRevision;
    const origRing = normalizeGeometryToParts(eg.geometry)[0][0];
    const revRing = origRing.slice().reverse();
    const fwdGeo = computeRingGeodesic(origRing);
    const revGeo = computeRingGeodesic(revRing);
    const windingOk =
      Math.abs(fwdGeo.absAreaM2 - revGeo.absAreaM2) < 1e-6 &&
      Math.abs(fwdGeo.perimeterM - revGeo.perimeterM) < 1e-6;

    // V15: 200x200 ft synthetic parcel fits eight 50x100 ft lots; 20x200 ft road leaves 36,000 ft² developable
    const v15 = buildV15BenchmarkParcel();
    const v15NoRoad = runSubdivisionPlanner(v15.geometry, {
      mode: 'rectangular',
      lotWidthM: 50 * METRES_PER_FOOT,
      lotDepthM: 100 * METRES_PER_FOOT,
      targetCount: 8,
      roadWidthM: 0,
      roadSide: 'none',
      orientation: 'east-west',
    });
    const v15WithRoad = runSubdivisionPlanner(v15.geometry, {
      mode: 'rectangular',
      lotWidthM: 50 * METRES_PER_FOOT,
      lotDepthM: 100 * METRES_PER_FOOT,
      targetCount: 8,
      roadWidthM: 20 * METRES_PER_FOOT,
      roadSide: 'south',
      orientation: 'east-west',
    });
    const fullCountNoRoad = v15NoRoad.lots.filter((l) => l.kind === 'lot').length;
    const devFt2 = v15WithRoad.developableAreaM2 / 0.09290304;
    const v15Passed =
      fullCountNoRoad === 8 &&
      v15NoRoad.reconciled &&
      Math.abs(devFt2 - 36000) < 5 &&
      v15WithRoad.reconciled;

    return [
      ...schemaTests,
      {
        id: 't01-winding',
        name: 'T01 Winding Reversal Magnitude Invariance',
        ticketRef: 'GEO-01 · T01 / V02',
        description:
          'Reversing vertex winding order preserves absolute geodesic area and perimeter on WGS84 ellipsoid.',
        expectedLabel: 'Δ Area < 1e-6 m², Δ Perim < 1e-6 m',
        actualLabel: `Fwd ${fwdGeo.absAreaM2.toFixed(4)} m² vs Rev ${revGeo.absAreaM2.toFixed(4)} m²`,
        passed: windingOk,
        issues: [],
        payload: { forward: fwdGeo, reversed: revGeo },
      },
      {
        id: 'v15-subdivision',
        name: 'V15 Synthetic 200 × 200 ft Subdivision Benchmark',
        ticketRef: 'SUB02 · V15',
        description:
          '200 × 200 ft rectangle fits eight 50 × 100 ft lots; reserving a 20 × 200 ft road leaves 36,000 ft² developable and reconciles.',
        expectedLabel: '8 lots (no road), 36,000 ft² dev (20 ft road), reconciled',
        actualLabel: `${fullCountNoRoad} lots, ${devFt2.toFixed(1)} ft² dev, reconciled=${String(v15WithRoad.reconciled)}`,
        passed: v15Passed,
        issues: [],
        payload: { noRoadLots: fullCountNoRoad, withRoadDevFt2: devFt2, withRoad: v15WithRoad },
      },
    ];
  }, []);

  const passedCount = suiteResults.filter((r) => r.passed).length;

  // Print SVG geometry helper
  const printSvg = useMemo(() => {
    const parts = normalizeGeometryToParts(revision.geometry);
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
    const W = 640;
    const H = 320;
    const midLat = (minLat + maxLat) / 2;
    const cosL = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
    const spanLon = Math.max((maxLon - minLon) * cosL, 0.0001);
    const spanLat = Math.max(maxLat - minLat, 0.0001);
    const scale = Math.min((W * 0.78) / spanLon, (H * 0.78) / spanLat);
    const cx = (minLon + maxLon) / 2;
    const cy = (minLat + maxLat) / 2;
    const proj = (pt: Position): [number, number] => [
      W / 2 + (pt[0] - cx) * cosL * scale,
      H / 2 - (pt[1] - cy) * scale,
    ];
    return { W, H, parts, proj };
  }, [revision]);

  const centroidUtm = analysis.centroid
    ? wgs84ToUtm(analysis.centroid[0], analysis.centroid[1])
    : null;

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-2.5">
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'print'}
            onClick={() => setSubTab('print')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'print' ? 'bg-[#00634F] text-white' : 'text-slate-700 hover:text-[#122E26]'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            Print Plan Sheet (REP01)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'validation'}
            onClick={() => setSubTab('validation')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'validation'
                ? 'bg-[#00634F] text-white'
                : 'text-slate-700 hover:text-[#122E26]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Validation Suite ({passedCount}/{suiteResults.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'specs'}
            onClick={() => setSubTab('specs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'specs' ? 'bg-[#00634F] text-white' : 'text-slate-700 hover:text-[#122E26]'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            Roadmap & Status Ledger
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'settings'}
            onClick={() => setSubTab('settings')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'settings'
                ? 'bg-[#00634F] text-white'
                : 'text-slate-700 hover:text-[#122E26]'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Settings & Backup
          </button>
        </div>

        {subTab === 'print' && (
          <div className="flex items-center gap-2 text-xs">
            <select
              aria-label="Paper size"
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as 'A4' | 'A3')}
              className="border border-slate-200 rounded px-2 py-1.5 bg-white"
            >
              <option value="A4">A4 Sheet</option>
              <option value="A3">A3 Sheet</option>
            </select>
            <select
              aria-label="Page orientation"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
              className="border border-slate-200 rounded px-2 py-1.5 bg-white"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!analysis.valid}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#00634F] text-white font-medium hover:bg-[#004D3D] disabled:opacity-40 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: Vector-First Print Plan Sheet (REP01–REP03) */}
      {subTab === 'print' && (
        <div
          className={`mx-auto bg-white border border-slate-300 shadow-xs p-8 space-y-6 ${
            orientation === 'landscape' ? 'max-w-[1120px]' : 'max-w-[820px]'
          }`}
        >
          {/* Sheet Title Block */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b-2 border-[#122E26]">
            <div>
              <div className="text-xs font-mono text-slate-600">
                MARKSTONE VECTOR SURVEY PLAN · {paperSize} {orientation.toUpperCase()} · INDICATIVE
                MEASUREMENT
              </div>
              <h2 className="mt-1 text-2xl font-bold text-[#122E26]">{revision.alias}</h2>
              <div className="mt-1 text-xs text-slate-600">
                {parcel.metadata?.reference ? `Ref: ${parcel.metadata.reference} · ` : ''}
                {parcel.metadata?.location ? `${parcel.metadata.location} · ` : ''}
                {parcel.metadata?.tenure ? `Tenure: ${parcel.metadata.tenure}` : 'Local record'}
              </div>
            </div>
            <div className="text-right text-xs font-mono tabular-nums space-y-0.5 text-slate-700">
              <div>Revision: {revision.revisionId.slice(0, 8)}…</div>
              <div>Saved UTC: {revision.savedAt}</div>
              <div>Basis: {revision.measurement}</div>
              {centroidUtm && (
                <div>
                  UTM Zone {centroidUtm.zone}
                  {centroidUtm.hemisphere} (EPSG:{centroidUtm.epsg})
                </div>
              )}
            </div>
          </div>

          {/* Vector Boundary Drawing */}
          <div className="border border-slate-300 bg-white relative">
            <svg
              viewBox={`0 0 ${printSvg.W} ${printSvg.H}`}
              className="w-full h-auto block"
              role="img"
              aria-label={`Printable vector boundary drawing for ${revision.alias}`}
            >
              {printSvg.parts.map((poly, pIdx) => {
                const pathD = poly
                  .map((ring) => {
                    const pts = ring.map((pt) =>
                      printSvg.proj(pt).map((n) => n.toFixed(1)).join(',')
                    );
                    return `M ${pts.join(' L ')} Z`;
                  })
                  .join(' ');
                return (
                  <g key={pIdx}>
                    <path
                      d={pathD}
                      fill="rgba(0, 99, 79, 0.10)"
                      fillRule="evenodd"
                      stroke="#122e26"
                      strokeWidth={2}
                    />
                    {poly.slice(1).map((hole, hIdx) => {
                      const d = `M ${hole
                        .map((pt) => printSvg.proj(pt).map((n) => n.toFixed(1)).join(','))
                        .join(' L ')} Z`;
                      return (
                        <path
                          key={hIdx}
                          d={d}
                          fill="none"
                          stroke="#b45309"
                          strokeWidth={1.5}
                          strokeDasharray="6 3"
                        />
                      );
                    })}
                  </g>
                );
              })}
              {analysis.edges.map((e) => {
                const [vx, vy] = printSvg.proj([e.longitude, e.latitude]);
                return (
                  <g key={e.id}>
                    <circle cx={vx} cy={vy} r={7} fill="#ffffff" stroke="#122e26" strokeWidth={1.5} />
                    <text
                      x={vx}
                      y={vy + 3}
                      textAnchor="middle"
                      fontSize={8.5}
                      fontWeight={600}
                      fill="#122e26"
                      className="font-mono"
                    >
                      {e.sequence}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="absolute top-3 right-3 px-2 py-1 bg-white border border-slate-300 text-[10px] font-mono flex items-center gap-1">
              <Compass className="w-3 h-3" /> True North (WGS84)
            </div>
            <div className="absolute bottom-3 left-3 px-2.5 py-1 bg-white border border-slate-300 text-[10px] font-mono">
              Calibration bar: 50 mm on 100% print scale
              <div className="mt-1 h-1.5 w-32 border-x border-b border-slate-900" />
            </div>
          </div>

          {/* Frozen Geodesic Totals */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 py-3 border-y border-slate-200 text-xs">
            <div>
              <div className="text-slate-500">Net Area</div>
              <div className="font-mono font-bold tabular-nums text-sm text-[#122E26]">
                {formatArea(revision.metrics.netM2, areaUnit)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Gross Area</div>
              <div className="font-mono font-medium tabular-nums">
                {formatArea(revision.metrics.grossM2, areaUnit)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Excluded Area</div>
              <div className="font-mono tabular-nums">
                {formatArea(revision.metrics.excludedM2, areaUnit)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Outer Perimeter</div>
              <div className="font-mono tabular-nums">
                {formatLength(revision.metrics.outerM, lengthUnit)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">All Edges</div>
              <div className="font-mono tabular-nums">
                {formatLength(revision.metrics.allEdgesM, lengthUnit)}
              </div>
            </div>
          </div>

          {/* Printed Coordinate & Bearing Register (REP02) */}
          <div>
            <h3 className="text-xs font-semibold text-[#122E26] mb-2">
              Coordinate, Bearing & Interior Angle Register (WGS84 / UTM)
            </h3>
            <table className="w-full text-left border-collapse text-[11px] border border-slate-200">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-1.5 px-2.5 font-medium">Beacon</th>
                  <th className="py-1.5 px-2.5 font-medium text-right">Longitude</th>
                  <th className="py-1.5 px-2.5 font-medium text-right">Latitude</th>
                  <th className="py-1.5 px-2.5 font-medium text-right">UTM Easting / Northing</th>
                  <th className="py-1.5 px-2.5 font-medium text-right">Outgoing Leg</th>
                  <th className="py-1.5 px-2.5 font-medium text-right">True Bearing</th>
                  <th className="py-1.5 px-2.5 font-medium text-right">Int. Angle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analysis.edges.map((e) => {
                  const utm = wgs84ToUtm(e.longitude, e.latitude);
                  return (
                    <tr key={e.id}>
                      <td className="py-1.5 px-2.5 font-mono">
                        P{e.partIndex}·{e.ringKind === 'exterior' ? 'Ext' : `H${e.ringIndex}`}#
                        {e.sequence}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                        {e.longitude.toFixed(6)}°
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                        {e.latitude.toFixed(6)}°
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                        {utm.easting.toFixed(2)}E, {utm.northing.toFixed(2)}N ({utm.zone}
                        {utm.hemisphere})
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                        {formatLength(e.outgoingLengthM, lengthUnit)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                        {formatBearing(e.trueBearingDeg)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                        {e.interiorAngleDeg !== null ? `${e.interiorAngleDeg.toFixed(1)}°` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mandatory Indicative Disclosure Footer */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap justify-between gap-2 text-[11px] text-slate-600">
            <span>
              <strong>Indicative measurement:</strong> Source methods ({revision.methods.join(', ')}
              ). This vector plan does not establish a legal or cadastral boundary.
            </span>
            <span className="font-mono">No third-party raster imagery embedded</span>
          </div>
        </div>
      )}

      {/* TAB 2: Deterministic Validation Suite (DATA-01, T01, V01-V02, V15) */}
      {subTab === 'validation' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#122E26]">
                Deterministic Geometry & Interoperability Test Suite
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Live browser execution of DATA-01 schema fixtures, T01 winding invariance, and the
                V15 200 × 200 ft subdivision reconciliation benchmark.
              </p>
            </div>
            <div className="text-right font-mono text-xs">
              <div className="font-semibold text-[#00634F]">
                {passedCount} / {suiteResults.length} checks passed
              </div>
              <div className="text-slate-500">Algorithm: wgs84-geodesic-v1</div>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {suiteResults.map((r) => {
              const isOpen = expandedCase === r.id;
              return (
                <div key={r.id} className="px-5 py-3.5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {r.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-[#00634F] shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#122E26]">{r.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {r.ticketRef} · Expected: {r.expectedLabel} · Observed: {r.actualLabel}
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{r.description}</p>
                        {r.issues.length > 0 && (
                          <ul className="mt-1.5 text-xs text-amber-900 space-y-0.5 font-mono">
                            {r.issues.map((iss, idx) => (
                              <li key={idx}>
                                [{iss.code}] {iss.message}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedCase(isOpen ? null : r.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0 whitespace-nowrap"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      Inspect JSON
                    </button>
                  </div>

                  {isOpen && (
                    <pre className="mt-3 p-3 rounded-md bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-64">
                      {JSON.stringify(
                        r.payload,
                        (_k, v) => (typeof v === 'number' && Number.isNaN(v) ? 'NaN' : v),
                        2
                      )}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: Delivery Roadmap & Status Ledger */}
      {subTab === 'specs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-[#122E26]">
                Ordered Delivery Backlog (plan.md)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Offline-first mobile field capture with shared WGS84 interchange contracts.
              </p>
            </div>
            <div className="divide-y divide-slate-200 text-xs">
              {[
                {
                  id: 'P0',
                  title: 'Reproducible baseline',
                  detail: 'Adopt shared examples and JSON Schema; bootstrap native builds independently.',
                },
                {
                  id: 'P1',
                  title: 'First usable offline plot',
                  detail: 'Enter four corners, draw, undo, validate, measure, save, recover, and export.',
                },
                {
                  id: 'P2',
                  title: 'Reliable field observations',
                  detail: 'Foreground GPS, stationary medoid quality window, provenance, retakes, stale fix checks.',
                },
                {
                  id: 'P3',
                  title: 'Portfolio and editing',
                  detail: 'Multipart plots, holes, immutable revisions, search, units, archive, private backup.',
                },
                {
                  id: 'P4',
                  title: 'Advanced surveying tools',
                  detail: 'Traverse, UTM/CRS conversion, fencing, reporting, multi-format import, subdivision planner.',
                },
                {
                  id: 'S1 / W1–W2',
                  title: 'Optional sync & web land viewer',
                  detail: 'Authenticated immutable publication, owner-only lists, map + list inspector, print plans.',
                },
              ].map((m) => (
                <div key={m.id} className="px-5 py-3 flex items-start gap-3">
                  <span className="font-mono font-semibold text-[#00634F] w-16 shrink-0">
                    {m.id}
                  </span>
                  <div>
                    <div className="font-medium text-[#122E26]">{m.title}</div>
                    <div className="text-slate-600 mt-0.5">{m.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-[#122E26]">
                Core Surveying Invariants (docs/survey-engine.md)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Non-negotiable accuracy, privacy, and non-cadastral rules enforced across clients.
              </p>
            </div>
            <ul className="divide-y divide-slate-200 text-xs text-slate-700">
              <li className="px-5 py-3">
                <strong className="text-[#122E26]">WGS84 Ellipsoidal Geodesics:</strong> Area,
                perimeter, and true forward bearings are computed on the WGS84 ellipsoid
                (GeographicLib) — never in Web Mercator pixels or square degrees.
              </li>
              <li className="px-5 py-3">
                <strong className="text-[#122E26]">Canonical RFC 7946 Geometry:</strong> Exterior
                rings wind counter-clockwise, holes wind clockwise, closure is emitted explicitly,
                and invalid topology (bow-ties, outside holes, overlaps) is rejected.
              </li>
              <li className="px-5 py-3">
                <strong className="text-[#122E26]">Offline-First Private Storage:</strong> Zero
                mandatory login or network requirement for capture, calculation, validation, print
                plans, or local GIS file exchange.
              </li>
              <li className="px-5 py-3">
                <strong className="text-[#122E26]">Indicative Disclosure:</strong> Phone GPS
                clusters, imagery traces, and subdivision proposals never constitute an official
                cadastral boundary or legal determination.
              </li>
              <li className="px-5 py-3">
                <strong className="text-[#122E26]">Exact Unit Divisors (MET02):</strong> 1 acre =
                4,046.8564224 m², 1 decimal = 40.468564224 m², 1 ha = 10,000 m², 1 ft = 0.3048 m.
                Calculated unrounded in base SI units and formatted on display only.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 4: Settings & Verified SHA-256 Backup / Restore (IO09) */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-[#122E26]">
                Default Measurement & Capture Preferences
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Stored privately on this device. Switching units never alters stored WGS84 geometry.
              </p>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-[#122E26]">Default Area Unit</span>
                  <select
                    value={preferences.areaUnit}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        areaUnit: e.target.value as AreaUnit,
                      })
                    }
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
                  >
                    <option value="m2">Square Metres (m²)</option>
                    <option value="ha">Hectares (ha)</option>
                    <option value="acres">Acres (ac)</option>
                    <option value="decimals">Decimals (dec)</option>
                    <option value="ft2">Square Feet (ft²)</option>
                    <option value="yd2">Square Yards (yd²)</option>
                    <option value="km2">Square Km (km²)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-[#122E26]">Default Length Unit</span>
                  <select
                    value={preferences.lengthUnit}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        lengthUnit: e.target.value as LengthUnit,
                      })
                    }
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
                  >
                    <option value="m">Metres (m)</option>
                    <option value="ft">Feet (ft)</option>
                    <option value="yd">Yards (yd)</option>
                    <option value="km">Kilometres (km)</option>
                    <option value="mi">Miles (mi)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-[#122E26]">Coordinate Display</span>
                  <select
                    value={preferences.coordFormat}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        coordFormat: e.target.value as 'dd' | 'dms' | 'utm',
                      })
                    }
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
                  >
                    <option value="dd">WGS84 Decimal Degrees</option>
                    <option value="dms">Degrees Minutes Seconds (DMS)</option>
                    <option value="utm">WGS84 UTM Easting / Northing</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-[#122E26]">GNSS Screening Gate</span>
                  <select
                    value={preferences.gnssGateM}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        gnssGateM: Number(e.target.value) as 3 | 5 | 10,
                      })
                    }
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
                  >
                    <option value={3}>3 m Tight Screening</option>
                    <option value={5}>5 m Standard Profile</option>
                    <option value={10}>10 m Relaxed Profile</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-[#122E26]">
                Local Storage & SHA-256 Verified Backup (IO09)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Offline-first backup archives include a SHA-256 digest checked before restore.
              </p>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <dl className="grid grid-cols-3 gap-3 p-3 rounded-md bg-slate-50 border border-slate-200">
                <div>
                  <dt className="text-slate-500">Saved Parcels</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#122E26] mt-0.5">
                    {allParcels.length}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Total Revisions</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#122E26] mt-0.5">
                    {allParcels.reduce((acc, p) => acc + p.history.length, 0)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Local Footprint</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#122E26] mt-0.5">
                    {(estimateLocalStorageBytes() / 1024).toFixed(1)} KB
                  </dd>
                </div>
              </dl>

              {backupStatus && (
                <div
                  className={`p-3 rounded-md border ${
                    backupStatus.kind === 'ok'
                      ? 'bg-[#E6F4EE] border-[#00634F]/25 text-[#122E26]'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {backupStatus.text}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#00634F] text-white font-medium hover:bg-[#004D3D]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Verified Backup
                </button>
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".json,.markstone.json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-200 bg-white text-slate-700 font-medium hover:bg-slate-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Verify & Restore Archive
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Restoring merges verified parcels by ID without discarding existing local work.
                Tampered or corrupted archives fail the SHA-256 integrity check automatically.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
