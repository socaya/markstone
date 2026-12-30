import { describe, expect, it } from 'vitest';
import {
  UGANDA_PRIMARY_MARKSTONE_CATALOG,
  buildUgandaDeedPlanSummaryText,
  computePrimaryMarkstoneTie,
  evaluateUgandaLandBoardCompliance,
  isPrimaryMarkstonePoint,
} from '../ugandaSurveyStandards';
import { generateStandardPlotRing } from '../plotStandards';
import { buildRevisionFromParts, validateAndAnalyzeRevision } from '../surveyEngine';
import type { LocalParcelRecord, PropertyMetadata, SurveyPointRecord } from '../../types/parcel';

function makeUgParcel(meta?: PropertyMetadata): LocalParcelRecord {
  const ring = generateStandardPlotRing([32.5835, 0.3465], 15.24, 30.48, 0);
  const parcelId = '11111111-1111-4111-8111-111111111111';
  const { revision } = buildRevisionFromParts({
    parcelId,
    alias: 'Plot 12 Wakiso',
    parts: [[ring]],
    methods: ['map'],
  });
  return {
    id: parcelId,
    workspaceId: 'ws-ug',
    origin: 'local-draft',
    sourceLabel: 'Synthetic Test',
    revision,
    history: [revision],
    metadata: meta,
  };
}

const samplePrimaryStations: SurveyPointRecord[] = UGANDA_PRIMARY_MARKSTONE_CATALOG.slice(0, 3).map(
  (st, i) => ({
    id: `pt-pm-${i}`,
    workspaceId: 'ws-ug',
    parcelId: '',
    code: st.code,
    name: st.name,
    pointType: 'primary_markstone',
    monumentType: st.monumentType,
    isOfficialPrimary: true,
    controlOrder: st.controlOrder,
    authority: st.authority,
    datum: st.datum,
    lon: st.lon,
    lat: st.lat,
    elevationM: st.elevationM,
    accuracyM: st.accuracyM,
    status: 'verified',
    notes: st.notes,
    observedAtUtc: '2026-06-01T00:00:00Z',
  })
);

describe('Primary Markstones & Uganda Survey / District Land Board Standards', () => {
  it('identifies Primary Markstones and computes geodesic + Arc 1960 tie vector', () => {
    expect(isPrimaryMarkstonePoint(samplePrimaryStations[0])).toBe(true);
    const parcel = makeUgParcel({ district: 'Kampala' });

    // Auto-select nearest Primary Markstone
    const autoTie = computePrimaryMarkstoneTie(parcel, samplePrimaryStations);
    expect(autoTie).not.toBeNull();
    expect(autoTie!.selectionMode).toBe('nearest_auto');
    expect(autoTie!.station.code).toBe('PM-KMP-01');
    expect(autoTie!.tieDistanceM).toBeGreaterThan(0);
    expect(autoTie!.forwardBearingDeg).toBeGreaterThanOrEqual(0);
    expect(autoTie!.forwardBearingDeg).toBeLessThan(360);
    expect(`${autoTie!.stationArc1960.zone}${autoTie!.stationArc1960.hemisphere}`).toMatch(
      /^36[NS]$/
    );

    // Explicit link to a different Primary Markstone
    const explicitParcel = makeUgParcel({
      primaryMarkstoneId: samplePrimaryStations[1].id,
      primaryMarkstoneCode: samplePrimaryStations[1].code,
    });
    const explicitTie = computePrimaryMarkstoneTie(explicitParcel, samplePrimaryStations);
    expect(explicitTie).not.toBeNull();
    expect(explicitTie!.selectionMode).toBe('linked');
    expect(explicitTie!.station.id).toBe(samplePrimaryStations[1].id);
  });

  it('evaluates Uganda MLHUD / District Land Board compliance accurately', () => {
    const bareParcel = makeUgParcel({});
    const bareAnalysis = validateAndAnalyzeRevision(bareParcel.revision);
    const bareAudit = evaluateUgandaLandBoardCompliance(bareParcel, bareAnalysis, [], {
      hasOverlap: true,
      overlapAreaM2: 42.5,
    });
    expect(bareAudit.readinessPct).toBeLessThan(50);
    expect(bareAudit.checks.find((c) => c.id === 'primary_markstone_tie')?.status).toBe('missing');
    expect(bareAudit.checks.find((c) => c.id === 'overlap_free')?.status).toBe('missing');

    const completeParcel = makeUgParcel({
      district: 'Kampala',
      county: 'Kampala Central',
      subCounty: 'Central Division',
      parish: 'Kololo',
      blockNo: '14',
      plotNo: '12',
      tenure: 'Mailo',
      instructionToSurveyNo: 'IS/KMP/2026/001',
      jobRecordJacketNo: 'JRJ/KMP/2026/019',
      surveyorRegNo: 'SRB/UG/204',
      landBoardMinuteRef: 'KDLB Min 12/2026',
      primaryMarkstoneId: samplePrimaryStations[0].id,
      primaryMarkstoneCode: samplePrimaryStations[0].code,
      landBoardStage: 'dlb_approved',
      alcWitnessed: true,
      nlisSearchVerified: true,
    });
    const fullAnalysis = validateAndAnalyzeRevision(completeParcel.revision);

    const fullAudit = evaluateUgandaLandBoardCompliance(
      completeParcel,
      fullAnalysis,
      samplePrimaryStations,
      { hasOverlap: false, overlapAreaM2: 0 }
    );
    expect(fullAudit.readinessPct).toBe(100);
    expect(fullAudit.passedCount).toBe(fullAudit.totalCount);
  });

  it('generates an indicative Uganda JRJ / Deed Plan summary containing cadastral & tie details', () => {
    const parcel = makeUgParcel({
      district: 'Wakiso',
      county: 'Kyadondo',
      blockNo: '208',
      plotNo: '45',
      tenure: 'Mailo',
      instructionToSurveyNo: 'IS/WKS/2026/088',
      jobRecordJacketNo: 'JRJ/WKS/2026/104',
      primaryMarkstoneId: samplePrimaryStations[0].id,
      primaryMarkstoneCode: samplePrimaryStations[0].code,
      landBoardStage: 'jrj_submitted',
    });
    const analysis = validateAndAnalyzeRevision(parcel.revision);
    const tie = computePrimaryMarkstoneTie(parcel, samplePrimaryStations);
    const audit = evaluateUgandaLandBoardCompliance(parcel, analysis, samplePrimaryStations, {
      hasOverlap: false,
    });
    const text = buildUgandaDeedPlanSummaryText(parcel, analysis, tie, audit);
    expect(text).toContain('UGANDA CADASTRAL & LAND BOARD SUMMARY');
    expect(text).toContain('Block 208');
    expect(text).toContain('Plot 45');
    expect(text).toContain('IS/WKS/2026/088');
    expect(text).toContain('JRJ/WKS/2026/104');
    expect(text).toContain('PM-KMP-01');
    expect(text).toContain('Indicative');
  });
});
