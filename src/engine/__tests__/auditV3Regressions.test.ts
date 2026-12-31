import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifySurveyPointProvenance,
  isKnownSyntheticPoint,
  UGANDA_PRIMARY_MARKSTONE_CATALOG,
} from '../ugandaSurveyStandards';
import {
  resolveOfflinePackAvailability,
  type OfflineTilePackManifest,
} from '../offlineBlobDb';
import { getSidebarDestinations } from '../navigationRouter';
import type { SurveyPointRecord } from '../../types/parcel';

const REPO_ROOT = path.resolve(__dirname, '../../..');

describe('Markstone UI Enhancement Plan v3.0 Regressions (R01–R07)', () => {
  it('R01 (A01–A03): index.html writes explicit light/dark attribute before paint and index.css avoids global !important resets', () => {
    const html = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
    expect(html).toContain("localStorage.getItem('markstone_theme')");
    expect(html).toContain("setAttribute('data-theme', 'light')");
    expect(html).not.toContain('#245747');

    const css = fs.readFileSync(path.join(REPO_ROOT, 'src/index.css'), 'utf8');
    expect(css).not.toContain('[class*="rounded"]');
    expect(css).not.toContain('border-color: transparent !important');
    expect(css).toContain('outline: 2.5px solid var(--msb-focus)');
    expect(css).toContain('outline: 2.5px solid #ffffff');
  });

  it('R02 (A04): synthetic primary markstones always override verified-looking flags while authoritative records stay verified and ambiguous records require review', () => {
    // 1. Legacy workspace record with synthetic authority + legacy verified/official flags
    const legacySynthetic: SurveyPointRecord = {
      id: 'pt-pm-kmp-01',
      workspaceId: 'ws-meridian',
      parcelId: '',
      sharedReference: true,
      isOfficialPrimary: true,
      controlOrder: 'primary_order_1',
      authority: 'MLHUD Surveys & Mapping (Entebbe) — Synthetic Ref',
      datum: 'Arc1960_UTM36N',
      code: 'PM-KMP-01',
      name: 'Ntinda–Kololo Primary Markstone (Trig Pillar)',
      pointType: 'primary_markstone',
      monumentType: 'brass_plaque',
      lon: 32.58348,
      lat: 0.34692,
      elevationM: 1218.42,
      accuracyM: 0.008,
      status: 'verified',
      notes: 'Order-1 Primary Markstone reference station.',
      observedAtUtc: '2026-11-18T08:30:00Z',
    };
    const legacyProv = classifySurveyPointProvenance(legacySynthetic);
    expect(isKnownSyntheticPoint(legacySynthetic)).toBe(true);
    expect(legacyProv.kind).toBe('synthetic_sample');
    expect(legacyProv.label).toBe('Sample reference · unverified');
    expect(legacyProv.showOfficialBadge).toBe(false);
    expect(legacyProv.showFieldAccuracy).toBe(false);
    // Stored record itself is never mutated
    expect(legacySynthetic.status).toBe('verified');
    expect(legacySynthetic.isOfficialPrimary).toBe(true);

    // 2. Every catalog entry classifies as synthetic_sample
    for (const st of UGANDA_PRIMARY_MARKSTONE_CATALOG) {
      const sample: SurveyPointRecord = {
        id: `pt-${st.code}`,
        workspaceId: 'ws-test',
        parcelId: '',
        code: st.code,
        name: st.name,
        pointType: 'primary_markstone',
        monumentType: st.monumentType,
        isOfficialPrimary: false,
        authority: st.authority,
        lon: st.lon,
        lat: st.lat,
        elevationM: st.elevationM,
        accuracyM: null,
        status: 'observed',
        notes: st.notes,
        observedAtUtc: '2026-12-31T00:00:00Z',
      };
      expect(classifySurveyPointProvenance(sample).kind).toBe('synthetic_sample');
    }

    // 3. Separate authoritative field-verified station stays verified
    const authoritative: SurveyPointRecord = {
      id: 'pt-auth-1',
      workspaceId: 'ws-meridian',
      parcelId: '',
      isOfficialPrimary: true,
      controlOrder: 'primary_order_1',
      authority: 'MLHUD Dept. of Surveys & Mapping Entebbe (Control Sheet CS-2026-88)',
      datum: 'Arc1960_UTM36N',
      code: 'UG-TRIG-901',
      name: 'Verified Geodetic Pillar 901',
      pointType: 'primary_markstone',
      monumentType: 'brass_plaque',
      lon: 32.61,
      lat: 0.35,
      elevationM: 1210.0,
      accuracyM: 0.009,
      status: 'verified',
      notes: 'Observed by licensed surveyor with static GNSS occupation.',
      observedAtUtc: '2026-12-20T09:00:00Z',
    };
    const authProv = classifySurveyPointProvenance(authoritative);
    expect(authProv.kind).toBe('verified_authoritative');
    expect(authProv.showOfficialBadge).toBe(true);
    expect(authProv.showFieldAccuracy).toBe(true);

    // 4. Ambiguous record (marked verified without authority) requires review
    const ambiguous: SurveyPointRecord = {
      ...authoritative,
      id: 'pt-ambig-1',
      code: 'CUSTOM-09',
      authority: '',
    };
    const ambigProv = classifySurveyPointProvenance(ambiguous);
    expect(ambigProv.kind).toBe('unverified_review');
    expect(ambigProv.showOfficialBadge).toBe(false);
  });

  it('R03 (A05): offline tile pack availability distinguishes definition-only, unavailable, partial, and verified states', () => {
    const basePack: OfflineTilePackManifest = {
      packId: 'pack-1',
      workspaceId: 'ws-meridian',
      name: 'Wakiso Block 118',
      bounds: { minLon: 32.57, maxLon: 32.59, minLat: 0.34, maxLat: 0.35 },
      minZoom: 14,
      maxZoom: 17,
      tileCount: 40,
      estimatedMb: 1.09,
      cachedAtUtc: '2026-12-31T00:00:00Z',
      sampleTiles: [],
      verifiedCachedTiles: 0,
    };

    const defOnly = resolveOfflinePackAvailability(basePack, true);
    expect(defOnly.state).toBe('definition_only');
    expect(defOnly.badgeLabel).toBe('Pack definition saved');
    expect(defOnly.verifiedTiles).toBe(0);

    const unavailable = resolveOfflinePackAvailability(basePack, false);
    expect(unavailable.state).toBe('unavailable');
    expect(unavailable.badgeLabel).toBe('Storage unavailable');

    const partial = resolveOfflinePackAvailability({ ...basePack, verifiedCachedTiles: 12 }, true);
    expect(partial.state).toBe('partial');
    expect(partial.verifiedTiles).toBe(12);

    const verified = resolveOfflinePackAvailability({ ...basePack, verifiedCachedTiles: 40 }, true);
    expect(verified.state).toBe('verified');
    expect(verified.badgeLabel).toBe('Tiles verified');
  });

  it('R04 (A06–A08): Personal vs Professional destination scoping never exposes Projects or Clients to Personal accounts', () => {
    const personal = getSidebarDestinations({
      experience: 'personal',
      role: 'org_owner',
      tier: 'personal',
      modules: [],
    });
    const personalIds = [...personal.primary, ...personal.footer].map((d) => d.id);
    expect(personalIds).not.toContain('projects');
    expect(personalIds).not.toContain('clients');
    expect(personalIds).toContain('map');

    const professional = getSidebarDestinations({
      experience: 'professional',
      role: 'org_owner',
      tier: 'enterprise',
      modules: [],
    });
    const proIds = [...professional.primary, ...professional.footer].map((d) => d.id);
    expect(proIds).toContain('projects');
    expect(proIds).toContain('clients');
  });

  const androidWorkspacePath = path.join(
    REPO_ROOT,
    'android/app/src/main/java/com/vitalworks/vitalgeo/ui/Workspace.kt',
  );
  const iosAppPath = path.join(REPO_ROOT, 'ios/Markstone/MarkstoneApp.swift');
  const hasNativeSources = fs.existsSync(androidWorkspacePath) && fs.existsSync(iosAppPath);

  it.skipIf(!hasNativeSources)(
    'R06 (A12–A13): native Android and iOS preserve canonical destinations without fake empty tabs',
    () => {
      const androidWorkspace = fs.readFileSync(androidWorkspacePath, 'utf8');
      expect(androidWorkspace).toContain('"Field" to Icons.Outlined.Explore');
      expect(androidWorkspace).toContain('"Plots" to Icons.Outlined.FolderOpen');
      expect(androidWorkspace).toContain('"Markstones" to Icons.Outlined.LocationOn');
      expect(androidWorkspace).toContain('"Review" to Icons.Outlined.Straighten');
      expect(androidWorkspace).toContain('"Settings" to Icons.Outlined.Tune');

      const iosApp = fs.readFileSync(iosAppPath, 'utf8');
      expect(iosApp).toContain('Label("Field", systemImage: "location.north.circle") }.tag(0)');
      expect(iosApp).toContain('Label("Plots", systemImage: "folder") }.tag(1)');
      expect(iosApp).toContain('Label("Review", systemImage: "ruler") }.tag(2)');
      expect(iosApp).toContain('Label("Settings", systemImage: "slider.horizontal.3") }.tag(3)');
    },
  );

  it('R07 (A14–A15): print rules force light paper background and QA certificate includes compact Markstone SVG', () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, 'src/index.css'), 'utf8');
    expect(css).toContain('@media print');
    expect(css).toContain('color-scheme: light !important');

    const qaWorkspace = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/QualitySyncWorkspace.tsx'),
      'utf8',
    );
    expect(qaWorkspace).toContain('aria-label="Markstone"');
    expect(qaWorkspace).toContain('color-scheme: light;');
  });
});
