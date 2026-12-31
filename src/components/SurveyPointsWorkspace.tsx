import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  Import,
  Landmark,
  MapPin,
  Plus,
  Trash2,
  Triangle,
  Upload,
  X,
} from 'lucide-react';
import {
  GLOBAL_GEODETIC_CONTROL_POINTS,
  GLOBAL_GEODETIC_PORTAL_INFO,
  globalControlPointToSurveyPoint,
  parseOfficialControlPointsCsv,
  type GlobalContinent,
  type GlobalControlCoordinateTier,
  type GlobalGeodeticControlPoint,
} from '../data/globalGeodeticControl';
import { wgs84ToUtm } from '../engine/advancedSurvey';
import { solveCogoInverse, wgs84ToArc1960Utm } from '../engine/geodesyTools';
import { getOfflineBlob, putOfflineBlob } from '../engine/offlineBlobDb';
import { appendAuditEvent, ROLE_LABELS, type PlatformState } from '../engine/platformStore';
import { normalizeGeometryToParts } from '../engine/surveyEngine';
import {
  classifySurveyPointProvenance,
  isPrimaryMarkstonePoint,
} from '../engine/ugandaSurveyStandards';
import type {
  GeodeticControlOrder,
  LocalParcelRecord,
  MonumentType,
  SurveyPointRecord,
  SurveyPointType,
} from '../types/parcel';
import { ContextMenuButton, useMarkstoneContextMenu, type ContextMenuItem } from './ui/ContextMenu';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  SectionCard,
  StatusIndicator,
} from './ui/DesignSystem';
import { SavedViews } from './ui/SavedViews';
import { Table } from './ui/Table';

interface Props {
  platform: PlatformState;
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  onUpdatePlatform: (next: PlatformState) => void;
}

const POINT_TYPE_LABELS: Record<SurveyPointType, string> = {
  primary_markstone: 'Primary Markstone (Official Control)',
  control_benchmark: 'Control Benchmark',
  boundary_beacon: 'Boundary Beacon',
  traverse_station: 'Traverse Station',
  stakeout_target: 'Stakeout Target',
};

const CONTROL_ORDER_LABELS: Record<GeodeticControlOrder, string> = {
  primary_order_1: 'Primary (1st Order Trig / National)',
  secondary_order_2: 'Secondary (2nd Order Control)',
  tertiary_cadastral: 'Tertiary (3rd Order Cadastral)',
  plot_corner: 'Plot Corner / Local Control',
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

  const primaryCount = useMemo(
    () => points.filter((p) => isPrimaryMarkstonePoint(p)).length,
    [points]
  );

  const [filterType, setFilterType] = useState<'all' | SurveyPointType>('all');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showGlobalCatalog, setShowGlobalCatalog] = useState(false);
  const [catalogContinent, setCatalogContinent] = useState<'all' | 'Uganda' | GlobalContinent>('all');
  const [catalogTier, setCatalogTier] = useState<'all' | GlobalControlCoordinateTier>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvInput, setCsvInput] = useState('');
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [editingPointId, setEditingPointId] = useState<string | null>(null);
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
  const [pointType, setPointType] = useState<SurveyPointType>('primary_markstone');
  const [monumentType, setMonumentType] = useState<MonumentType>('concrete_markstone');
  const [controlOrder, setControlOrder] = useState<GeodeticControlOrder>('primary_order_1');
  const [authority, setAuthority] = useState('MLHUD Surveys & Mapping (Uganda)');
  const [datum, setDatum] = useState<NonNullable<SurveyPointRecord['datum']>>('Arc1960_UTM36N');
  const [parcelId, setParcelId] = useState(selectedParcelId);
  const [lon, setLon] = useState('32.582000');
  const [lat, setLat] = useState('0.314500');
  const [elevationM, setElevationM] = useState('1200.0');
  const [accuracyM, setAccuracyM] = useState('0.015');
  const [notes, setNotes] = useState('');

  const { openAtEvent: openRowContextMenu, menuElement: rowContextMenu } =
    useMarkstoneContextMenu();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return points.filter((p) => {
      if (filterType !== 'all' && p.pointType !== filterType) return false;
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.authority ?? '').toLowerCase().includes(q) ||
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

  const resetForm = () => {
    setEditingPointId(null);
    setCode('');
    setName('');
    setPointType('primary_markstone');
    setMonumentType('concrete_markstone');
    setControlOrder('primary_order_1');
    setAuthority('MLHUD Surveys & Mapping (Uganda)');
    setDatum('Arc1960_UTM36N');
    setParcelId('');
    setLon('32.582000');
    setLat('0.314500');
    setElevationM('1200.0');
    setAccuracyM('0.015');
    setNotes('');
  };

  const startEditPoint = (pt: SurveyPointRecord) => {
    setEditingPointId(pt.id);
    setCode(pt.code);
    setName(pt.name);
    setPointType(pt.pointType);
    setMonumentType(pt.monumentType);
    setControlOrder(pt.controlOrder ?? 'primary_order_1');
    setAuthority(pt.authority ?? 'MLHUD Surveys & Mapping (Uganda)');
    setDatum(pt.datum ?? 'Arc1960_UTM36N');
    setParcelId(pt.parcelId);
    setLon(pt.lon.toFixed(6));
    setLat(pt.lat.toFixed(6));
    setElevationM(pt.elevationM != null ? String(pt.elevationM) : '');
    setAccuracyM(pt.accuracyM != null ? String(pt.accuracyM) : '0.020');
    setNotes(pt.notes);
    setShowCreate(true);
  };

  const handleSavePoint = (e: React.FormEvent) => {
    e.preventDefault();
    const nLon = Number(lon);
    const nLat = Number(lat);
    if (!code.trim() || !Number.isFinite(nLon) || !Number.isFinite(nLat)) return;
    const isPrimary = pointType === 'primary_markstone';

    if (editingPointId) {
      const updated = platform.surveyPoints.map((x) =>
        x.id === editingPointId
          ? {
              ...x,
              parcelId: isPrimary ? '' : parcelId || '',
              code: code.trim().toUpperCase(),
              name: name.trim() || code.trim().toUpperCase(),
              pointType,
              monumentType,
              isOfficialPrimary: isPrimary,
              controlOrder: isPrimary || pointType === 'control_benchmark' ? controlOrder : undefined,
              authority:
                isPrimary || pointType === 'control_benchmark'
                  ? authority.trim() || undefined
                  : undefined,
              datum: isPrimary || pointType === 'control_benchmark' ? datum : undefined,
              lon: nLon,
              lat: nLat,
              elevationM: elevationM.trim() ? Number(elevationM) : null,
              accuracyM: accuracyM.trim() ? Number(accuracyM) : null,
              notes: notes.trim(),
            }
          : x
      );
      const next = appendAuditEvent(
        { ...platform, surveyPoints: updated },
        {
          actorName: ROLE_LABELS[platform.activeRole],
          actorRole: platform.activeRole,
          action: 'point.updated',
          targetType: 'survey_point',
          targetId: editingPointId,
          summary: `Updated ${POINT_TYPE_LABELS[pointType]} ${code.trim().toUpperCase()}.`,
        }
      );
      onUpdatePlatform(next);
      setFeedback(`Updated survey station ${code.trim().toUpperCase()}.`);
      resetForm();
      setShowCreate(false);
      return;
    }

    const pt: SurveyPointRecord = {
      id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      workspaceId: wsId,
      parcelId: isPrimary ? '' : parcelId || '',
      code: code.trim().toUpperCase(),
      name: name.trim() || code.trim().toUpperCase(),
      pointType,
      monumentType,
      isOfficialPrimary: isPrimary,
      controlOrder: isPrimary || pointType === 'control_benchmark' ? controlOrder : undefined,
      authority:
        isPrimary || pointType === 'control_benchmark' ? authority.trim() || undefined : undefined,
      datum: isPrimary || pointType === 'control_benchmark' ? datum : undefined,
      lon: nLon,
      lat: nLat,
      elevationM: elevationM.trim() ? Number(elevationM) : null,
      accuracyM: accuracyM.trim() ? Number(accuracyM) : null,
      status: isPrimary ? 'verified' : 'observed',
      notes: notes.trim(),
      observedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    const next = appendAuditEvent(
      { ...platform, surveyPoints: [pt, ...platform.surveyPoints] },
      {
        actorName: ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: isPrimary ? 'primary_markstone.registered' : 'point.created',
        targetType: 'survey_point',
        targetId: pt.id,
        summary: `Registered ${POINT_TYPE_LABELS[pt.pointType]} ${pt.code} (${MONUMENT_LABELS[pt.monumentType]}).`,
      }
    );
    onUpdatePlatform(next);
    resetForm();
    setShowCreate(false);
    setFeedback(`Saved ${isPrimary ? 'Primary Markstone' : 'survey point'} ${pt.code}.`);
  };

  const existingPointCodes = useMemo(
    () => new Set(points.map((p) => p.code.trim().toUpperCase())),
    [points]
  );

  const filteredGlobalCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return GLOBAL_GEODETIC_CONTROL_POINTS.filter((st) => {
      if (catalogContinent === 'Uganda') {
        if (st.countryCode !== 'UG') return false;
      } else if (catalogContinent !== 'all' && st.continent !== catalogContinent) {
        return false;
      }
      if (catalogTier !== 'all' && st.coordinateTier !== catalogTier) return false;
      if (!q) return true;
      return `${st.code} ${st.name} ${st.cityOrDistrict} ${st.country} ${st.continent} ${st.subRegion} ${st.network} ${st.domesNumber ?? ''} ${st.ntripMountpoint ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [catalogContinent, catalogTier, catalogSearch]);

  const importGlobalStations = (stations: GlobalGeodeticControlPoint[], label: string) => {
    const seen = new Set(points.map((p) => p.code.trim().toUpperCase()));
    const created: SurveyPointRecord[] = [];
    for (const st of stations) {
      const codeKey = st.code.trim().toUpperCase();
      if (seen.has(codeKey)) continue;
      seen.add(codeKey);
      created.push(globalControlPointToSurveyPoint(st, wsId));
    }
    if (created.length === 0) {
      setFeedback(`All selected ${label} are already in this workspace.`);
      return;
    }
    const next = appendAuditEvent(
      { ...platform, surveyPoints: [...created, ...platform.surveyPoints] },
      {
        actorName: ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: 'primary_markstone.catalog_imported',
        targetType: 'workspace',
        targetId: wsId,
        summary: `Imported ${created.length} Global 2026 Geodetic Control station${created.length === 1 ? '' : 's'} (${label}).`,
      }
    );
    onUpdatePlatform(next);
    const publishedCount = created.filter((c) => c.isOfficialPrimary).length;
    const hubCount = created.length - publishedCount;
    const provenanceNote =
      hubCount > 0
        ? ` (${publishedCount} published IGS20/ITRF2020 · ${hubCount} regional hub reference${hubCount === 1 ? '' : 's'} — verify monument cards before legal filing)`
        : ' (published IGS20 / ITRF2020 2026 coordinates)';
    setFeedback(`Imported ${created.length} station${created.length === 1 ? '' : 's'}${provenanceNote}.`);
  };

  const handleImportOfficialCsv = () => {
    const parsed = parseOfficialControlPointsCsv(csvInput, wsId);
    setCsvErrors(parsed.errors);
    if (parsed.points.length === 0) return;

    const seen = new Set(points.map((p) => p.code.trim().toUpperCase()));
    const created = parsed.points.filter((pt) => {
      const key = pt.code.trim().toUpperCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (created.length === 0) {
      setFeedback('All stations in the CSV sheet already exist in this workspace.');
      return;
    }
    const next = appendAuditEvent(
      { ...platform, surveyPoints: [...created, ...platform.surveyPoints] },
      {
        actorName: ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: 'primary_markstone.csv_imported',
        targetType: 'workspace',
        targetId: wsId,
        summary: `Imported ${created.length} official control station${created.length === 1 ? '' : 's'} from CSV/TSV coordinate sheet.`,
      }
    );
    onUpdatePlatform(next);
    setFeedback(
      `Imported ${created.length} official control station${created.length === 1 ? '' : 's'} from coordinate sheet.`
    );
    if (parsed.errors.length === 0) {
      setCsvInput('');
      setShowCsvImport(false);
    }
  };

  const handleCsvFileUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      setCsvInput(String(reader.result ?? ''));
      setCsvErrors([]);
    };
    reader.readAsText(file);
  };

  const handleImportParcelCorners = () => {
    const parcel = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0];
    if (!parcel) return;
    const parts = normalizeGeometryToParts(parcel.revision.geometry);
    if (!parts.length) return;
    const ring = parts[0][0].slice(0, -1);
    const existingCodes = new Set(points.map((p) => p.code));
    const prefix =
      parcel.revision.alias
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

  const copyPointCoords = (pt: SurveyPointRecord) => {
    const u = wgs84ToUtm(pt.lon, pt.lat);
    const arc = wgs84ToArc1960Utm(pt.lon, pt.lat);
    const text = `${pt.code} (${pt.name}) | WGS84: ${pt.lat.toFixed(6)}, ${pt.lon.toFixed(6)} | UTM ${u.zone}${u.hemisphere}: ${u.easting.toFixed(2)}E, ${u.northing.toFixed(2)}N | Arc1960 ${arc.zone}${arc.hemisphere}: ${arc.easting.toFixed(2)}E, ${arc.northing.toFixed(2)}N`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setFeedback(`Copied coordinates for ${pt.code}.`);
  };

  const exportSinglePointGeoJson = (pt: SurveyPointRecord) => {
    const fc = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: pt.id,
          properties: {
            code: pt.code,
            name: pt.name,
            pointType: pt.pointType,
            monumentType: pt.monumentType,
            isOfficialPrimary: Boolean(pt.isOfficialPrimary),
            controlOrder: pt.controlOrder ?? null,
            authority: pt.authority ?? null,
            datum: pt.datum ?? null,
            elevationM: pt.elevationM,
            status: pt.status,
          },
          geometry: {
            type: 'Point',
            coordinates: pt.elevationM != null ? [pt.lon, pt.lat, pt.elevationM] : [pt.lon, pt.lat],
          },
        },
      ],
    };
    const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pt.code.toLowerCase()}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const updatePointStatus = (pt: SurveyPointRecord, status: SurveyPointRecord['status']) => {
    const nextPts = platform.surveyPoints.map((x) => (x.id === pt.id ? { ...x, status } : x));
    onUpdatePlatform({ ...platform, surveyPoints: nextPts });
    setFeedback(`Marked ${pt.code} as ${status}.`);
  };

  const deletePoint = (pt: SurveyPointRecord) => {
    onUpdatePlatform({
      ...platform,
      surveyPoints: platform.surveyPoints.filter((x) => x.id !== pt.id),
    });
    setFeedback(`Deleted survey point ${pt.code}.`);
  };

  const [selectedPointKeys, setSelectedPointKeys] = useState<Set<string>>(new Set());
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState<SurveyPointRecord[] | null>(null);

  const handleBulkUpdateStatus = (
    rows: SurveyPointRecord[],
    status: SurveyPointRecord['status']
  ) => {
    if (rows.length === 0) return;
    const ids = new Set(rows.map((r) => r.id));
    const nextPts = platform.surveyPoints.map((x) =>
      ids.has(x.id) ? { ...x, status } : x
    );
    onUpdatePlatform({ ...platform, surveyPoints: nextPts });
    setFeedback(`Marked ${rows.length} station${rows.length === 1 ? '' : 's'} as ${status}.`);
    setSelectedPointKeys(new Set());
  };

  const handleBulkExportGeoJson = (rows: SurveyPointRecord[]) => {
    if (rows.length === 0) return;
    const fc = {
      type: 'FeatureCollection',
      features: rows.map((pt) => ({
        type: 'Feature',
        id: pt.id,
        properties: {
          code: pt.code,
          name: pt.name,
          pointType: pt.pointType,
          monumentType: pt.monumentType,
          isOfficialPrimary: Boolean(pt.isOfficialPrimary),
          controlOrder: pt.controlOrder ?? null,
          authority: pt.authority ?? null,
          datum: pt.datum ?? null,
          elevationM: pt.elevationM,
          status: pt.status,
        },
        geometry: {
          type: 'Point',
          coordinates:
            pt.elevationM != null ? [pt.lon, pt.lat, pt.elevationM] : [pt.lon, pt.lat],
        },
      })),
    };
    const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `survey_points_${rows.length}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback(
      `Exported ${rows.length} station${rows.length === 1 ? '' : 's'} to GeoJSON.`
    );
    setSelectedPointKeys(new Set());
  };

  const handleBulkDelete = (rows: SurveyPointRecord[]) => {
    if (rows.length === 0) return;
    setBulkDeleteConfirm(rows);
  };

  const confirmBulkDelete = () => {
    if (!bulkDeleteConfirm) return;
    const ids = new Set(bulkDeleteConfirm.map((r) => r.id));
    onUpdatePlatform({
      ...platform,
      surveyPoints: platform.surveyPoints.filter((x) => !ids.has(x.id)),
    });
    setFeedback(
      `Deleted ${bulkDeleteConfirm.length} survey station${bulkDeleteConfirm.length === 1 ? '' : 's'}.`
    );
    setBulkDeleteConfirm(null);
    setSelectedPointKeys(new Set());
  };

  const buildPointContextItems = (pt: SurveyPointRecord): ContextMenuItem[] => [
    {
      id: 'edit',
      label: 'Edit Station / Coordinates',
      icon: <Edit3 className="w-3.5 h-3.5" />,
      onSelect: () => startEditPoint(pt),
    },
    {
      id: 'stakeout',
      label: 'Set as Stakeout Target',
      icon: <Compass className="w-3.5 h-3.5" />,
      onSelect: () => {
        setStakeoutTargetId(pt.id);
        setFeedback(`Stakeout calculator targeted ${pt.code}.`);
      },
    },
    {
      id: 'use-as-base',
      label: 'Use as Setup / Base Station',
      icon: <Triangle className="w-3.5 h-3.5" />,
      onSelect: () => {
        setBaseLon(pt.lon.toFixed(6));
        setBaseLat(pt.lat.toFixed(6));
        setFeedback(`Set ${pt.code} as stakeout setup base station.`);
      },
    },
    {
      id: 'copy-coords',
      label: 'Copy WGS84 & Arc 1960 Coords',
      icon: <Copy className="w-3.5 h-3.5" />,
      dividerBefore: true,
      onSelect: () => copyPointCoords(pt),
    },
    {
      id: 'export-geojson',
      label: 'Export Station GeoJSON',
      icon: <Download className="w-3.5 h-3.5" />,
      onSelect: () => exportSinglePointGeoJson(pt),
    },
    {
      id: 'mark-verified',
      label: pt.status === 'verified' ? 'Mark Observed' : 'Mark Verified',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      dividerBefore: true,
      onSelect: () => updatePointStatus(pt, pt.status === 'verified' ? 'observed' : 'verified'),
    },
    {
      id: 'delete',
      label: 'Delete Station',
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      onSelect: () => deletePoint(pt),
    },
  ];

  const exportCsv = () => {
    const header =
      'Code,Name,Type,ControlOrder,Authority,Datum,Monument,Longitude,Latitude,UTM_Easting,UTM_Northing,UTM_Zone,Arc1960_E,Arc1960_N,Elev_M,Acc_M,Status\n';
    const rows = filtered
      .map((p) => {
        const u = wgs84ToUtm(p.lon, p.lat);
        const arc = wgs84ToArc1960Utm(p.lon, p.lat);
        return [
          p.code,
          `"${p.name.replace(/"/g, '""')}"`,
          p.pointType,
          p.controlOrder ?? '',
          `"${(p.authority ?? '').replace(/"/g, '""')}"`,
          `"${(p.datum ?? '').replace(/"/g, '""')}"`,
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
          isOfficialPrimary: Boolean(p.isOfficialPrimary),
          controlOrder: p.controlOrder ?? null,
          authority: p.authority ?? null,
          datum: p.datum ?? null,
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

  const isControlForm =
    pointType === 'primary_markstone' || pointType === 'control_benchmark';

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="Survey Control Register & Boundary Monuments"
        description="Manage Survey Control Points (geodetic stations, horizontal/vertical benchmarks, CORS, and legacy Primary Markstone aliases), coordinate revisions, field verification, and Tie to Control Point calculations."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={showGlobalCatalog ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setShowGlobalCatalog((v) => !v);
                setShowCsvImport(false);
              }}
            >
              <Landmark className="w-3.5 h-3.5" />
              Global 2026 Control ({GLOBAL_GEODETIC_CONTROL_POINTS.length})
            </Button>
            <Button
              variant={showCsvImport ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setShowCsvImport((v) => !v);
                setShowGlobalCatalog(false);
              }}
            >
              <Upload className="w-3.5 h-3.5" />
              Import Control CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={handleImportParcelCorners}>
              <Import className="w-3.5 h-3.5" />
              Import Parcel Corners
            </Button>
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              <Download className="w-3.5 h-3.5" />
              CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={exportGeoJson}>
              <Download className="w-3.5 h-3.5" />
              GeoJSON
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (showCreate) {
                  resetForm();
                  setShowCreate(false);
                } else {
                  resetForm();
                  setShowCreate(true);
                }
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              {showCreate ? 'Close' : 'New Survey Control Point'}
            </Button>
          </div>
        }
      />

      {feedback && (
        <NoticeBanner tone="success">
          <div className="flex items-center justify-between gap-2">
            <span>{feedback}</span>
            <button
              type="button"
              className="text-[11px] font-semibold underline cursor-pointer"
              onClick={() => setFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        </NoticeBanner>
      )}

      {showGlobalCatalog && (
        <SectionCard
          title="Global Geodetic Control Database — 2026 (ITRF2020 / IGS20 & Regional CORS)"
          description={`${GLOBAL_GEODETIC_PORTAL_INFO.referenceFrame} · Preloaded with ${GLOBAL_GEODETIC_CONTROL_POINTS.filter((s) => s.coordinateTier === 'published_igs_2026').length} published IGS20 core stations worldwide + ${GLOBAL_GEODETIC_CONTROL_POINTS.filter((s) => s.coordinateTier === 'regional_hub_indicative').length} Uganda MLHUD UGRF hubs`}
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  importGlobalStations(
                    filteredGlobalCatalog.filter(
                      (s) => s.coordinateTier === 'published_igs_2026'
                    ),
                    'Published IGS20 / ITRF2020 stations'
                  )
                }
                disabled={
                  filteredGlobalCatalog.filter((s) => s.coordinateTier === 'published_igs_2026')
                    .length === 0
                }
              >
                Import Published IGS20 (
                {
                  filteredGlobalCatalog.filter((s) => s.coordinateTier === 'published_igs_2026')
                    .length
                }
                )
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  importGlobalStations(
                    filteredGlobalCatalog,
                    `${filteredGlobalCatalog.length} filtered global stations`
                  )
                }
                disabled={filteredGlobalCatalog.length === 0}
              >
                Import Filtered ({filteredGlobalCatalog.length})
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setShowGlobalCatalog(false)}>
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          }
        >
          <div data-testid="global-control-catalog-panel" className="space-y-2.5">
            <div className="bg-ms-surface-secondary px-3 py-2 text-[12px] text-ms-secondary flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-ms-ink">2026 Provenance:</span>{' '}
                {
                  GLOBAL_GEODETIC_CONTROL_POINTS.filter(
                    (s) => s.coordinateTier === 'published_igs_2026'
                  ).length
                }{' '}
                stations carry published IGS20 / ITRF2020 site-log coordinates &amp; DOMES IDs (
                <span className="font-semibold text-ms-link">▲ Published IGS20</span>);{' '}
                {
                  GLOBAL_GEODETIC_CONTROL_POINTS.filter(
                    (s) => s.coordinateTier === 'regional_hub_indicative'
                  ).length
                }{' '}
                Uganda UGRF regional hubs carry indicative hub coordinates (
                <span className="font-semibold text-ms-warning">△ Regional Hub</span>). For official
                RINEX/SINEX or monument cards, verify on IGS/ITRF or Uganda UGRF SBC.
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <a
                  href={GLOBAL_GEODETIC_PORTAL_INFO.igsPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-ms-link hover:underline"
                >
                  IGS20 Network
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={GLOBAL_GEODETIC_PORTAL_INFO.itrfPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-ms-link hover:underline"
                >
                  ITRF2020
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={GLOBAL_GEODETIC_PORTAL_INFO.ugandaUgrfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-ms-link hover:underline"
                >
                  UGRF SBC
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Search code, city, country, continent, DOMES…"
                aria-label="Search global 2026 control points"
                className="h-8 px-2.5 text-[12px] text-ms-ink flex-1 min-w-[200px]"
              />
              <select
                value={catalogContinent}
                onChange={(e) =>
                  setCatalogContinent(e.target.value as 'all' | 'Uganda' | GlobalContinent)
                }
                aria-label="Filter global control points by continent or country"
                className="h-8 px-2 text-[12px] text-ms-ink"
              >
                <option value="all">
                  All Global ({GLOBAL_GEODETIC_CONTROL_POINTS.length})
                </option>
                <option value="Uganda">
                  Uganda ({GLOBAL_GEODETIC_CONTROL_POINTS.filter((s) => s.countryCode === 'UG').length})
                </option>
                {(['Africa', 'Europe', 'North America', 'South America', 'Asia', 'Oceania'] as const).map(
                  (cont) => {
                    const cnt = GLOBAL_GEODETIC_CONTROL_POINTS.filter(
                      (s) => s.continent === cont
                    ).length;
                    return (
                      <option key={cont} value={cont}>
                        {cont} ({cnt})
                      </option>
                    );
                  }
                )}
              </select>
              <select
                value={catalogTier}
                onChange={(e) =>
                  setCatalogTier(e.target.value as 'all' | GlobalControlCoordinateTier)
                }
                aria-label="Filter global control points by source tier"
                className="h-8 px-2 text-[12px] text-ms-ink"
              >
                <option value="all">All Sources ({GLOBAL_GEODETIC_CONTROL_POINTS.length})</option>
                <option value="published_igs_2026">
                  Published IGS20 / ITRF2020 (
                  {
                    GLOBAL_GEODETIC_CONTROL_POINTS.filter(
                      (s) => s.coordinateTier === 'published_igs_2026'
                    ).length
                  }
                  )
                </option>
                <option value="regional_hub_indicative">
                  Uganda UGRF Hubs (
                  {
                    GLOBAL_GEODETIC_CONTROL_POINTS.filter(
                      (s) => s.coordinateTier === 'regional_hub_indicative'
                    ).length
                  }
                  )
                </option>
              </select>
            </div>

            <div className="max-h-[340px] overflow-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="sticky top-0 bg-ms-surface-secondary text-[11px] uppercase tracking-wide text-ms-secondary">
                  <tr>
                    <th className="py-2 px-2.5 font-semibold">Station</th>
                    <th className="py-2 px-2.5 font-semibold">Location &amp; Continent</th>
                    <th className="py-2 px-2.5 font-semibold">Network / Frame</th>
                    <th className="py-2 px-2.5 font-semibold">WGS84 / Height</th>
                    <th className="py-2 px-2.5 font-semibold">WGS84 UTM</th>
                    <th className="py-2 px-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ms-surface-secondary">
                  {filteredGlobalCatalog.map((st) => {
                    const isPublished = st.coordinateTier === 'published_igs_2026';
                    const utm = wgs84ToUtm(st.lon, st.lat);
                    const alreadyAdded = existingPointCodes.has(st.code.toUpperCase());
                    return (
                      <tr key={st.id} className="hover:bg-ms-surface-hover">
                        <td className="py-2 px-2.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[11px] font-bold ${
                                isPublished ? 'text-ms-link' : 'text-ms-warning'
                              }`}
                            >
                              {isPublished ? '▲' : '△'}
                            </span>
                            <span className="font-mono font-bold text-ms-ink">{st.code}</span>
                            {st.domesNumber && (
                              <span className="font-mono text-[11px] text-ms-muted">
                                {st.domesNumber}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-ms-secondary">{st.name}</div>
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="text-ms-ink font-medium">
                            {st.cityOrDistrict}, {st.country}
                          </div>
                          <div className="text-[11px] text-ms-muted">
                            {st.continent} · {st.subRegion}
                          </div>
                        </td>
                        <td className="py-2 px-2.5">
                          <span
                            className={`text-[11px] font-semibold ${
                              isPublished ? 'text-ms-link' : 'text-ms-warning'
                            }`}
                          >
                            {st.network}
                          </span>
                          <div className="text-[11px] text-ms-muted">
                            {st.referenceFrame}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 font-mono text-[11px] text-ms-ink">
                          <div>
                            {st.lat.toFixed(6)}, {st.lon.toFixed(6)}
                          </div>
                          <div className="text-ms-muted">{st.elevationM.toFixed(1)} meters</div>
                        </td>
                        <td className="py-2 px-2.5 font-mono text-[11px] text-ms-secondary">
                          <div>
                            {utm.zone}
                            {utm.hemisphere}: {utm.easting.toFixed(1)}E
                          </div>
                          <div>{utm.northing.toFixed(1)}N</div>
                        </td>
                        <td className="py-2 px-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <a
                              href={st.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-semibold text-ms-link hover:underline inline-flex items-center gap-0.5"
                            >
                              Source
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <Button
                              variant={alreadyAdded ? 'ghost' : 'secondary'}
                              size="sm"
                              disabled={alreadyAdded}
                              onClick={() => importGlobalStations([st], st.code)}
                            >
                              {alreadyAdded ? 'Added' : 'Add'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </SectionCard>
      )}

      {showCsvImport && (
        <SectionCard
          title="Import Official MLHUD / UGRF Coordinate Sheet (CSV or TSV)"
          description="Paste or upload official control monument coordinates downloaded from ugrf.mlhud.go.ug/sbc or your licensed surveyor coordinate schedule."
          actions={
            <Button variant="ghost" size="sm" onClick={() => setShowCsvImport(false)}>
              <X className="w-3.5 h-3.5" />
            </Button>
          }
        >
          <div data-testid="official-control-csv-panel" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-ms-secondary">
              <span>
                Columns (header optional):{' '}
                <span className="font-mono text-ms-ink">
                  Code, Name, Latitude, Longitude, Elevation (meters), District, Authority
                </span>
              </span>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-ms-surface-secondary hover:bg-ms-surface-hover text-ms-ink font-semibold cursor-pointer text-[12px]">
                <Upload className="w-3.5 h-3.5" />
                Load CSV / TSV File
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,text/csv,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleCsvFileUpload(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <textarea
              rows={5}
              value={csvInput}
              onChange={(e) => {
                setCsvInput(e.target.value);
                if (csvErrors.length > 0) setCsvErrors([]);
              }}
              placeholder={
                'Code,Name,Latitude,Longitude,ElevationM,District,Authority\nUGRF-KLA-01,Kololo Trig Pillar,0.326410,32.594120,1311.4,Kampala,MLHUD UGRF SBC'
              }
              aria-label="Official control point CSV data"
              className="w-full p-2.5 text-[12px] font-mono text-ms-ink bg-ms-surface-secondary"
            />
            {csvErrors.length > 0 && (
              <div className="bg-ms-warning-subtle px-3 py-2 text-[12px] text-ms-warning space-y-1">
                {csvErrors.map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setShowCsvImport(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleImportOfficialCsv}>
                <Import className="w-3.5 h-3.5" />
                Import Official Control Points
              </Button>
            </div>
          </div>
        </SectionCard>
      )}

      {showCreate && (
        <SectionCard
          title={
            editingPointId
              ? `Edit Survey Station (${code})`
              : 'Register Primary Markstone or Survey Point'
          }
        >
          <form onSubmit={handleSavePoint} className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Station / Beacon Code *</span>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. PM-KMP-02"
                className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-ms-secondary">Station Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Kololo Primary Trig Pillar"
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

            {isControlForm && (
              <>
                <label className="block space-y-1">
                  <span className="text-[11px] text-ms-secondary">Geodetic Control Order</span>
                  <select
                    value={controlOrder}
                    onChange={(e) => setControlOrder(e.target.value as GeodeticControlOrder)}
                    className="w-full h-8 px-2 text-[12px] text-ms-ink"
                  >
                    {Object.entries(CONTROL_ORDER_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-ms-secondary">Establishing Authority</span>
                  <input
                    value={authority}
                    onChange={(e) => setAuthority(e.target.value)}
                    placeholder="MLHUD Surveys & Mapping (Uganda)"
                    className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-ms-secondary">Reference Datum</span>
                  <select
                    value={datum}
                    onChange={(e) =>
                      setDatum(e.target.value as NonNullable<SurveyPointRecord['datum']>)
                    }
                    className="w-full h-8 px-2 text-[12px] text-ms-ink"
                  >
                    <option value="Arc1960_UTM36N">Arc 1960 / UTM 36N</option>
                    <option value="Arc1960_UTM36S">Arc 1960 / UTM 36S</option>
                    <option value="WGS84_UTM36N">WGS84 / UTM 36N</option>
                    <option value="WGS84_DD">WGS84 Decimal Degrees</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-ms-secondary">Horizontal Accuracy (m)</span>
                  <input
                    type="number"
                    step="any"
                    value={accuracyM}
                    onChange={(e) => setAccuracyM(e.target.value)}
                    className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
                  />
                </label>
              </>
            )}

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
                value={pointType === 'primary_markstone' ? '' : parcelId}
                disabled={pointType === 'primary_markstone'}
                onChange={(e) => setParcelId(e.target.value)}
                className="w-full h-8 px-2 text-[12px] text-ms-ink disabled:opacity-60"
              >
                <option value="">Independent Official Reference Station</option>
                {parcels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.revision.alias}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 md:col-span-3">
              <span className="text-[11px] text-ms-secondary">Monument &amp; Witness Notes</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Witness marks, pillar height, MLHUD trig sheet reference…"
                className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
              />
            </label>
            <div className="flex items-end gap-1.5">
              <Button type="submit" variant="primary" size="sm" className="w-full">
                {editingPointId ? 'Update Station' : 'Save Station'}
              </Button>
            </div>
          </form>
        </SectionCard>
      )}

      {/* Stakeout Vector Calculator */}
      <SectionCard
        title="Primary Reference Tie & Field Stakeout Vector Calculator"
        description="Compute true WGS84 azimuth, back-bearing, ΔE/ΔN, and horizontal ground distance from any Primary Markstone or rover setup to a target beacon."
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
          <label className="block space-y-1">
            <span className="text-[11px] text-ms-secondary">Setup / Primary Lon</span>
            <input
              value={baseLon}
              onChange={(e) => setBaseLon(e.target.value)}
              className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-ms-secondary">Setup / Primary Lat</span>
            <input
              value={baseLat}
              onChange={(e) => setBaseLat(e.target.value)}
              className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-ms-secondary">Target Beacon / Station</span>
            <select
              value={stakeoutTargetId}
              onChange={(e) => setStakeoutTargetId(e.target.value)}
              className="w-full h-8 px-2 text-[12px] text-ms-ink"
            >
              <option value="">Select target point…</option>
              {points.map((p) => (
                <option key={p.id} value={p.id}>
                  {isPrimaryMarkstonePoint(p) ? '▲ ' : '◆ '}
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="bg-ms-surface-secondary px-3 py-1.5 min-h-[32px] flex items-center justify-between text-[12px]">
            {stakeoutSolution ? (
              <div className="flex flex-wrap items-center gap-3 font-mono">
                <span className="font-bold text-ms-link flex items-center gap-1">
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
              <span className="text-[11px] text-ms-muted">Pick a target beacon for live tie</span>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Filter & Registry Table */}
      <SectionCard
        title={`Survey Station & Primary Markstone Registry (${filtered.length} · ${primaryCount} Primary)`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex bg-ms-surface-secondary p-0.5 text-[11px]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'primary_markstone', label: `Primary (${primaryCount})` },
                  { id: 'boundary_beacon', label: 'Beacons' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`px-2 py-0.5 font-medium cursor-pointer ${
                    filterType === tab.id ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter code, name, authority…"
              aria-label="Filter stations"
              className="h-7 px-2.5 text-[12px] text-ms-ink w-44"
            />
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | SurveyPointType)}
              aria-label="Filter by station type"
              className="h-7 px-2 text-[11px] text-ms-ink"
            >
              <option value="all">All Types</option>
              {Object.entries(POINT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <SavedViews<{ search: string; filterType: 'all' | SurveyPointType }>
              viewsId="surveypoints.markstones"
              currentState={{ search, filterType }}
              onApply={(s) => {
                setSearch(s.search);
                setFilterType(s.filterType);
              }}
              isEmpty={(s) => s.search.trim().length === 0 && s.filterType === 'all'}
              placeholder="All stations"
            />
          </div>
        }
        noPadding
      >
        {filtered.length === 0 ? (
          <EmptyState
            icon={<MapPin className="w-6 h-6" />}
            title="No survey stations matching filter"
            description="Import Uganda Primary Markstone reference stations, import corners from an active parcel, or register a new station."
          />
        ) : (
          <Table<SurveyPointRecord>
            tableId="surveypoints.markstones"
            columnVisibilityToggle
            paginate
            defaultPageSize={25}
            selectable
            selection={selectedPointKeys}
            onSelectionChange={setSelectedPointKeys}
            bulkActions={(_keys, selectedRows) => (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => handleBulkExportGeoJson(selectedRows)}
                >
                  <Download className="w-3.5 h-3.5" />
                  Export GeoJSON ({selectedRows.length})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkUpdateStatus(selectedRows, 'verified')}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Mark Verified
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkUpdateStatus(selectedRows, 'observed')}
                >
                  Mark Observed
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => handleBulkDelete(selectedRows)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </Button>
              </>
            )}
            rows={filtered}
            rowKey={(pt) => pt.id}
            columns={[
              {
                id: 'code',
                header: 'Code & Name',
                sortable: true,
                sortKey: (pt) => pt.code,
                cell: (pt) => {
                  const isPrimary = isPrimaryMarkstonePoint(pt);
                  const prov = classifySurveyPointProvenance(pt);
                  return (
                    <div
                      onContextMenu={(e) => openRowContextMenu(e, buildPointContextItems(pt))}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isPrimary && (
                          <span
                            className={`px-1 py-0.2 text-[11px] font-bold ${
                              prov.showOfficialBadge
                                ? 'bg-ms-info text-white'
                                : 'bg-ms-warning-subtle text-ms-warning border border-ms-border'
                            }`}
                            title={prov.label}
                            aria-label={prov.label}
                          >
                            ▲
                          </span>
                        )}
                        <span className="font-mono font-bold text-ms-link">{pt.code}</span>
                        {prov.kind === 'synthetic_sample' && (
                          <Badge tone="warning">Sample reference · unverified</Badge>
                        )}
                      </div>
                      <div className="text-[11px] text-ms-ink">{pt.name}</div>
                    </div>
                  );
                },
              },
              {
                id: 'category',
                header: 'Category / Authority',
                sortable: true,
                sortKey: (pt) => (isPrimaryMarkstonePoint(pt) ? 'Primary Markstone' : POINT_TYPE_LABELS[pt.pointType]),
                cell: (pt) => {
                  const isPrimary = isPrimaryMarkstonePoint(pt);
                  const prov = classifySurveyPointProvenance(pt);
                  return (
                    <>
                      <Badge tone={prov.showOfficialBadge ? 'brand' : 'neutral'}>
                        {prov.kind === 'synthetic_sample'
                          ? 'Sample reference · unverified'
                          : isPrimary
                            ? 'Primary Markstone'
                            : POINT_TYPE_LABELS[pt.pointType]}
                      </Badge>
                      <div className="text-[11px] text-ms-muted mt-0.5">
                        {pt.authority
                          ? `${pt.authority}${pt.controlOrder ? ` · ${pt.controlOrder.replace(/_/g, ' ')}` : ''}`
                          : MONUMENT_LABELS[pt.monumentType]}
                        {prov.showFieldAccuracy && pt.accuracyM != null
                          ? ` · ±${pt.accuracyM.toFixed(3)} m`
                          : prov.kind === 'synthetic_sample'
                            ? ' · Unverified sample'
                            : ''}
                      </div>
                    </>
                  );
                },
              },
              {
                id: 'wgs84',
                header: 'WGS84 (Lon, Lat)',
                cell: (pt) => (
                  <div className="font-mono text-[11px]">
                    {pt.lon.toFixed(6)}, {pt.lat.toFixed(6)}
                    {pt.elevationM != null && (
                      <div className="text-ms-muted">Z: {pt.elevationM.toFixed(2)} m</div>
                    )}
                  </div>
                ),
              },
              {
                id: 'arc',
                header: 'Arc 1960 / UTM (E, N)',
                cell: (pt) => {
                  const u = wgs84ToUtm(pt.lon, pt.lat);
                  const arc = wgs84ToArc1960Utm(pt.lon, pt.lat);
                  return (
                    <div className="font-mono text-[11px] text-ms-secondary">
                      <div>
                        Arc {arc.zone}
                        {arc.hemisphere}: {arc.easting.toFixed(1)}E · {arc.northing.toFixed(1)}N
                      </div>
                      <div className="text-[11px] text-ms-muted">
                        WGS {u.zone}
                        {u.hemisphere}: {u.easting.toFixed(1)}E · {u.northing.toFixed(1)}N
                      </div>
                    </div>
                  );
                },
              },
              {
                id: 'status',
                header: 'Status',
                sortable: true,
                sortKey: (pt) => pt.status,
                cell: (pt) => {
                  const prov = classifySurveyPointProvenance(pt);
                  if (prov.kind === 'synthetic_sample') {
                    return (
                      <span className="inline-flex items-center px-2 py-1 text-[11px] font-semibold bg-ms-warning-subtle text-ms-warning">
                        Sample · unverified
                      </span>
                    );
                  }
                  return (
                    <select
                      value={pt.status}
                      onChange={(e) =>
                        updatePointStatus(pt, e.target.value as SurveyPointRecord['status'])
                      }
                      aria-label={`Status for ${pt.code}`}
                      className="h-7 px-2 text-[11px] text-ms-ink"
                    >
                      <option value="observed">Observed</option>
                      <option value="verified">Verified</option>
                      <option value="staked">Staked</option>
                      <option value="damaged">Damaged</option>
                    </select>
                  );
                },
              },
              {
                id: 'evidence',
                header: '',
                align: 'right',
                cell: (pt) => {
                  const ctxItems = buildPointContextItems(pt);
                  return (
                    <div className="inline-flex items-center gap-1">
                      {(pt.photoBlobKey || pt.photoDataUrl) && (
                        <Button size="sm" variant="ghost" onClick={() => void openPhoto(pt)}>
                          <Eye className="w-3.5 h-3.5 text-ms-link" />
                        </Button>
                      )}
                      <label
                        title="Attach monument photo"
                        aria-label={`Attach photo to ${pt.code}`}
                        className="inline-flex items-center justify-center h-7 px-2 bg-ms-surface-secondary hover:bg-ms-surface-hover cursor-pointer text-[11px] text-ms-secondary"
                      >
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
                      <ContextMenuButton
                        ariaLabel={`Actions for ${pt.code}`}
                        items={ctxItems}
                      />
                    </div>
                  );
                },
              },
            ]}
          />
        )}
      </SectionCard>

      {rowContextMenu}

      {bulkDeleteConfirm && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4 pointer-events-none"
          role="alertdialog"
          aria-live="assertive"
          aria-labelledby="bulk-delete-heading"
        >
          <div className="pointer-events-auto mx-auto max-w-xl bg-ms-surface border border-ms-border shadow-md p-3.5 space-y-2">
            <div id="bulk-delete-heading" className="text-[13px] font-semibold text-ms-ink">
              Delete {bulkDeleteConfirm.length} survey station
              {bulkDeleteConfirm.length === 1 ? '' : 's'}?
            </div>
            <div className="text-[12px] text-ms-secondary">
              {bulkDeleteConfirm
                .slice(0, 5)
                .map((p) => p.code)
                .join(', ')}
              {bulkDeleteConfirm.length > 5 ? `, +${bulkDeleteConfirm.length - 5} more` : ''}.
              This action cannot be undone.
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setBulkDeleteConfirm(null)}>
                Cancel
              </Button>
              <Button size="sm" variant="destructive" onClick={confirmBulkDelete}>
                <Trash2 className="w-3.5 h-3.5" />
                Delete {bulkDeleteConfirm.length}
              </Button>
            </div>
          </div>
        </div>
      )}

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
            <img
              src={photoPreviewUrl}
              alt={photoPreviewTitle}
              className="w-full max-h-[65vh] object-contain bg-ms-canvas"
            />
            <div className="flex justify-end">
              <StatusIndicator status="active" label="Stored offline in IndexedDB" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
