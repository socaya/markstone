import { describe, expect, it } from 'vitest';
import {
  GLOBAL_GEODETIC_CONTROL_POINTS,
  GLOBAL_GEODETIC_PORTAL_INFO,
  findNearbyGlobalControlPoints,
  globalControlPointToSurveyPoint,
} from '../../data/globalGeodeticControl';
import {
  UGANDA_NATIONAL_CONTROL_POINTS,
  UGANDA_UGRF_PORTAL_INFO,
  findNearbyUgandaControlPoints,
  formatControlDistance,
  parseOfficialControlPointsCsv,
  ugandaControlPointToSurveyPoint,
} from '../../data/ugandaControlPoints';

describe('Uganda National Geodetic Control Network catalog', () => {
  it('covers all 4 regions of Uganda with unique station codes and valid geographic bounds', () => {
    expect(UGANDA_NATIONAL_CONTROL_POINTS.length).toBeGreaterThanOrEqual(40);

    const codes = new Set<string>();
    const regions = new Set<string>();
    for (const st of UGANDA_NATIONAL_CONTROL_POINTS) {
      expect(codes.has(st.code.toUpperCase())).toBe(false);
      codes.add(st.code.toUpperCase());
      regions.add(st.region);

      expect(st.lat).toBeGreaterThanOrEqual(-1.6);
      expect(st.lat).toBeLessThanOrEqual(4.3);
      expect(st.lon).toBeGreaterThanOrEqual(29.4);
      expect(st.lon).toBeLessThanOrEqual(35.1);
      expect(st.elevationM).toBeGreaterThan(600);
      expect(st.elevationM).toBeLessThan(2600);
      expect(st.sourceUrl).toMatch(/^https:\/\//);
    }

    expect(regions.has('Central')).toBe(true);
    expect(regions.has('Eastern')).toBe(true);
    expect(regions.has('Northern')).toBe(true);
    expect(regions.has('Western')).toBe(true);
  });

  it('includes exactly 5 published official IGS / MLHUD UGRF CORS stations with DOMES numbers', () => {
    const published = UGANDA_NATIONAL_CONTROL_POINTS.filter(
      (s) => s.coordinateTier === 'published_igs_ugrf'
    );
    expect(published.map((s) => s.code).sort()).toEqual([
      'ARUA00UGA',
      'ENTB00UGA',
      'FPRT00UGA',
      'MBAR00UGA',
      'SRTI00UGA',
    ]);
    for (const st of published) {
      expect(st.domesNumber).toMatch(/^339\d{2}M00\d$/);
      expect(st.ntripMountpoint).toBeTruthy();
    }
    expect(UGANDA_UGRF_PORTAL_INFO.sbcPortalUrl).toBe('https://ugrf.mlhud.go.ug/sbc');
  });

  it('ranks nearby Uganda control points strictly ascending by geodesic distance and respects filters', () => {
    const kampala: [number, number] = [32.5825, 0.3136];
    const allNearby = findNearbyUgandaControlPoints(kampala);
    expect(allNearby.length).toBe(UGANDA_NATIONAL_CONTROL_POINTS.length);
    for (let i = 1; i < allNearby.length; i += 1) {
      expect(allNearby[i].distanceM).toBeGreaterThanOrEqual(allNearby[i - 1].distanceM);
    }

    const publishedOnly = findNearbyUgandaControlPoints(kampala, {
      tier: 'published_igs_ugrf',
    });
    expect(publishedOnly[0].station.code).toBe('ENTB00UGA');
    expect(publishedOnly[0].distanceKm).toBeGreaterThan(20);
    expect(publishedOnly[0].distanceKm).toBeLessThan(45);
    expect(publishedOnly[0].arc1960.zone).toBe(36);
    expect(publishedOnly[0].arc1960.hemisphere).toBe('N');

    const within50 = findNearbyUgandaControlPoints(kampala, { maxRadiusKm: 50 });
    expect(within50.length).toBeGreaterThan(0);
    expect(within50.every((r) => r.distanceKm <= 50)).toBe(true);

    const northern = findNearbyUgandaControlPoints(kampala, { region: 'Northern' });
    expect(northern.length).toBeGreaterThan(0);
    expect(northern.every((r) => r.station.region === 'Northern')).toBe(true);

    const searchSoroti = findNearbyUgandaControlPoints(kampala, { query: 'SRTI00UGA' });
    expect(searchSoroti).toHaveLength(1);
    expect(searchSoroti[0].station.district).toBe('Soroti');
  });

  it('preserves coordinate provenance when converting to SurveyPointRecord', () => {
    const entb = UGANDA_NATIONAL_CONTROL_POINTS.find((s) => s.code === 'ENTB00UGA')!;
    const gulu = UGANDA_NATIONAL_CONTROL_POINTS.find((s) => s.code === 'GULU')!;

    const entbPoint = ugandaControlPointToSurveyPoint(entb, 'ws-test');
    expect(entbPoint.isOfficialPrimary).toBe(true);
    expect(entbPoint.status).toBe('verified');
    expect(entbPoint.accuracyM).toBe(0.005);
    expect(entbPoint.notes).toContain('DOMES 33903M002');

    const guluPoint = ugandaControlPointToSurveyPoint(gulu, 'ws-test');
    expect(guluPoint.isOfficialPrimary).toBe(false);
    expect(guluPoint.status).toBe('observed');
    expect(guluPoint.accuracyM).toBeNull();
  });

  it('parses official MLHUD / UGRF CSV and TSV coordinate sheets and reports invalid rows', () => {
    const csv = [
      'Code,Name,Latitude,Longitude,ElevationM,District,Authority',
      'UGRF-KLA-01,Kololo Trig Pillar,0.326410,32.594120,1311.4,Kampala,MLHUD UGRF SBC',
      'UGRF-MBR-02\tMbarara Secondary\t-0.610200\t30.654300\t1432.0\tMbarara\tMLHUD',
      'BAD-ROW,MissingCols,0.31',
      'OUT-RANGE,InvalidCoords,95.2,32.5',
    ].join('\n');

    const res = parseOfficialControlPointsCsv(csv, 'ws-ug');
    expect(res.points).toHaveLength(2);
    expect(res.errors).toHaveLength(2);

    expect(res.points[0].code).toBe('UGRF-KLA-01');
    expect(res.points[0].datum).toBe('Arc1960_UTM36N');
    expect(res.points[0].isOfficialPrimary).toBe(true);
    expect(res.points[0].elevationM).toBe(1311.4);

    expect(res.points[1].code).toBe('UGRF-MBR-02');
    expect(res.points[1].datum).toBe('Arc1960_UTM36S');
    expect(res.points[1].lat).toBeCloseTo(-0.6102, 5);

    const empty = parseOfficialControlPointsCsv('   ', 'ws-ug');
    expect(empty.points).toHaveLength(0);
    expect(empty.errors.length).toBeGreaterThan(0);
  });

  it('formats control distances using full professional unit names', () => {
    expect(formatControlDistance(420)).toBe('420 meters');
    expect(formatControlDistance(2450)).toBe('2.45 km');
  });
});

describe('Global 2026 Geodetic Control Database (ITRF2020 / IGS20 + Regional CORS)', () => {
  it('preloads 90+ unique 2026 stations spanning all 6 continents with valid coordinates', () => {
    expect(GLOBAL_GEODETIC_CONTROL_POINTS.length).toBeGreaterThanOrEqual(90);
    expect(GLOBAL_GEODETIC_PORTAL_INFO.catalogEdition).toContain('2026');

    const codes = new Set<string>();
    const continents = new Set<string>();
    for (const st of GLOBAL_GEODETIC_CONTROL_POINTS) {
      expect(codes.has(st.code.toUpperCase())).toBe(false);
      codes.add(st.code.toUpperCase());
      continents.add(st.continent);
      expect(st.lat).toBeGreaterThanOrEqual(-90);
      expect(st.lat).toBeLessThanOrEqual(90);
      expect(st.lon).toBeGreaterThanOrEqual(-180);
      expect(st.lon).toBeLessThanOrEqual(180);
      expect(st.epoch).toBe('2026');
    }

    expect(Array.from(continents).sort()).toEqual([
      'Africa',
      'Asia',
      'Europe',
      'North America',
      'Oceania',
      'South America',
    ]);
  });

  it('finds nearest IGS20 stations accurately anywhere on Earth with WGS84 UTM and East Africa Arc 1960', () => {
    // London -> HERS00GBR (~65 km)
    const nearLondon = findNearbyGlobalControlPoints([-0.1276, 51.5072], { limit: 3 });
    expect(nearLondon[0].station.code).toBe('HERS00GBR');
    expect(nearLondon[0].wgs84Utm.zone).toBe(31);
    expect(nearLondon[0].arc1960).toBeNull();

    // Tokyo -> TSKB00JPN (~55 km)
    const nearTokyo = findNearbyGlobalControlPoints([139.6917, 35.6895], { limit: 3 });
    expect(nearTokyo[0].station.code).toBe('TSKB00JPN');
    expect(nearTokyo[0].station.continent).toBe('Asia');

    // Washington DC -> GODS00USA (~20 km)
    const nearDc = findNearbyGlobalControlPoints([-77.0369, 38.9072], { limit: 3 });
    expect(nearDc[0].station.code).toBe('GODS00USA');

    // Nairobi -> RCMN00KEN with Arc 1960 UTM populated
    const nearNairobi = findNearbyGlobalControlPoints([36.8219, -1.2921], { limit: 3 });
    expect(nearNairobi[0].station.code).toBe('RCMN00KEN');
    expect(nearNairobi[0].arc1960).not.toBeNull();
    expect(nearNairobi[0].arc1960?.hemisphere).toBe('S');

    // Sydney -> TIDB00AUS
    const nearSydney = findNearbyGlobalControlPoints([151.2093, -33.8688], { limit: 3 });
    expect(nearSydney[0].station.code).toBe('TIDB00AUS');
  });

  it('converts global IGS20 stations cleanly to workspace SurveyPointRecords', () => {
    const wtzr = GLOBAL_GEODETIC_CONTROL_POINTS.find((s) => s.code === 'WTZR00DEU')!;
    const pt = globalControlPointToSurveyPoint(wtzr, 'ws-global');
    expect(pt.isOfficialPrimary).toBe(true);
    expect(pt.status).toBe('verified');
    expect(pt.notes).toContain('ITRF2020 / IGS20');
    expect(pt.notes).toContain('DOMES 14201M010');
  });
});
