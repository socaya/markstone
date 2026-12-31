import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Landmark,
  MapPin,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  UGANDA_DISTRICTS,
  UGANDA_LAND_BOARD_STAGES,
  UGANDA_TENURE_POLICIES,
  buildUgandaDeedPlanSummaryText,
  classifySurveyPointProvenance,
  computePrimaryMarkstoneTie,
  evaluateUgandaLandBoardCompliance,
  isPrimaryMarkstonePoint,
} from '../engine/ugandaSurveyStandards';
import { formatBearing } from '../engine/surveyEngine';
import type {
  LocalParcelRecord,
  PropertyMetadata,
  SurveyAnalysis,
  SurveyPointRecord,
  UgandaLandBoardStage,
} from '../types/parcel';
import { InfoHint } from './ui/DesignSystem';

interface UgandaLandBoardPanelProps {
  parcel: LocalParcelRecord;
  analysis: SurveyAnalysis | null;
  surveyPoints: SurveyPointRecord[];
  hasOverlap?: boolean;
  overlapAreaM2?: number;
  onSaveMetadata?: (parcelId: string, nextMetadata: PropertyMetadata) => void;
  onOpenPrimaryMarkstones?: () => void;
}

export const UgandaLandBoardPanel: React.FC<UgandaLandBoardPanelProps> = ({
  parcel,
  analysis,
  surveyPoints,
  hasOverlap = false,
  overlapAreaM2 = 0,
  onSaveMetadata,
  onOpenPrimaryMarkstones,
}) => {
  const m = parcel.metadata ?? {};
  const primaryMarkstones = useMemo(
    () => surveyPoints.filter(isPrimaryMarkstonePoint),
    [surveyPoints]
  );

  const [district, setDistrict] = useState(m.district ?? '');
  const [county, setCounty] = useState(m.county ?? '');
  const [subCounty, setSubCounty] = useState(m.subCounty ?? '');
  const [parish, setParish] = useState(m.parish ?? '');
  const [blockNo, setBlockNo] = useState(m.blockNo ?? '');
  const [plotNo, setPlotNo] = useState(m.plotNo ?? m.reference ?? '');
  const [tenure, setTenure] = useState<PropertyMetadata['tenure']>(m.tenure ?? '');
  const [frvLrvFolio, setFrvLrvFolio] = useState(m.frvLrvFolio ?? '');
  const [instructionToSurveyNo, setInstructionToSurveyNo] = useState(
    m.instructionToSurveyNo ?? ''
  );
  const [jobRecordJacketNo, setJobRecordJacketNo] = useState(m.jobRecordJacketNo ?? '');
  const [landBoardMinuteRef, setLandBoardMinuteRef] = useState(m.landBoardMinuteRef ?? '');
  const [surveyorRegNo, setSurveyorRegNo] = useState(m.surveyorRegNo ?? '');
  const [primaryMarkstoneId, setPrimaryMarkstoneId] = useState(m.primaryMarkstoneId ?? '');
  const [landBoardStage, setLandBoardStage] = useState<UgandaLandBoardStage>(
    m.landBoardStage ?? 'instruction_issued'
  );
  const [alcWitnessed, setAlcWitnessed] = useState(Boolean(m.alcWitnessed));
  const [nlisSearchVerified, setNlisSearchVerified] = useState(Boolean(m.nlisSearchVerified));
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  useEffect(() => {
    const next = parcel.metadata ?? {};
    setDistrict(next.district ?? '');
    setCounty(next.county ?? '');
    setSubCounty(next.subCounty ?? '');
    setParish(next.parish ?? '');
    setBlockNo(next.blockNo ?? '');
    setPlotNo(next.plotNo ?? next.reference ?? '');
    setTenure(next.tenure ?? '');
    setFrvLrvFolio(next.frvLrvFolio ?? '');
    setInstructionToSurveyNo(next.instructionToSurveyNo ?? '');
    setJobRecordJacketNo(next.jobRecordJacketNo ?? '');
    setLandBoardMinuteRef(next.landBoardMinuteRef ?? '');
    setSurveyorRegNo(next.surveyorRegNo ?? '');
    setPrimaryMarkstoneId(next.primaryMarkstoneId ?? '');
    setLandBoardStage(next.landBoardStage ?? 'instruction_issued');
    setAlcWitnessed(Boolean(next.alcWitnessed));
    setNlisSearchVerified(Boolean(next.nlisSearchVerified));
    setSavedFeedback(null);
  }, [parcel.id]);

  const draftParcel: LocalParcelRecord = useMemo(() => {
    const linkedStation = primaryMarkstones.find((s) => s.id === primaryMarkstoneId);
    return {
      ...parcel,
      metadata: {
        ...parcel.metadata,
        district: district.trim() || undefined,
        county: county.trim() || undefined,
        subCounty: subCounty.trim() || undefined,
        parish: parish.trim() || undefined,
        blockNo: blockNo.trim() || undefined,
        plotNo: plotNo.trim() || undefined,
        tenure,
        frvLrvFolio: frvLrvFolio.trim() || undefined,
        instructionToSurveyNo: instructionToSurveyNo.trim() || undefined,
        jobRecordJacketNo: jobRecordJacketNo.trim() || undefined,
        landBoardMinuteRef: landBoardMinuteRef.trim() || undefined,
        surveyorRegNo: surveyorRegNo.trim() || undefined,
        primaryMarkstoneId: primaryMarkstoneId || undefined,
        primaryMarkstoneCode: linkedStation?.code,
        landBoardStage,
        alcWitnessed,
        nlisSearchVerified,
      },
    };
  }, [
    parcel,
    primaryMarkstones,
    district,
    county,
    subCounty,
    parish,
    blockNo,
    plotNo,
    tenure,
    frvLrvFolio,
    instructionToSurveyNo,
    jobRecordJacketNo,
    landBoardMinuteRef,
    surveyorRegNo,
    primaryMarkstoneId,
    landBoardStage,
    alcWitnessed,
    nlisSearchVerified,
  ]);

  const tie = useMemo(
    () => computePrimaryMarkstoneTie(draftParcel, surveyPoints, primaryMarkstoneId || undefined),
    [draftParcel, surveyPoints, primaryMarkstoneId]
  );

  const audit = useMemo(
    () =>
      evaluateUgandaLandBoardCompliance(draftParcel, analysis, surveyPoints, {
        hasOverlap,
        overlapAreaM2,
      }),
    [draftParcel, analysis, surveyPoints, hasOverlap, overlapAreaM2]
  );

  const tenurePolicy = tenure ? UGANDA_TENURE_POLICIES[tenure] : null;

  const handleSave = () => {
    if (!onSaveMetadata) return;
    onSaveMetadata(parcel.id, draftParcel.metadata ?? {});
    setSavedFeedback('Saved Uganda Land Board & Primary Markstone tie metadata.');
    window.setTimeout(() => setSavedFeedback(null), 3000);
  };

  const handleCopySummary = () => {
    const text = buildUgandaDeedPlanSummaryText(draftParcel, analysis, tie, audit);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedSummary(true);
    window.setTimeout(() => setCopiedSummary(false), 1800);
  };

  return (
    <div className="space-y-3 text-[11.5px]">
      {/* Readiness Header */}
      <div className="p-2.5 bg-ms-surface-secondary space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-ms-ink">
            <Landmark className="w-3.5 h-3.5 text-ms-link" />
            <span>Uganda Survey &amp; Land Board (MLHUD / NLIS)</span>
            <InfoHint
              label="Uganda Survey & Land Board Alignment"
              content="Aligns parcel metadata, Primary Markstone Arc 1960 UTM 36N/36S control ties, Instruction to Survey (IS), Job Record Jacket (JRJ), Area Land Committee demarcation, and District Land Board approval workflow."
              align="right"
            />
          </div>
          <span className="font-mono font-semibold text-ms-link tabular-nums">
            {audit.readinessPct}% ready
          </span>
        </div>

        <div className="w-full h-1.5 bg-ms-border overflow-hidden">
          <div
            className="h-full bg-ms-brand transition-all"
            style={{ width: `${audit.readinessPct}%` }}
          />
        </div>

        <div className="text-[11px] text-ms-secondary">{audit.recommendedNextAction}</div>
      </div>

      {/* Primary Markstone Control Tie */}
      <div className="p-2.5 bg-ms-surface border border-ms-border space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ms-ink inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-ms-link" />
            Primary Markstone Reference Tie
          </span>
          {onOpenPrimaryMarkstones && (
            <button
              type="button"
              onClick={onOpenPrimaryMarkstones}
              className="text-[11px] font-medium text-ms-link hover:underline cursor-pointer"
            >
              Manage stations
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Primary Markstone Reference Station"
            value={primaryMarkstoneId}
            onChange={(e) => setPrimaryMarkstoneId(e.target.value)}
            className="flex-1 h-8 px-2 bg-ms-surface-secondary text-ms-ink text-[11.5px]"
          >
            <option value="">
              {tie
                ? `Auto-nearest (${tie.station.code} — ${tie.tieDistanceM.toFixed(0)} m)`
                : 'Select Primary Markstone…'}
            </option>
            {primaryMarkstones.map((st) => (
              <option key={st.id} value={st.id}>
                ▲ {st.code} — {st.name}
              </option>
            ))}
          </select>
          {tie && !primaryMarkstoneId && (
            <button
              type="button"
              onClick={() => setPrimaryMarkstoneId(tie.station.id)}
              className="px-2.5 h-8 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium hover:bg-ms-brand-hover whitespace-nowrap cursor-pointer"
            >
              Link {tie.station.code}
            </button>
          )}
        </div>

        {tie ? (
          <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-nums bg-ms-surface-secondary p-2">
            <div>
              <div className="text-[10px] text-ms-muted uppercase">Tie Vector (Station → P1)</div>
              <div className="font-mono font-semibold text-ms-ink inline-flex items-center gap-1">
                <Compass className="w-3 h-3 text-ms-link" />
                {tie.tieDistanceM.toFixed(2)} m @ {formatBearing(tie.forwardBearingDeg)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ms-muted uppercase">
                Arc 1960 UTM {tie.stationArc1960.zone}
                {tie.stationArc1960.hemisphere}
              </div>
              <div className="font-mono text-ms-ink">
                ΔE {tie.deltaArcEastingM >= 0 ? '+' : ''}
                {tie.deltaArcEastingM.toFixed(2)} · ΔN {tie.deltaArcNorthingM >= 0 ? '+' : ''}
                {tie.deltaArcNorthingM.toFixed(2)} m
              </div>
            </div>
            <div className="col-span-2 text-[10.5px] text-ms-secondary flex flex-wrap items-center gap-1.5">
              <span>
                Station: <strong>{tie.station.code}</strong> ({tie.station.authority || 'Control'}) ·
                E {tie.stationArc1960.easting.toFixed(2)} / N {tie.stationArc1960.northing.toFixed(2)}
              </span>
              {classifySurveyPointProvenance(tie.station).kind === 'synthetic_sample' && (
                <span className="px-1.5 py-0.5 rounded bg-ms-warning-subtle text-ms-warning font-bold">
                  Sample reference · unverified
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-ms-muted">
            Register or import a Uganda Primary Markstone in Survey Points to compute official tie
            vectors.
          </div>
        )}
      </div>

      {/* Uganda Cadastral & Land Board Fields */}
      <div className="p-2.5 bg-ms-surface border border-ms-border space-y-2">
        <div className="font-semibold text-ms-ink">MLHUD / NLIS &amp; Land Board Record</div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">District</span>
            <input
              list="uganda-districts-list"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder="e.g. Kampala"
              className="w-full h-7 px-2 bg-ms-surface-secondary text-ms-ink text-[11.5px]"
            />
            <datalist id="uganda-districts-list">
              {UGANDA_DISTRICTS.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">County / Municipality</span>
            <input
              value={county}
              onChange={(e) => setCounty(e.target.value)}
              placeholder="e.g. Kyadondo"
              className="w-full h-7 px-2 bg-ms-surface-secondary text-ms-ink text-[11.5px]"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">Sub-County / Division</span>
            <input
              value={subCounty}
              onChange={(e) => setSubCounty(e.target.value)}
              placeholder="e.g. Nakawa Division"
              className="w-full h-7 px-2 bg-ms-surface-secondary text-ms-ink text-[11.5px]"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">Parish / Ward</span>
            <input
              value={parish}
              onChange={(e) => setParish(e.target.value)}
              placeholder="e.g. Ntinda"
              className="w-full h-7 px-2 bg-ms-surface-secondary text-ms-ink text-[11.5px]"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">Block No.</span>
            <input
              value={blockNo}
              onChange={(e) => setBlockNo(e.target.value)}
              placeholder="e.g. 216"
              className="w-full h-7 px-2 bg-ms-surface-secondary font-mono text-ms-ink text-[11.5px]"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">Plot No.</span>
            <input
              value={plotNo}
              onChange={(e) => setPlotNo(e.target.value)}
              placeholder="e.g. 1420"
              className="w-full h-7 px-2 bg-ms-surface-secondary font-mono text-ms-ink text-[11.5px]"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">Tenure System</span>
            <select
              value={tenure ?? ''}
              onChange={(e) => setTenure(e.target.value as PropertyMetadata['tenure'])}
              className="w-full h-7 px-2 bg-ms-surface-secondary text-ms-ink text-[11.5px]"
            >
              <option value="">Select tenure…</option>
              <option value="Mailo">Mailo (Private / Official)</option>
              <option value="Freehold">Freehold</option>
              <option value="Leasehold">Leasehold</option>
              <option value="Customary">Customary (CCO)</option>
              <option value="Other">Public / Institutional</option>
            </select>
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">FRV / LRV / Folio</span>
            <input
              value={frvLrvFolio}
              onChange={(e) => setFrvLrvFolio(e.target.value)}
              placeholder="e.g. FRV 412 Folio 18"
              className="w-full h-7 px-2 bg-ms-surface-secondary font-mono text-ms-ink text-[11.5px]"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">Instruction to Survey (IS)</span>
            <input
              value={instructionToSurveyNo}
              onChange={(e) => setInstructionToSurveyNo(e.target.value)}
              placeholder="e.g. IS-KMP-2026-0412"
              className="w-full h-7 px-2 bg-ms-surface-secondary font-mono text-ms-ink text-[11.5px]"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">Job Record Jacket (JRJ)</span>
            <input
              value={jobRecordJacketNo}
              onChange={(e) => setJobRecordJacketNo(e.target.value)}
              placeholder="e.g. JRJ-2026-881"
              className="w-full h-7 px-2 bg-ms-surface-secondary font-mono text-ms-ink text-[11.5px]"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">District Land Board Minute</span>
            <input
              value={landBoardMinuteRef}
              onChange={(e) => setLandBoardMinuteRef(e.target.value)}
              placeholder="e.g. DLB/MIN/04/2026"
              className="w-full h-7 px-2 bg-ms-surface-secondary font-mono text-ms-ink text-[11.5px]"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10.5px] text-ms-secondary">Registered Surveyor (SRB)</span>
            <input
              value={surveyorRegNo}
              onChange={(e) => setSurveyorRegNo(e.target.value)}
              placeholder="e.g. SRB/LS/0419"
              className="w-full h-7 px-2 bg-ms-surface-secondary font-mono text-ms-ink text-[11.5px]"
            />
          </label>
        </div>

        {tenurePolicy && (
          <div className="p-2 bg-ms-surface-secondary text-[10.5px] text-ms-secondary">
            <strong className="text-ms-ink">{tenurePolicy.tenure}:</strong> {tenurePolicy.boardRequirement}{' '}
            <span className="text-ms-muted">({tenurePolicy.governingLaw})</span>
          </div>
        )}

        <label className="block space-y-0.5">
          <span className="text-[10.5px] text-ms-secondary">Land Board Workflow Stage</span>
          <select
            value={landBoardStage}
            onChange={(e) => setLandBoardStage(e.target.value as UgandaLandBoardStage)}
            className="w-full h-8 px-2 bg-ms-surface-secondary text-ms-ink text-[11.5px]"
          >
            {UGANDA_LAND_BOARD_STAGES.map((st) => (
              <option key={st.id} value={st.id}>
                Stage {st.step}: {st.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap items-center gap-3 pt-0.5">
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-ms-ink">
            <input
              type="checkbox"
              checked={nlisSearchVerified}
              onChange={(e) => setNlisSearchVerified(e.target.checked)}
              className="accent-ms-brand"
            />
            NLIS Search Statement verified
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-ms-ink">
            <input
              type="checkbox"
              checked={alcWitnessed}
              onChange={(e) => setAlcWitnessed(e.target.checked)}
              className="accent-ms-brand"
            />
            ALC / LC1 neighbour demarcation witnessed
          </label>
        </div>
      </div>

      {/* Live Policy Checklist */}
      <div className="p-2.5 bg-ms-surface border border-ms-border space-y-1.5">
        <div className="font-semibold text-ms-ink inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-ms-link" />
          Survey &amp; Land Board Compliance Checks ({audit.passedCount}/{audit.totalCount})
        </div>
        <div className="divide-y divide-ms-border">
          {audit.checks.map((c) => (
            <div key={c.id} className="py-1.5 flex items-start gap-2">
              {c.status === 'pass' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-ms-success shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle
                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                    c.status === 'warning' ? 'text-ms-warning' : 'text-ms-error'
                  }`}
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-medium text-ms-ink">{c.label}</div>
                <div className="text-[10.5px] text-ms-secondary">{c.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {savedFeedback && (
        <div className="px-2.5 py-1.5 bg-ms-success-subtle text-ms-success text-[11px] font-medium">
          {savedFeedback}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleCopySummary}
          className="inline-flex items-center gap-1.5 px-2.5 h-7 bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover text-[11px] font-medium cursor-pointer"
        >
          {copiedSummary ? <Check className="w-3.5 h-3.5 text-ms-link" /> : <Copy className="w-3.5 h-3.5" />}
          {copiedSummary ? 'Copied JRJ Summary' : 'Copy JRJ / Deed Summary'}
        </button>

        {onSaveMetadata && (
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3 h-7 bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover text-[11px] font-medium cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Land Board Record
          </button>
        )}
      </div>
    </div>
  );
};
