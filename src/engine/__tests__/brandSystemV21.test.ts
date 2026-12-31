import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LOGO_MIN_WIDTH_PX,
  resolveLogoLayout,
  resolveLogoTreatment,
} from '../../components/ui/MarkstoneLogo';
import { buildRevisionFromParts } from '../surveyEngine';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function relativeLuminance(hex: string): number {
  const parts = hex.slice(1).match(/../g)!.map((h) => parseInt(h, 16) / 255);
  const [r, g, b] = parts.map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.05 + 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const a = relativeLuminance(hexA);
  const b = relativeLuminance(hexB);
  return Math.max(a / b, b / a);
}

describe('Markstone Brand Identity v2.1 System', () => {
  it('selects compliant logo layouts immediately above and below every width threshold', () => {
    expect(LOGO_MIN_WIDTH_PX.primary).toBe(320);
    expect(resolveLogoLayout('primary', 320)).toBe('primary');
    expect(resolveLogoLayout('primary', 319)).toBe('compact');

    expect(resolveLogoLayout('stacked', 240, 120)).toBe('stacked');
    expect(resolveLogoLayout('stacked', 239, 120)).toBe('compact');
    expect(resolveLogoLayout('stacked', 260, 44)).toBe('compact');

    expect(resolveLogoLayout('compact', 140)).toBe('compact');
    expect(resolveLogoLayout('compact', 139)).toBe('symbol');

    expect(resolveLogoLayout('wordmark', 100)).toBe('wordmark');
    expect(resolveLogoLayout('wordmark', 99)).toBe('symbol');

    expect(resolveLogoLayout('symbol', 40, 40)).toBe('symbol');
    expect(resolveLogoLayout('symbol', 39, 40)).toBe('micro');
    expect(resolveLogoLayout('symbol', 44, 32)).toBe('micro');
  });

  it('resolves treatments cleanly across light, dark, and print backgrounds', () => {
    expect(resolveLogoTreatment(undefined, 'light')).toBe('colour');
    expect(resolveLogoTreatment(undefined, 'dark')).toBe('reverse');
    expect(resolveLogoTreatment(undefined, 'print-light')).toBe('black');
    expect(resolveLogoTreatment(undefined, 'print-dark')).toBe('white');
    expect(resolveLogoTreatment(undefined, undefined, true)).toBe('reverse');
    expect(resolveLogoTreatment('white', 'light')).toBe('white');
  });

  it('maintains 30 semantic roles and WCAG 2.2 AA contrast ratios in light and dark modes', () => {
    const colours = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'brand/Markstone/Theme/colours.json'), 'utf8'),
    ) as Record<string, string>;
    const roles = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'brand/Markstone/Theme/roles.json'), 'utf8'),
    ) as Record<string, [string, string]>;

    const keys = Object.keys(roles);
    expect(keys.length).toBe(30);

    const resolveHex = (role: string, modeIdx: 0 | 1) => {
      const token = roles[role][modeIdx];
      return colours[token] ?? token;
    };

    for (const modeIdx of [0, 1] as const) {
      for (const bg of ['canvas', 'surface', 'subtle', 'selected']) {
        for (const fg of ['text', 'secondary', 'link', 'error', 'success', 'warning', 'info']) {
          expect(contrastRatio(resolveHex(fg, modeIdx), resolveHex(bg, modeIdx))).toBeGreaterThanOrEqual(4.5);
        }
        for (const ui of ['outline', 'focus', 'actionEdge']) {
          expect(contrastRatio(resolveHex(ui, modeIdx), resolveHex(bg, modeIdx))).toBeGreaterThanOrEqual(3.0);
        }
      }
      for (const btn of ['action', 'hover', 'pressed']) {
        expect(contrastRatio(resolveHex('onAction', modeIdx), resolveHex(btn, modeIdx))).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastRatio(resolveHex('onNavigation', modeIdx), resolveHex('navigation', modeIdx))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(resolveHex('onDanger', modeIdx), resolveHex('danger', modeIdx))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(resolveHex('onMapPlate', modeIdx), resolveHex('mapPlate', modeIdx))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('ships required web icons, manifest, self-hosted fonts, and OFL notices', () => {
    const requiredFiles = [
      'public/favicon.ico',
      'public/favicon.svg',
      'public/favicon-32x32.png',
      'public/apple-touch-icon.png',
      'public/safari-pinned-tab.svg',
      'public/site.webmanifest',
      'src/styles/markstone.css',
      'src/assets/brand/fonts/Manrope_700Bold.ttf',
      'src/assets/brand/fonts/Inter_400Regular.ttf',
      'src/assets/brand/fonts/Inter_700Bold.ttf',
      'src/assets/brand/fonts/DMMono_400Regular.ttf',
      'public/licenses/fonts/manrope-OFL.txt',
      'public/licenses/fonts/inter-OFL.txt',
      'public/licenses/fonts/dm-mono-OFL.txt',
    ];
    for (const rel of requiredFiles) {
      expect(fs.existsSync(path.join(REPO_ROOT, rel)), `Missing ${rel}`).toBe(true);
    }

    const manifest = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'public/site.webmanifest'), 'utf8'),
    ) as { name?: string; icons?: Array<{ src: string }> };
    expect(manifest.name).toContain('Markstone');
    expect((manifest.icons ?? []).length).toBeGreaterThan(0);
    for (const icon of manifest.icons ?? []) {
      const iconPath = path.join(REPO_ROOT, 'public', icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconPath), `Missing manifest icon ${icon.src}`).toBe(true);
    }
  });

  it('reproduces the Section 1B synthetic 30.48 x 15.24 m reference rectangle metrics without changing geodesy', () => {
    // Near equator (Wakiso latitude ~0.3465° N): 30.48 m east x 15.24 m north
    const lat0 = 0.3465;
    const lon0 = 32.5835;
    const dLat = 15.24 / 110574.3;
    const dLon = 30.48 / (111319.49 * Math.cos((lat0 * Math.PI) / 180));
    const built = buildRevisionFromParts({
      parcelId: 'plot-12-synthetic',
      baseRevisionId: null,
      alias: 'Plot 12',
      methods: ['map'],
      parts: [
        [
          [
            [lon0, lat0],
            [lon0 + dLon, lat0],
            [lon0 + dLon, lat0 + dLat],
            [lon0, lat0 + dLat],
          ],
        ],
      ],
    });
    expect(built.revision.metrics.netM2).toBeCloseTo(464.52, 0);
    expect(built.revision.metrics.outerM).toBeCloseTo(91.44, 0);
  });
});
