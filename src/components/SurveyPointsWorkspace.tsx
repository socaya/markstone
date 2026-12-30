import React, { useMemo, useState } from 'react';
import {
  Camera,
  Compass,
  Download,
  Eye,
  Import,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { wgs84ToUtm } from '../engine/advancedSurvey';
import { solveCogoInverse, wgs84ToArc1960Utm } from '../engine/geodesyTools';
import { getOfflineBlob, putOfflineBlob } from '../engine/offlineBlobDb';
import { appendAuditEvent, ROLE_LABELS, type PlatformState } from '../engine/platformStore';
import { normalizeGeometryToParts } from '../engine/surveyEngine';
import type {
  LocalParcelRecord,
  MonumentType,
  SurveyPointRecord,
  SurveyPointType,
} from '../types/parcel';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  SectionCard,
  StatusIndicator,
} from './ui/DesignSystem';

interface Props {
  platform: PlatformState;
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  onUpdatePlatform: (next: PlatformState) => void;
}

const POINT_TYPE_LABELS: Record<SurveyPointType, string> = {
  control_benchmark: 'Control Benchmark',
  boundary_beacon: 'Boundary Beacon',
  traverse_station: 'Traverse Station',
  stakeout_target: 'Stakeout Target',
};

const MONUMENT_LABELS: Record<MonumentType, string> = {
  concrete_markstone: 'Concrete Markstone',
  iron_pin: 'Iron Pin / Rebar',
  brass_plaque: 'Brass Plaque',
  cairn: 'Stone Cairn',
  wooden_peg: 'Wooden Peg',
  virtual: 'Virtual / Computed',
};

export const SurveyPointsWorkspace: React.FC<Props> = ({
  platform,
  parcels,
  selectedParcelId,
  onUpdatePlatform,
}) => {
  const wsId = platform.activeWorkspaceId;
  const points = useMemo(
    () => platform.surveyPoints.filter((p) => p.workspaceId === wsId),
    [platform.surveyPoints, wsId]
  );

  const [filterType, setFilterType] = useState<'all' | SurveyPointType>('all');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoPreviewTitle, setPhotoPreviewTitle] = useState('');

  // Stakeout base station state
  const [baseLon, setBaseLon] = useState('32.582500');
  const [baseLat, setBaseLat] = useState('0.313600');
  const [stakeoutTargetId, setStakeoutTargetId] = useState<string>('');

  // Form fields
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [pointType, setPointType] = useState<SurveyPointType>('boundary_beacon');
  const [monumentType, setMonumentType] = useState<MonumentType>('concrete_markstone');
  const [parcelId, setParcelId] = useState(selectedParcelId);
  const [lon, setLon] = useState('32.582000');
  const [lat, setLat] = useState('0.314500');
  const [elevationM, setElevationM] = useState('1200.0');
  const [accuracyM] = useState('0.020');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return points.filter((p) => {
      if (filterType !== 'all' && p.pointType !== filterType) return false;
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q)
      );
    });
  }, [points, filterType, search]);

  const stakeoutSolution = useMemo(() => {
    const target = points.find((p) => p.id === stakeoutTargetId);
    const bLon = Number(baseLon);
    const bLat = Number(baseLat);
    if (!target || !Number.isFinite(bLon) || !Number.isFinite(bLat)) return null;
    return {
      target,
      inverse: solveCogoInverse([bLon, bLat], [target.lon, target.lat]),
    };
  }, [points, stakeoutTargetId, baseLon, baseLat]);

  const handleAddPoint = (e: React.FormEvent) => {
    e.preventDefault();
    const nLon = Number(lon);
    const nLat = Number(lat);
    if (!code.trim() || !Number.isFinite(nLon) || !Number.isFinite(nLat)) return;
    const pt: SurveyPointRecord = {
      id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      workspaceId: wsId,
      parcelId: parcelId || '',
      code: code.trim().toUpperCase(),
      name: name.trim() || code.trim().toUpperCase(),
      pointType,
      monumentType,
      lon: nLon,
      lat: nLat,
      elevationM: elevationM.trim() ? Number(elevationM) : null,
      accuracyM: accuracyM.trim() ? Number(accuracyM) : null,
      status: 'observed',
      notes: notes.trim(),
      observedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    const next = appendAuditEvent(
      { ...platform, surveyPoints: [pt, ...platform.surveyPoints] },
      {
        actorName: ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: 'point.created',
        targetType: 'survey_point',
        targetId: pt.id,
        summary: `Registered ${POINT_TYPE_LABELS[pt.pointType]} ${pt.code} (${MONUMENT_LABELS[pt.monumentType]}).`,
      }
    );
    onUpdatePlatform(next);
    setCode('');
    setName('');
    setNotes('');
    setShowCreate(false);
    setFeedback(`Saved survey point ${pt.code}.`);
  };

  const handleImportParcelCorners = () => {
    const parcel = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0];
    if (!parcel) return;
    const parts = normalizeGeometryToParts(parcel.revision.geometry);
    if (!parts.length) return;
    const ring = parts[0][0].slice(0, -1);
    const existingCodes = new Set(points.map((p) => p.code));
    const prefix = parcel.revision.alias
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 4)
      .toUpperCase() || 'PT';
    const created: SurveyPointRecord[] = [];
    ring.forEach(([pLon, pLat], idx) => {
      const c = `MK-${prefix}-C${idx + 1}`;
      if (existingCodes.has(c)) return;
      created.push({
        id: `pt-${Date.now()}-${idx}`,
        workspaceId: wsId,
        parcelId: parcel.id,
        code: c,
        name: `${parcel.revision.alias} Corner ${idx + 1}`,
        pointType: 'boundary_beacon',
        monumentType: 'concrete_markstone',
        lon: pLon,
        lat: pLat,
        elevationM: null,
        accuracyM: 0.03,
        status: 'observed',
        notes: `Imported from ${parcel.revision.alias} revision ${parcel.revision.revisionId.slice(0, 8)}`,
        observedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      });
    });
    if (created.length === 0) {
      setFeedback(`All corners for "${parcel.revision.alias}" are already registered.`);
      return;
    }
    const next = appendAuditEvent(
      { ...platform, surveyPoints: [...created, ...platform.surveyPoints] },
      {
        actorName: ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: 'points.imported_from_parcel',
        targetType: 'parcel',
        targetId: parcel.id,
        summary: `Imported ${created.length} boundary beacons from "${parcel.revision.alias}".`,
      }
    );
    onUpdatePlatform(next);
    setFeedback(`Imported ${created.length} corner beacons from "${parcel.revision.alias}".`);
  };

  const handleAttachPhoto = async (pt: SurveyPointRecord, file: File) => {
    const reader = new FileReader();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(file);
    });
    const blobKey = `beacon-photo-${pt.id}-${Date.now()}`;
    await putOfflineBlob({
      key: blobKey,
      workspaceId: wsId,
      fileName: file.name,
      mimeType: file.type || 'image/jpeg',
      sizeBytes: file.size,
      sha256: '',
      dataUrl,
      savedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    });
    const nextPts = platform.surveyPoints.map((x) =>
      x.id === pt.id ? { ...x, photoBlobKey: blobKey } : x
    );
    onUpdatePlatform({ ...platform, surveyPoints: nextPts });
    setFeedback(`Attached corner monument photo "${file.name}" to ${pt.code} (saved in IndexedDB).`);
  };

  const openPhoto = async (pt: SurveyPointRecord) => {
    if (pt.photoDataUrl) {
      setPhotoPreviewUrl(pt.photoDataUrl);
      setPhotoPreviewTitle(`${pt.code} — ${pt.name}`);
      return;
    }
    if (pt.photoBlobKey) {
      const blob = await getOfflineBlob(pt.photoBlobKey);
      const resolvedUrl =
        blob?.dataUrl ?? (blob?.blob ? URL.createObjectURL(blob.blob) : undefined);
      if (blob && resolvedUrl) {
        setPhotoPreviewUrl(resolvedUrl);
        setPhotoPreviewTitle(`${pt.code} — ${blob.fileName}`);
      }
    }
  };

  const exportCsv = () => {
    const header = 'Code,Name,Type,Monument,Longitude,Latitude,UTM_Easting,UTM_Northing,UTM_Zone,Arc1960_E,Arc1960_N,Elev_M,Acc_M,Status\n';
    const rows = filtered
      .map((p) => {
        const u = wgs84ToUtm(p.lon, p.lat);
        const arc = wgs84ToArc1960Utm(p.lon, p.lat);
        return [
          p.code,
          `"${p.name.replace(/"/g, '""')}"`,
          p.pointType,
          p.monumentType,
          p.lon.toFixed(7),
          p.lat.toFixed(7),
          u.easting.toFixed(3),
          u.northing.toFixed(3),
          `${u.zone}${u.hemisphere}`,
          arc.easting.toFixed(3),
          arc.northing.toFixed(3),
          p.elevationM ?? '',
          p.accuracyM ?? '',
          p.status,
        ].join(',');
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `markstone-beacons-${wsId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportGeoJson = () => {
    const fc = {
      type: 'FeatureCollection',
      features: filtered.map((p) => ({
        type: 'Feature',
        id: p.id,
        properties: {
          code: p.code,
          name: p.name,
          pointType: p.pointType,
          monumentType: p.monumentType,
          elevationM: p.elevationM,
          accuracyM: p.accuracyM,
          status: p.status,
        },
        geometry: {
          type: 'Point',
          coordinates: p.elevationM != null ? [p.lon, p.lat, p.elevationM] : [p.lon, p.lat],
        },
      })),
    };
    const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `markstone-beacons-${wsId}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="Survey Points, Beacons & Control Benchmarks"
        description="Manage geodetic control stations, concrete markstones, iron pins, corner photo evidence, and field stakeout vectors."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={handleImportParcelCorners}>
              <Import className="w-3.5 h-3.5" />
              Import Selected Parcel Corners
            </Button>
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              <Download className="w-3.5 h-3.5" />
              CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={exportGeoJson}>
              <Download className="w-3.5 h-3.5" />
              GeoJSON
            </Button>
            <Button variant="primary" size="sm" onClick={() => setShowCreate((v) => !v)}>
              <Plus className="w-3.5 h-3.5" />
              {showCreate ? 'Close' : 'New Point / Beacon'}
            </Button>
          </div>
        }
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

      {showCreate && (
        <SectionCard title="Register Survey Point or Monument">
          <form onSubmit={handleAddPoint} className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Beacon / Control Code *</span>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. BM-WKS-09"
                className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Station Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="North-East Concrete Pillar"
                className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Point Category</span>
              <select
                value={pointType}
                onChange={(e) => setPointType(e.target.value as SurveyPointType)}
                className="w-full h-8 px-2 text-[12px] text-ms-ink"
              >
                {Object.entries(POINT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Physical Monument</span>
              <select
                value={monumentType}
                onChange={(e) => setMonumentType(e.target.value as MonumentType)}
                className="w-full h-8 px-2 text-[12px] text-ms-ink"
              >
                {Object.entries(MONUMENT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Longitude (WGS84)</span>
              <input
                type="number"
                step="any"
                value={lon}
                onChange={(e) => setLon(e.target.value)}
                className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Latitude (WGS84)</span>
              <input
                type="number"
                step="any"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Elevation (m MSL)</span>
              <input
                type="number"
                step="any"
                value={elevationM}
                onChange={(e) => setElevationM(e.target.value)}
                className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Linked Parcel</span>
              <select
                value={parcelId}
                onChange={(e) => setParcelId(e.target.value)}
                className="w-full h-8 px-2 text-[12px] text-ms-ink"
              >
                <option value="">Independent Control Station</option>
                {parcels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.revision.alias}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 md:col-span-3">
              <span className="text-[11px] text-ms-secondary">Monument Notes</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Witness marks, depth, surrounding landmarks…"
                className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
              />
            </label>
            <div className="flex items-end">
              <Button type="submit" variant="primary" size="sm" className="w-full">
                Save Point
              </Button>
            </div>
          </form>
        </SectionCard>
      )}

      {/* Stakeout Vector Calculator */}
      <SectionCard
        title="Field Stakeout Vector Calculator"
        description="Compute true WGS84 azimuth, back-bearing, and horizontal ground distance from your rover/base setup to any target beacon."
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
          <label className="block space-y-1">
            <span className="text-[11px] text-ms-secondary">Setup / Rover Lon</span>
            <input
              value={baseLon}
              onChange={(e) => setBaseLon(e.target.value)}
              className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-ms-secondary">Setup / Rover Lat</span>
            <input
              value={baseLat}
              onChange={(e) => setBaseLat(e.target.value)}
              className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-ms-secondary">Target Beacon / Point</span>
            <select
              value={stakeoutTargetId}
              onChange={(e) => setStakeoutTargetId(e.target.value)}
              className="w-full h-8 px-2 text-[12px] text-ms-ink"
            >
              <option value="">Select target point…</option>
              {points.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="bg-ms-surface-secondary px-3 py-1.5 min-h-[32px] flex items-center justify-between text-[12px]">
            {stakeoutSolution ? (
              <div className="flex flex-wrap items-center gap-3 font-mono">
                <span className="font-bold text-ms-brand flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5" />
                  {stakeoutSolution.inverse.forwardBearingDeg.toFixed(2)}°
                </span>
                <span className="font-bold text-ms-ink">
                  {stakeoutSolution.inverse.distanceM.toFixed(2)} m
                </span>
                <span className="text-[11px] text-ms-muted">
                  ΔE {stakeoutSolution.inverse.deltaEastingM.toFixed(2)} / ΔN{' '}
                  {stakeoutSolution.inverse.deltaNorthingM.toFixed(2)}
                </span>
              </div>
            ) : (
              <span className="text-[11px] text-ms-muted">Pick a target beacon for live stakeout</span>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Filter & Registry Table */}
      <SectionCard
        title={`Workspace Point Registry (${filtered.length})`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter code or name…"
              className="h-7 px-2.5 text-[12px] text-ms-ink w-40"
            />
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | SurveyPointType)}
              className="h-7 px-2 text-[11px] text-ms-ink"
            >
              <option value="all">All Types</option>
              {Object.entries(POINT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        }
        noPadding
      >
        {filtered.length === 0 ? (
          <EmptyState
            icon={<MapPin className="w-6 h-6" />}
            title="No survey points registered"
            description="Import corners from an active parcel or register a geodetic control benchmark."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="bg-ms-surface-secondary text-[11px] text-ms-secondary">
                  <th className="py-2 px-3">Code & Name</th>
                  <th className="py-2 px-3">Type / Monument</th>
                  <th className="py-2 px-3">WGS84 (Lon, Lat)</th>
                  <th className="py-2 px-3">UTM (E, N)</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Evidence & Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((pt) => {
                  const u = wgs84ToUtm(pt.lon, pt.lat);
                  return (
                    <tr key={pt.id} className="hover:bg-ms-surface-hover">
                      <td className="py-2 px-3">
                        <div className="font-mono font-bold text-ms-brand">{pt.code}</div>
                        <div className="text-[11px] text-ms-ink">{pt.name}</div>
                      </td>
                      <td className="py-2 px-3">
                        <Badge tone="neutral">{POINT_TYPE_LABELS[pt.pointType]}</Badge>
                        <div className="text-[11px] text-ms-muted mt-0.5">
                          {MONUMENT_LABELS[pt.monumentType]}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-ms-ink">
                        {pt.lon.toFixed(6)}, {pt.lat.toFixed(6)}
                        {pt.elevationM != null && (
                          <div className="text-ms-muted">Z: {pt.elevationM.toFixed(2)} m</div>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-ms-secondary">
                        E {u.easting.toFixed(2)} · N {u.northing.toFixed(2)}
                        <div className="text-[10px] text-ms-muted">Zone {u.zone}{u.hemisphere}</div>
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={pt.status}
                          onChange={(e) => {
                            const nextPts = platform.surveyPoints.map((x) =>
                              x.id === pt.id
                                ? { ...x, status: e.target.value as SurveyPointRecord['status'] }
                                : x
                            );
                            onUpdatePlatform({ ...platform, surveyPoints: nextPts });
                          }}
                          className="h-7 px-2 text-[11px] text-ms-ink"
                        >
                          <option value="observed">Observed</option>
                          <option value="verified">Verified</option>
                          <option value="staked">Staked</option>
                          <option value="damaged">Damaged</option>
                        </select>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {(pt.photoBlobKey || pt.photoDataUrl) && (
                            <Button size="sm" variant="ghost" onClick={() => void openPhoto(pt)}>
                              <Eye className="w-3.5 h-3.5 text-ms-brand" />
                            </Button>
                          )}
                          <label className="inline-flex items-center justify-center h-7 px-2 bg-ms-surface-secondary hover:bg-ms-surface-hover cursor-pointer text-[11px] text-ms-secondary">
                            <Camera className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleAttachPhoto(pt, file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setStakeoutTargetId(pt.id)}
                            title="Target for stakeout"
                          >
                            <Compass className="w-3.5 h-3.5 text-ms-brand" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              onUpdatePlatform({
                                ...platform,
                                surveyPoints: platform.surveyPoints.filter((x) => x.id !== pt.id),
                              })
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5 text-ms-error" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {photoPreviewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setPhotoPreviewUrl(null)}
        >
          <div
            className="bg-ms-surface max-w-xl w-full p-3 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[13px] text-ms-ink">{photoPreviewTitle}</span>
              <button
                type="button"
                className="p-1 hover:bg-ms-surface-hover"
                onClick={() => setPhotoPreviewUrl(null)}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={photoPreviewUrl} alt={photoPreviewTitle} className="w-full max-h-[65vh] object-contain bg-ms-canvas" />
            <div className="flex justify-end">
              <StatusIndicator status="active" label="Stored offline in IndexedDB" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
