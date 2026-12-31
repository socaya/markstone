import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Printer,
  RotateCcw,
  Route,
  Save,
  ShieldAlert,
  Sparkles,
  Truck,
} from 'lucide-react';
import {
  loadPlanningSettingsStore,
  pinPlanningProfileSnapshot,
  STARTER_LAND_USE_CATALOGUE,
} from '../engine/planningSettings';
import {
  buildLinkedChildParcels,
  runGuidedSubdivision,
  type DocumentaryAccessStatus,
  type GuidedProposedLot,
  type GuidedSubdivisionAlternative,
  type OptimisationObjective,
  type SubdivisionSizingMode,
} from '../engine/landSubdivisionEngine';
import { formatArea, formatLength, METRES_PER_FOOT } from '../engine/surveyEngine';
import type { AreaUnit, LengthUnit, LocalParcelRecord } from '../types/parcel';
import { Badge, Button, NoticeBanner } from './ui/DesignSystem';

export type GuidedStepId = 'L01' | 'L02' | 'L03' | 'L04' | 'L05' | 'L06' | 'L07' | 'L08';

const GUIDED_STEPS: Array<{ id: GuidedStepId; label: string }> = [
  { id: 'L01', label: 'L01 Choose land' },
  { id: 'L02', label: 'L02 Set targets' },
  { id: 'L03', label: 'L03 Mark access' },
  { id: 'L04', label: 'L04 Compare plans' },
  { id: 'L05', label: 'L05 Inspect plot' },
  { id: 'L06', label: 'L06 Refine layout' },
  { id: 'L07', label: 'L07 Save proposal' },
  { id: 'L08', label: 'L08 Issue concept' },
];

const DRAFT_STORAGE_KEY = 'markstone_guided_subdivision_drafts_v1';

interface GuidedConfigState {
  useCode: string;
  sizingMode: SubdivisionSizingMode;
  lotWidthFt: number;
  lotDepthFt: number;
  targetCount: number;
  minFrontageM: number;
  roadWidthM: number;
  serviceLaneWidthM: number;
  includeCommercialServiceLane: boolean;
  disconnectRearServiceLaneForTest: boolean;
  entranceSide: 'south' | 'north' | 'west' | 'east';
  entrancesPermitted: boolean;
  entranceDocStatus: DocumentaryAccessStatus;
  publicOpenSpacePct: number;
  objective: OptimisationObjective;
  roadCostPerLinearM: string;
  costCurrency: string;
}

interface SavedConceptDraft {
  id: string;
  name: string;
  savedAtUtc: string;
  parentParcelId: string;
  parentRevisionId: string;
  scenarioId: string;
  strategyLabel: string;
  lotCount: number;
  profileLabel: string;
  config: GuidedConfigState;
}

interface GuidedSubdivisionPanelProps {
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  onSelectParcel: (id: string) => void;
  onCommitLotsToPortfolio?: (records: LocalParcelRecord[], summary: string) => void;
}

function loadSavedDrafts(): SavedConceptDraft[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedConceptDraft[]) : [];
  } catch {
    return [];
  }
}

export const GuidedSubdivisionPanel: React.FC<GuidedSubdivisionPanelProps> = ({
  parcels,
  selectedParcelId,
  areaUnit,
  lengthUnit,
  onSelectParcel,
  onCommitLotsToPortfolio,
}) => {
  const activeParcel = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0] ?? null;
  const planningStore = useMemo(() => loadPlanningSettingsStore(), []);
  const activeProfile = useMemo(
    () =>
      planningStore.profiles.find((p) => p.profileId === planningStore.activeProfileId) ??
      planningStore.profiles[0],
    [planningStore]
  );
  const pinnedSnapshot = useMemo(() => pinPlanningProfileSnapshot(activeProfile), [activeProfile]);

  const [step, setStep] = useState<GuidedStepId>('L01');
  const [config, setConfig] = useState<GuidedConfigState>({
    useCode: 'LU01',
    sizingMode: 'dimensions',
    lotWidthFt: 50,
    lotDepthFt: 100,
    targetCount: 12,
    minFrontageM: 12,
    roadWidthM: 8,
    serviceLaneWidthM: 6,
    includeCommercialServiceLane: false,
    disconnectRearServiceLaneForTest: false,
    entranceSide: 'south',
    entrancesPermitted: true,
    entranceDocStatus: 'public_dedicated',
    publicOpenSpacePct: 0,
    objective: 'max_compliant_yield',
    roadCostPerLinearM: '',
    costCurrency: 'UGX',
  });
  const [undoStack, setUndoStack] = useState<GuidedConfigState[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('Concept Alternative A');
  const [savedDrafts, setSavedDrafts] = useState<SavedConceptDraft[]>(loadSavedDrafts);
  const [confirmCommitArmed, setConfirmCommitArmed] = useState(false);
  const [committedKeys, setCommittedKeys] = useState<Set<string>>(new Set());
  const [feedback, setFeedback] = useState<{ tone: 'info' | 'success' | 'warning' | 'error'; text: string } | null>(null);

  const updateConfig = (patch: Partial<GuidedConfigState>) => {
    setUndoStack((prev) => [config, ...prev].slice(0, 20));
    setConfig((prev) => ({ ...prev, ...patch }));
    setConfirmCommitArmed(false);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const [last, ...rest] = undoStack;
    setConfig(last);
    setUndoStack(rest);
    setFeedback({ tone: 'info', text: 'Reverted layout parameters to previous state.' });
  };

  const evaluation = useMemo(() => {
    if (!activeParcel) return { alternatives: [], recommendedScenarioId: null, cancelled: false };
    const costNum = config.roadCostPerLinearM.trim() ? Number(config.roadCostPerLinearM) : null;
    return runGuidedSubdivision({
      parentParcelId: activeParcel.revision.parcelId,
      parentRevisionId: activeParcel.revision.revisionId,
      geometry: activeParcel.revision.geometry,
      useCode: config.useCode,
      sizingMode: config.sizingMode,
      targetPlotWidthM: config.lotWidthFt * METRES_PER_FOOT,
      targetPlotDepthM: config.lotDepthFt * METRES_PER_FOOT,
      targetPlotCount: config.targetCount,
      minContiguousFrontageM: config.minFrontageM,
      roadReserveWidthM: config.roadWidthM,
      serviceLaneWidthM: config.serviceLaneWidthM,
      includeCommercialRearServiceLane: config.includeCommercialServiceLane || config.useCode === 'LU02',
      disconnectRearServiceLaneForTest: config.disconnectRearServiceLaneForTest,
      entranceSide: config.entranceSide,
      entrancesPermitted: config.entrancesPermitted,
      entranceDocumentaryStatus: config.entranceDocStatus,
      publicOpenSpacePct: config.publicOpenSpacePct,
      objective: config.objective,
      roadCostPerLinearM: Number.isFinite(costNum) ? costNum : null,
      costCurrency: config.costCurrency,
      pinnedProfile: pinnedSnapshot,
    });
  }, [activeParcel, config, pinnedSnapshot]);

  const activeAlt: GuidedSubdivisionAlternative | null = useMemo(() => {
    if (evaluation.alternatives.length === 0) return null;
    return (
      evaluation.alternatives.find((a) => a.scenarioId === selectedScenarioId) ??
      evaluation.alternatives.find((a) => a.scenarioId === evaluation.recommendedScenarioId) ??
      evaluation.alternatives[0]
    );
  }, [evaluation, selectedScenarioId]);

  const buildableLots = useMemo(
    () => (activeAlt ? activeAlt.lots.filter((l) => l.kind === 'lot') : []),
    [activeAlt]
  );

  const inspectedLot: GuidedProposedLot | null = useMemo(() => {
    if (buildableLots.length === 0) return null;
    return buildableLots.find((l) => l.id === selectedLotId) ?? buildableLots[0];
  }, [buildableLots, selectedLotId]);

  const exceptionLots = useMemo(
    () => buildableLots.filter((l) => l.overallStatus !== 'connected_in_model'),
    [buildableLots]
  );

  const handleSaveConceptDraft = () => {
    if (!activeParcel || !activeAlt) return;
    const entry: SavedConceptDraft = {
      id: `draft-${Date.now().toString(36)}`,
      name: draftName.trim() || `${activeAlt.label} Concept`,
      savedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      parentParcelId: activeParcel.revision.parcelId,
      parentRevisionId: activeParcel.revision.revisionId,
      scenarioId: activeAlt.scenarioId,
      strategyLabel: activeAlt.label,
      lotCount: activeAlt.totalProposedLots,
      profileLabel: `${pinnedSnapshot.label} (${pinnedSnapshot.profileId} v${pinnedSnapshot.version})`,
      config: { ...config },
    };
    const next = [entry, ...savedDrafts].slice(0, 20);
    setSavedDrafts(next);
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    setFeedback({
      tone: 'success',
      text: `Saved offline concept draft "${entry.name}" (provisional concept only — parent holding untouched).`,
    });
  };

  const handleBatchCommitChildren = () => {
    if (!activeParcel || !activeAlt || !onCommitLotsToPortfolio) return;
    const txKey = `${activeParcel.revision.parcelId}|${activeParcel.revision.revisionId}|${activeAlt.scenarioId}`;
    if (committedKeys.has(txKey)) {
      setFeedback({ tone: 'warning', text: 'Duplicate commit prevented: this exact proposal revision was already committed.' });
      return;
    }
    const built = buildLinkedChildParcels(activeParcel, activeAlt);
    if (!built.ok) {
      setFeedback({ tone: 'error', text: built.error ?? 'Batch creation blocked.' });
      return;
    }
    onCommitLotsToPortfolio(
      built.records,
      `Created ${built.records.length} linked proposed child parcels from "${activeParcel.revision.alias}" (${activeAlt.label}; parent holding preserved without double-counting).`
    );
    setCommittedKeys((prev) => new Set(prev).add(txKey));
    setConfirmCommitArmed(false);
    setFeedback({
      tone: 'success',
      text: `Created ${built.records.length} linked child parcel proposals. Original parent holding and area totals remain protected from double counting.`,
    });
  };

  const handleExportConceptGeoJson = () => {
    if (!activeParcel || !activeAlt) return;
    const fc = {
      type: 'FeatureCollection',
      properties: {
        status: 'indicative_concept_only',
        disclaimer: 'Indicative planning simulation only. Does not establish legal title, legal road access, or statutory approval.',
        parentParcelId: activeParcel.revision.parcelId,
        parentRevisionId: activeParcel.revision.revisionId,
        pinnedProfile: pinnedSnapshot,
        strategy: activeAlt.strategy,
        reconciled: activeAlt.reconciled,
        connectedLotsCount: activeAlt.connectedLotsCount,
        failedLotsCount: activeAlt.failedLotsCount,
      },
      features: activeAlt.lots.map((l) => ({
        type: 'Feature',
        properties: {
          id: l.id,
          label: l.label,
          kind: l.kind,
          useCode: l.useCode,
          areaM2: l.areaM2,
          overallStatus: l.overallStatus,
          contiguousFrontageM: l.contiguousFrontageM,
        },
        geometry: { type: 'Polygon', coordinates: [l.wgs84Ring] },
      })),
    };
    const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeParcel.revision.parcelId}-${activeAlt.strategy}-concept.geojson`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ tone: 'info', text: 'Exported subdivision concept GeoJSON with pinned profile metadata.' });
  };

  if (!activeParcel) {
    return (
      <div className="bg-ms-surface border border-ms-border rounded-lg p-6 text-center text-sm text-ms-text-secondary">
        Select or draw a land parcel to run Guided Land Subdivision &amp; Road Access Planning.
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="guided-subdivision-panel">
      {/* Pinned Jurisdiction & Stepper Bar */}
      <div className="bg-ms-surface border border-ms-border rounded-lg p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold font-display text-ms-text">
              Guided Land Subdivision &amp; Road Access Planner
            </h2>
            <Badge tone="warning">
              {pinnedSnapshot.label} · {pinnedSnapshot.profileId} v{pinnedSnapshot.version} ({pinnedSnapshot.reviewState})
            </Badge>
            <Badge tone="neutral">All user types · Local planning</Badge>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" disabled={undoStack.length === 0} onClick={handleUndo}>
              <RotateCcw className="w-3.5 h-3.5 mr-1" /> Undo ({undoStack.length})
            </Button>
          </div>
        </div>

        {/* L01–L08 Interactive Stepper */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Guided subdivision steps">
          {GUIDED_STEPS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              data-guided-step={s.id}
              aria-selected={step === s.id}
              onClick={() => setStep(s.id)}
              className={`px-2.5 py-1.5 rounded text-xs font-medium border transition-colors cursor-pointer ${
                step === s.id
                  ? 'bg-ms-brand text-ms-brand-on border-ms-brand-edge font-bold'
                  : 'bg-ms-subtle text-ms-text-secondary border-ms-border hover:text-ms-text'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <NoticeBanner tone={feedback.tone} title="Subdivision Planner">
          {feedback.text}
        </NoticeBanner>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-3 items-start">
        {/* Left Step Controls */}
        <div className="bg-ms-surface border border-ms-border rounded-lg p-4 space-y-4 text-xs">
          {step === 'L01' && (
            <div className="space-y-3">
              <div className="font-bold text-sm text-ms-text">L01 · Choose Parent Land Holding</div>
              <label className="block space-y-1">
                <span className="text-ms-text-secondary font-semibold">Authorised Holding</span>
                <select
                  aria-label="Select parent land parcel"
                  value={activeParcel.id}
                  onChange={(e) => onSelectParcel(e.target.value)}
                  className="w-full px-2.5 py-2 bg-ms-subtle border border-ms-border rounded text-ms-text"
                >
                  {parcels.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.revision.alias} ({formatArea(p.revision.metrics.netM2, areaUnit)})
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2 font-mono">
                <div className="p-2.5 bg-ms-subtle border border-ms-border rounded">
                  <div className="font-sans text-[10px] text-ms-text-muted">Gross Area</div>
                  <div className="font-bold text-ms-text">{formatArea(activeParcel.revision.metrics.grossM2, areaUnit)}</div>
                </div>
                <div className="p-2.5 bg-ms-subtle border border-ms-border rounded">
                  <div className="font-sans text-[10px] text-ms-text-muted">Excluded / Holes</div>
                  <div className="font-bold text-ms-text">{formatArea(activeParcel.revision.metrics.excludedM2, areaUnit)}</div>
                </div>
              </div>
              <label className="block space-y-1">
                <span className="text-ms-text-secondary font-semibold">Intended Land Use (32-category catalogue)</span>
                <select
                  aria-label="Intended land use"
                  value={config.useCode}
                  onChange={(e) =>
                    updateConfig({
                      useCode: e.target.value,
                      includeCommercialServiceLane: e.target.value === 'LU02',
                    })
                  }
                  className="w-full px-2.5 py-2 bg-ms-subtle border border-ms-border rounded text-ms-text"
                >
                  {STARTER_LAND_USE_CATALOGUE.map((lu) => (
                    <option key={lu.code} value={lu.code}>
                      {lu.code} · {lu.label}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-[11px] text-ms-text-secondary">
                Parent revision <span className="font-mono">{activeParcel.revision.revisionId.slice(0, 10)}</span> is preserved immutably. Selecting a land use never implies development permission.
              </p>
              <Button size="sm" variant="primary" className="w-full" onClick={() => setStep('L02')}>
                Continue to L02 · Set Targets →
              </Button>
            </div>
          )}

          {step === 'L02' && (
            <div className="space-y-3">
              <div className="font-bold text-sm text-ms-text">L02 · Set Plot Targets &amp; Units</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '50 × 100 ft', w: 50, d: 100 },
                  { label: '100 × 100 ft', w: 100, d: 100 },
                  { label: '50 × 50 ft', w: 50, d: 50 },
                ].map((preset) => (
                  <Button
                    key={preset.label}
                    size="sm"
                    variant={config.lotWidthFt === preset.w && config.lotDepthFt === preset.d ? 'primary' : 'secondary'}
                    onClick={() => updateConfig({ sizingMode: 'dimensions', lotWidthFt: preset.w, lotDepthFt: preset.d })}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-ms-text-secondary">Sizing Mode</span>
                  <select
                    value={config.sizingMode}
                    onChange={(e) => updateConfig({ sizingMode: e.target.value as SubdivisionSizingMode })}
                    className="w-full px-2 py-1.5 bg-ms-subtle border border-ms-border rounded text-ms-text"
                  >
                    <option value="dimensions">Dimensions (ft / m)</option>
                    <option value="equal-area">Equal-Area Subdivision</option>
                    <option value="target-count">Target Plot Count</option>
                    <option value="mixed-sizes">Mixed Plot Sizes</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-ms-text-secondary">Min Frontage (m)</span>
                  <input
                    type="number"
                    min={3}
                    value={config.minFrontageM}
                    onChange={(e) => updateConfig({ minFrontageM: Number(e.target.value) || 6 })}
                    className="w-full px-2 py-1.5 font-mono bg-ms-subtle border border-ms-border rounded text-ms-text"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-text-secondary">Width (ft) · {(config.lotWidthFt * METRES_PER_FOOT).toFixed(2)} m</span>
                  <input
                    type="number"
                    min={15}
                    value={config.lotWidthFt}
                    onChange={(e) => updateConfig({ lotWidthFt: Number(e.target.value) || 50 })}
                    className="w-full px-2 py-1.5 font-mono bg-ms-subtle border border-ms-border rounded text-ms-text"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-text-secondary">Depth (ft) · {(config.lotDepthFt * METRES_PER_FOOT).toFixed(2)} m</span>
                  <input
                    type="number"
                    min={15}
                    value={config.lotDepthFt}
                    onChange={(e) => updateConfig({ lotDepthFt: Number(e.target.value) || 100 })}
                    className="w-full px-2 py-1.5 font-mono bg-ms-subtle border border-ms-border rounded text-ms-text"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-text-secondary">Road Reserve (m)</span>
                  <input
                    type="number"
                    min={4}
                    max={30}
                    value={config.roadWidthM}
                    onChange={(e) => updateConfig({ roadWidthM: Number(e.target.value) || 8 })}
                    className="w-full px-2 py-1.5 font-mono bg-ms-subtle border border-ms-border rounded text-ms-text"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-text-secondary">Public Open Space (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={35}
                    value={config.publicOpenSpacePct}
                    onChange={(e) => updateConfig({ publicOpenSpacePct: Number(e.target.value) || 0 })}
                    className="w-full px-2 py-1.5 font-mono bg-ms-subtle border border-ms-border rounded text-ms-text"
                  />
                </label>
              </div>
              <Button size="sm" variant="primary" className="w-full" onClick={() => setStep('L03')}>
                Continue to L03 · Mark Access &amp; Entrances →
              </Button>
            </div>
          )}

          {step === 'L03' && (
            <div className="space-y-3">
              <div className="font-bold text-sm text-ms-text">L03 · Mark External Access &amp; Commercial Servicing</div>
              <label className="flex items-center gap-2 p-2.5 bg-ms-subtle border border-ms-border rounded cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.entrancesPermitted}
                  onChange={(e) => updateConfig({ entrancesPermitted: e.target.checked })}
                />
                <span>Permitted external road entrance confirmed (uncheck to test invalidation)</span>
              </label>
              <label className="block space-y-1">
                <span className="text-ms-text-secondary font-semibold">Documentary Access Right</span>
                <select
                  value={config.entranceDocStatus}
                  onChange={(e) => updateConfig({ entranceDocStatus: e.target.value as DocumentaryAccessStatus })}
                  className="w-full px-2 py-1.5 bg-ms-subtle border border-ms-border rounded text-ms-text"
                >
                  <option value="public_dedicated">Public dedicated road</option>
                  <option value="easement_recorded">Recorded access easement</option>
                  <option value="private_unverified">Private / unverified crossing</option>
                  <option value="assumed">Assumed (no documentary proof)</option>
                </select>
              </label>
              <label className="flex items-center gap-2 p-2.5 bg-ms-subtle border border-ms-border rounded cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.includeCommercialServiceLane}
                  onChange={(e) => updateConfig({ includeCommercialServiceLane: e.target.checked })}
                />
                <span className="flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5" /> Include Rear Commercial Service Lane (RC07)
                </span>
              </label>
              {config.includeCommercialServiceLane && (
                <label className="flex items-center gap-2 p-2.5 bg-ms-subtle border border-ms-border rounded cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.disconnectRearServiceLaneForTest}
                    onChange={(e) => updateConfig({ disconnectRearServiceLaneForTest: e.target.checked })}
                  />
                  <span>Simulate disconnected rear service lane (customer street remains open)</span>
                </label>
              )}
              <Button size="sm" variant="primary" className="w-full" onClick={() => setStep('L04')}>
                Continue to L04 · Compare Ranked Plans →
              </Button>
            </div>
          )}

          {step === 'L04' && (
            <div className="space-y-3">
              <div className="font-bold text-sm text-ms-text">L04 · Optimisation Priority &amp; Trade-Offs</div>
              <label className="block space-y-1">
                <span className="text-ms-text-secondary font-semibold">Ranking Objective</span>
                <select
                  aria-label="Optimisation priority"
                  value={config.objective}
                  onChange={(e) => updateConfig({ objective: e.target.value as OptimisationObjective })}
                  className="w-full px-2 py-1.5 bg-ms-subtle border border-ms-border rounded text-ms-text"
                >
                  <option value="max_compliant_yield">Maximum compliant plot yield</option>
                  <option value="min_road_area">Minimum road reserve area</option>
                  <option value="min_road_length">Minimum road length</option>
                  <option value="max_usable_area">Maximum net usable land</option>
                  <option value="min_size_deviation">Closest to target plot size</option>
                  <option value="min_wasted_land">Minimum wasted / residual land</option>
                  <option value="min_estimated_cost">Minimum estimated road cost</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-ms-text-secondary">Road Rate / m (optional)</span>
                  <input
                    type="number"
                    placeholder="e.g. 250000"
                    value={config.roadCostPerLinearM}
                    onChange={(e) => updateConfig({ roadCostPerLinearM: e.target.value })}
                    className="w-full px-2 py-1.5 font-mono bg-ms-subtle border border-ms-border rounded text-ms-text"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ms-text-secondary">Currency</span>
                  <input
                    type="text"
                    value={config.costCurrency}
                    onChange={(e) => updateConfig({ costCurrency: e.target.value })}
                    className="w-full px-2 py-1.5 font-mono bg-ms-subtle border border-ms-border rounded text-ms-text"
                  />
                </label>
              </div>
              <Button size="sm" variant="primary" className="w-full" onClick={() => setStep('L05')}>
                Continue to L05 · Inspect Per-Plot Route →
              </Button>
            </div>
          )}

          {step === 'L05' && (
            <div className="space-y-3">
              <div className="font-bold text-sm text-ms-text">L05 · Per-Plot Connected Access Audit</div>
              <label className="block space-y-1">
                <span className="text-ms-text-secondary font-semibold">Inspect Proposed Plot</span>
                <select
                  aria-label="Select proposed plot to inspect"
                  value={inspectedLot?.id ?? ''}
                  onChange={(e) => setSelectedLotId(e.target.value)}
                  className="w-full px-2 py-1.5 font-mono bg-ms-subtle border border-ms-border rounded text-ms-text"
                >
                  {buildableLots.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label} · {l.overallStatus} ({l.contiguousFrontageM} m)
                    </option>
                  ))}
                </select>
              </label>
              {inspectedLot && (
                <div className="p-3 bg-ms-subtle border border-ms-border rounded space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ms-text">{inspectedLot.label}</span>
                    <Badge tone={inspectedLot.overallStatus === 'connected_in_model' ? 'success' : 'error'}>
                      {inspectedLot.overallStatus}
                    </Badge>
                  </div>
                  <div className="font-mono text-[11px] text-ms-text-secondary">
                    Area: {formatArea(inspectedLot.areaM2, areaUnit)} · Contiguous frontage: {inspectedLot.contiguousFrontageM} m
                  </div>
                  <div className="space-y-1.5">
                    {inspectedLot.modeChecks.map((mc) => (
                      <div key={mc.mode} className="p-2 bg-ms-surface border border-ms-border rounded text-[11px]">
                        <div className="flex items-center justify-between font-semibold text-ms-text">
                          <span>{mc.mode}</span>
                          <span className="font-mono">{mc.status}</span>
                        </div>
                        <div className="text-ms-text-secondary mt-0.5">{mc.reason}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="text-[11px] text-ms-text-secondary">
                Exceptions in active layout: <strong>{exceptionLots.length}</strong> plot(s).
              </div>
              <Button size="sm" variant="primary" className="w-full" onClick={() => setStep('L06')}>
                Continue to L06 · Refine Layout →
              </Button>
            </div>
          )}

          {step === 'L06' && (
            <div className="space-y-3">
              <div className="font-bold text-sm text-ms-text">L06 · Refine Road Reserve &amp; Orientation</div>
              <label className="block space-y-1">
                <span className="text-ms-text-secondary">Entrance Edge</span>
                <select
                  value={config.entranceSide}
                  onChange={(e) => updateConfig({ entranceSide: e.target.value as GuidedConfigState['entranceSide'] })}
                  className="w-full px-2 py-1.5 bg-ms-subtle border border-ms-border rounded text-ms-text"
                >
                  <option value="south">South edge</option>
                  <option value="north">North edge</option>
                  <option value="west">West edge</option>
                  <option value="east">East edge</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-ms-text-secondary">Road Reserve Width (m)</span>
                <input
                  type="range"
                  min={5}
                  max={18}
                  step={1}
                  value={config.roadWidthM}
                  onChange={(e) => updateConfig({ roadWidthM: Number(e.target.value) })}
                  className="w-full"
                />
                <span className="font-mono text-ms-text">{config.roadWidthM} m</span>
              </label>
              {activeAlt && activeAlt.repairSuggestions.length > 0 && (
                <div className="p-2.5 bg-ms-subtle border border-ms-border rounded space-y-1.5">
                  <div className="font-semibold text-ms-text">Suggested Repairs</div>
                  {activeAlt.repairSuggestions.map((s, idx) => (
                    <div key={idx} className="text-[11px] text-ms-text-secondary">• {s}</div>
                  ))}
                  {config.disconnectRearServiceLaneForTest && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => updateConfig({ disconnectRearServiceLaneForTest: false })}
                    >
                      Repair: Connect Rear Service Lane
                    </Button>
                  )}
                </div>
              )}
              <Button size="sm" variant="primary" className="w-full" onClick={() => setStep('L07')}>
                Continue to L07 · Save Proposal →
              </Button>
            </div>
          )}

          {step === 'L07' && (
            <div className="space-y-3">
              <div className="font-bold text-sm text-ms-text">L07 · Save Offline Concept or Commit Linked Children</div>
              <label className="block space-y-1">
                <span className="text-ms-text-secondary">Concept Draft Name</span>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-ms-subtle border border-ms-border rounded text-ms-text"
                />
              </label>
              <Button size="sm" variant="secondary" className="w-full" onClick={handleSaveConceptDraft}>
                <Save className="w-3.5 h-3.5 mr-1" /> Save Offline Concept Draft
              </Button>

              {onCommitLotsToPortfolio ? (
                <div className="p-3 bg-ms-subtle border border-ms-border rounded space-y-2">
                  <div className="font-semibold text-ms-text">Create Linked Child Parcels</div>
                  <p className="text-[11px] text-ms-text-secondary">
                    Preserves the parent parcel and tags children so portfolio area is never double-counted. Blocked automatically if any lot lacks connected access.
                  </p>
                  {!confirmCommitArmed ? (
                    <Button
                      size="sm"
                      variant="primary"
                      className="w-full"
                      disabled={!activeAlt?.eligibleForBatchCommit}
                      onClick={() => setConfirmCommitArmed(true)}
                    >
                      Prepare Batch Commit ({activeAlt?.totalProposedLots ?? 0} plots)
                    </Button>
                  ) : (
                    <Button size="sm" variant="primary" className="w-full" onClick={handleBatchCommitChildren}>
                      Confirm Create {activeAlt?.totalProposedLots ?? 0} Linked Children
                    </Button>
                  )}
                </div>
              ) : (
                <div className="p-2.5 bg-ms-subtle border border-ms-border rounded text-[11px] text-ms-text-secondary">
                  Read-only / local planning mode: save offline concept drafts freely; committing shared workspace parcels requires editor permission.
                </div>
              )}

              {savedDrafts.length > 0 && (
                <div className="space-y-1">
                  <div className="font-semibold text-ms-text">Saved Offline Drafts ({savedDrafts.length})</div>
                  {savedDrafts.slice(0, 4).map((d) => (
                    <div key={d.id} className="p-2 bg-ms-subtle border border-ms-border rounded flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-ms-text truncate">{d.name}</div>
                        <div className="text-[10px] font-mono text-ms-text-muted">
                          {d.strategyLabel} · {d.lotCount} plots · {d.profileLabel}
                        </div>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => setConfig(d.config)}>
                        Reopen
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <Button size="sm" variant="primary" className="w-full" onClick={() => setStep('L08')}>
                Continue to L08 · Issue Concept Report →
              </Button>
            </div>
          )}

          {step === 'L08' && activeAlt && (
            <div className="space-y-3">
              <div className="font-bold text-sm text-ms-text">L08 · Issue Concept Plan &amp; Schedule</div>
              <div className="p-3 bg-ms-subtle border border-ms-border rounded space-y-1 text-[11px] font-mono">
                <div>Parent: {activeParcel.revision.alias}</div>
                <div>Profile: {pinnedSnapshot.label} ({pinnedSnapshot.profileId} v{pinnedSnapshot.version})</div>
                <div>Layout: {activeAlt.label}</div>
                <div>Plots: {activeAlt.totalProposedLots} ({activeAlt.connectedLotsCount} connected in model)</div>
                <div>Gross: {formatArea(activeAlt.grossAreaM2, areaUnit)} · Yield: {activeAlt.netPlotYieldPct}%</div>
                <div>Reconciled: {activeAlt.reconciled ? 'PASS' : 'FAIL'} (Δ {activeAlt.reconciliationDeltaM2} m²)</div>
              </div>
              <p className="text-[11px] text-ms-text-secondary">
                Indicative planning concept only. Geometry reachability does not establish legal road access, title, or governmental planning approval.
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="primary" className="flex-1" onClick={() => window.print()}>
                  <Printer className="w-3.5 h-3.5 mr-1" /> Print Concept
                </Button>
                <Button size="sm" variant="secondary" className="flex-1" onClick={handleExportConceptGeoJson}>
                  <Download className="w-3.5 h-3.5 mr-1" /> Export GeoJSON
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Ranked Alternatives Comparison + Area Balance + Connected Access Summary */}
        <div className="space-y-3 min-w-0">
          {/* Ranked Alternative Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {evaluation.alternatives.map((alt) => {
              const selected = activeAlt?.scenarioId === alt.scenarioId;
              return (
                <button
                  key={alt.scenarioId}
                  type="button"
                  onClick={() => {
                    setSelectedScenarioId(alt.scenarioId);
                    setSelectedLotId(null);
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer space-y-1.5 ${
                    selected
                      ? 'bg-ms-selected border-ms-brand ring-1 ring-ms-brand'
                      : 'bg-ms-surface border-ms-border hover:bg-ms-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-ms-text truncate">{alt.label}</span>
                    {alt.recommended ? (
                      <Badge tone="success">
                        <Sparkles className="w-3 h-3 mr-0.5 inline" /> Recommended
                      </Badge>
                    ) : alt.eligibleForBatchCommit ? (
                      <Badge tone="neutral">Feasible</Badge>
                    ) : (
                      <Badge tone="error">Not eligible</Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-ms-text">
                    <div>Plots: <strong>{alt.totalProposedLots}</strong></div>
                    <div>Yield: <strong>{alt.netPlotYieldPct}%</strong></div>
                    <div>Connected: <strong>{alt.connectedLotsCount}/{alt.totalProposedLots}</strong></div>
                    <div>Roads: <strong>{formatLength(alt.totalRoadLengthM, lengthUnit)}</strong></div>
                  </div>
                  {alt.recommendationReason && (
                    <div className="text-[10.5px] text-ms-text-secondary line-clamp-2">
                      {alt.recommendationReason}
                    </div>
                  )}
                  {alt.rejectionReasons.length > 0 && (
                    <div className="text-[10.5px] text-ms-danger line-clamp-2">
                      {alt.rejectionReasons[0]}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Alternative Area Reconciliation & Network Visual Table */}
          {activeAlt && (
            <div className="bg-ms-surface border border-ms-border rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ms-border pb-2">
                <div className="flex items-center gap-2">
                  <Route className="w-4 h-4 text-ms-brand-fg" />
                  <span className="text-sm font-bold text-ms-text">{activeAlt.label}</span>
                  <Badge tone={activeAlt.reconciled ? 'success' : 'error'}>
                    {activeAlt.reconciled ? 'Area Reconciled' : 'Area Discrepancy'}
                  </Badge>
                </div>
                <span className="text-[11px] font-mono text-ms-text-muted">
                  Computed in {activeAlt.computeMs} ms · Connected graph v3.3
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono text-xs">
                <div className="p-2 bg-ms-subtle border border-ms-border rounded">
                  <div className="font-sans text-[10px] text-ms-text-muted">Gross Area</div>
                  <div className="font-bold text-ms-text">{formatArea(activeAlt.grossAreaM2, areaUnit)}</div>
                </div>
                <div className="p-2 bg-ms-subtle border border-ms-border rounded">
                  <div className="font-sans text-[10px] text-ms-text-muted">Plots Area</div>
                  <div className="font-bold text-ms-text">{formatArea(activeAlt.totalLotsAreaM2, areaUnit)}</div>
                </div>
                <div className="p-2 bg-ms-subtle border border-ms-border rounded">
                  <div className="font-sans text-[10px] text-ms-text-muted">Road Reserve</div>
                  <div className="font-bold text-ms-text">{formatArea(activeAlt.roadReserveAreaM2, areaUnit)}</div>
                </div>
                <div className="p-2 bg-ms-subtle border border-ms-border rounded">
                  <div className="font-sans text-[10px] text-ms-text-muted">Public Space</div>
                  <div className="font-bold text-ms-text">{formatArea(activeAlt.sharedSpaceAreaM2, areaUnit)}</div>
                </div>
                <div className="p-2 bg-ms-subtle border border-ms-border rounded">
                  <div className="font-sans text-[10px] text-ms-text-muted">Residual</div>
                  <div className="font-bold text-ms-text">{formatArea(activeAlt.residualAreaM2, areaUnit)}</div>
                </div>
                <div className="p-2 bg-ms-subtle border border-ms-border rounded">
                  <div className="font-sans text-[10px] text-ms-text-muted">Net Yield</div>
                  <div className="font-bold text-ms-text">{activeAlt.netPlotYieldPct}%</div>
                </div>
              </div>

              {activeAlt.rejectionReasons.length > 0 && (
                <div className="p-3 bg-ms-subtle border border-ms-danger/50 rounded text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-ms-danger">
                    <AlertTriangle className="w-4 h-4" /> Layout Excluded from Recommendation
                  </div>
                  {activeAlt.rejectionReasons.map((r, i) => (
                    <div key={i} className="text-ms-text">{r}</div>
                  ))}
                </div>
              )}

              {activeAlt.warnings.length > 0 && (
                <div className="p-2.5 bg-ms-subtle border border-ms-border rounded text-xs text-ms-text-secondary flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-ms-brand-fg shrink-0 mt-0.5" />
                  <div>{activeAlt.warnings.join(' ')}</div>
                </div>
              )}

              {/* Compact per-plot schedule */}
              <div className="overflow-x-auto max-h-56 border border-ms-border rounded">
                <table className="w-full text-left text-xs">
                  <thead className="bg-ms-subtle text-ms-text-secondary sticky top-0">
                    <tr>
                      <th className="px-2.5 py-1.5">Plot</th>
                      <th className="px-2.5 py-1.5">Use</th>
                      <th className="px-2.5 py-1.5">Area</th>
                      <th className="px-2.5 py-1.5">Contiguous Frontage</th>
                      <th className="px-2.5 py-1.5">Connected Access Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ms-border font-mono">
                    {buildableLots.slice(0, 40).map((lot) => (
                      <tr
                        key={lot.id}
                        onClick={() => {
                          setSelectedLotId(lot.id);
                          setStep('L05');
                        }}
                        className={`cursor-pointer hover:bg-ms-subtle ${
                          inspectedLot?.id === lot.id ? 'bg-ms-selected' : ''
                        }`}
                      >
                        <td className="px-2.5 py-1.5 font-semibold text-ms-text">{lot.label}</td>
                        <td className="px-2.5 py-1.5 text-ms-text-secondary">{lot.useCode}</td>
                        <td className="px-2.5 py-1.5 text-ms-text">{formatArea(lot.areaM2, areaUnit)}</td>
                        <td className="px-2.5 py-1.5 text-ms-text">{lot.contiguousFrontageM.toFixed(2)} m</td>
                        <td className="px-2.5 py-1.5">
                          <span className="inline-flex items-center gap-1">
                            {lot.overallStatus === 'connected_in_model' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-ms-danger" />
                            )}
                            {lot.overallStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
