import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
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
import { MarkstoneLogo } from './ui/DesignSystem';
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
  WorkspaceSettings,
} from '../types/parcel';
import { Badge, Button, NoticeBanner } from './ui/DesignSystem';

interface ReviewWorkspaceProps {
  parcel: LocalParcelRecord;
  allParcels: LocalParcelRecord[];
  analysis: SurveyAnalysis;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  preferences: UserPreferences;
  workspaceSettings?: WorkspaceSettings;
  onUpdatePreferences: (next: UserPreferences) => void;
  onRestoreBackup: (restored: LocalParcelRecord[], summary: string) => void;
  initialTab?: 'print' | 'validation' | 'specs' | 'settings';
}

type PlanScaleOption = 'auto' | '500' | '1000' | '2500' | '5000';

function buildParcelPrintGeometry(revision: ParcelRevision, scaleOpt: PlanScaleOption) {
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
  const H = 310;
  const midLat = (minLat + maxLat) / 2;
  const cosL = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
  const metresPerDegLat = 111320;
  const spanXM = Math.max((maxLon - minLon) * cosL * metresPerDegLat, 1);
  const spanYM = Math.max((maxLat - minLat) * metresPerDegLat, 1);

  // Calibrated scale: 640px represents ~180mm on A4 print width (3.555 px per mm)
  const pxPerMm = 3.555;
  const fitPxPerM = Math.min((W * 0.78) / spanXM, (H * 0.78) / spanYM);
  const requestedPxPerM =
    scaleOpt === 'auto' ? fitPxPerM : (pxPerMm * 1000) / Number(scaleOpt);
  // Clamp calibrated scale slightly so huge/tiny parcels stay visible
  const pxPerM =
    scaleOpt === 'auto'
      ? fitPxPerM
      : Math.min(Math.max(requestedPxPerM, fitPxPerM * 0.25), fitPxPerM * 3.5);

  const effectiveScaleDenom = Math.max(10, Math.round((pxPerMm * 1000) / pxPerM));
  const barPx = 120;
  const barMetres = barPx / pxPerM;
  const cx = (minLon + maxLon) / 2;
  const cy = (minLat + maxLat) / 2;

  const proj = (pt: Position): [number, number] => [
    W / 2 + (pt[0] - cx) * cosL * metresPerDegLat * pxPerM,
    H / 2 - (pt[1] - cy) * metresPerDegLat * pxPerM,
  ];
  return { W, H, parts, proj, effectiveScaleDenom, barMetres };
}

export const ReviewWorkspace: React.FC<ReviewWorkspaceProps> = ({
  parcel,
  allParcels,
  analysis,
  areaUnit,
  lengthUnit,
  preferences,
  workspaceSettings,
  onUpdatePreferences,
  onRestoreBackup,
  initialTab = 'print',
}) => {
  const [subTab, setSubTab] = useState<'print' | 'validation' | 'specs' | 'settings'>(initialTab);
  const [paperSize, setPaperSize] = useState<'A4' | 'A3'>('A4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [planScale, setPlanScale] = useState<PlanScaleOption>('auto');
  const [printMode, setPrintMode] = useState<'single' | 'booklet'>('single');
  const [bookletIds, setBookletIds] = useState<string[]>(() =>
    allParcels.slice(0, 4).map((p) => p.id)
  );
  const [expandedCase, setExpandedCase] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const firmName = workspaceSettings?.organizationName || 'Markstone Geomatics Practice';
  const firmLicense = workspaceSettings?.licenseNumber || 'SRB-REGISTERED';
  const firmAddress = workspaceSettings?.letterheadAddress || 'Registered Land Surveyors';
  const firmSeal = workspaceSettings?.sealText || `${firmName} · ${firmLicense}`;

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

    const eg = VALIDATION_SUITE_CASES[0].payload as ParcelRevision;
    const origRing = normalizeGeometryToParts(eg.geometry)[0][0];
    const revRing = origRing.slice().reverse();
    const fwdGeo = computeRingGeodesic(origRing);
    const revGeo = computeRingGeodesic(revRing);
    const windingOk =
      Math.abs(fwdGeo.absAreaM2 - revGeo.absAreaM2) < 1e-6 &&
      Math.abs(fwdGeo.perimeterM - revGeo.perimeterM) < 1e-6;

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

  const sheetsToRender = useMemo(() => {
    if (printMode === 'single') {
      return [{ record: parcel, analysis }];
    }
    const picked = allParcels.filter((p) => bookletIds.includes(p.id));
    const list = picked.length > 0 ? picked : [parcel];
    return list.map((rec) => ({
      record: rec,
      analysis: rec.id === parcel.id ? analysis : validateAndAnalyzeRevision(rec.revision),
    }));
  }, [printMode, parcel, analysis, allParcels, bookletIds]);

  const renderDeedSheet = (
    sheetParcel: LocalParcelRecord,
    sheetAnalysis: SurveyAnalysis,
    sheetIdx: number,
    totalSheets: number
  ) => {
    const rev = sheetParcel.revision;
    const svg = buildParcelPrintGeometry(rev, planScale);
    const centroidUtm = sheetAnalysis.centroid
      ? wgs84ToUtm(sheetAnalysis.centroid[0], sheetAnalysis.centroid[1])
      : null;

    return (
      <div
        key={sheetParcel.id}
        style={sheetIdx > 0 ? { breakBefore: 'page', pageBreakBefore: 'always' } : undefined}
        className={`mx-auto bg-white text-[#1f242b] p-7 space-y-5 shadow-[0_2px_10px_rgba(20,28,39,0.06)] ${
          orientation === 'landscape' ? 'max-w-[1120px]' : 'max-w-[820px]'
        }`}
      >
        {/* Firm Letterhead & Deed Plan Title Block */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b-2 border-[#191F24]">
          <div>
            <MarkstoneLogo
              layout="compact"
              treatment="colour"
              width={148}
              accessibilityLabel="Markstone"
              className="mb-2"
            />
            <div className="text-[11px] font-mono uppercase tracking-wide text-[#44484E]">
              {firmName} · {firmAddress} · License {firmLicense}
            </div>
            <h2 className="mt-1 text-xl font-bold text-[#1f242b]">{rev.alias}</h2>
            <div className="mt-0.5 text-xs text-[#4f5966]">
              {sheetParcel.metadata?.reference ? `Ref: ${sheetParcel.metadata.reference} · ` : ''}
              {sheetParcel.metadata?.location ? `${sheetParcel.metadata.location} · ` : ''}
              {sheetParcel.metadata?.tenure ? `Tenure: ${sheetParcel.metadata.tenure}` : 'Local Survey Record'}
            </div>
          </div>
          <div className="text-right text-[11px] font-mono tabular-nums space-y-0.5 text-[#374151]">
            <div className="font-semibold">
              {paperSize} {orientation.toUpperCase()} · Scale 1:{svg.effectiveScaleDenom.toLocaleString()}
              {totalSheets > 1 ? ` · Sheet ${sheetIdx + 1}/${totalSheets}` : ''}
            </div>
            <div>Revision: {rev.revisionId.slice(0, 10)}…</div>
            <div>Saved UTC: {rev.savedAt}</div>
            {centroidUtm && (
              <div>
                UTM Zone {centroidUtm.zone}
                {centroidUtm.hemisphere} (EPSG:{centroidUtm.epsg})
              </div>
            )}
          </div>
        </div>

        {/* Vector Boundary Drawing */}
        <div className="bg-white relative">
          <svg
            viewBox={`0 0 ${svg.W} ${svg.H}`}
            className="w-full h-auto block"
            role="img"
            aria-label={`Printable vector boundary drawing for ${rev.alias}`}
          >
            <defs>
              <pattern
                id={`printHatch-${sheetIdx}`}
                width="8"
                height="8"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(161, 88, 16, 0.35)" strokeWidth="1.4" />
              </pattern>
            </defs>
            <rect x={0.5} y={0.5} width={svg.W - 1} height={svg.H - 1} fill="none" stroke="#cbd2d9" strokeWidth={1} />
            {svg.parts.map((poly, pIdx) => {
              const pathD = poly
                .map((ring) => {
                  const pts = ring.map((pt) =>
                    svg.proj(pt).map((n) => n.toFixed(1)).join(',')
                  );
                  return `M ${pts.join(' L ')} Z`;
                })
                .join(' ');
              return (
                <g key={pIdx}>
                  <path
                    d={pathD}
                    fill="rgba(36, 81, 166, 0.08)"
                    fillRule="evenodd"
                    stroke="#141c27"
                    strokeWidth={2}
                  />
                  {poly.slice(1).map((hole, hIdx) => {
                    const d = `M ${hole
                      .map((pt) => svg.proj(pt).map((n) => n.toFixed(1)).join(','))
                      .join(' L ')} Z`;
                    return (
                      <path
                        key={hIdx}
                        d={d}
                        fill={`url(#printHatch-${sheetIdx})`}
                        stroke="#a15810"
                        strokeWidth={1.5}
                        strokeDasharray="6 3"
                      />
                    );
                  })}
                </g>
              );
            })}
            {sheetAnalysis.edges.map((e) => {
              const [x1, y1] = svg.proj([e.longitude, e.latitude]);
              const [x2, y2] = svg.proj([e.nextLongitude, e.nextLatitude]);
              const segPx = Math.hypot(x2 - x1, y2 - y1);
              if (segPx < 64) return null;
              const nx = -(y2 - y1) / segPx;
              const ny = (x2 - x1) / segPx;
              const off = e.ringKind === 'hole' ? -11 : 12;
              const mx = (x1 + x2) / 2 + nx * off;
              const my = (y1 + y2) / 2 + ny * off;
              return (
                <text
                  key={`dim-${e.id}`}
                  x={mx}
                  y={my + 3}
                  textAnchor="middle"
                  fontSize={8.5}
                  fontWeight={600}
                  fill="#334155"
                >
                  {formatLength(e.outgoingLengthM, lengthUnit)}
                </text>
              );
            })}
            {(() => {
              const multi =
                sheetAnalysis.parts.length > 1 ||
                sheetAnalysis.parts.some((p) => p.holes.length > 0);
              return sheetAnalysis.edges.map((e) => {
                const [vx, vy] = svg.proj([e.longitude, e.latitude]);
                const lbl = multi
                  ? e.ringKind === 'hole'
                    ? `H${e.ringIndex}·${e.sequence}`
                    : `P${e.partIndex}·${e.sequence}`
                  : String(e.sequence);
                const w = multi ? 26 : 15;
                return (
                  <g key={e.id}>
                    <rect
                      x={vx - w / 2}
                      y={vy - 7.5}
                      width={w}
                      height={15}
                      fill="#ffffff"
                      stroke={e.ringKind === 'hole' ? '#a15810' : '#141c27'}
                      strokeWidth={1.25}
                    />
                    <text
                      x={vx}
                      y={vy + 3}
                      textAnchor="middle"
                      fontSize={8}
                      fontWeight={700}
                      fill="#141c27"
                    >
                      {lbl}
                    </text>
                  </g>
                );
              });
            })()}
          </svg>

          <div className="absolute top-2.5 right-2.5 px-2 py-1 bg-white/95 text-[10px] font-semibold flex items-center gap-1 text-[#141c27]">
            <Compass className="w-3 h-3" /> True North (WGS84)
          </div>
          <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 bg-white/95 text-[10px] text-[#141c27]">
            <div className="font-semibold">
              Scale 1:{svg.effectiveScaleDenom.toLocaleString()} · Bar = {svg.barMetres.toFixed(1)} m
            </div>
            <svg width={120} height={8} className="mt-1 block" aria-hidden="true">
              <rect x={0.5} y={1} width={119} height={6} fill="#ffffff" stroke="#141c27" strokeWidth={1} />
              <rect x={0.5} y={1} width={60} height={6} fill="#141c27" />
            </svg>
          </div>
        </div>

        {/* Geodesic Area & Perimeter Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 py-2.5 border-y border-[#d5dbe1] text-xs">
          <div>
            <div className="text-[#5b6572]">Net Area</div>
            <div className="font-mono font-bold tabular-nums text-sm text-[#1f242b]">
              {formatArea(rev.metrics.netM2, areaUnit)}
            </div>
          </div>
          <div>
            <div className="text-[#5b6572]">Gross Area</div>
            <div className="font-mono font-medium tabular-nums">
              {formatArea(rev.metrics.grossM2, areaUnit)}
            </div>
          </div>
          <div>
            <div className="text-[#5b6572]">Excluded</div>
            <div className="font-mono tabular-nums">
              {formatArea(rev.metrics.excludedM2, areaUnit)}
            </div>
          </div>
          <div>
            <div className="text-[#5b6572]">Outer Perimeter</div>
            <div className="font-mono tabular-nums">
              {formatLength(rev.metrics.outerM, lengthUnit)}
            </div>
          </div>
          <div>
            <div className="text-[#5b6572]">All Edges</div>
            <div className="font-mono tabular-nums">
              {formatLength(rev.metrics.allEdgesM, lengthUnit)}
            </div>
          </div>
        </div>

        {/* Coordinate & Bearing Register */}
        <div>
          <h3 className="text-xs font-semibold text-[#1f242b] mb-1.5">
            Coordinate, Bearing &amp; Interior Angle Schedule (WGS84 / UTM)
          </h3>
          <table className="w-full text-left border-collapse text-[11px] border border-[#d5dbe1]">
            <thead>
              <tr className="bg-[#f3f4f6] border-b border-[#d5dbe1] text-[#4f5966]">
                <th className="py-1.5 px-2 font-medium">Beacon</th>
                <th className="py-1.5 px-2 font-medium text-right">Longitude</th>
                <th className="py-1.5 px-2 font-medium text-right">Latitude</th>
                <th className="py-1.5 px-2 font-medium text-right">UTM E / N</th>
                <th className="py-1.5 px-2 font-medium text-right">Distance</th>
                <th className="py-1.5 px-2 font-medium text-right">Bearing</th>
                <th className="py-1.5 px-2 font-medium text-right">Angle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5e7eb]">
              {sheetAnalysis.edges.map((e) => {
                const utm = wgs84ToUtm(e.longitude, e.latitude);
                return (
                  <tr key={e.id}>
                    <td className="py-1 px-2 font-mono">
                      P{e.partIndex}·{e.ringKind === 'exterior' ? 'Ext' : `H${e.ringIndex}`}#
                      {e.sequence}
                    </td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums">
                      {e.longitude.toFixed(6)}°
                    </td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums">
                      {e.latitude.toFixed(6)}°
                    </td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums">
                      {utm.easting.toFixed(2)}E, {utm.northing.toFixed(2)}N ({utm.zone}
                      {utm.hemisphere})
                    </td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums">
                      {formatLength(e.outgoingLengthM, lengthUnit)}
                    </td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums">
                      {formatBearing(e.trueBearingDeg)}
                    </td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums">
                      {e.interiorAngleDeg !== null ? `${e.interiorAngleDeg.toFixed(1)}°` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Firm Seal & Mandatory Indicative Disclosure */}
        <div className="pt-2.5 border-t border-[#d5dbe1] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#4f5966]">
          <span>
            <strong>Indicative measurement:</strong> Source methods ({rev.methods.join(', ')}).
            Vector plan does not establish a legal cadastral boundary without registry approval.
          </span>
          <span className="font-mono font-semibold text-[#1f242b]">{firmSeal}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Sub-navigation bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-ms-surface px-3 py-2">
        <div className="flex flex-wrap items-center gap-0.5 p-0.5 bg-ms-surface-secondary" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'print'}
            onClick={() => setSubTab('print')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium whitespace-nowrap ${
              subTab === 'print' ? 'bg-ms-surface text-ms-ink' : 'text-ms-secondary hover:text-ms-ink'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            Deed Plan &amp; Booklet
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'validation'}
            onClick={() => setSubTab('validation')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium whitespace-nowrap ${
              subTab === 'validation'
                ? 'bg-ms-surface text-ms-ink'
                : 'text-ms-secondary hover:text-ms-ink'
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
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium whitespace-nowrap ${
              subTab === 'specs' ? 'bg-ms-surface text-ms-ink' : 'text-ms-secondary hover:text-ms-ink'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            Invariants &amp; Specs
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'settings'}
            onClick={() => setSubTab('settings')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium whitespace-nowrap ${
              subTab === 'settings'
                ? 'bg-ms-surface text-ms-ink'
                : 'text-ms-secondary hover:text-ms-ink'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Units &amp; SHA-256 Backup
          </button>
        </div>

        {subTab === 'print' && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <div className="flex items-center gap-0.5 p-0.5 bg-ms-surface-secondary">
              <button
                type="button"
                onClick={() => setPrintMode('single')}
                className={`px-2 py-1 font-medium ${
                  printMode === 'single' ? 'bg-ms-surface text-ms-ink' : 'text-ms-secondary'
                }`}
              >
                Single Sheet
              </button>
              <button
                type="button"
                onClick={() => setPrintMode('booklet')}
                className={`inline-flex items-center gap-1 px-2 py-1 font-medium ${
                  printMode === 'booklet' ? 'bg-ms-surface text-ms-ink' : 'text-ms-secondary'
                }`}
              >
                <BookOpen className="w-3 h-3" />
                Batch Booklet
              </button>
            </div>

            <select
              aria-label="Calibrated plan scale"
              value={planScale}
              onChange={(e) => setPlanScale(e.target.value as PlanScaleOption)}
              className="h-7 px-2 font-mono"
            >
              <option value="auto">Scale: Auto Fit</option>
              <option value="500">1:500</option>
              <option value="1000">1:1,000</option>
              <option value="2500">1:2,500</option>
              <option value="5000">1:5,000</option>
            </select>

            <select
              aria-label="Paper size"
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as 'A4' | 'A3')}
              className="h-7 px-2"
            >
              <option value="A4">A4</option>
              <option value="A3">A3</option>
            </select>
            <select
              aria-label="Page orientation"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
              className="h-7 px-2"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
            <Button
              variant="primary"
              size="sm"
              onClick={() => window.print()}
              disabled={!analysis.valid && printMode === 'single'}
            >
              <Printer className="w-3.5 h-3.5" />
              Print {printMode === 'booklet' ? `Booklet (${sheetsToRender.length})` : '/ Save PDF'}
            </Button>
          </div>
        )}
      </div>

      {/* Batch Booklet Selector */}
      {subTab === 'print' && printMode === 'booklet' && (
        <div className="no-print bg-ms-surface p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-ms-ink">
              Select Parcels for Multi-Page Deed-Plan Booklet ({bookletIds.length} selected)
            </span>
            <button
              type="button"
              onClick={() =>
                setBookletIds(
                  bookletIds.length === allParcels.length ? [] : allParcels.map((p) => p.id)
                )
              }
              className="text-ms-link underline font-medium"
            >
              {bookletIds.length === allParcels.length ? 'Clear all' : 'Select all'}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {allParcels.map((p) => {
              const active = bookletIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    setBookletIds((prev) =>
                      active ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                    )
                  }
                  className={`px-2.5 py-1 text-xs transition-colors ${
                    active
                      ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                      : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
                  }`}
                >
                  {p.revision.alias}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 1: Vector-First Print Plan Sheet(s) */}
      {subTab === 'print' && (
        <div className="space-y-6">
          {sheetsToRender.map((s, idx) =>
            renderDeedSheet(s.record, s.analysis, idx, sheetsToRender.length)
          )}
        </div>
      )}

      {/* TAB 2: Deterministic Validation Suite */}
      {subTab === 'validation' && (
        <div className="bg-ms-surface overflow-hidden">
          <div className="px-4 py-3 bg-ms-surface-secondary/70 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ms-ink">
                Deterministic Geometry &amp; Interoperability Test Suite
              </h2>
              <p className="mt-0.5 text-xs text-ms-secondary">
                Live browser execution of DATA-01 schema fixtures, T01 winding invariance, and V15
                200 × 200 ft subdivision reconciliation benchmark.
              </p>
            </div>
            <Badge tone={passedCount === suiteResults.length ? 'success' : 'warning'}>
              {passedCount} / {suiteResults.length} passed · wgs84-geodesic-v1
            </Badge>
          </div>

          <div className="divide-y divide-ms-surface-secondary">
            {suiteResults.map((r) => {
              const isOpen = expandedCase === r.id;
              return (
                <div key={r.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {r.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-ms-success shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-ms-error shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-ms-ink">{r.name}</div>
                        <div className="text-xs text-ms-muted mt-0.5">
                          {r.ticketRef} · Expected: {r.expectedLabel} · Observed: {r.actualLabel}
                        </div>
                        <p className="text-xs text-ms-secondary mt-1">{r.description}</p>
                        {r.issues.length > 0 && (
                          <ul className="mt-1.5 text-xs text-ms-warning space-y-0.5 font-mono">
                            {r.issues.map((iss, idx) => (
                              <li key={idx}>
                                [{iss.code}] {iss.message}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setExpandedCase(isOpen ? null : r.id)}
                    >
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      JSON
                    </Button>
                  </div>

                  {isOpen && (
                    <pre className="mt-2.5 p-3 bg-[#181D23] text-slate-100 text-[11px] font-mono overflow-x-auto max-h-64">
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

      {/* TAB 3: Core Invariants */}
      {subTab === 'specs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="bg-ms-surface overflow-hidden">
            <div className="px-4 py-3 bg-ms-surface-secondary/70">
              <h2 className="text-sm font-semibold text-ms-ink">Ordered Delivery Capabilities</h2>
              <p className="text-xs text-ms-secondary mt-0.5">
                Offline-first field capture with shared WGS84 &amp; Arc 1960 interchange contracts.
              </p>
            </div>
            <div className="divide-y divide-ms-surface-secondary text-xs">
              {[
                {
                  id: 'P0–P1',
                  title: 'Canonical WGS84 baseline & offline plots',
                  detail: 'Four-corner capture, direct map drawing, undo, validate, measure, and recover.',
                },
                {
                  id: 'P2',
                  title: 'Reliable field observations & external RTK',
                  detail: 'Stationary medoid quality window, Web Serial NMEA streaming, walk tracks, and corner monument photos.',
                },
                {
                  id: 'P3',
                  title: 'Portfolio, properties & IndexedDB evidence',
                  detail: 'Multipart plots, holes, immutable revisions, area discrepancy checks, mutation history, and 20 MB offline vault.',
                },
                {
                  id: 'P4',
                  title: 'COGO, geodesy & subdivision engineering',
                  detail: 'Inverse/direct, intersections, 3-point resection, Arc 1960 ↔ UTM ↔ WGS84, AutoCAD DXF, and road-access subdivision.',
                },
                {
                  id: 'S1–W2',
                  title: 'PostgreSQL cloud sync, RBAC & Client Portal',
                  detail: 'Multi-tenant isolation, deterministic conflict resolution, scope-enforced REST API, webhooks, and deed-plan booklets.',
                },
              ].map((m) => (
                <div key={m.id} className="px-4 py-2.5 flex items-start gap-3">
                  <span className="font-mono font-semibold text-ms-link w-14 shrink-0">
                    {m.id}
                  </span>
                  <div>
                    <div className="font-medium text-ms-ink">{m.title}</div>
                    <div className="text-ms-secondary mt-0.5">{m.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-ms-surface overflow-hidden">
            <div className="px-4 py-3 bg-ms-surface-secondary/70">
              <h2 className="text-sm font-semibold text-ms-ink">Core Surveying Invariants</h2>
              <p className="text-xs text-ms-secondary mt-0.5">
                Non-negotiable accuracy, privacy, and non-cadastral rules enforced everywhere.
              </p>
            </div>
            <ul className="divide-y divide-ms-surface-secondary text-xs text-ms-secondary">
              <li className="px-4 py-2.5">
                <strong className="text-ms-ink">WGS84 Ellipsoidal Geodesics:</strong> Area,
                perimeter, and true forward bearings are computed on the WGS84 ellipsoid
                (GeographicLib) — never in Web Mercator pixels or square degrees.
              </li>
              <li className="px-4 py-2.5">
                <strong className="text-ms-ink">Canonical RFC 7946 Geometry:</strong> Exterior
                rings wind counter-clockwise, holes wind clockwise, closure is emitted explicitly,
                and invalid topology is rejected.
              </li>
              <li className="px-4 py-2.5">
                <strong className="text-ms-ink">Offline-First Private Storage:</strong> Zero
                mandatory login or network requirement for capture, calculation, validation, print
                plans, or local GIS/CAD file exchange.
              </li>
              <li className="px-4 py-2.5">
                <strong className="text-ms-ink">Indicative Disclosure:</strong> GNSS clusters,
                imagery traces, and subdivision proposals never constitute a legal title boundary.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 4: Preferences & Verified SHA-256 Backup */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="bg-ms-surface overflow-hidden">
            <div className="px-4 py-3 bg-ms-surface-secondary/70">
              <h2 className="text-sm font-semibold text-ms-ink">
                Device Display &amp; GNSS Screening Preferences
              </h2>
              <p className="text-xs text-ms-secondary mt-0.5">
                Stored locally on device. Switching units never alters canonical WGS84 geometry.
              </p>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-ms-ink">Default Area Unit</span>
                  <select
                    value={preferences.areaUnit}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        areaUnit: e.target.value as AreaUnit,
                      })
                    }
                    className="w-full h-8 px-2"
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
                  <span className="font-medium text-ms-ink">Default Length Unit</span>
                  <select
                    value={preferences.lengthUnit}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        lengthUnit: e.target.value as LengthUnit,
                      })
                    }
                    className="w-full h-8 px-2"
                  >
                    <option value="m">Metres (m)</option>
                    <option value="ft">Feet (ft)</option>
                    <option value="yd">Yards (yd)</option>
                    <option value="km">Kilometres (km)</option>
                    <option value="mi">Miles (mi)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-ms-ink">Coordinate Display</span>
                  <select
                    value={preferences.coordFormat}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        coordFormat: e.target.value as 'dd' | 'dms' | 'utm',
                      })
                    }
                    className="w-full h-8 px-2"
                  >
                    <option value="dd">WGS84 Decimal Degrees</option>
                    <option value="dms">Degrees Minutes Seconds (DMS)</option>
                    <option value="utm">WGS84 UTM Easting / Northing</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-ms-ink">GNSS Screening Gate</span>
                  <select
                    value={preferences.gnssGateM}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        gnssGateM: Number(e.target.value) as 3 | 5 | 10,
                      })
                    }
                    className="w-full h-8 px-2"
                  >
                    <option value={3}>3 m Tight Screening</option>
                    <option value={5}>5 m Standard Profile</option>
                    <option value={10}>10 m Relaxed Profile</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          <div className="bg-ms-surface overflow-hidden">
            <div className="px-4 py-3 bg-ms-surface-secondary/70">
              <h2 className="text-sm font-semibold text-ms-ink">
                Local Storage &amp; SHA-256 Verified Backup
              </h2>
              <p className="text-xs text-ms-secondary mt-0.5">
                Offline backup archives include a SHA-256 digest checked automatically before restore.
              </p>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <dl className="grid grid-cols-3 gap-2.5 p-3 bg-ms-surface-secondary">
                <div>
                  <dt className="text-ms-muted">Saved Parcels</dt>
                  <dd className="font-mono font-semibold tabular-nums text-ms-ink mt-0.5">
                    {allParcels.length}
                  </dd>
                </div>
                <div>
                  <dt className="text-ms-muted">Total Revisions</dt>
                  <dd className="font-mono font-semibold tabular-nums text-ms-ink mt-0.5">
                    {allParcels.reduce((acc, p) => acc + p.history.length, 0)}
                  </dd>
                </div>
                <div>
                  <dt className="text-ms-muted">Local Footprint</dt>
                  <dd className="font-mono font-semibold tabular-nums text-ms-ink mt-0.5">
                    {(estimateLocalStorageBytes() / 1024).toFixed(1)} KB
                  </dd>
                </div>
              </dl>

              {backupStatus && (
                <NoticeBanner tone={backupStatus.kind === 'ok' ? 'success' : 'error'}>
                  {backupStatus.text}
                </NoticeBanner>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" size="sm" onClick={handleExportBackup}>
                  <Download className="w-3.5 h-3.5" />
                  Export Verified Backup
                </Button>
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".json,.markstone.json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => restoreInputRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Verify &amp; Restore Archive
                </Button>
              </div>
              <p className="text-[11px] text-ms-muted leading-relaxed">
                Restoring merges verified parcels by ID without discarding existing local work.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
