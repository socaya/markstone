import { describe, expect, it } from 'vitest';
import eastGardenRaw from '../../../contracts/examples/east-garden.json';
import twoFieldsRaw from '../../../contracts/examples/two-fields.json';
import { SYNTHETIC_PARCELS, VALIDATION_SUITE_CASES } from '../../data/fixtures';
import {
  buildLargeEstateBenchmarkParcel,
  buildV15BenchmarkParcel,
  dmsToDecimal,
  evaluateGnssWindow,
  exportRevisionToCsv,
  exportRevisionToGeoJson,
  formatDms,
  parseKmlToGeometry,
  parseNmeaSentence,
  runSubdivisionPlanner,
  solveGeodesicTraverse,
  utmToWgs84,
  wgs84ToUtm,
} from '../advancedSurvey';
import { MAX_IMPORT_BYTES, stageLocalFileImport } from '../importGuard';
import { createVerifiedBackupArchive, verifyAndParseBackupArchive } from '../localStore';
import { calculateSurveyQuote, DEFAULT_RATE_CARD } from '../saasStore';
import {
  exportParcelsToShapefileZip,
  exportSubdivisionToShapefileZip,
  importShapefileFromZip,
} from '../shapefileEngine';
import {
  computeRingGeodesic,
  validateAndAnalyzeRevision,
} from '../surveyEngine';
import { buildBoundaryExportPackage } from '../boundaryPackage';
import {
  getActiveClientShares,
  hasPermission,
  INITIAL_MODULE_REGISTRY,
  INITIAL_PROPERTIES,
  INITIAL_SHARE_GRANTS,
  isModuleEntitled,
  isPlatformOperator,
} from '../platformStore';
import {
  buildNavigationHash,
  checkRouteRoleAccess,
  parseNavigationHash,
} from '../navigationRouter';
import type { GnssSample, LocalParcelRecord, ParcelRevision, Position } from '../../types/parcel';

const eastGarden = eastGardenRaw as ParcelRevision;
const twoFields = twoFieldsRaw as ParcelRevision;

describe('Markstone Survey Engine — Contract & Geometry Validation (V01/V02/T01/T03)', () => {
  it('validates East Garden and matches WGS84 ellipsoidal totals within tolerance', () => {
    const analysis = validateAndAnalyzeRevision(eastGarden);
    expect(analysis.valid).toBe(true);
    expect(analysis.metricsMatch).toBe(true);
    expect(analysis.computedMetrics).not.toBeNull();
    expect(analysis.computedMetrics!.grossM2).toBeCloseTo(12309.072079, 4);
    expect(analysis.computedMetrics!.excludedM2).toBeCloseTo(0, 6);
    expect(analysis.computedMetrics!.netM2).toBeCloseTo(12309.072079, 4);
    expect(analysis.computedMetrics!.outerM).toBeCloseTo(443.787533, 4);
    expect(analysis.computedMetrics!.allEdgesM).toBeCloseTo(443.787533, 4);
  });

  it('validates Two Fields MultiPolygon with exclusion hole and matches WGS84 totals', () => {
    const analysis = validateAndAnalyzeRevision(twoFields);
    expect(analysis.valid).toBe(true);
    expect(analysis.metricsMatch).toBe(true);
    expect(analysis.parts).toHaveLength(2);
    expect(analysis.parts[0].holes).toHaveLength(1);
    expect(analysis.computedMetrics!.grossM2).toBeCloseTo(24618.144147, 4);
    expect(analysis.computedMetrics!.excludedM2).toBeCloseTo(3077.26802, 4);
    expect(analysis.computedMetrics!.netM2).toBeCloseTo(21540.876127, 4);
    expect(analysis.computedMetrics!.outerM).toBeCloseTo(887.575066, 4);
    expect(analysis.computedMetrics!.allEdgesM).toBeCloseTo(1109.468833, 4);
  });

  it('passes all positive and rejects all negative cases in VALIDATION_SUITE_CASES', () => {
    for (const tc of VALIDATION_SUITE_CASES) {
      const result = validateAndAnalyzeRevision(tc.payload);
      expect(result.valid, `Case ${tc.id} (${tc.name})`).toBe(tc.expectedValid);
    }
  });

  it('rejects additional unapproved properties inside metrics (additionalProperties: false)', () => {
    const tampered = {
      ...eastGarden,
      metrics: {
        ...eastGarden.metrics,
        internalOwnerEstimate: 999,
      },
    };
    const result = validateAndAnalyzeRevision(tampered);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === 'ADDITIONAL_PROPERTY_FORBIDDEN')).toBe(true);
  });

  it('preserves absolute geodesic area and perimeter when ring winding is reversed (T01)', () => {
    if (eastGarden.geometry.type !== 'Polygon') throw new Error('Expected Polygon');
    const ccwRing = eastGarden.geometry.coordinates[0];
    const cwRing = ccwRing.slice().reverse();
    const g1 = computeRingGeodesic(ccwRing);
    const g2 = computeRingGeodesic(cwRing);
    expect(Math.abs(g1.absAreaM2 - g2.absAreaM2)).toBeLessThan(1e-6);
    expect(Math.abs(g1.perimeterM - g2.perimeterM)).toBeLessThan(1e-6);
    expect(Math.sign(g1.signedAreaM2)).toBe(-Math.sign(g2.signedAreaM2));
  });
});

describe('CRS & Coordinate Conversions (CRS01)', () => {
  const testPoints: { label: string; lon: number; lat: number; expectedEpsg: number }[] = [
    { label: 'Kampala (36N)', lon: 32.5825, lat: 0.3476, expectedEpsg: 32636 },
    { label: 'Masaka South (36S)', lon: 31.7341, lat: -0.3338, expectedEpsg: 32736 },
    { label: 'Fort Portal West (35N)', lon: 29.85, lat: 0.65, expectedEpsg: 32635 },
    { label: 'Kabale South-West (35S)', lon: 29.9856, lat: -1.2486, expectedEpsg: 32735 },
  ];

  it('round-trips WGS84 <-> UTM across Zones 35/36 North & South within 1e-5 degrees', () => {
    for (const pt of testPoints) {
      const utm = wgs84ToUtm(pt.lon, pt.lat);
      expect(utm.epsg).toBe(pt.expectedEpsg);
      const [lonOut, latOut] = utmToWgs84(utm.easting, utm.northing, utm.zone, utm.hemisphere);
      expect(Math.abs(lonOut - pt.lon)).toBeLessThan(1e-5);
      expect(Math.abs(latOut - pt.lat)).toBeLessThan(1e-5);
    }
  });

  it('converts DMS to decimal degrees accurately with hemisphere sign', () => {
    expect(dmsToDecimal(32, 34, 57, 'E')).toBeCloseTo(32.5825, 5);
    expect(dmsToDecimal(1, 14, 54.96, 'S')).toBeCloseTo(-1.2486, 4);
    expect(formatDms(32.5825, false)).toContain('32° 34\'');
  });
});

describe('Stationary GNSS Occupation Medoid Gate (GPS03–GPS05 / T04)', () => {
  const baseLon = 32.0005;
  const baseLat = 0.0005;

  function makeSteadySamples(count: number, stepMs = 1000): GnssSample[] {
    const startTs = 1767000000000;
    return Array.from({ length: count }, (_, idx) => ({
      id: idx + 1,
      lon: baseLon + ((idx % 3) - 1) * 0.000002, // ~0.22 m scatter
      lat: baseLat + (((idx + 1) % 3) - 1) * 0.000002,
      reportedRadiusM: 2.1,
      timestampMs: startTs + idx * stepMs,
      elapsedMs: idx * stepMs,
      mock: false,
    }));
  }

  it('marks window ready once >=6 inliers span >=5s within 2.5 m medoid gate', () => {
    const samples = makeSteadySamples(7, 1000); // 0s..6s
    const ev = evaluateGnssWindow(samples, 5);
    expect(ev.state).toBe('ready');
    expect(ev.inlierCount).toBe(7);
    expect(ev.center).not.toBeNull();
    expect(ev.maxResidualM!).toBeLessThan(2.5);
  });

  it('rejects mock samples and samples outside the screening radius gate', () => {
    const samples = makeSteadySamples(7, 1000).map((s, idx) =>
      idx < 4 ? { ...s, mock: true } : { ...s, reportedRadiusM: 8.5 }
    );
    const ev = evaluateGnssWindow(samples, 5);
    expect(ev.state).toBe('acquiring');
    expect(ev.acceptedCount).toBe(0);
  });

  it('excludes a single 4.5 m multipath spike while keeping >=80% steady inliers ready', () => {
    const samples = makeSteadySamples(8, 1000);
    // Inject a 4.5 m outlier in the middle (not latest)
    samples[3] = {
      ...samples[3],
      lon: baseLon + 0.000042, // ~4.67 m east
    };
    const ev = evaluateGnssWindow(samples, 5);
    expect(ev.inlierCount).toBe(7);
    expect(ev.inlierSampleIds.has(samples[3].id)).toBe(false);
    expect(ev.state).toBe('ready');
  });

  it('blocks readiness when coverage duration is under 5 seconds', () => {
    const samples = makeSteadySamples(6, 600); // 3.0 s total span
    const ev = evaluateGnssWindow(samples, 5);
    expect(ev.state).toBe('sampling');
    expect(ev.reason).toContain('5.0s');
  });
});

describe('Geodesic Traverse & Bowditch Closure (CAP05)', () => {
  it('closes a 100 m square traverse with sub-centimetre misclosure and adjusted corners', () => {
    const start: Position = [32.0, 0.0];
    const sol = solveGeodesicTraverse(
      start,
      [
        { id: '1', bearingDeg: 90, distanceM: 100 },
        { id: '2', bearingDeg: 0, distanceM: 100 },
        { id: '3', bearingDeg: 270, distanceM: 100 },
        { id: '4', bearingDeg: 180, distanceM: 100 },
      ],
      0
    );
    expect(sol.totalDistanceM).toBe(400);
    expect(sol.misclosureM).toBeLessThan(0.05);
    expect(sol.adjustedPoints).toHaveLength(4);
  });
});

describe('Subdivision Planner & V15 Benchmark Reconciliation (SUB01/SUB02/V15)', () => {
  const v15 = buildV15BenchmarkParcel();

  it('subdivides 200x200 ft benchmark into 8 full 50x100 ft lots with zero residual', () => {
    const res = runSubdivisionPlanner(v15.geometry, {
      mode: 'rectangular',
      lotWidthM: 50 * 0.3048, // 15.24 m
      lotDepthM: 100 * 0.3048, // 30.48 m
      targetCount: 8,
      roadWidthM: 0,
      roadSide: 'none',
      orientation: 'east-west',
    });
    const fullLots = res.lots.filter((l) => l.kind === 'lot');
    const residuals = res.lots.filter((l) => l.kind === 'residual');
    expect(fullLots).toHaveLength(8);
    expect(residuals).toHaveLength(0);
    expect(res.reconciled).toBe(true);
    expect(res.reconciliationDiffM2).toBeLessThanOrEqual(res.reconciliationToleranceM2);
  });

  it('reserves a 20x200 ft road (36,000 ft² developable), separates residuals, and reconciles', () => {
    const res = runSubdivisionPlanner(v15.geometry, {
      mode: 'rectangular',
      lotWidthM: 50 * 0.3048,
      lotDepthM: 100 * 0.3048,
      targetCount: 8,
      roadWidthM: 20 * 0.3048, // 6.096 m
      roadSide: 'south',
      orientation: 'east-west',
    });
    const devFt2 = res.developableAreaM2 / 0.09290304;
    expect(devFt2).toBeCloseTo(36000, 0);
    const fullLots = res.lots.filter((l) => l.kind === 'lot');
    const residuals = res.lots.filter((l) => l.kind === 'residual');
    // Only 1 row of 100 ft fits inside 180 ft depth -> 4 full lots + 4 residuals (50x80 ft)
    expect(fullLots).toHaveLength(4);
    expect(residuals).toHaveLength(4);
    expect(res.reconciled).toBe(true);
  });

  it('splits developable area into equal-area strips that reconcile within tolerance', () => {
    const res = runSubdivisionPlanner(v15.geometry, {
      mode: 'equal-area',
      lotWidthM: 15.24,
      lotDepthM: 30.48,
      targetCount: 5,
      roadWidthM: 6,
      roadSide: 'west',
      orientation: 'north-south',
    });
    const strips = res.lots.filter((l) => l.kind === 'lot');
    expect(strips).toHaveLength(5);
    const avg = res.developableAreaM2 / 5;
    for (const lot of strips) {
      expect(Math.abs(lot.areaM2 - avg)).toBeLessThan(0.5);
    }
    expect(res.reconciled).toBe(true);
  });
});

describe('Import/Export Safety Guards & SHA-256 Backup Verification (IO04/IO09/CAP06)', () => {
  it('neutralizes spreadsheet formula injection in CSV export aliases (IO04)', () => {
    const malicious: ParcelRevision = {
      ...eastGarden,
      alias: '=CMD|" /C calc"!A0',
    };
    const analysis = validateAndAnalyzeRevision(malicious);
    const csv = exportRevisionToCsv(malicious, analysis.edges);
    const firstDataRow = csv.split('\n')[1];
    expect(firstDataRow.startsWith(`"'=CMD`)).toBe(true);
  });

  it('rejects KML documents containing XML DOCTYPE or ENTITY declarations', () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><kml></kml>`;
    const parsed = parseKmlToGeometry(xxe);
    expect(parsed.ok).toBe(false);
  });

  it('rejects local import files exceeding the 5 MB safety limit', () => {
    const res = stageLocalFileImport({
      fileName: 'huge.geojson',
      fileSizeBytes: MAX_IMPORT_BYTES + 1,
      text: '{}',
    });
    expect(res.ok).toBe(false);
  });

  it('stages a valid GeoJSON export into a valid local Markstone revision', () => {
    const geoJsonStr = exportRevisionToGeoJson(eastGarden);
    const staged = stageLocalFileImport({
      fileName: 'east-garden.geojson',
      fileSizeBytes: geoJsonStr.length,
      text: geoJsonStr,
    });
    expect(staged.ok).toBe(true);
    if (staged.ok) {
      expect(staged.staged.detectedFormat).toBe('GeoJSON');
      expect(staged.staged.analysis.valid).toBe(true);
      expect(staged.staged.vertexCount).toBe(4);
    }
  });

  it('stages a valid CSV coordinate table into a canonical polygon revision', () => {
    const csv = [
      'lon,lat',
      '32.0000,0.0000',
      '32.0010,0.0000',
      '32.0010,0.0010',
      '32.0000,0.0010',
    ].join('\n');
    const staged = stageLocalFileImport({
      fileName: 'field-corners.csv',
      fileSizeBytes: csv.length,
      text: csv,
    });
    expect(staged.ok).toBe(true);
    if (staged.ok) {
      expect(staged.staged.detectedFormat).toBe('CSV Coordinate Table');
      expect(staged.staged.analysis.valid).toBe(true);
      expect(staged.staged.analysis.computedMetrics!.netM2).toBeCloseTo(12309.072, 1);
    }
  });

  it('creates a SHA-256 verified backup archive and detects tampering on restore (IO09)', async () => {
    const archive = await createVerifiedBackupArchive(SYNTHETIC_PARCELS);
    expect(archive.sha256).toMatch(/^[0-9a-f]{64}$/);
    const serialized = JSON.stringify(archive);

    const verified = await verifyAndParseBackupArchive(serialized);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.validParcels).toHaveLength(SYNTHETIC_PARCELS.length);
      expect(verified.skippedCount).toBe(0);
    }

    // Tamper with one alias without recomputing sha256
    const tampered = JSON.parse(serialized);
    tampered.parcels[0].revision.alias = 'Tampered Name';
    const rejected = await verifyAndParseBackupArchive(JSON.stringify(tampered));
    expect(rejected.ok).toBe(false);
  });
});

describe('Universal Access Road Network Subdivision (Zero Landlocked Plots)', () => {
  const estate = buildLargeEstateBenchmarkParcel();

  it('guarantees 100% direct road frontage on a 4.56 ha estate in rectangular auto-network mode', () => {
    const res = runSubdivisionPlanner(estate.geometry, {
      mode: 'rectangular',
      lotWidthM: 50 * 0.3048, // 15.24 m
      lotDepthM: 100 * 0.3048, // 30.48 m
      targetCount: 16,
      roadWidthM: 9.144, // 30 ft spine road
      feederRoadWidthM: 6.096, // 20 ft feeder lanes
      roadSide: 'west',
      roadNetworkMode: 'auto-network',
      orientation: 'east-west',
    });

    const roads = res.lots.filter((l) => l.kind === 'road');
    const buildable = res.lots.filter((l) => l.kind === 'lot' || l.kind === 'residual');

    expect(roads.length).toBeGreaterThanOrEqual(2); // spine + at least 1 internal feeder
    expect(buildable.length).toBeGreaterThan(20);
    expect(res.accessAudit.allLotsServed).toBe(true);
    expect(res.accessAudit.landlockedCount).toBe(0);
    expect(res.accessAudit.roadSegmentCount).toBeGreaterThanOrEqual(2);
    for (const lot of buildable) {
      expect(lot.hasRoadAccess).toBe(true);
      if (lot.kind === 'lot') {
        expect(lot.roadFrontageM).toBeGreaterThanOrEqual(15);
      } else {
        expect(lot.roadFrontageM).toBeGreaterThan(0);
      }
      expect(lot.accessRoadLabel).toBeTruthy();
    }
    expect(res.reconciled).toBe(true);
  });

  it('guarantees 100% road frontage in equal-area auto-network mode with exact reconciliation', () => {
    const res = runSubdivisionPlanner(estate.geometry, {
      mode: 'equal-area',
      lotWidthM: 20,
      lotDepthM: 35,
      targetCount: 10,
      roadWidthM: 9,
      feederRoadWidthM: 6,
      roadSide: 'south',
      roadNetworkMode: 'auto-network',
      orientation: 'north-south',
    });

    const lots = res.lots.filter((l) => l.kind === 'lot');
    expect(lots).toHaveLength(10);
    expect(res.accessAudit.allLotsServed).toBe(true);
    expect(res.accessAudit.landlockedCount).toBe(0);
    expect(res.reconciled).toBe(true);
  });
});

describe('ESRI Shapefile (.shp/.shx/.dbf/.prj/.zip) Binary Writer & Reader', () => {
  it('round-trips East Garden and Two Fields (MultiPolygon + Hole) via .shp.zip accurately', async () => {
    const records: LocalParcelRecord[] = [
      {
        id: eastGarden.parcelId,
        origin: 'synthetic-fixture',
        sourceLabel: 'Fixture',
        revision: eastGarden,
        history: [eastGarden],
      },
      {
        id: twoFields.parcelId,
        origin: 'synthetic-fixture',
        sourceLabel: 'Fixture',
        revision: twoFields,
        history: [twoFields],
      },
    ];

    const exported = await exportParcelsToShapefileZip(records, 'markstone_roundtrip');
    expect(exported.fileName).toBe('markstone_roundtrip.shp.zip');
    expect(exported.featureCount).toBe(2);
    expect(exported.zipBytes.byteLength).toBeGreaterThan(400);

    const parsed = await importShapefileFromZip(exported.zipBytes, exported.fileName);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.features).toHaveLength(2);
    expect(parsed.prjText).toContain('WGS_1984');
    expect(parsed.features[0].revision.alias).toBe(eastGarden.alias);
    expect(parsed.features[0].revision.metrics.netM2).toBeCloseTo(
      eastGarden.metrics.netM2,
      2
    );
    expect(parsed.features[1].revision.alias).toBe(twoFields.alias);
    expect(parsed.features[1].revision.metrics.netM2).toBeCloseTo(
      twoFields.metrics.netM2,
      2
    );
    expect(parsed.features[1].revision.metrics.excludedM2).toBeCloseTo(
      twoFields.metrics.excludedM2,
      2
    );
  });

  it('exports a full road-access subdivision layout to a valid ESRI Shapefile .zip', async () => {
    const estate = buildLargeEstateBenchmarkParcel();
    const plan = runSubdivisionPlanner(estate.geometry, {
      mode: 'rectangular',
      lotWidthM: 20,
      lotDepthM: 35,
      targetCount: 12,
      roadWidthM: 9,
      feederRoadWidthM: 6,
      roadSide: 'west',
      roadNetworkMode: 'auto-network',
      orientation: 'east-west',
    });
    const shp = await exportSubdivisionToShapefileZip('Ntinda Ridge', plan);
    expect(shp.featureCount).toBe(plan.lots.length);

    const parsed = await importShapefileFromZip(shp.zipBytes, shp.fileName);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.features).toHaveLength(plan.lots.length);
    }
  });
});

describe('Generic Markstone Boundary Package, NMEA-0183 RTK & SaaS Quote Engine', () => {
  it('builds a signed markstone-boundary-v1 package with metric ENU & reduced setback envelope', async () => {
    const pkg = await buildBoundaryExportPackage(eastGarden, 3);
    expect(pkg.schema).toBe('markstone-boundary-v1');
    expect(pkg.projection.projectedUtmEpsg).toBe(32636);
    expect(pkg.metrics.netM2).toBeCloseTo(eastGarden.metrics.netM2, 2);
    expect(pkg.metrics.buildableEnvelopeM2).toBeGreaterThan(0);
    expect(pkg.metrics.buildableEnvelopeM2).toBeLessThan(pkg.metrics.netM2);
    expect(pkg.localMetricEnvelopeM.length).toBeGreaterThanOrEqual(4);
    expect(pkg.signatureSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('decodes valid NMEA-0183 $GNGGA RTK Fixed sentences and rejects corrupted checksums', () => {
    const valid =
      '$GNGGA,115230.00,0020.7396,N,03234.9180,E,4,18,0.6,1189.4,M,-16.8,M,1.2,0000*49';
    const fix = parseNmeaSentence(valid);
    expect(fix).not.toBeNull();
    expect(fix!.valid).toBe(true);
    expect(fix!.fixQualityCode).toBe(4);
    expect(fix!.fixQuality).toBe('RTK Fixed');
    expect(fix!.satellites).toBe(18);
    expect(fix!.hdop).toBeCloseTo(0.6, 2);
    expect(fix!.lat).toBeCloseTo(0.34566, 4);
    expect(fix!.lon).toBeCloseTo(32.581966, 4);

    // Corrupt checksum
    const bad = valid.replace('*49', '*FF');
    expect(parseNmeaSentence(bad)).toBeNull();
  });

  it('computes accurate SaaS survey quotes with mobilization, acreage, lots, road design, and tax', () => {
    const quote = calculateSurveyQuote({
      serviceType: 'subdivision-beaconing',
      areaM2: 40468.564224, // 10 acres
      lotCount: 15,
      includeRoadDesign: true,
      includeShapefilePack: true,
      rates: DEFAULT_RATE_CARD,
    });
    expect(quote.items.length).toBe(5);
    expect(quote.subtotal).toBeGreaterThan(3000);
    expect(quote.taxAmount).toBeCloseTo(quote.subtotal * (DEFAULT_RATE_CARD.taxRatePct / 100), 1);
    expect(quote.grandTotal).toBeCloseTo(quote.subtotal + quote.taxAmount, 1);
  });
});

describe('Master Plan RBAC, Module Registry Entitlements & Explicit Share Revocation', () => {
  it('enforces deny-by-default RBAC and separates platform operator privileges from subscriber roles', () => {
    expect(isPlatformOperator('platform_superadmin')).toBe(true);
    expect(isPlatformOperator('org_owner')).toBe(false);
    expect(isPlatformOperator('licensed_surveyor')).toBe(false);
    expect(isPlatformOperator('client_viewer')).toBe(false);

    expect(hasPermission('licensed_surveyor', 'survey.approve')).toBe(true);
    expect(hasPermission('qa_reviewer', 'survey.approve')).toBe(true);
    expect(hasPermission('field_surveyor', 'survey.approve')).toBe(false);
    expect(hasPermission('client_viewer', 'survey.approve')).toBe(false);

    expect(hasPermission('org_owner', 'api_keys.manage')).toBe(true);
    expect(hasPermission('field_surveyor', 'api_keys.manage')).toBe(false);
  });

  it('evaluates versioned module entitlements by enabled flag and minimum plan tier', () => {
    const apiMod = INITIAL_MODULE_REGISTRY.find((m) => m.key === 'rest-api-webhooks')!;
    expect(isModuleEntitled(apiMod, 'personal').entitled).toBe(false);
    expect(isModuleEntitled(apiMod, 'professional').entitled).toBe(false);
    expect(isModuleEntitled(apiMod, 'business').entitled).toBe(true);
    expect(isModuleEntitled({ ...apiMod, enabled: false }, 'enterprise').entitled).toBe(false);
  });

  it('excludes revoked share grants immediately from Client Portal active shares', () => {
    const activeBefore = getActiveClientShares(INITIAL_SHARE_GRANTS, 'cli-kira');
    expect(activeBefore.length).toBe(1);

    const revokedList = INITIAL_SHARE_GRANTS.map((g) => ({
      ...g,
      status: 'revoked' as const,
      revokedAtUtc: '2026-05-15T10:00:00Z',
    }));
    const activeAfter = getActiveClientShares(revokedList, 'cli-kira');
    expect(activeAfter.length).toBe(0);
  });

  it('captures complete property title particulars, sales agreement details, and proof-of-ownership vault items', () => {
    expect(INITIAL_PROPERTIES.length).toBeGreaterThanOrEqual(2);
    for (const prop of INITIAL_PROPERTIES) {
      expect(prop.volumeNumber).toBeTruthy();
      expect(prop.folioNumber).toBeTruthy();
      expect(prop.instrumentNumber).toBeTruthy();
      expect(prop.salesAgreementReference).toBeTruthy();
      expect(prop.declaredAreaText).toBeTruthy();
      expect(Array.isArray(prop.documents)).toBe(true);
      expect(prop.documents!.length).toBeGreaterThanOrEqual(1);
      expect(prop.documents!.some((d) => d.category === 'sales_agreement')).toBe(true);
    }
    const primary = INITIAL_PROPERTIES[0];
    expect(primary.documents!.some((d) => d.category === 'certificate_of_title')).toBe(true);
    expect(primary.documents!.some((d) => d.category === 'land_registry_search')).toBe(true);
  });

  it('round-trips URL hash routing for surfaces, routes, parcels, and properties and enforces RBAC route access', () => {
    const plotHash = buildNavigationHash({
      surface: 'workspace',
      route: 'plots',
      parcelId: '01960000-0000-7000-8000-000000000001',
    });
    expect(plotHash).toBe('#/workspace/plots?parcel=01960000-0000-7000-8000-000000000001');
    expect(parseNavigationHash(plotHash)).toEqual({
      surface: 'workspace',
      route: 'plots',
      parcelId: '01960000-0000-7000-8000-000000000001',
      propertyId: undefined,
    });

    const propHash = buildNavigationHash({
      surface: 'workspace',
      route: 'properties',
      propertyId: 'prop-wakiso-01',
    });
    expect(parseNavigationHash(propHash)).toEqual({
      surface: 'workspace',
      route: 'properties',
      parcelId: undefined,
      propertyId: 'prop-wakiso-01',
    });

    expect(parseNavigationHash('#/portal').surface).toBe('client-portal');
    expect(parseNavigationHash('#/operator').surface).toBe('platform-operator');
    expect(parseNavigationHash('#/workspace/unknown-route')).toEqual({
      surface: 'workspace',
      route: 'dashboard',
    });

    expect(checkRouteRoleAccess('org_owner', 'gis-api').allowed).toBe(true);
    expect(checkRouteRoleAccess('client_viewer', 'gis-api').allowed).toBe(false);
    expect(checkRouteRoleAccess('client_viewer', 'field').allowed).toBe(false);
    expect(checkRouteRoleAccess('field_surveyor', 'field').allowed).toBe(true);
    expect(checkRouteRoleAccess('field_surveyor', 'ops-billing').allowed).toBe(false);
  });
});


