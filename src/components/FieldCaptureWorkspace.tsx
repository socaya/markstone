import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  Crosshair,
  Edit3,
  Footprints,
  Globe,
  Layers,
  MapPin,
  Navigation,
  Plus,
  Radio,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  Usb,
  X,
} from 'lucide-react';
import {
  dmsToDecimal,
  evaluateGnssWindow,
  parseNmeaSentence,
  solveGeodesicTraverse,
  utmToWgs84,
  wgs84ToUtm,
} from '../engine/advancedSurvey';
import { arc1960UtmToWgs84, detectPortfolioOverlaps } from '../engine/geodesyTools';
import { sharedGeolocationController } from '../engine/locationService';
import { putOfflineBlob } from '../engine/offlineBlobDb';
import {
  clearDraftCheckpoint,
  loadDraftCheckpoint,
  saveDraftCheckpoint,
  type PersistedDraft,
} from '../engine/localStore';
import {
  buildRevisionFromParts,
  computeGeodesicLeg,
  formatArea,
  formatBearing,
  formatLength,
  normalizeGeometryToParts,
} from '../engine/surveyEngine';
import type {
  AreaUnit,
  GnssSample,
  LengthUnit,
  LocalParcelRecord,
  ParcelMethod,
  Position,
  PropertyMetadata,
  TraverseLegInput,
} from '../types/parcel';

interface FieldCaptureWorkspaceProps {
  editingParcel: LocalParcelRecord | null;
  existingParcels?: LocalParcelRecord[];
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  defaultGnssGateM?: 3 | 5 | 10;
  onSaveParcel: (
    record: LocalParcelRecord,
    isUpdate: boolean
  ) => void;
  onStartRemoteSatellitePlot?: () => void;
  onCancelEdit: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

type CaptureMode = 'draw' | 'manual' | 'traverse' | 'gnss';
type ManualCrs = 'dd' | 'dms' | 'utm' | 'arc1960';

interface CornerEvidenceMeta {
  monumentTag: string;
  photoName?: string;
  blobKey?: string;
}

interface DraftState {
  parts: Position[][][]; // open rings per part
  activePart: number;
  activeRing: number; // 0 = exterior, 1+ = hole
  methods: ParcelMethod[];
}

// Default vacant Block D slot east of East Garden so new field drafts never start on top of an existing plot
const INITIAL_CENTER: Position = [32.5854, 0.3457];

function recordToDraft(parcel: LocalParcelRecord | null): DraftState {
  if (!parcel) {
    return {
      parts: [[[]]],
      activePart: 0,
      activeRing: 0,
      methods: ['manual'],
    };
  }
  const normalized = normalizeGeometryToParts(parcel.revision.geometry).map((poly) =>
    poly.map((ring) => ring.slice(0, -1))
  );
  return {
    parts: normalized.length > 0 ? normalized : [[[]]],
    activePart: 0,
    activeRing: 0,
    methods: [...parcel.revision.methods],
  };
}

export const FieldCaptureWorkspace: React.FC<FieldCaptureWorkspaceProps> = ({
  editingParcel,
  existingParcels = [],
  areaUnit,
  lengthUnit,
  defaultGnssGateM = 5,
  onSaveParcel,
  onStartRemoteSatellitePlot,
  onCancelEdit,
  onDirtyChange,
}) => {
  const [mode, setMode] = useState<CaptureMode>('draw');
  const [alias, setAlias] = useState(editingParcel?.revision.alias ?? '');
  const [reference, setReference] = useState(editingParcel?.metadata?.reference ?? '');
  const [location, setLocation] = useState(editingParcel?.metadata?.location ?? '');
  const [tenure, setTenure] = useState<PropertyMetadata['tenure']>(
    editingParcel?.metadata?.tenure ?? ''
  );

  // Undo/Redo history stack (GEO03)
  const [undoStack, setUndoStack] = useState<DraftState[]>([]);
  const [redoStack, setRedoStack] = useState<DraftState[]>([]);
  const [draft, setDraft] = useState<DraftState>(() => recordToDraft(editingParcel));

  // Crash-safe draft recovery checkpoint (UX05)
  const [recoverableDraft, setRecoverableDraft] = useState<PersistedDraft | null>(() => {
    if (editingParcel) return null;
    const saved = loadDraftCheckpoint();
    if (!saved || saved.editingParcelId !== null) return null;
    const hasPoints = saved.parts.some((p) => p.some((r) => r.length > 0));
    return hasPoints ? saved : null;
  });

  // Inline vertex editing & drag state (UX03 / GEO03)
  const [editingVertexIdx, setEditingVertexIdx] = useState<number | null>(null);
  const [editLon, setEditLon] = useState('');
  const [editLat, setEditLat] = useState('');
  const [displacementNote, setDisplacementNote] = useState<string | null>(null);
  const draggingVertexRef = useRef<{
    partIdx: number;
    ringIdx: number;
    vertexIdx: number;
    originPt: Position;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setDraft(recordToDraft(editingParcel));
    setUndoStack([]);
    setRedoStack([]);
    setEditingVertexIdx(null);
    setDisplacementNote(null);
    setAlias(editingParcel?.revision.alias ?? '');
    setReference(editingParcel?.metadata?.reference ?? '');
    setLocation(editingParcel?.metadata?.location ?? '');
    setTenure(editingParcel?.metadata?.tenure ?? '');
  }, [editingParcel?.id]);

  // Auto-checkpoint draft locally on every meaningful edit
  useEffect(() => {
    const hasPoints = draft.parts.some((p) => p.some((r) => r.length > 0));
    if (!hasPoints) return;
    saveDraftCheckpoint({
      savedAt: new Date().toISOString(),
      editingParcelId: editingParcel?.id ?? null,
      alias,
      reference,
      location,
      tenure: tenure ?? '',
      parts: draft.parts,
      activePart: draft.activePart,
      activeRing: draft.activeRing,
      methods: draft.methods,
    });
  }, [draft, alias, reference, location, tenure, editingParcel?.id]);

  useEffect(() => {
    const hasPoints = draft.parts.some((p) => p.some((r) => r.length > 0));
    const isDirty =
      undoStack.length > 0 ||
      (!editingParcel && (hasPoints || alias.trim().length > 0 || reference.trim().length > 0));
    onDirtyChange?.(isDirty);
    return () => {
      onDirtyChange?.(false);
    };
  }, [undoStack.length, draft.parts, editingParcel, alias, reference, onDirtyChange]);

  const commitDraft = (updater: (prev: DraftState) => DraftState) => {
    setDraft((prev) => {
      const next = updater(prev);
      setUndoStack((stack) => [...stack.slice(-30), prev]);
      setRedoStack([]);
      return next;
    });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, draft]);
    setUndoStack((u) => u.slice(0, -1));
    setDraft(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, draft]);
    setRedoStack((r) => r.slice(0, -1));
    setDraft(next);
  };

  const addCornerToActiveRing = (pt: Position, method: ParcelMethod) => {
    commitDraft((prev) => {
      const nextParts = prev.parts.map((poly, pIdx) =>
        pIdx === prev.activePart
          ? poly.map((ring, rIdx) => (rIdx === prev.activeRing ? [...ring, pt] : ring))
          : poly
      );
      return {
        ...prev,
        parts: nextParts,
        methods: Array.from(new Set([...prev.methods, method])),
      };
    });
  };

  const removeCorner = (idx: number) => {
    commitDraft((prev) => ({
      ...prev,
      parts: prev.parts.map((poly, pIdx) =>
        pIdx === prev.activePart
          ? poly.map((ring, rIdx) =>
              rIdx === prev.activeRing ? ring.filter((_, i) => i !== idx) : ring
            )
          : poly
      ),
    }));
  };

  // Manual Entry State (CAP04 — DD, DMS, UTM)
  const [manualCrs, setManualCrs] = useState<ManualCrs>('dd');
  const [lonInput, setLonInput] = useState('32.584900');
  const [latInput, setLatInput] = useState('0.345200');
  const [dmsLatD, setDmsLatD] = useState('0');
  const [dmsLatM, setDmsLatM] = useState('20');
  const [dmsLatS, setDmsLatS] = useState('42.72');
  const [dmsLatH, setDmsLatH] = useState<'N' | 'S'>('N');
  const [dmsLonD, setDmsLonD] = useState('32');
  const [dmsLonM, setDmsLonM] = useState('35');
  const [dmsLonS, setDmsLonS] = useState('5.64');
  const [dmsLonH, setDmsLonH] = useState<'E' | 'W'>('E');
  const [utmZone, setUtmZone] = useState(36);
  const [utmHemi, setUtmHemi] = useState<'N' | 'S'>('N');
  const [utmEasting, setUtmEasting] = useState('453816.0');
  const [utmNorthing, setUtmNorthing] = useState('38156.0');
  const [manualError, setManualError] = useState<string | null>(null);

  const handleAddManualCorner = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    let pt: Position;
    if (manualCrs === 'dd') {
      const lon = Number(lonInput);
      const lat = Number(latInput);
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) {
        setManualError('Enter finite WGS84 coordinates: longitude [-180..180], latitude [-90..90].');
        return;
      }
      pt = [lon, lat];
    } else if (manualCrs === 'dms') {
      const lat = dmsToDecimal(Number(dmsLatD), Number(dmsLatM), Number(dmsLatS), dmsLatH);
      const lon = dmsToDecimal(Number(dmsLonD), Number(dmsLonM), Number(dmsLonS), dmsLonH);
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        setManualError('Invalid DMS values.');
        return;
      }
      pt = [Number(lon.toFixed(7)), Number(lat.toFixed(7))];
    } else if (manualCrs === 'arc1960') {
      const east = Number(utmEasting);
      const north = Number(utmNorthing);
      if (!Number.isFinite(east) || !Number.isFinite(north) || east < 100000 || east > 900000) {
        setManualError('Enter valid Arc 1960 UTM Easting (100,000–900,000 m) and Northing.');
        return;
      }
      const [lon, lat] = arc1960UtmToWgs84(east, north, utmZone, utmHemi);
      pt = [Number(lon.toFixed(7)), Number(lat.toFixed(7))];
    } else {
      const east = Number(utmEasting);
      const north = Number(utmNorthing);
      if (!Number.isFinite(east) || !Number.isFinite(north) || east < 100000 || east > 900000) {
        setManualError('Enter valid WGS84 UTM Easting (100,000–900,000 m) and Northing.');
        return;
      }
      const [lon, lat] = utmToWgs84(east, north, utmZone, utmHemi);
      pt = [Number(lon.toFixed(7)), Number(lat.toFixed(7))];
    }
    addCornerToActiveRing(pt, 'manual');
  };

  // Bearing & Distance Traverse State (CAP05)
  const [travStartLon, setTravStartLon] = useState('32.584900');
  const [travStartLat, setTravStartLat] = useState('0.345200');
  const [declinationDeg, setDeclinationDeg] = useState(0);
  const [useBowditch, setUseBowditch] = useState(true);
  const [travLegs, setTravLegs] = useState<TraverseLegInput[]>([
    { id: 'l1', bearingDeg: 90, distanceM: 111.32 },
    { id: 'l2', bearingDeg: 0, distanceM: 110.57 },
    { id: 'l3', bearingDeg: 270, distanceM: 111.32 },
    { id: 'l4', bearingDeg: 180, distanceM: 110.57 },
  ]);

  const traverseSolution = useMemo(() => {
    const sLon = Number(travStartLon);
    const sLat = Number(travStartLat);
    if (!Number.isFinite(sLon) || !Number.isFinite(sLat)) return null;
    return solveGeodesicTraverse([sLon, sLat], travLegs, declinationDeg);
  }, [travStartLon, travStartLat, travLegs, declinationDeg]);

  const handleApplyTraverse = () => {
    if (!traverseSolution) return;
    const pts = useBowditch
      ? traverseSolution.adjustedPoints
      : traverseSolution.points.slice(0, -1);
    if (pts.length < 3) return;
    commitDraft((prev) => ({
      ...prev,
      parts: prev.parts.map((poly, pIdx) =>
        pIdx === prev.activePart
          ? poly.map((ring, rIdx) => (rIdx === prev.activeRing ? pts : ring))
          : poly
      ),
      methods: Array.from(new Set([...prev.methods, 'traverse'])),
    }));
  };

  // Stationary GNSS Occupation, Web Serial NMEA Receiver & Walk-Track State
  const [gnssSource, setGnssSource] = useState<'device' | 'simulator' | 'serial'>('simulator');
  const [gnssGateM, setGnssGateM] = useState<3 | 5 | 10>(defaultGnssGateM);
  const [gnssRunning, setGnssRunning] = useState(false);
  const [gnssError, setGnssError] = useState<string | null>(null);
  const [gnssSamples, setGnssSamples] = useState<GnssSample[]>([]);
  const [simTarget, setSimTarget] = useState<Position>([32.5849, 0.3452]);
  const [simInjectSpike, setSimInjectSpike] = useState(false);
  const [serialStatus, setSerialStatus] = useState<string | null>(null);
  const [walkTrackActive, setWalkTrackActive] = useState(false);
  const [walkMinDistM, setWalkMinDistM] = useState(5);
  const [cornerEvidence, setCornerEvidence] = useState<Record<string, CornerEvidenceMeta>>({});

  // Persistent RTK receiver configuration (NTRIP host, mountpoint, antenna height, thresholds).
  // Stored locally; credentials are kept on-device only (never synced to the server).
  interface RtkConfig {
    receiverModel: string;
    antennaHeightM: number;
    ntripHost: string;
    ntripPort: number;
    ntripMountpoint: string;
    ntripUsername: string;
    ntripPassword: string;
    requiredFix: 'any' | 'float' | 'fixed';
    maxHRMSm: number;
  }
  const RTK_CONFIG_KEY = 'markstone:rtk:config:v1';
  const DEFAULT_RTK_CONFIG: RtkConfig = {
    receiverModel: '',
    antennaHeightM: 2.0,
    ntripHost: '',
    ntripPort: 2101,
    ntripMountpoint: '',
    ntripUsername: '',
    ntripPassword: '',
    requiredFix: 'fixed',
    maxHRMSm: 0.03,
  };
  const [rtkConfig, setRtkConfigState] = useState<RtkConfig>(() => {
    if (typeof window === 'undefined') return DEFAULT_RTK_CONFIG;
    try {
      const raw = window.localStorage.getItem(RTK_CONFIG_KEY);
      if (!raw) return DEFAULT_RTK_CONFIG;
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_RTK_CONFIG, ...parsed } as RtkConfig;
    } catch {
      return DEFAULT_RTK_CONFIG;
    }
  });
  const [rtkPassVisible, setRtkPassVisible] = useState(false);
  const [rtkConfigOpen, setRtkConfigOpen] = useState(false);
  const setRtkConfig = (patch: Partial<RtkConfig>) =>
    setRtkConfigState((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(RTK_CONFIG_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  const lastWalkPtRef = useRef<Position | null>(null);
  const serialReaderRef = useRef<ReadableStreamDefaultReader<string> | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const geoUnsubRef = useRef<(() => void) | null>(null);
  const geoSubIdRef = useRef(`field-capture-${Math.random().toString(36).slice(2, 9)}`);
  const sampleIdRef = useRef(1);
  const startTimeRef = useRef(0);

  const gnssEval = useMemo(
    () => evaluateGnssWindow(gnssSamples, gnssGateM),
    [gnssSamples, gnssGateM]
  );

  const stopGnssSession = () => {
    setGnssRunning(false);
    setWalkTrackActive(false);
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    if (geoUnsubRef.current) {
      geoUnsubRef.current();
      geoUnsubRef.current = null;
    }
    if (serialReaderRef.current) {
      serialReaderRef.current.cancel().catch(() => {});
      serialReaderRef.current = null;
      setSerialStatus(null);
    }
  };

  useEffect(() => () => stopGnssSession(), []);

  const handleAttachCornerPhoto = async (
    cornerKey: string,
    file: File | undefined
  ) => {
    if (!file) return;
    const blobKey = `corner-photo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    await putOfflineBlob({
      key: blobKey,
      fileName: file.name,
      mimeType: file.type || 'image/jpeg',
      sizeBytes: file.size,
      blob: file,
      savedAtUtc: new Date().toISOString(),
    });
    setCornerEvidence((prev) => ({
      ...prev,
      [cornerKey]: {
        monumentTag: prev[cornerKey]?.monumentTag ?? 'Concrete Beacon',
        photoName: file.name,
        blobKey,
      },
    }));
  };

  const startWebSerialNmea = async () => {
    const navSerial = (navigator as unknown as { serial?: { requestPort: () => Promise<{ open: (opts: { baudRate: number }) => Promise<void>; readable: ReadableStream<Uint8Array> | null }> } }).serial;
    if (!navSerial) {
      setGnssError(
        'Web Serial API is unavailable in this browser (requires Chromium desktop over HTTPS). Use Training Simulator or Live Device GPS.'
      );
      setGnssRunning(false);
      return;
    }
    try {
      const port = await navSerial.requestPort();
      await port.open({ baudRate: 9600 });
      setSerialStatus('Connected to external NMEA receiver @ 9600 baud');
      if (!port.readable) return;
      const decoder = new TextDecoderStream();
      port.readable.pipeTo(decoder.writable as unknown as WritableStream<Uint8Array>).catch(() => {});
      const reader = decoder.readable.getReader();
      serialReaderRef.current = reader;
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
          const fix = parseNmeaSentence(line);
          if (fix && fix.valid) {
            const now = performance.now();
            const sample: GnssSample = {
              id: sampleIdRef.current++,
              lon: fix.lon,
              lat: fix.lat,
              reportedRadiusM: fix.estimatedAccuracyM,
              timestampMs: Date.now(),
              elapsedMs: now - startTimeRef.current,
            };
            setGnssSamples((prev) => [...prev.slice(-14), sample]);
          }
        }
      }
    } catch (err) {
      setGnssError(err instanceof Error ? err.message : 'External serial receiver disconnected.');
      stopGnssSession();
    }
  };

  const startGnssSession = () => {
    stopGnssSession();
    setGnssError(null);
    setGnssSamples([]);
    startTimeRef.current = performance.now();
    setGnssRunning(true);

    if (gnssSource === 'serial') {
      void startWebSerialNmea();
      return;
    }

    if (gnssSource === 'device') {
      geoUnsubRef.current = sharedGeolocationController.subscribeWatch({
        id: geoSubIdRef.current,
        onFix: (fix) => {
          const now = performance.now();
          const pt: Position = [fix.lng, fix.lat];
          const sample: GnssSample = {
            id: sampleIdRef.current++,
            lon: pt[0],
            lat: pt[1],
            reportedRadiusM: fix.accuracyM,
            timestampMs: fix.timestampMs,
            elapsedMs: now - startTimeRef.current,
          };
          setGnssSamples((prev) => [...prev.slice(-14), sample]);
          if (walkTrackActive && fix.accuracyM <= gnssGateM) {
            const last = lastWalkPtRef.current;
            if (!last || computeGeodesicLeg(last, pt).distanceM >= walkMinDistM) {
              lastWalkPtRef.current = pt;
              addCornerToActiveRing([Number(pt[0].toFixed(7)), Number(pt[1].toFixed(7))], 'gps');
            }
          }
        },
        onError: (failure) => {
          setGnssError(
            `${failure.title}: ${failure.detail} Non-GPS modes (Draw, Manual/UTM, Traverse) remain usable.`
          );
          stopGnssSession();
        },
      });
    } else {
      // Synthetic 1 Hz stationary receiver harness for training & GPS04 verification
      let tick = 0;
      simTimerRef.current = window.setInterval(() => {
        tick++;
        const now = performance.now();
        const isSpike = simInjectSpike && tick % 4 === 0;
        const jitterDeg = isSpike ? 0.000045 : 0.000007;
        const dLon = (Math.random() - 0.5) * 2 * jitterDeg;
        const dLat = (Math.random() - 0.5) * 2 * jitterDeg;
        const sample: GnssSample = {
          id: sampleIdRef.current++,
          lon: simTarget[0] + dLon,
          lat: simTarget[1] + dLat,
          reportedRadiusM: isSpike ? gnssGateM * 0.9 : 2.1 + Math.random() * 1.4,
          timestampMs: Date.now(),
          elapsedMs: now - startTimeRef.current,
        };
        setGnssSamples((prev) => [...prev.slice(-14), sample]);
      }, 950);
    }
  };

  const handleCommitGnssCorner = () => {
    if (gnssEval.state !== 'ready' || !gnssEval.center) return;
    addCornerToActiveRing(
      [Number(gnssEval.center[0].toFixed(7)), Number(gnssEval.center[1].toFixed(7))],
      'gps'
    );
    // Shift simulator target to next corner automatically for fluid training demo
    if (gnssSource === 'simulator') {
      const nextStep = [
        [32.5858, 0.3452],
        [32.5858, 0.3461],
        [32.5849, 0.3461],
        [32.5849, 0.3452],
      ] as Position[];
      const count = draft.parts[draft.activePart]?.[draft.activeRing]?.length ?? 0;
      setSimTarget(nextStep[(count + 1) % nextStep.length]);
    }
    // GPS06: Never reuse an accepted window — restart fresh occupation
    stopGnssSession();
    setGnssSamples([]);
  };

  // Live validation & geodesic preview of current draft
  const liveBuild = useMemo(() => {
    const hasAnyPoly = draft.parts.some((p) => p[0] && p[0].length >= 3);
    if (!hasAnyPoly) return null;
    return buildRevisionFromParts({
      alias: alias.trim() || 'Draft local plot',
      parts: draft.parts,
      methods: draft.methods,
      parcelId: editingParcel?.revision.parcelId,
      baseRevisionId: editingParcel?.revision.revisionId ?? null,
    });
  }, [draft, alias, editingParcel]);

  const neighboringParcels = useMemo(
    () =>
      existingParcels.filter(
        (p) => !p.metadata?.archived && p.id !== editingParcel?.id
      ),
    [existingParcels, editingParcel?.id]
  );

  const draftOverlapFindings = useMemo(() => {
    if (!liveBuild || !liveBuild.analysis.valid || neighboringParcels.length === 0) return [];
    const candidate: LocalParcelRecord = {
      id: '__draft__',
      origin: 'local-draft',
      sourceLabel: 'Draft',
      revision: liveBuild.revision,
      history: [liveBuild.revision],
    };
    return detectPortfolioOverlaps([candidate, ...neighboringParcels]).filter(
      (f) => f.parcelAId === '__draft__' || f.parcelBId === '__draft__'
    );
  }, [liveBuild, neighboringParcels]);

  const activeRingPoints = draft.parts[draft.activePart]?.[draft.activeRing] ?? [];

  // Interactive Draft SVG Canvas viewport
  const svgRef = useRef<SVGSVGElement | null>(null);
  const CANVAS_W = 720;
  const CANVAS_H = 480;

  const canvasBounds = useMemo(() => {
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    draft.parts.forEach((poly) =>
      poly.forEach((ring) =>
        ring.forEach(([lon, lat]) => {
          minLon = Math.min(minLon, lon);
          maxLon = Math.max(maxLon, lon);
          minLat = Math.min(minLat, lat);
          maxLat = Math.max(maxLat, lat);
        })
      )
    );
    if (mode === 'traverse' && traverseSolution) {
      traverseSolution.points.forEach(([lon, lat]) => {
        minLon = Math.min(minLon, lon);
        maxLon = Math.max(maxLon, lon);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
      });
    }
    if (!Number.isFinite(minLon)) {
      return {
        minLon: INITIAL_CENTER[0] - 0.001,
        maxLon: INITIAL_CENTER[0] + 0.001,
        minLat: INITIAL_CENTER[1] - 0.0007,
        maxLat: INITIAL_CENTER[1] + 0.0007,
      };
    }
    const padLon = Math.max((maxLon - minLon) * 0.35, 0.0004);
    const padLat = Math.max((maxLat - minLat) * 0.35, 0.0004);
    return {
      minLon: minLon - padLon,
      maxLon: maxLon + padLon,
      minLat: minLat - padLat,
      maxLat: maxLat + padLat,
    };
  }, [draft, mode, traverseSolution]);

  const toScreen = (pt: Position): [number, number] => {
    const spanLon = Math.max(canvasBounds.maxLon - canvasBounds.minLon, 0.0005);
    const spanLat = Math.max(canvasBounds.maxLat - canvasBounds.minLat, 0.0005);
    const midLat = (canvasBounds.minLat + canvasBounds.maxLat) / 2;
    const cosL = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
    const scale = Math.min((CANVAS_W * 0.86) / (spanLon * cosL), (CANVAS_H * 0.86) / spanLat);
    const cx = (canvasBounds.minLon + canvasBounds.maxLon) / 2;
    const cy = (canvasBounds.minLat + canvasBounds.maxLat) / 2;
    return [
      CANVAS_W / 2 + (pt[0] - cx) * cosL * scale,
      CANVAS_H / 2 - (pt[1] - cy) * scale,
    ];
  };

  const screenToGeo = (sx: number, sy: number): Position => {
    const spanLon = Math.max(canvasBounds.maxLon - canvasBounds.minLon, 0.0005);
    const spanLat = Math.max(canvasBounds.maxLat - canvasBounds.minLat, 0.0005);
    const midLat = (canvasBounds.minLat + canvasBounds.maxLat) / 2;
    const cosL = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
    const scale = Math.min((CANVAS_W * 0.86) / (spanLon * cosL), (CANVAS_H * 0.86) / spanLat);
    const cx = (canvasBounds.minLon + canvasBounds.maxLon) / 2;
    const cy = (canvasBounds.minLat + canvasBounds.maxLat) / 2;
    return [
      Number((cx + (sx - CANVAS_W / 2) / (cosL * scale)).toFixed(7)),
      Number((cy - (sy - CANVAS_H / 2) / scale).toFixed(7)),
    ];
  };

  const handleCanvasClick: React.MouseEventHandler<SVGSVGElement> = (e) => {
    if (mode !== 'draw') return;
    if (draggingVertexRef.current?.moved) {
      draggingVertexRef.current = null;
      return;
    }
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const sy = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    const geo = screenToGeo(sx, sy);
    addCornerToActiveRing(geo, 'map');
  };

  const handleVertexPointerDown = (
    e: React.PointerEvent,
    partIdx: number,
    ringIdx: number,
    vertexIdx: number,
    pt: Position
  ) => {
    if (mode !== 'draw') return;
    e.stopPropagation();
    // Snapshot undo state before dragging begins
    setUndoStack((stack) => [...stack.slice(-30), draft]);
    setRedoStack([]);
    draggingVertexRef.current = {
      partIdx,
      ringIdx,
      vertexIdx,
      originPt: pt,
      moved: false,
    };
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove: React.PointerEventHandler<SVGSVGElement> = (e) => {
    const drag = draggingVertexRef.current;
    if (!drag || mode !== 'draw') return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const sy = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    const nextPt = screenToGeo(sx, sy);
    drag.moved = true;
    const leg = computeGeodesicLeg(drag.originPt, nextPt);
    setDisplacementNote(
      `Moved corner #${drag.vertexIdx + 1} by ${formatLength(leg.distanceM, lengthUnit)} (manual revision; Undo restores original).`
    );
    setDraft((prev) => ({
      ...prev,
      parts: prev.parts.map((poly, pIdx) =>
        pIdx === drag.partIdx
          ? poly.map((ring, rIdx) =>
              rIdx === drag.ringIdx
                ? ring.map((v, vIdx) => (vIdx === drag.vertexIdx ? nextPt : v))
                : ring
            )
          : poly
      ),
      methods: Array.from(new Set([...prev.methods, 'manual'])),
    }));
  };

  const handleCanvasPointerUp: React.PointerEventHandler<SVGSVGElement> = () => {
    if (draggingVertexRef.current && !draggingVertexRef.current.moved) {
      draggingVertexRef.current = null;
    }
  };

  const handleReorderCorner = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= activeRingPoints.length) return;
    commitDraft((prev) => ({
      ...prev,
      parts: prev.parts.map((poly, pIdx) =>
        pIdx === prev.activePart
          ? poly.map((ring, rIdx) => {
              if (rIdx !== prev.activeRing) return ring;
              const copy = [...ring];
              const tmp = copy[idx];
              copy[idx] = copy[target];
              copy[target] = tmp;
              return copy;
            })
          : poly
      ),
    }));
  };

  const handleSaveInlineVertexEdit = (idx: number) => {
    const lon = Number(editLon);
    const lat = Number(editLat);
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      return;
    }
    const orig = activeRingPoints[idx];
    const nextPt: Position = [lon, lat];
    if (orig) {
      const movedM = computeGeodesicLeg(orig, nextPt).distanceM;
      setDisplacementNote(
        `Edited corner #${idx + 1} (displacement ${formatLength(movedM, lengthUnit)}).`
      );
    }
    commitDraft((prev) => ({
      ...prev,
      parts: prev.parts.map((poly, pIdx) =>
        pIdx === prev.activePart
          ? poly.map((ring, rIdx) =>
              rIdx === prev.activeRing
                ? ring.map((v, vIdx) => (vIdx === idx ? nextPt : v))
                : ring
            )
          : poly
      ),
      methods: Array.from(new Set([...prev.methods, 'manual'])),
    }));
    setEditingVertexIdx(null);
  };

  const handleSave = () => {
    if (!liveBuild || !liveBuild.analysis.valid) return;
    const finalRevision = liveBuild.revision;
    const updatedRecord: LocalParcelRecord = editingParcel
      ? {
          ...editingParcel,
          origin: editingParcel.origin === 'synthetic-fixture' ? 'local-draft' : editingParcel.origin,
          revision: finalRevision,
          history: [...editingParcel.history, finalRevision],
          metadata: {
            ...editingParcel.metadata,
            reference: reference.trim() || undefined,
            location: location.trim() || undefined,
            tenure: tenure || undefined,
          },
        }
      : {
          id: finalRevision.parcelId,
          origin: 'local-draft',
          sourceLabel: 'Captured locally on device',
          revision: finalRevision,
          history: [finalRevision],
          metadata: {
            reference: reference.trim() || undefined,
            location: location.trim() || undefined,
            tenure: tenure || undefined,
          },
        };
    clearDraftCheckpoint();
    onSaveParcel(updatedRecord, Boolean(editingParcel));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] gap-4 h-full">
      {/* Left: Interactive Field Capture Canvas & Status Strip */}
      <div className="flex flex-col bg-white border border-ms-border rounded-lg overflow-hidden">
        {/* Mode Bar & Undo/Redo */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-ms-border">
          <div className="flex items-center gap-1 p-0.5 bg-ms-surface-secondary rounded-md" role="tablist">
            {(
              [
                { id: 'draw', label: 'Draw Plan', icon: Crosshair },
                { id: 'manual', label: 'Manual / UTM', icon: MapPin },
                { id: 'traverse', label: 'Traverse', icon: Navigation },
                { id: 'gnss', label: 'GNSS Gate', icon: Radio },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    mode === m.id
                      ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                      : 'text-ms-ink hover:text-ms-ink'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {m.label}
                </button>
              );
            })}
            {onStartRemoteSatellitePlot && (
              <button
                type="button"
                onClick={onStartRemoteSatellitePlot}
                title="Open live satellite imagery to create points & edges directly over visible plots and save as a plot"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 bg-ms-brand/10 text-ms-link hover:bg-ms-brand hover:text-ms-brand-fg transition-colors"
              >
                <Globe className="w-3.5 h-3.5" />
                Plot from Satellite
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-ms-border text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Undo
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-ms-border text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 whitespace-nowrap"
            >
              <Redo2 className="w-3.5 h-3.5" />
              Redo
            </button>
          </div>
        </div>

        {/* Crash-safe draft recovery banner (UX05) */}
        {recoverableDraft && (
          <div className="px-4 py-2 bg-ms-brand-subtle border-b border-ms-brand/25 text-xs text-ms-ink flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Unsaved local draft found</strong> from{' '}
              {recoverableDraft.savedAt.slice(0, 19).replace('T', ' ')} UTC.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft({
                    parts: recoverableDraft.parts,
                    activePart: recoverableDraft.activePart,
                    activeRing: recoverableDraft.activeRing,
                    methods: recoverableDraft.methods,
                  });
                  setAlias(recoverableDraft.alias);
                  setReference(recoverableDraft.reference);
                  setLocation(recoverableDraft.location);
                  setTenure(recoverableDraft.tenure as PropertyMetadata['tenure']);
                  setRecoverableDraft(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-ms-brand text-ms-brand-fg font-semibold font-medium"
              >
                <RotateCcw className="w-3 h-3" />
                Restore Draft
              </button>
              <button
                type="button"
                onClick={() => {
                  clearDraftCheckpoint();
                  setRecoverableDraft(null);
                }}
                className="px-2.5 py-1 rounded border border-ms-border bg-white text-ms-ink"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Displacement notice after vertex drag/edit (UX03) */}
        {displacementNote && (
          <div className="px-4 py-1.5 bg-ms-info-subtle border-b border-ms-border text-[11px] text-ms-ink flex items-center justify-between gap-2">
            <span>{displacementNote}</span>
            <button
              type="button"
              onClick={() => setDisplacementNote(null)}
              className="underline font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Overlap prevention banner whenever draft boundary encroaches on an existing plot */}
        {draftOverlapFindings.length > 0 && (
          <div className="px-4 py-2 bg-ms-warning-subtle text-ms-warning text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Plot Overlap Detected:</strong> {draftOverlapFindings[0].detail} Adjust corners
              outside neighboring plot boundaries unless intentionally recording an easement or overlay.
            </span>
          </div>
        )}

        {/* Simulation disclosure banner if GNSS training simulator is active */}
        {mode === 'gnss' && gnssSource === 'simulator' && (
          <div className="px-4 py-2 bg-ms-warning-subtle border-b border-ms-border text-xs text-ms-ink flex items-center justify-between gap-2">
            <span>
              <strong>Training Simulator Active:</strong> Synthetic 1 Hz fixes for testing the GPS04
              medoid screening gate. Switch to Live Device Geolocation for real sensor input.
            </span>
          </div>
        )}

        {/* Interactive SVG Drawing & Occupation Canvas */}
        <div className="relative flex-1 min-h-[380px] bg-ms-canvas">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            onClick={handleCanvasClick}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerLeave={handleCanvasPointerUp}
            className={`w-full h-full block ${mode === 'draw' ? 'cursor-crosshair' : 'cursor-default'}`}
            role="img"
            aria-label="Field capture drafting plan"
          >
            {/* Subtle survey grid */}
            <defs>
              <pattern id="fieldGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#dce5df" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width={CANVAS_W} height={CANVAS_H} fill="url(#fieldGrid)" />

            {/* Subtle neighboring parcels context so surveyors avoid drawing plots on top of existing plots */}
            {neighboringParcels.map((np) => {
              const npParts = normalizeGeometryToParts(np.revision.geometry);
              return (
                <g key={`ctx-${np.id}`} opacity={0.65} pointerEvents="none">
                  {npParts.map((poly, pIdx) => {
                    const d = poly
                      .map((ring) => {
                        const pts = ring.map((pt) => toScreen(pt).map((n) => n.toFixed(1)).join(','));
                        return `M ${pts.join(' L ')} Z`;
                      })
                      .join(' ');
                    const extPts = (poly[0] ?? []).slice(0, -1).map((pt) => toScreen(pt));
                    const cx = extPts.reduce((s, p) => s + p[0], 0) / Math.max(1, extPts.length);
                    const cy = extPts.reduce((s, p) => s + p[1], 0) / Math.max(1, extPts.length);
                    return (
                      <g key={`ctx-${np.id}-${pIdx}`}>
                        <path
                          d={d}
                          fill="rgba(100, 116, 139, 0.08)"
                          fillRule="evenodd"
                          stroke="#94a3b8"
                          strokeWidth={1.25}
                          strokeDasharray="4 4"
                        />
                        {pIdx === 0 && cx > 20 && cx < CANVAS_W - 20 && cy > 16 && cy < CANVAS_H - 16 && (
                          <text
                            x={cx}
                            y={cy}
                            textAnchor="middle"
                            fontSize={9.5}
                            fill="#64748b"
                          >
                            {np.revision.alias}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {/* Render draft polygons & holes */}
            {draft.parts.map((poly, pIdx) => {
              const ext = poly[0] ?? [];
              const closedPath = poly
                .filter((r) => r.length >= 3)
                .map((r) => {
                  const pts = r.map((pt) => toScreen(pt).map((n) => n.toFixed(1)).join(','));
                  return `M ${pts.join(' L ')} Z`;
                })
                .join(' ');

              return (
                <g key={`draft-part-${pIdx}`}>
                  {closedPath && (
                    <path
                      d={closedPath}
                      fill={
                        liveBuild && !liveBuild.analysis.valid
                          ? 'rgba(185, 28, 28, 0.14)'
                          : 'rgba(29, 78, 216, 0.15)'
                      }
                      fillRule="evenodd"
                      stroke={liveBuild && !liveBuild.analysis.valid ? '#b91c1c' : '#1d4ed8'}
                      strokeWidth={2.25}
                      strokeLinejoin="round"
                    />
                  )}
                  {/* Draw open polyline if < 3 points */}
                  {ext.length >= 2 && ext.length < 3 && (
                    <polyline
                      points={ext.map((pt) => toScreen(pt).join(',')).join(' ')}
                      fill="none"
                      stroke="#1d4ed8"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                    />
                  )}
                  {/* Dashed exclusion hole outlines */}
                  {poly.slice(1).map((hole, hIdx) => {
                    if (hole.length < 2) return null;
                    const pts = hole.map((pt) => toScreen(pt).join(','));
                    return (
                      <path
                        key={`h-${hIdx}`}
                        d={`M ${pts.join(' L ')}${hole.length >= 3 ? ' Z' : ''}`}
                        fill="none"
                        stroke="#b45309"
                        strokeWidth={2}
                        strokeDasharray="6 3"
                      />
                    );
                  })}
                  {/* Numbered corner vertices (draggable in Draw mode) */}
                  {poly.map((ring, rIdx) =>
                    ring.map((pt, vIdx) => {
                      const [vx, vy] = toScreen(pt);
                      const isActiveRing = pIdx === draft.activePart && rIdx === draft.activeRing;
                      return (
                        <g
                          key={`v-${pIdx}-${rIdx}-${vIdx}`}
                          onPointerDown={(e) => handleVertexPointerDown(e, pIdx, rIdx, vIdx, pt)}
                          className={mode === 'draw' ? 'cursor-move' : 'cursor-default'}
                        >
                          <circle
                            cx={vx}
                            cy={vy}
                            r={isActiveRing ? 10 : 7.5}
                            fill="#ffffff"
                            stroke={rIdx === 0 ? '#1d4ed8' : '#b45309'}
                            strokeWidth={isActiveRing ? 2.25 : 1.5}
                          />
                          <text
                            x={vx}
                            y={vy + 3.5}
                            textAnchor="middle"
                            fontSize={9.5}
                            fontWeight={600}
                            fill="#0f172a"
                            className="font-mono pointer-events-none select-none"
                          >
                            {vIdx + 1}
                          </text>
                        </g>
                      );
                    })
                  )}
                </g>
              );
            })}

            {/* Traverse preview overlay */}
            {mode === 'traverse' && traverseSolution && traverseSolution.points.length >= 2 && (
              <g>
                <polyline
                  points={traverseSolution.points.map((pt) => toScreen(pt).join(',')).join(' ')}
                  fill="none"
                  stroke="#334155"
                  strokeWidth={2.5}
                  strokeDasharray="7 4"
                />
                {useBowditch && traverseSolution.adjustedPoints.length >= 3 && (
                  <polygon
                    points={traverseSolution.adjustedPoints
                      .map((pt) => toScreen(pt).join(','))
                      .join(' ')}
                    fill="rgba(29, 78, 216, 0.14)"
                    stroke="#1d4ed8"
                    strokeWidth={2}
                  />
                )}
              </g>
            )}

            {/* GNSS Occupation live scatter & medoid target */}
            {mode === 'gnss' &&
              gnssSamples.map((s) => {
                const [sx, sy] = toScreen([s.lon, s.lat]);
                const isInlier = gnssEval.inlierSampleIds.has(s.id);
                return (
                  <circle
                    key={s.id}
                    cx={sx}
                    cy={sy}
                    r={4}
                    fill={isInlier ? '#1d4ed8' : '#b91c1c'}
                    opacity={0.75}
                  />
                );
              })}
            {mode === 'gnss' && gnssEval.center && (() => {
              const [cx, cy] = toScreen(gnssEval.center);
              return (
                <g>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={16}
                    fill="rgba(29, 78, 216, 0.12)"
                    stroke="#1d4ed8"
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                  />
                  <circle cx={cx} cy={cy} r={5} fill="#1d4ed8" stroke="#ffffff" strokeWidth={2} />
                </g>
              );
            })()}
          </svg>

          {/* Top-left Mode Guidance Overlay */}
          <div className="absolute top-3 left-3 px-3 py-1.5 rounded-md bg-white/95 border border-ms-border text-xs text-ms-ink">
            {mode === 'draw' && (
              <span>
                Click anywhere on the plan to append corners to{' '}
                <strong>
                  Part {draft.activePart + 1} ·{' '}
                  {draft.activeRing === 0 ? 'Exterior' : `Hole ${draft.activeRing}`}
                </strong>
                .
              </span>
            )}
            {mode === 'manual' && <span>Enter exact WGS84 DD, DMS, or UTM coordinates on the right.</span>}
            {mode === 'traverse' && (
              <span>Geodesic direct traverse preview · Blue dashed = raw, Green = adjusted.</span>
            )}
            {mode === 'gnss' && <span>{gnssEval.reason}</span>}
          </div>

          {/* Top-right North Indicator */}
          <div className="absolute top-3 right-3 px-2.5 py-1.5 rounded-md bg-white/95 border border-ms-border text-[11px] font-mono text-ms-ink flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-ms-link" />
            <span>True North · WGS84</span>
          </div>
        </div>

        {/* Bottom Field Readout Bar (UX02) */}
        <div className="px-4 py-3 border-t border-ms-border bg-white flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-5">
            <div>
              <div className="text-ms-muted">Active Target</div>
              <div className="font-medium text-ms-ink">
                Part {draft.activePart + 1} ·{' '}
                {draft.activeRing === 0 ? 'Exterior' : `Hole ${draft.activeRing}`} (
                {activeRingPoints.length} pts)
              </div>
            </div>
            <div>
              <div className="text-ms-muted">Net Area</div>
              <div className="font-mono font-semibold tabular-nums text-ms-ink">
                {liveBuild?.analysis.computedMetrics
                  ? formatArea(liveBuild.analysis.computedMetrics.netM2, areaUnit)
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-ms-muted">Outer Perimeter</div>
              <div className="font-mono font-medium tabular-nums text-ms-ink">
                {liveBuild?.analysis.computedMetrics
                  ? formatLength(liveBuild.analysis.computedMetrics.outerM, lengthUnit)
                  : '—'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {editingParcel && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="px-3 py-2 text-xs font-medium rounded-md border border-ms-border text-ms-ink hover:bg-ms-surface-hover"
              >
                Cancel Edit
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={!liveBuild || !liveBuild.analysis.valid}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {editingParcel ? 'Save New Revision' : 'Save Plot Locally'}
            </button>
          </div>
        </div>
      </div>

      {/* Right: Capture Controls, Multipart Hierarchy & Ring Editor */}
      <div className="flex flex-col bg-white border border-ms-border rounded-lg overflow-hidden">
        <div className="flex-1 overflow-y-auto divide-y divide-ms-border">
          {/* Plot Identity & Metadata */}
          <div className="p-4 space-y-2.5">
            <div className="text-xs font-semibold text-ms-ink">
              {editingParcel ? 'Editing Saved Parcel (Creates Immutable Revision)' : 'New Offline Parcel'}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="col-span-2 space-y-1">
                <span className="text-ms-secondary">Parcel Alias</span>
                <input
                  type="text"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                  placeholder="e.g. North Orchard Block B"
                  className="w-full px-2.5 py-1.5 border border-ms-border rounded-md focus:outline-none focus:ring-2 focus:ring-ms-brand"
                />
              </label>
              <label className="space-y-1">
                <span className="text-ms-secondary">Plot Reference</span>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="e.g. BLK-14 / PLT-8"
                  className="w-full px-2.5 py-1.5 border border-ms-border rounded-md"
                />
              </label>
              <label className="space-y-1">
                <span className="text-ms-secondary">Tenure (optional)</span>
                <select
                  value={tenure ?? ''}
                  onChange={(e) => setTenure(e.target.value as PropertyMetadata['tenure'])}
                  className="w-full px-2 py-1.5 border border-ms-border rounded-md bg-white"
                >
                  <option value="">Unspecified</option>
                  <option value="Customary">Customary</option>
                  <option value="Freehold">Freehold</option>
                  <option value="Mailo">Mailo</option>
                  <option value="Leasehold">Leasehold</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label className="col-span-2 space-y-1">
                <span className="text-ms-secondary">Location Description</span>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="District, Subcounty, Parish or Village"
                  className="w-full px-2.5 py-1.5 border border-ms-border rounded-md"
                />
              </label>
            </div>
          </div>

          {/* Part & Exclusion Hole Hierarchy (UX05) */}
          <div className="p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ms-ink inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-ms-muted" />
                Parts & Exclusions
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    commitDraft((prev) => ({
                      ...prev,
                      parts: [...prev.parts, [[]]],
                      activePart: prev.parts.length,
                      activeRing: 0,
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-ms-border hover:bg-ms-surface-hover text-[11px] font-medium whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  Part
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitDraft((prev) => {
                      const targetPart = prev.parts[prev.activePart];
                      if (!targetPart) return prev;
                      const nextParts = prev.parts.map((p, idx) =>
                        idx === prev.activePart ? [...p, []] : p
                      );
                      return {
                        ...prev,
                        parts: nextParts,
                        activeRing: targetPart.length,
                      };
                    })
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-ms-border bg-ms-warning-subtle text-ms-warning hover:bg-ms-surface-hover text-[11px] font-medium whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  Exclusion Hole
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {draft.parts.map((poly, pIdx) => (
                <div key={`hier-${pIdx}`} className="space-y-1">
                  {poly.map((ring, rIdx) => {
                    const isActive = pIdx === draft.activePart && rIdx === draft.activeRing;
                    return (
                      <div
                        key={`hier-${pIdx}-${rIdx}`}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-md border ${
                          isActive
                            ? 'bg-ms-brand-subtle border-ms-brand/40 text-ms-ink font-medium'
                            : 'bg-white border-ms-border text-ms-ink'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, activePart: pIdx, activeRing: rIdx }))
                          }
                          className="text-left flex-1 truncate"
                        >
                          Part {pIdx + 1} · {rIdx === 0 ? 'Exterior ring' : `Exclusion hole ${rIdx}`}{' '}
                          <span className="font-mono text-ms-muted">({ring.length} pts)</span>
                        </button>
                        {(draft.parts.length > 1 || rIdx > 0) && (
                          <button
                            type="button"
                            onClick={() =>
                              commitDraft((prev) => {
                                if (rIdx === 0) {
                                  const nextParts = prev.parts.filter((_, idx) => idx !== pIdx);
                                  return {
                                    ...prev,
                                    parts: nextParts.length > 0 ? nextParts : [[[]]],
                                    activePart: 0,
                                    activeRing: 0,
                                  };
                                }
                                const nextParts = prev.parts.map((p, idx) =>
                                  idx === pIdx ? p.filter((_, ri) => ri !== rIdx) : p
                                );
                                return { ...prev, parts: nextParts, activeRing: 0 };
                              })
                            }
                            className="p-1 text-ms-muted hover:text-ms-error"
                            title="Remove ring"
                            aria-label="Remove ring"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Active Mode Specific Controls */}
          {mode === 'manual' && (
            <form onSubmit={handleAddManualCorner} className="p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ms-ink">Coordinate Entry (CAP04)</span>
                <div className="flex items-center gap-1 bg-ms-surface-secondary p-0.5 rounded">
                  {(
                    [
                      { id: 'dd', label: 'WGS84 DD' },
                      { id: 'dms', label: 'DMS' },
                      { id: 'utm', label: 'UTM' },
                      { id: 'arc1960', label: 'Arc 1960' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setManualCrs(c.id)}
                      className={`px-2 py-0.5 text-[11px] font-medium ${
                        manualCrs === c.id ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {manualCrs === 'dd' && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-ms-secondary">Longitude (°E)</span>
                    <input
                      type="number"
                      step="any"
                      value={lonInput}
                      onChange={(e) => setLonInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-ms-border rounded-md font-mono tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-ms-secondary">Latitude (°N)</span>
                    <input
                      type="number"
                      step="any"
                      value={latInput}
                      onChange={(e) => setLatInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-ms-border rounded-md font-mono tabular-nums"
                    />
                  </label>
                </div>
              )}

              {manualCrs === 'dms' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-4 gap-1.5">
                    <input
                      type="number"
                      value={dmsLatD}
                      onChange={(e) => setDmsLatD(e.target.value)}
                      placeholder="Lat D"
                      className="px-2 py-1.5 border border-ms-border rounded font-mono"
                    />
                    <input
                      type="number"
                      value={dmsLatM}
                      onChange={(e) => setDmsLatM(e.target.value)}
                      placeholder="M"
                      className="px-2 py-1.5 border border-ms-border rounded font-mono"
                    />
                    <input
                      type="number"
                      step="any"
                      value={dmsLatS}
                      onChange={(e) => setDmsLatS(e.target.value)}
                      placeholder="S"
                      className="px-2 py-1.5 border border-ms-border rounded font-mono"
                    />
                    <select
                      value={dmsLatH}
                      onChange={(e) => setDmsLatH(e.target.value as 'N' | 'S')}
                      className="px-2 py-1.5 border border-ms-border rounded bg-white"
                    >
                      <option value="N">N</option>
                      <option value="S">S</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <input
                      type="number"
                      value={dmsLonD}
                      onChange={(e) => setDmsLonD(e.target.value)}
                      placeholder="Lon D"
                      className="px-2 py-1.5 border border-ms-border rounded font-mono"
                    />
                    <input
                      type="number"
                      value={dmsLonM}
                      onChange={(e) => setDmsLonM(e.target.value)}
                      placeholder="M"
                      className="px-2 py-1.5 border border-ms-border rounded font-mono"
                    />
                    <input
                      type="number"
                      step="any"
                      value={dmsLonS}
                      onChange={(e) => setDmsLonS(e.target.value)}
                      placeholder="S"
                      className="px-2 py-1.5 border border-ms-border rounded font-mono"
                    />
                    <select
                      value={dmsLonH}
                      onChange={(e) => setDmsLonH(e.target.value as 'E' | 'W')}
                      className="px-2 py-1.5 border border-ms-border rounded bg-white"
                    >
                      <option value="E">E</option>
                      <option value="W">W</option>
                    </select>
                  </div>
                </div>
              )}

              {manualCrs === 'utm' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-ms-secondary">WGS84 UTM Zone</span>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={utmZone}
                        onChange={(e) => setUtmZone(Number(e.target.value) || 36)}
                        className="w-full px-2.5 py-1.5 border border-ms-border rounded font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-ms-secondary">Hemisphere</span>
                      <select
                        value={utmHemi}
                        onChange={(e) => setUtmHemi(e.target.value as 'N' | 'S')}
                        className="w-full px-2 py-1.5 border border-ms-border rounded bg-white"
                      >
                        <option value="N">North (EPSG:326{String(utmZone).padStart(2, '0')})</option>
                        <option value="S">South (EPSG:327{String(utmZone).padStart(2, '0')})</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-ms-secondary">Easting (m)</span>
                      <input
                        type="number"
                        step="any"
                        value={utmEasting}
                        onChange={(e) => setUtmEasting(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-ms-border rounded font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-ms-secondary">Northing (m)</span>
                      <input
                        type="number"
                        step="any"
                        value={utmNorthing}
                        onChange={(e) => setUtmNorthing(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-ms-border rounded font-mono"
                      />
                    </label>
                  </div>
                  <p className="text-[11px] text-ms-muted">
                    Uses WGS84 Transverse Mercator. Legacy Arc 1960 datum conversions are declined
                    unless authoritative grid parameters are verified (CRS01).
                  </p>
                </div>
              )}

              {manualError && <p className="text-ms-error text-[11px]">{manualError}</p>}

              <button
                type="submit"
                className="w-full py-2 px-3 rounded-md bg-ms-brand text-ms-brand-fg font-semibold font-medium hover:bg-ms-brand-hover"
              >
                Append Corner to Active Ring
              </button>
            </form>
          )}

          {mode === 'traverse' && (
            <div className="p-4 space-y-3 text-xs">
              <div className="font-semibold text-ms-ink">
                Bearing & Distance Traverse (CAP05)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-ms-secondary">Start Lon</span>
                  <input
                    type="number"
                    step="any"
                    value={travStartLon}
                    onChange={(e) => setTravStartLon(e.target.value)}
                    className="w-full px-2 py-1 border border-ms-border rounded font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Start Lat</span>
                  <input
                    type="number"
                    step="any"
                    value={travStartLat}
                    onChange={(e) => setTravStartLat(e.target.value)}
                    className="w-full px-2 py-1 border border-ms-border rounded font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-secondary">Declination °</span>
                  <input
                    type="number"
                    step="0.1"
                    value={declinationDeg}
                    onChange={(e) => setDeclinationDeg(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1 border border-ms-border rounded font-mono"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                {travLegs.map((leg, i) => (
                  <div key={leg.id} className="grid grid-cols-[26px_1fr_1fr_28px] gap-1.5 items-center">
                    <span className="font-mono text-ms-muted">L{i + 1}</span>
                    <input
                      type="number"
                      step="0.1"
                      value={leg.bearingDeg}
                      onChange={(e) =>
                        setTravLegs((ls) =>
                          ls.map((l) =>
                            l.id === leg.id ? { ...l, bearingDeg: Number(e.target.value) || 0 } : l
                          )
                        )
                      }
                      aria-label={`Leg ${i + 1} bearing degrees`}
                      className="px-2 py-1 border border-ms-border rounded font-mono"
                    />
                    <input
                      type="number"
                      step="0.1"
                      value={leg.distanceM}
                      onChange={(e) =>
                        setTravLegs((ls) =>
                          ls.map((l) =>
                            l.id === leg.id ? { ...l, distanceM: Number(e.target.value) || 0 } : l
                          )
                        )
                      }
                      aria-label={`Leg ${i + 1} distance metres`}
                      className="px-2 py-1 border border-ms-border rounded font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setTravLegs((ls) => ls.filter((l) => l.id !== leg.id))}
                      className="p-1 text-ms-muted hover:text-ms-error"
                      aria-label="Remove traverse leg"
                      title="Remove traverse leg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setTravLegs((ls) => [
                      ...ls,
                      { id: `l-${Date.now()}`, bearingDeg: 90, distanceM: 50 },
                    ])
                  }
                  className="text-ms-link hover:underline font-medium inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Traverse Leg (Azimuth ° / Metres)
                </button>
              </div>

              {traverseSolution && (
                <div className="p-2.5 rounded-md bg-ms-surface-hover border border-ms-border space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-ms-secondary">Linear Misclosure</span>
                    <span className="font-mono font-semibold tabular-nums text-ms-ink">
                      {traverseSolution.misclosureM.toFixed(3)} m @{' '}
                      {formatBearing(traverseSolution.misclosureBearingDeg)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ms-secondary">Relative Precision</span>
                    <span className="font-mono tabular-nums text-ms-ink">
                      {traverseSolution.precisionRatio}
                    </span>
                  </div>
                  <label className="flex items-center gap-2 pt-1 text-ms-ink">
                    <input
                      type="checkbox"
                      checked={useBowditch}
                      onChange={(e) => setUseBowditch(e.target.checked)}
                    />
                    Apply Bowditch (Compass Rule) closure adjustment
                  </label>
                </div>
              )}

              <button
                type="button"
                onClick={handleApplyTraverse}
                className="w-full py-2 px-3 rounded-md bg-ms-brand text-ms-brand-fg font-semibold font-medium hover:bg-ms-brand-hover"
              >
                Commit Traverse Corners to Active Ring
              </button>
            </div>
          )}

          {mode === 'gnss' && (
            <div className="p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ms-ink">
                  Stationary Occupation Gate (GPS04)
                </span>
                <select
                  value={gnssGateM}
                  onChange={(e) => {
                    setGnssGateM(Number(e.target.value) as 3 | 5 | 10);
                    setGnssSamples([]); // T05: changing threshold clears stale eligibility
                  }}
                  className="border border-ms-border rounded px-2 py-1 bg-white text-[11px]"
                >
                  <option value={3}>3 m Tight Gate</option>
                  <option value={5}>5 m Standard Gate</option>
                  <option value={10}>10 m Relaxed Gate</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-1 p-0.5 bg-ms-surface-secondary">
                <button
                  type="button"
                  onClick={() => {
                    stopGnssSession();
                    setGnssSamples([]);
                    setGnssSource('simulator');
                  }}
                  className={`py-1 text-[11px] font-medium ${
                    gnssSource === 'simulator' ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                  }`}
                >
                  Simulator
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopGnssSession();
                    setGnssSamples([]);
                    setGnssSource('device');
                  }}
                  className={`py-1 text-[11px] font-medium ${
                    gnssSource === 'device' ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                  }`}
                >
                  Device GPS
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopGnssSession();
                    setGnssSamples([]);
                    setGnssSource('serial');
                  }}
                  className={`inline-flex items-center justify-center gap-1 py-1 text-[11px] font-medium ${
                    gnssSource === 'serial' ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                  }`}
                >
                  <Usb className="w-3 h-3" />
                  RTK Serial
                </button>
              </div>

              {serialStatus && (
                <div className="p-2 bg-ms-brand-subtle text-ms-ink text-[11px] font-mono">
                  {serialStatus}
                </div>
              )}

              {gnssSource === 'serial' && (
                <div className="border border-ms-border bg-ms-surface">
                  <button
                    type="button"
                    onClick={() => setRtkConfigOpen((v) => !v)}
                    aria-expanded={rtkConfigOpen}
                    aria-controls="rtk-config-panel"
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-ms-ink hover:bg-ms-surface-hover"
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Radio className="w-3.5 h-3.5 text-ms-link" />
                      RTK Receiver Configuration
                    </span>
                    <span className="text-ms-muted font-mono text-[10px]">
                      {rtkConfig.ntripHost
                        ? `${rtkConfig.ntripHost}:${rtkConfig.ntripPort}/${rtkConfig.ntripMountpoint || '—'}`
                        : 'Not configured'}
                    </span>
                  </button>
                  {rtkConfigOpen && (
                    <div id="rtk-config-panel" className="border-t border-ms-border p-2.5 space-y-2.5 text-[11px]">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-0.5">
                          <span className="text-ms-secondary font-medium">Receiver model</span>
                          <input
                            type="text"
                            value={rtkConfig.receiverModel}
                            onChange={(e) => setRtkConfig({ receiverModel: e.target.value })}
                            placeholder="e.g. Trimble R12i, Emlid RS2+"
                            maxLength={80}
                            className="w-full h-7 px-2 text-[11px] text-ms-ink border border-ms-border"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <span className="text-ms-secondary font-medium">Antenna height (m)</span>
                          <input
                            type="number"
                            step={0.01}
                            min={0}
                            max={10}
                            value={rtkConfig.antennaHeightM}
                            onChange={(e) =>
                              setRtkConfig({
                                antennaHeightM: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full h-7 px-2 text-[11px] text-ms-ink font-mono border border-ms-border"
                          />
                        </label>
                      </div>

                      <div className="pt-1.5 border-t border-ms-border">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wide text-ms-muted mb-1">
                          NTRIP correction stream
                        </div>
                        <div className="grid grid-cols-[1fr_80px] gap-2">
                          <label className="block space-y-0.5">
                            <span className="text-ms-secondary font-medium">Host</span>
                            <input
                              type="text"
                              value={rtkConfig.ntripHost}
                              onChange={(e) => setRtkConfig({ ntripHost: e.target.value.trim() })}
                              placeholder="rtk2go.com"
                              className="w-full h-7 px-2 text-[11px] text-ms-ink font-mono border border-ms-border"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <span className="text-ms-secondary font-medium">Port</span>
                            <input
                              type="number"
                              min={1}
                              max={65535}
                              value={rtkConfig.ntripPort}
                              onChange={(e) =>
                                setRtkConfig({
                                  ntripPort: Math.max(
                                    1,
                                    Math.min(65535, Number(e.target.value) || 2101)
                                  ),
                                })
                              }
                              className="w-full h-7 px-2 text-[11px] text-ms-ink font-mono border border-ms-border"
                            />
                          </label>
                        </div>
                        <div className="grid grid-cols-3 gap-2 mt-2">
                          <label className="block space-y-0.5">
                            <span className="text-ms-secondary font-medium">Mountpoint</span>
                            <input
                              type="text"
                              value={rtkConfig.ntripMountpoint}
                              onChange={(e) =>
                                setRtkConfig({ ntripMountpoint: e.target.value.trim() })
                              }
                              placeholder="KAMP_RTCM"
                              className="w-full h-7 px-2 text-[11px] text-ms-ink font-mono border border-ms-border"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <span className="text-ms-secondary font-medium">Username</span>
                            <input
                              type="text"
                              autoComplete="off"
                              value={rtkConfig.ntripUsername}
                              onChange={(e) =>
                                setRtkConfig({ ntripUsername: e.target.value.trim() })
                              }
                              className="w-full h-7 px-2 text-[11px] text-ms-ink font-mono border border-ms-border"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <span className="text-ms-secondary font-medium">Password</span>
                            <div className="relative">
                              <input
                                type={rtkPassVisible ? 'text' : 'password'}
                                autoComplete="new-password"
                                value={rtkConfig.ntripPassword}
                                onChange={(e) =>
                                  setRtkConfig({ ntripPassword: e.target.value })
                                }
                                className="w-full h-7 pl-2 pr-9 text-[11px] text-ms-ink font-mono border border-ms-border"
                              />
                              <button
                                type="button"
                                onClick={() => setRtkPassVisible((v) => !v)}
                                aria-label={rtkPassVisible ? 'Hide password' : 'Show password'}
                                className="absolute right-0 top-0 h-7 px-1.5 text-[10px] text-ms-secondary hover:text-ms-ink"
                              >
                                {rtkPassVisible ? 'Hide' : 'Show'}
                              </button>
                            </div>
                          </label>
                        </div>
                        <p className="mt-1 text-[10px] text-ms-muted">
                          Credentials stay on this device (not synced to the server). Correction
                          delivery is handled by the receiver itself.
                        </p>
                      </div>

                      <div className="pt-1.5 border-t border-ms-border">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wide text-ms-muted mb-1">
                          Accuracy gate
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block space-y-0.5">
                            <span className="text-ms-secondary font-medium">Required fix</span>
                            <select
                              value={rtkConfig.requiredFix}
                              onChange={(e) =>
                                setRtkConfig({
                                  requiredFix: e.target.value as RtkConfig['requiredFix'],
                                })
                              }
                              className="w-full h-7 px-2 text-[11px] text-ms-ink border border-ms-border"
                            >
                              <option value="fixed">RTK Fixed only</option>
                              <option value="float">RTK Float or Fixed</option>
                              <option value="any">Any fix (dev only)</option>
                            </select>
                          </label>
                          <label className="block space-y-0.5">
                            <span className="text-ms-secondary font-medium">
                              Max horizontal RMS (m)
                            </span>
                            <input
                              type="number"
                              step={0.005}
                              min={0.001}
                              max={1}
                              value={rtkConfig.maxHRMSm}
                              onChange={(e) =>
                                setRtkConfig({
                                  maxHRMSm: Math.max(0.001, Number(e.target.value) || 0.03),
                                })
                              }
                              className="w-full h-7 px-2 text-[11px] text-ms-ink font-mono border border-ms-border"
                            />
                          </label>
                        </div>
                        <p className="mt-1 text-[10px] text-ms-muted">
                          Thresholds inform the capture gate below. Receiver reports (NMEA GGA
                          quality indicator, hRMS) are checked before corner commits.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {gnssSource === 'device' && (
                <div className="p-2 bg-ms-surface-secondary space-y-1.5 text-[11px]">
                  <label className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-ms-ink font-medium">
                      <Footprints className="w-3.5 h-3.5 text-ms-link" />
                      Perimeter Walk-Track Auto-Log
                    </span>
                    <input
                      type="checkbox"
                      checked={walkTrackActive}
                      onChange={(e) => {
                        setWalkTrackActive(e.target.checked);
                        lastWalkPtRef.current = null;
                      }}
                    />
                  </label>
                  {walkTrackActive && (
                    <div className="flex items-center justify-between gap-2 text-ms-secondary">
                      <span>Min distance filter (m)</span>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={walkMinDistM}
                        onChange={(e) => setWalkMinDistM(Math.max(1, Number(e.target.value) || 5))}
                        className="w-16 h-6 px-1.5 font-mono text-right bg-ms-surface"
                      />
                    </div>
                  )}
                </div>
              )}

              {gnssSource === 'simulator' && (
                <label className="flex items-center gap-2 text-[11px] text-ms-secondary">
                  <input
                    type="checkbox"
                    checked={simInjectSpike}
                    onChange={(e) => setSimInjectSpike(e.target.checked)}
                  />
                  Inject periodic 4.5 m multipath outlier spikes (test medoid screening)
                </label>
              )}

              {gnssError && (
                <div className="p-2.5 rounded-md bg-ms-warning-subtle border border-ms-border text-ms-ink text-[11px]">
                  {gnssError}
                </div>
              )}

              {/* Live Quality Metrics Grid */}
              <div className="grid grid-cols-2 gap-2 p-2.5 rounded-md bg-ms-surface-hover border border-ms-border text-[11px]">
                <div>
                  <span className="text-ms-muted">Inliers (≤ 2.5 m)</span>
                  <div className="font-mono font-semibold tabular-nums text-ms-ink">
                    {gnssEval.inlierCount} / {gnssEval.acceptedCount} (
                    {Math.round(gnssEval.inlierRatio * 100)}%)
                  </div>
                </div>
                <div>
                  <span className="text-ms-muted">Window Coverage</span>
                  <div className="font-mono font-semibold tabular-nums text-ms-ink">
                    {gnssEval.coverageSec.toFixed(1)} s / 5.0 s
                  </div>
                </div>
                <div>
                  <span className="text-ms-muted">Median Rep. Radius</span>
                  <div className="font-mono tabular-nums text-ms-ink">
                    {gnssEval.medianRadiusM !== null ? `${gnssEval.medianRadiusM.toFixed(2)} m` : '—'}
                  </div>
                </div>
                <div>
                  <span className="text-ms-muted">Radial RMS / Drift</span>
                  <div className="font-mono tabular-nums text-ms-ink">
                    {gnssEval.radialRmsM !== null
                      ? `${gnssEval.radialRmsM.toFixed(2)} m / ${(gnssEval.endpointDriftM ?? 0).toFixed(2)} m`
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!gnssRunning ? (
                  <button
                    type="button"
                    onClick={startGnssSession}
                    className="flex-1 py-2 px-3 rounded-md border border-ms-brand text-ms-link font-medium hover:bg-ms-brand-subtle"
                  >
                    Start Occupation
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopGnssSession}
                    className="flex-1 py-2 px-3 rounded-md border border-ms-border text-ms-ink font-medium hover:bg-ms-surface-hover"
                  >
                    Stop Session
                  </button>
                )}
                <button
                  type="button"
                  disabled={gnssEval.state !== 'ready'}
                  onClick={handleCommitGnssCorner}
                  className="flex-1 py-2 px-3 rounded-md bg-ms-brand text-ms-brand-fg font-semibold font-medium hover:bg-ms-brand-hover disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Mark Corner #{activeRingPoints.length + 1}
                </button>
              </div>
              <p className="text-[11px] text-ms-muted">
                Screening limits do not guarantee 3 m or 5 m absolute accuracy; a steady cluster may
                remain systematically biased.
              </p>
            </div>
          )}

          {/* Active Ring Vertex List & Validation Feedback */}
          <div className="p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ms-ink">
                Active Ring Vertices ({activeRingPoints.length})
              </span>
              {activeRingPoints.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    commitDraft((prev) => ({
                      ...prev,
                      parts: prev.parts.map((p, pIdx) =>
                        pIdx === prev.activePart
                          ? p.map((r, rIdx) => (rIdx === prev.activeRing ? [] : r))
                          : p
                      ),
                    }))
                  }
                  className="text-[11px] text-ms-error hover:underline"
                >
                  Clear ring
                </button>
              )}
            </div>

            {liveBuild && !liveBuild.analysis.valid && (
              <div className="p-2.5 rounded-md bg-ms-error-subtle border border-ms-border text-ms-error text-[11px] space-y-1">
                <div className="font-medium flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Validation issue — cannot save until resolved:
                </div>
                {liveBuild.analysis.issues
                  .filter((i) => i.severity === 'error')
                  .map((iss, idx) => (
                    <div key={idx}>{iss.message}</div>
                  ))}
              </div>
            )}

            {liveBuild && liveBuild.analysis.valid && (
              <div className="p-2 rounded-md bg-ms-brand-subtle border border-ms-brand/25 text-ms-ink text-[11px] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-ms-link shrink-0" />
                <span>Topology valid · ready to save as canonical WGS84 v1 revision.</span>
              </div>
            )}

            {activeRingPoints.length === 0 ? (
              <p className="text-[11px] text-ms-muted py-3">
                No corners recorded yet. Click on the plan canvas, enter WGS84/UTM coordinates, run
                a traverse, or start a stationary GNSS occupation.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto border border-ms-border rounded-md divide-y divide-ms-border">
                {activeRingPoints.map((pt, idx) => {
                  const utm = wgs84ToUtm(pt[0], pt[1]);
                  const isEditingRow = editingVertexIdx === idx;
                  return (
                    <div
                      key={`${idx}-${pt[0]}-${pt[1]}`}
                      className="px-2.5 py-1.5 text-[11px] hover:bg-ms-surface-hover"
                    >
                      {isEditingRow ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-ms-muted">#{idx + 1}</span>
                          <input
                            type="number"
                            step="any"
                            value={editLon}
                            onChange={(e) => setEditLon(e.target.value)}
                            aria-label={`Corner ${idx + 1} longitude`}
                            className="w-24 px-1.5 py-0.5 border border-ms-border rounded font-mono"
                          />
                          <input
                            type="number"
                            step="any"
                            value={editLat}
                            onChange={(e) => setEditLat(e.target.value)}
                            aria-label={`Corner ${idx + 1} latitude`}
                            className="w-24 px-1.5 py-0.5 border border-ms-border rounded font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveInlineVertexEdit(idx)}
                            aria-label="Apply coordinate edit"
                            className="p-1 text-ms-link hover:bg-ms-brand-subtle rounded"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingVertexIdx(null)}
                            aria-label="Cancel coordinate edit"
                            className="p-1 text-ms-muted hover:text-ms-ink rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-mono tabular-nums text-ms-ink truncate">
                            <span className="text-ms-muted mr-1.5">#{idx + 1}</span>
                            {pt[0].toFixed(6)}, {pt[1].toFixed(6)}
                            <span className="text-ms-muted ml-1.5">
                              ({utm.zone}
                              {utm.hemisphere})
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleReorderCorner(idx, -1)}
                              aria-label={`Move corner ${idx + 1} up`}
                              className="p-1 text-ms-muted hover:text-ms-ink disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeRingPoints.length - 1}
                              onClick={() => handleReorderCorner(idx, 1)}
                              aria-label={`Move corner ${idx + 1} down`}
                              className="p-1 text-ms-muted hover:text-ms-ink disabled:opacity-30"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingVertexIdx(idx);
                                setEditLon(String(pt[0]));
                                setEditLat(String(pt[1]));
                              }}
                              aria-label={`Edit corner ${idx + 1} coordinates`}
                              className="p-1 text-ms-muted hover:text-ms-link"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeCorner(idx)}
                              aria-label={`Remove corner ${idx + 1}`}
                              className="p-1 text-ms-muted hover:text-ms-error"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                      {!isEditingRow && (() => {
                        const cKey = `${draft.activePart}-${draft.activeRing}-${idx}`;
                        const meta = cornerEvidence[cKey];
                        return (
                          <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-ms-muted">
                            <input
                              type="text"
                              value={meta?.monumentTag ?? ''}
                              onChange={(e) =>
                                setCornerEvidence((prev) => ({
                                  ...prev,
                                  [cKey]: { ...prev[cKey], monumentTag: e.target.value },
                                }))
                              }
                              placeholder="Monument tag (e.g. Markstone #1 / Iron Pin)"
                              className="flex-1 h-6 px-1.5 bg-ms-surface-secondary text-ms-ink text-[10.5px]"
                            />
                            <label className="inline-flex items-center gap-1 px-1.5 h-6 bg-ms-surface-secondary text-ms-link cursor-pointer hover:bg-ms-surface-hover shrink-0">
                              <Camera className="w-3 h-3" />
                              <span>{meta?.photoName ? 'Photo Saved' : 'Photo'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  void handleAttachCornerPhoto(cKey, e.target.files?.[0]);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
