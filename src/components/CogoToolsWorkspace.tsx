import React, { useMemo, useState } from 'react';
import { Calculator, Compass, Crosshair, Download, Layers, Scissors } from 'lucide-react';
import { formatDms, utmToWgs84, wgs84ToUtm } from '../engine/advancedSurvey';
import {
  arc1960UtmToWgs84,
  solveBearingBearingIntersection,
  solveCogoDirect,
  solveCogoInverse,
  solveDistanceDistanceIntersection,
  solveThreePointResection,
  splitParcelByTargetArea,
  wgs84ToArc1960Utm,
} from '../engine/geodesyTools';
import type { LocalParcelRecord, ParcelRevision } from '../types/parcel';
import {
  Badge,
  Button,
  NoticeBanner,
  PageHeader,
  SectionCard,
  TabsBar,
} from './ui/DesignSystem';
import { Table } from './ui/Table';

interface Props {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  onCommitParcelRevision: (revision: ParcelRevision, sourceLabel: string) => void;
}

type CogoTab = 'inverse-direct' | 'intersections' | 'crs-batch' | 'area-split';

export const CogoToolsWorkspace: React.FC<Props> = ({
  parcels,
  selectedParcelId,
  onCommitParcelRevision,
}) => {
  const [tab, setTab] = useState<CogoTab>('inverse-direct');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Tab 1: Inverse & Direct
  const [fromLon, setFromLon] = useState('32.581200');
  const [fromLat, setFromLat] = useState('0.314100');
  const [toLon, setToLon] = useState('32.583350');
  const [toLat, setToLat] = useState('0.315820');
  const [directBearing, setDirectBearing] = useState('45.00');
  const [directDistM, setDirectDistM] = useState('120.00');

  const inverseOut = useMemo(() => {
    const aLon = Number(fromLon);
    const aLat = Number(fromLat);
    const bLon = Number(toLon);
    const bLat = Number(toLat);
    if (![aLon, aLat, bLon, bLat].every(Number.isFinite)) return null;
    return solveCogoInverse([aLon, aLat], [bLon, bLat]);
  }, [fromLon, fromLat, toLon, toLat]);

  const directOut = useMemo(() => {
    const aLon = Number(fromLon);
    const aLat = Number(fromLat);
    const brg = Number(directBearing);
    const dist = Number(directDistM);
    if (![aLon, aLat, brg, dist].every(Number.isFinite) || dist <= 0) return null;
    const pt = solveCogoDirect([aLon, aLat], brg, dist);
    return { pt, utm: wgs84ToUtm(pt[0], pt[1]) };
  }, [fromLon, fromLat, directBearing, directDistM]);

  // Tab 2: Intersections & 3-Point Resection
  const [intMode, setIntMode] = useState<'brg-brg' | 'dist-dist' | 'resection'>('brg-brg');
  const [p1Lon, setP1Lon] = useState('32.581000');
  const [p1Lat, setP1Lat] = useState('0.314000');
  const [p2Lon, setP2Lon] = useState('32.583000');
  const [p2Lat, setP2Lat] = useState('0.314000');
  const [p3Lon, setP3Lon] = useState('32.582000');
  const [p3Lat, setP3Lat] = useState('0.315600');
  const [val1, setVal1] = useState('42.5');
  const [val2, setVal2] = useState('318.0');

  const intersectionOut = useMemo(() => {
    const a: [number, number] = [Number(p1Lon), Number(p1Lat)];
    const b: [number, number] = [Number(p2Lon), Number(p2Lat)];
    const c: [number, number] = [Number(p3Lon), Number(p3Lat)];
    const v1 = Number(val1);
    const v2 = Number(val2);
    if (![...a, ...b, v1, v2].every(Number.isFinite)) return null;
    if (intMode === 'brg-brg') return solveBearingBearingIntersection(a, v1, b, v2);
    if (intMode === 'dist-dist') return solveDistanceDistanceIntersection(a, v1, b, v2);
    if (!c.every(Number.isFinite)) return null;
    return solveThreePointResection(a, b, c, v1, v2);
  }, [intMode, p1Lon, p1Lat, p2Lon, p2Lat, p3Lon, p3Lat, val1, val2]);

  // Tab 3: Batch CRS Converter
  const [crsDirection, setCrsDirection] = useState<'wgs84-to-all' | 'utm-to-wgs84' | 'arc1960-to-wgs84'>('wgs84-to-all');
  const [crsZone, setCrsZone] = useState(36);
  const [crsHemi, setCrsHemi] = useState<'N' | 'S'>('N');
  const [batchText, setBatchText] = useState(
    'MK-1, 32.581200, 0.314100\nMK-2, 32.583350, 0.314100\nMK-3, 32.583350, 0.315820\nMK-4, 32.581200, 0.315820'
  );

  const batchRows = useMemo(() => {
    return batchText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const parts = line.split(/[,\t;\s]+/).filter(Boolean);
        let label = `P${idx + 1}`;
        let n1 = Number(parts[0]);
        let n2 = Number(parts[1]);
        if (!Number.isFinite(n1) && parts.length >= 3) {
          label = parts[0];
          n1 = Number(parts[1]);
          n2 = Number(parts[2]);
        }
        if (!Number.isFinite(n1) || !Number.isFinite(n2)) return null;
        if (crsDirection === 'wgs84-to-all') {
          const utm = wgs84ToUtm(n1, n2);
          const arc = wgs84ToArc1960Utm(n1, n2);
          return {
            label,
            lon: n1,
            lat: n2,
            utmE: utm.easting,
            utmN: utm.northing,
            utmZone: `${utm.zone}${utm.hemisphere}`,
            arcE: arc.easting,
            arcN: arc.northing,
          };
        }
        if (crsDirection === 'utm-to-wgs84') {
          const [lon, lat] = utmToWgs84(n1, n2, crsZone, crsHemi);
          const arc = wgs84ToArc1960Utm(lon, lat);
          return {
            label,
            lon,
            lat,
            utmE: n1,
            utmN: n2,
            utmZone: `${crsZone}${crsHemi}`,
            arcE: arc.easting,
            arcN: arc.northing,
          };
        }
        const [lon, lat] = arc1960UtmToWgs84(n1, n2, crsZone, crsHemi);
        const utm = wgs84ToUtm(lon, lat);
        return {
          label,
          lon,
          lat,
          utmE: utm.easting,
          utmN: utm.northing,
          utmZone: `${utm.zone}${utm.hemisphere}`,
          arcE: n1,
          arcN: n2,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }, [batchText, crsDirection, crsZone, crsHemi]);

  const downloadBatchCsv = () => {
    const header = 'Label,WGS84_Lon,WGS84_Lat,DMS_Lon,DMS_Lat,UTM_Easting,UTM_Northing,UTM_Zone,Arc1960_Easting,Arc1960_Northing\n';
    const body = batchRows
      .map((r) =>
        [
          r.label,
          r.lon.toFixed(7),
          r.lat.toFixed(7),
          `"${formatDms(r.lon, false)}"`,
          `"${formatDms(r.lat, true)}"`,
          r.utmE.toFixed(3),
          r.utmN.toFixed(3),
          r.utmZone,
          r.arcE.toFixed(3),
          r.arcN.toFixed(3),
        ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'markstone-crs-transformed.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Tab 4: Target-Area Parcel Splitter
  const [splitParcelId, setSplitParcelId] = useState(selectedParcelId || parcels[0]?.id || '');
  const [targetAreaVal, setTargetAreaVal] = useState('4046.86');
  const [targetAreaUnit, setTargetAreaUnit] = useState<'m2' | 'acres' | 'ha' | 'decimals'>('m2');
  const [splitAxis, setSplitAxis] = useState<'east-west' | 'north-south'>('north-south');
  const [carveName, setCarveName] = useState('Carved Portion A');
  const [remName, setRemName] = useState('Remainder Portion B');

  const splitTargetM2 = useMemo(() => {
    const raw = Number(targetAreaVal) || 0;
    if (targetAreaUnit === 'acres') return raw * 4046.8564224;
    if (targetAreaUnit === 'ha') return raw * 10000;
    if (targetAreaUnit === 'decimals') return raw * 40.468564224;
    return raw;
  }, [targetAreaVal, targetAreaUnit]);

  const activeSplitParcel = parcels.find((p) => p.id === splitParcelId) ?? parcels[0];
  const splitPreview = useMemo(() => {
    if (!activeSplitParcel) return null;
    return splitParcelByTargetArea(
      activeSplitParcel.revision,
      splitTargetM2,
      splitAxis,
      carveName,
      remName
    );
  }, [activeSplitParcel, splitTargetM2, splitAxis, carveName, remName]);

  const commitSplitParcels = () => {
    if (!splitPreview?.ok || !splitPreview.carvedRevision || !splitPreview.remainderRevision) return;
    onCommitParcelRevision(splitPreview.carvedRevision, 'COGO Target-Area Split (Carved)');
    onCommitParcelRevision(splitPreview.remainderRevision, 'COGO Target-Area Split (Remainder)');
    setFeedback(
      `Committed "${splitPreview.carvedRevision.alias}" (${splitPreview.carvedAreaM2?.toFixed(1)} m²) and "${splitPreview.remainderRevision.alias}" (${splitPreview.remainderAreaM2?.toFixed(1)} m²) to workspace.`
    );
  };

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="COGO & Geodesy Tools Hub"
        description="Ellipsoidal inverse/direct bearings, intersections, 3-point Tienstra resection, batch WGS84 ↔ UTM ↔ Arc 1960 CRS transforms, and exact target-area splitting."
      />

      {feedback && (
        <NoticeBanner tone="success">
          <div className="flex items-center justify-between gap-2">
            <span>{feedback}</span>
            <button type="button" className="text-[11px] font-semibold underline" onClick={() => setFeedback(null)}>
              Dismiss
            </button>
          </div>
        </NoticeBanner>
      )}

      <TabsBar
        activeKey={tab}
        onChange={(k) => setTab(k as CogoTab)}
        tabs={[
          { key: 'inverse-direct', label: 'Inverse & Direct', icon: <Compass className="w-3.5 h-3.5" /> },
          { key: 'intersections', label: 'Intersections & Resection', icon: <Crosshair className="w-3.5 h-3.5" /> },
          { key: 'crs-batch', label: 'Batch CRS (WGS84 / UTM / Arc 1960)', icon: <Layers className="w-3.5 h-3.5" /> },
          { key: 'area-split', label: 'Target-Area Splitter', icon: <Scissors className="w-3.5 h-3.5" /> },
        ]}
      />

      {tab === 'inverse-direct' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          <SectionCard title="Geodesic Inverse (Point A → Point B)" description="Computes Karney WGS84 ellipsoidal distance, forward azimuth, back-bearing, and UTM deltas.">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-ms-secondary">From Lon (°)</span>
                <input value={fromLon} onChange={(e) => setFromLon(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-ms-secondary">From Lat (°)</span>
                <input value={fromLat} onChange={(e) => setFromLat(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-ms-secondary">To Lon (°)</span>
                <input value={toLon} onChange={(e) => setToLon(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-ms-secondary">To Lat (°)</span>
                <input value={toLat} onChange={(e) => setToLat(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
              </label>
            </div>
            {inverseOut && (
              <div className="grid grid-cols-2 gap-2 mt-3 bg-ms-surface-secondary p-2.5 font-mono text-[12px]">
                <div>
                  <div className="text-[10px] text-ms-muted uppercase">Geodesic Distance</div>
                  <div className="text-base font-bold text-ms-ink">{inverseOut.distanceM.toFixed(3)} m</div>
                </div>
                <div>
                  <div className="text-[10px] text-ms-muted uppercase">Forward Azimuth</div>
                  <div className="text-base font-bold text-ms-brand">{inverseOut.forwardBearingDeg.toFixed(4)}°</div>
                </div>
                <div>
                  <div className="text-[10px] text-ms-muted uppercase">Back-Bearing</div>
                  <div className="font-semibold text-ms-ink">{inverseOut.backBearingDeg.toFixed(4)}°</div>
                </div>
                <div>
                  <div className="text-[10px] text-ms-muted uppercase">UTM ΔE / ΔN</div>
                  <div className="font-semibold text-ms-secondary">
                    {inverseOut.deltaEastingM.toFixed(2)} / {inverseOut.deltaNorthingM.toFixed(2)} m
                  </div>
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard title="Geodesic Direct (Origin + Bearing + Distance)" description="Projects a new survey monument position from Point A along true azimuth.">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-ms-secondary">True Bearing (°)</span>
                <input value={directBearing} onChange={(e) => setDirectBearing(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-ms-secondary">Ground Distance (m)</span>
                <input value={directDistM} onChange={(e) => setDirectDistM(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
              </label>
            </div>
            {directOut && (
              <div className="mt-3 bg-ms-surface-secondary p-2.5 space-y-1.5 font-mono text-[12px]">
                <div className="flex justify-between">
                  <span className="text-ms-muted">WGS84 Computed Point</span>
                  <span className="font-bold text-ms-brand">
                    {directOut.pt[0].toFixed(7)}, {directOut.pt[1].toFixed(7)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ms-muted">UTM ({directOut.utm.zone}{directOut.utm.hemisphere})</span>
                  <span className="text-ms-ink">
                    E {directOut.utm.easting.toFixed(3)} · N {directOut.utm.northing.toFixed(3)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ms-muted">DMS</span>
                  <span className="text-ms-secondary">
                    {formatDms(directOut.pt[0], false)} · {formatDms(directOut.pt[1], true)}
                  </span>
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {tab === 'intersections' && (
        <SectionCard title="Intersection & 3-Point Tienstra Resection Solver">
          <div className="flex flex-wrap gap-1.5 mb-3">
            {([
              ['brg-brg', 'Bearing–Bearing Intersection'],
              ['dist-dist', 'Distance–Distance Trilateration'],
              ['resection', '3-Point Tienstra Resection'],
            ] as const).map(([k, lbl]) => (
              <Button
                key={k}
                size="sm"
                variant={intMode === k ? 'primary' : 'secondary'}
                onClick={() => {
                  setIntMode(k);
                  if (k === 'dist-dist') {
                    setVal1('150');
                    setVal2('150');
                  } else if (k === 'resection') {
                    setVal1('60');
                    setVal2('65');
                  } else {
                    setVal1('42.5');
                    setVal2('318.0');
                  }
                }}
              >
                {lbl}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Station A Lon</span>
              <input value={p1Lon} onChange={(e) => setP1Lon(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Station A Lat</span>
              <input value={p1Lat} onChange={(e) => setP1Lat(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Station B Lon</span>
              <input value={p2Lon} onChange={(e) => setP2Lon(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Station B Lat</span>
              <input value={p2Lat} onChange={(e) => setP2Lat(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
            </label>
            {intMode === 'resection' && (
              <>
                <label className="space-y-1">
                  <span className="text-[11px] text-ms-secondary">Station C Lon</span>
                  <input value={p3Lon} onChange={(e) => setP3Lon(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-ms-secondary">Station C Lat</span>
                  <input value={p3Lat} onChange={(e) => setP3Lat(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
                </label>
              </>
            )}
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">
                {intMode === 'brg-brg'
                  ? 'Bearing from A (°)'
                  : intMode === 'dist-dist'
                    ? 'Distance from A (m)'
                    : 'Angle α (A-P-B °)'}
              </span>
              <input value={val1} onChange={(e) => setVal1(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">
                {intMode === 'brg-brg'
                  ? 'Bearing from B (°)'
                  : intMode === 'dist-dist'
                    ? 'Distance from B (m)'
                    : 'Angle β (B-P-C °)'}
              </span>
              <input value={val2} onChange={(e) => setVal2(e.target.value)} className="w-full h-8 px-2.5 font-mono text-[12px]" />
            </label>
          </div>

          {intersectionOut && (
            <div className="mt-3">
              {!intersectionOut.ok ? (
                <NoticeBanner tone="warning">{intersectionOut.error}</NoticeBanner>
              ) : (
                <div className="bg-ms-surface-secondary p-3 font-mono text-[12px] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-ms-muted">Solved Point P (WGS84)</span>
                    <span className="font-bold text-ms-brand">
                      {intersectionOut.point?.[0].toFixed(7)}, {intersectionOut.point?.[1].toFixed(7)}
                    </span>
                  </div>
                  {intersectionOut.utm && (
                    <div className="flex items-center justify-between">
                      <span className="text-ms-muted">
                        UTM Zone {intersectionOut.utm.zone}{intersectionOut.utm.hemisphere}
                      </span>
                      <span className="text-ms-ink">
                        E {intersectionOut.utm.easting.toFixed(3)} · N {intersectionOut.utm.northing.toFixed(3)}
                      </span>
                    </div>
                  )}
                  {intersectionOut.pointAlt && (
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-ms-muted">Alternate Root P2</span>
                      <span className="text-ms-secondary">
                        {intersectionOut.pointAlt[0].toFixed(7)}, {intersectionOut.pointAlt[1].toFixed(7)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </SectionCard>
      )}

      {tab === 'crs-batch' && (
        <SectionCard
          title="Batch Coordinate Transformer (WGS84 ↔ UTM ↔ Arc 1960)"
          description="Paste coordinates (Label, X/Lon, Y/Lat per line). Includes East Africa Arc 1960 Clarke 1880 datum shift (dX -160, dY -6, dZ -302)."
          actions={
            <Button size="sm" variant="secondary" onClick={downloadBatchCsv} disabled={batchRows.length === 0}>
              <Download className="w-3.5 h-3.5" />
              Export CSV ({batchRows.length})
            </Button>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mb-2.5">
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Input Coordinate System</span>
              <select
                value={crsDirection}
                onChange={(e) => setCrsDirection(e.target.value as typeof crsDirection)}
                className="w-full h-8 px-2 text-[12px]"
              >
                <option value="wgs84-to-all">WGS84 Lon/Lat → UTM & Arc 1960</option>
                <option value="utm-to-wgs84">WGS84 UTM E/N → WGS84 & Arc 1960</option>
                <option value="arc1960-to-wgs84">Arc 1960 UTM E/N → WGS84 & UTM</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">UTM Zone (for Projected Input)</span>
              <input
                type="number"
                min={1}
                max={60}
                value={crsZone}
                onChange={(e) => setCrsZone(Number(e.target.value) || 36)}
                className="w-full h-8 px-2.5 font-mono text-[12px]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Hemisphere</span>
              <select
                value={crsHemi}
                onChange={(e) => setCrsHemi(e.target.value as 'N' | 'S')}
                className="w-full h-8 px-2 text-[12px]"
              >
                <option value="N">North (N)</option>
                <option value="S">South (S)</option>
              </select>
            </label>
          </div>

          <textarea
            rows={4}
            value={batchText}
            onChange={(e) => setBatchText(e.target.value)}
            className="w-full p-2.5 font-mono text-[12px] text-ms-ink mb-2.5"
          />

          <Table<(typeof batchRows)[number]>
            dense
            rows={batchRows}
            rowKey={(_r, i) => `batch-${i}`}
            empty={<>Enter rows above to batch-convert coordinates.</>}
            columns={[
              {
                id: 'label',
                header: 'Label',
                cell: (r) => <span className="font-bold text-ms-brand">{r.label}</span>,
              },
              {
                id: 'wgs84',
                header: 'WGS84 (Lon, Lat)',
                cell: (r) => (
                  <span className="font-mono">
                    {r.lon.toFixed(7)}, {r.lat.toFixed(7)}
                  </span>
                ),
              },
              {
                id: 'utmWgs',
                header: 'UTM WGS84 (E, N)',
                cell: (r) => (
                  <span className="font-mono">
                    {r.utmE.toFixed(3)}, {r.utmN.toFixed(3)} ({r.utmZone})
                  </span>
                ),
              },
              {
                id: 'arcUtm',
                header: 'Arc 1960 UTM (E, N)',
                cell: (r) => (
                  <span className="font-mono text-ms-secondary">
                    {r.arcE.toFixed(3)}, {r.arcN.toFixed(3)}
                  </span>
                ),
              },
            ]}
          />
        </SectionCard>
      )}

      {tab === 'area-split' && (
        <SectionCard
          title="Exact Target-Area Parcel Splitter"
          description="Carve an exact requested area from a parent parcel via 48-step bisection in local UTM and save both halves directly to your portfolio."
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Parent Parcel</span>
              <select
                value={splitParcelId}
                onChange={(e) => setSplitParcelId(e.target.value)}
                className="w-full h-8 px-2 text-[12px]"
              >
                {parcels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.revision.alias} ({p.revision.metrics.netM2.toFixed(0)} m²)
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Target Carved Area</span>
              <div className="flex gap-1">
                <input
                  type="number"
                  step="any"
                  value={targetAreaVal}
                  onChange={(e) => setTargetAreaVal(e.target.value)}
                  className="flex-1 h-8 px-2.5 font-mono text-[12px]"
                />
                <select
                  value={targetAreaUnit}
                  onChange={(e) => setTargetAreaUnit(e.target.value as typeof targetAreaUnit)}
                  className="h-8 px-2 text-[12px]"
                >
                  <option value="m2">m²</option>
                  <option value="acres">acres</option>
                  <option value="ha">ha</option>
                  <option value="decimals">decimals</option>
                </select>
              </div>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Cut Line Orientation</span>
              <select
                value={splitAxis}
                onChange={(e) => setSplitAxis(e.target.value as 'east-west' | 'north-south')}
                className="w-full h-8 px-2 text-[12px]"
              >
                <option value="north-south">North–South Line (Carve West)</option>
                <option value="east-west">East–West Line (Carve South)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Carved Lot Name</span>
              <input
                value={carveName}
                onChange={(e) => setCarveName(e.target.value)}
                className="w-full h-8 px-2.5 text-[12px]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Remainder Lot Name</span>
              <input
                value={remName}
                onChange={(e) => setRemName(e.target.value)}
                className="w-full h-8 px-2.5 text-[12px]"
              />
            </label>
            <div className="flex items-end">
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                disabled={!splitPreview?.ok}
                onClick={commitSplitParcels}
              >
                <Calculator className="w-3.5 h-3.5" />
                Commit Both Parcels
              </Button>
            </div>
          </div>

          {splitPreview && (
            <div className="mt-3">
              {!splitPreview.ok ? (
                <NoticeBanner tone="warning">{splitPreview.error}</NoticeBanner>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 bg-ms-surface-secondary p-2.5 text-[12px]">
                  <div>
                    <div className="text-[11px] text-ms-muted">{carveName}</div>
                    <div className="font-mono font-bold text-ms-brand text-sm">
                      {splitPreview.carvedAreaM2?.toFixed(2)} m²
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-ms-muted">{remName}</div>
                    <div className="font-mono font-bold text-ms-ink text-sm">
                      {splitPreview.remainderAreaM2?.toFixed(2)} m²
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-ms-muted">Bisection Precision</div>
                    <Badge tone="success">
                      Δ {splitPreview.errorPct?.toFixed(4)}% vs target
                    </Badge>
                  </div>
                </div>
              )}
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
};
