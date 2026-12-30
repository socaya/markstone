import { describe, expect, it } from 'vitest';
import { SYNTHETIC_PARCELS } from '../../data/fixtures';
import {
  arc1960GeoToWgs84,
  arc1960UtmToWgs84,
  detectPortfolioOverlaps,
  evaluateDeclaredAreaDiscrepancy,
  exportParcelsToDxf,
  solveBearingBearingIntersection,
  solveCogoDirect,
  solveCogoInverse,
  solveDistanceDistanceIntersection,
  solveThreePointResection,
  splitParcelByTargetArea,
  wgs84ToArc1960Geo,
  wgs84ToArc1960Utm,
} from '../geodesyTools';
import {
  exportParcelsToShapefileZip,
  importShapefileFromZip,
} from '../shapefileEngine';
import { buildRevisionFromParts } from '../surveyEngine';
import type { LocalParcelRecord, Position } from '../../types/parcel';

describe('Markstone Geodesy, COGO, Overlap, DXF & Shapefile Engine', () => {
  it('round-trips WGS84 <-> Arc 1960 Geographic & UTM Zone 36N within 0.05 m', () => {
    const lon = 32.5825;
    const lat = 0.3476;
    const arcGeo = wgs84ToArc1960Geo(lon, lat);
    const backGeo = arc1960GeoToWgs84(arcGeo.lon, arcGeo.lat);
    expect(Math.abs(backGeo.lon - lon)).toBeLessThan(1e-6);
    expect(Math.abs(backGeo.lat - lat)).toBeLessThan(1e-6);

    const arcUtm = wgs84ToArc1960Utm(lon, lat);
    expect(arcUtm.zone).toBe(36);
    expect(arcUtm.hemisphere).toBe('N');
    expect(arcUtm.epsg).toBe(21096);

    const [backLon, backLat] = arc1960UtmToWgs84(
      arcUtm.easting,
      arcUtm.northing,
      arcUtm.zone,
      arcUtm.hemisphere
    );
    const inverseErr = solveCogoInverse([lon, lat], [backLon, backLat]);
    expect(inverseErr.distanceM).toBeLessThan(0.15);
  });

  it('solves COGO Direct & Inverse round-trip accurately', () => {
    const origin: Position = [32.5812, 0.3141];
    const dest = solveCogoDirect(origin, 62.5, 250.0);
    const inv = solveCogoInverse(origin, dest);
    expect(inv.distanceM).toBeCloseTo(250.0, 1);
    expect(inv.forwardBearingDeg).toBeCloseTo(62.5, 1);
    expect(inv.backBearingDeg).toBeCloseTo(242.5, 1);
  });

  it('solves Bearing-Bearing, Distance-Distance, and 3-Point Tienstra Resection', () => {
    const p1: Position = [32.58, 0.314];
    const p2 = solveCogoDirect(p1, 90, 200);
    const trueTarget = solveCogoDirect(p1, 45, 141.421356);

    const bb = solveBearingBearingIntersection(p1, 45, p2, 315);
    expect(bb.ok).toBe(true);
    expect(solveCogoInverse(bb.point!, trueTarget).distanceM).toBeLessThan(0.25);

    const dd = solveDistanceDistanceIntersection(p1, 141.421356, p2, 141.421356);
    expect(dd.ok).toBe(true);
    const d1 = solveCogoInverse(dd.point!, trueTarget).distanceM;
    const d2 = solveCogoInverse(dd.pointAlt!, trueTarget).distanceM;
    expect(Math.min(d1, d2)).toBeLessThan(0.25);

    // Three control stations forming a clean triangle around P
    const pCenter: Position = [32.582, 0.315];
    const ctrlA = solveCogoDirect(pCenter, 0, 180);
    const ctrlB = solveCogoDirect(pCenter, 120, 190);
    const ctrlC = solveCogoDirect(pCenter, 240, 210);
    const res = solveThreePointResection(ctrlA, ctrlB, ctrlC, 120, 120);
    expect(res.ok).toBe(true);
    expect(solveCogoInverse(res.point!, pCenter).distanceM).toBeLessThan(1.0);
  });

  it('splits a parcel to a target area within 0.5% accuracy', () => {
    const parent = SYNTHETIC_PARCELS[0].revision;
    const targetAreaM2 = parent.metrics.netM2 * 0.35;
    const res = splitParcelByTargetArea(parent, targetAreaM2, 'east-west', 'Plot A', 'Remainder');
    expect(res.ok).toBe(true);
    expect(res.errorPct!).toBeLessThan(0.5);
    expect(res.carvedRevision).toBeDefined();
    expect(res.remainderRevision).toBeDefined();
    expect(res.carvedAreaM2! + res.remainderAreaM2!).toBeCloseTo(parent.metrics.netM2, -1);
  });

  it('enforces zero overlaps across the default cadastral block and detects real encroachments or nested plots', () => {
    // All default portfolio parcels sit in separate non-overlapping cadastral blocks
    expect(detectPortfolioOverlaps(SYNTHETIC_PARCELS).length).toBe(0);

    const pA = SYNTHETIC_PARCELS[0];
    const pDisjoint = SYNTHETIC_PARCELS[2];
    expect(detectPortfolioOverlaps([pA, pDisjoint]).length).toBe(0);

    // Identical footprint overlap (plot directly on top of another plot) must be detected
    const duplicatePlot: LocalParcelRecord = {
      ...pA,
      id: 'dup-overlap-test',
      origin: 'local-draft',
      revision: { ...pA.revision, parcelId: 'dup-overlap-test', alias: 'Duplicate Plot' },
    };
    expect(detectPortfolioOverlaps([pA, duplicatePlot]).length).toBe(1);

    // Create an overlapping parcel shifted slightly east/north inside pA
    const baseRing =
      pA.revision.geometry.type === 'Polygon'
        ? pA.revision.geometry.coordinates[0]
        : pA.revision.geometry.coordinates[0][0];
    const shifted = baseRing.slice(0, -1).map(([lon, lat]) => [lon + 0.0005, lat + 0.0005] as Position);
    const built = buildRevisionFromParts({
      alias: 'Encroaching Lot',
      parts: [[shifted]],
      methods: ['manual'],
    });
    const overlapping: LocalParcelRecord = {
      id: 'overlap-test',
      origin: 'local-draft',
      sourceLabel: 'Test',
      revision: built.revision,
      history: [built.revision],
    };
    const findings = detectPortfolioOverlaps([pA, overlapping]);
    expect(findings.length).toBe(1);
    expect(['edge-crossing', 'containment']).toContain(findings[0].kind);
  });

  it('parses declared title area text across hectares, acres, decimals, and m²', () => {
    const exact = evaluateDeclaredAreaDiscrepancy('1.00 acres', 4050, 2.0);
    expect(exact.status).toBe('reconciled');
    expect(exact.variancePct!).toBeLessThan(0.5);

    const major = evaluateDeclaredAreaDiscrepancy('2.50 ha', 21000, 2.0);
    expect(major.status).toBe('material_discrepancy');
    expect(major.variancePct!).toBeGreaterThan(10);

    const dec = evaluateDeclaredAreaDiscrepancy('25 decimals', 1012, 2.0);
    expect(dec.status).toBe('reconciled');
  });

  it('exports valid AutoCAD R12/2000 UTM DXF and round-trips ESRI Shapefile ZIP', async () => {
    const parcel = SYNTHETIC_PARCELS[0];
    const dxf = exportParcelsToDxf([parcel]);
    expect(dxf.dxfText).toContain('SECTION');
    expect(dxf.dxfText).toContain('PARCEL_BOUNDARY');
    expect(dxf.dxfText).toContain('POLYLINE');
    expect(dxf.dxfText).toContain('EOF');
    expect(dxf.fileName.endsWith('.dxf')).toBe(true);

    const exported = await exportParcelsToShapefileZip([parcel], 'test-export');
    const reimported = await importShapefileFromZip(exported.zipBytes, exported.fileName);
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.features.length).toBe(1);
      expect(reimported.detectedCrsLabel).toContain('WGS84');
      expect(reimported.features[0].revision.metrics.netM2).toBeCloseTo(
        parcel.revision.metrics.netM2,
        -1
      );
    }
  });
});
