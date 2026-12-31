import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NTRIP_PROFILE,
  DEFAULT_PREFS,
  loadPreferences,
  PREFS_STORAGE_KEY,
  savePreferences,
} from '../localStore';

const REPO_ROOT = path.resolve(__dirname, '../../..');

describe('Dashboard Brand Colour Discipline & Extended Settings Persistence', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => store.clear(),
      },
    });
  });

  it('enforces strict Markstone brand colour combinations on SurveyDashboardWorkspace with zero blue/green rainbow series', () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/SurveyDashboardWorkspace.tsx'),
      'utf8'
    );
    expect(src).not.toContain('#2354AC');
    expect(src).not.toContain('#35662C');
    expect(src).toContain('#191F24');
    expect(src).toContain('#FF6500');
  });

  it('hydrates legacy 4-field preferences JSON with safe defaults for all new Settings options', () => {
    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        areaUnit: 'ha',
        lengthUnit: 'ft',
        coordFormat: 'dms',
        gnssGateM: 3,
      })
    );

    const loaded = loadPreferences();
    expect(loaded.areaUnit).toBe('ha');
    expect(loaded.lengthUnit).toBe('ft');
    expect(loaded.coordFormat).toBe('dms');
    expect(loaded.gnssGateM).toBe(3);
    expect(loaded.defaultCaptureMode).toBe(DEFAULT_PREFS.defaultCaptureMode);
    expect(loaded.gnssMinSamples).toBe(DEFAULT_PREFS.gnssMinSamples);
    expect(loaded.defaultMonumentType).toBe(DEFAULT_PREFS.defaultMonumentType);
    expect(loaded.overlapGuardMode).toBe(DEFAULT_PREFS.overlapGuardMode);
    expect(loaded.autoTieControl).toBe(true);
    expect(loaded.preferredCrs).toBe('wgs84_utm_auto');
    expect(loaded.bearingFormat).toBe('azimuth_deg');
    expect(loaded.coordPrecision).toBe(6);
    expect(loaded.defaultNearbyControlRadiusKm).toBe(150);
    expect(loaded.ntripProfile.host).toBe(DEFAULT_NTRIP_PROFILE.host);
  });

  it('persists and sanitizes custom Survey Defaults, Units & CRS, Nearby Control Radius, and NTRIP caster settings', () => {
    const saveRes = savePreferences({
      ...DEFAULT_PREFS,
      areaUnit: 'decimals',
      lengthUnit: 'km',
      coordFormat: 'utm',
      gnssGateM: 10,
      defaultCaptureMode: 'satellite_plot',
      gnssMinSamples: 30,
      defaultMonumentType: 'brass_plaque',
      overlapGuardMode: 'block_commit',
      autoTieControl: false,
      preferredCrs: 'arc1960_utm36n',
      bearingFormat: 'quadrant',
      coordPrecision: 7,
      defaultNearbyControlRadiusKm: 500,
      ntripProfile: {
        enabled: true,
        label: 'Uganda MLHUD UGRF CORS',
        host: 'ugrf.mlhud.go.ug',
        port: 2101,
        mountpoint: 'MBAR',
        streamFormat: 'RTCM3.3',
      },
    });
    expect(saveRes.ok).toBe(true);

    const reloaded = loadPreferences();
    expect(reloaded.defaultCaptureMode).toBe('satellite_plot');
    expect(reloaded.gnssMinSamples).toBe(30);
    expect(reloaded.defaultMonumentType).toBe('brass_plaque');
    expect(reloaded.overlapGuardMode).toBe('block_commit');
    expect(reloaded.autoTieControl).toBe(false);
    expect(reloaded.preferredCrs).toBe('arc1960_utm36n');
    expect(reloaded.bearingFormat).toBe('quadrant');
    expect(reloaded.coordPrecision).toBe(7);
    expect(reloaded.defaultNearbyControlRadiusKm).toBe(500);
    expect(reloaded.ntripProfile.enabled).toBe(true);
    expect(reloaded.ntripProfile.mountpoint).toBe('MBAR');

    // Invalid port / enum values fall back safely
    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        gnssGateM: 99,
        defaultNearbyControlRadiusKm: 99999,
        ntripProfile: { host: 'ugrf.mlhud.go.ug', port: -50, mountpoint: 'ENTB', streamFormat: 'BAD' },
      })
    );
    const sanitized = loadPreferences();
    expect(sanitized.gnssGateM).toBe(DEFAULT_PREFS.gnssGateM);
    expect(sanitized.defaultNearbyControlRadiusKm).toBe(150);
    expect(sanitized.ntripProfile.port).toBe(2101);
    expect(sanitized.ntripProfile.streamFormat).toBe('RTCM3.3');
  });

  it('keeps SettingsHubWorkspace free of static pill Badges and exposes full professional unit labels', () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/SettingsHubWorkspace.tsx'),
      'utf8'
    );
    expect(src).not.toContain('<Badge');
    expect(src).toContain('Square meters');
    expect(src).toContain('Kilometers');
    expect(src).toContain('ugrf.mlhud.go.ug');
    expect(src).toContain('Download Verified Backup (.json)');
  });
});
