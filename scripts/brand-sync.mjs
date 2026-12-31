#!/usr/bin/env node
/**
 * Deterministic Markstone Brand v2.1 asset sync & static validation script.
 *
 * Usage:
 *   node scripts/brand-sync.mjs --write          # Sync curated brand assets to Web, Android, and iOS
 *   node scripts/brand-sync.mjs --check          # Verify synced outputs, SVG safety, PNG headers, fonts, and theme parity
 *   node scripts/brand-sync.mjs --check-legacy   # Also fail on unallowlisted legacy brand colors in owned UI sources
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BRAND_ROOT = path.join(REPO_ROOT, 'brand', 'Markstone');

const args = new Set(process.argv.slice(2));
const WRITE_MODE = args.has('--write');
const CHECK_LEGACY = args.has('--check-legacy');

function assertInsideRepo(targetRel) {
  if (path.isAbsolute(targetRel) || targetRel.includes('..')) {
    throw new Error(`Rejected unsafe relative path: ${targetRel}`);
  }
  const resolved = path.resolve(REPO_ROOT, targetRel);
  if (!resolved.startsWith(REPO_ROOT + path.sep)) {
    throw new Error(`Path escapes repository root: ${targetRel}`);
  }
  return resolved;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
}

function validateSvg(svgText, label) {
  if (!svgText.includes('<svg') || !/viewBox="[^"]+"/.test(svgText)) {
    throw new Error(`Invalid SVG (missing <svg> or viewBox): ${label}`);
  }
  const forbidden = [
    /<script[\s>]/i,
    /\bon[a-z]+\s*=/i,
    /javascript:/i,
    /(?:xlink:)?href\s*=\s*["']https?:/i,
    /<image[\s>]/i,
  ];
  for (const rx of forbidden) {
    if (rx.test(svgText)) {
      throw new Error(`SVG security violation (${rx}) in ${label}`);
    }
  }
}

function readPngHeader(buf, label) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 29 || !buf.subarray(0, 8).equals(sig)) {
    throw new Error(`Invalid PNG signature: ${label}`);
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf.readUInt8(24);
  const colorType = buf.readUInt8(25);
  return { width, height, bitDepth, colorType };
}

/**
 * Deterministic SVG -> Android VectorDrawable converter tailored to the supplied
 * Markstone outlined vector masters (<g transform="translate(x y) scale(s)">, <path>, <ellipse>).
 */
function svgToAndroidVectorDrawable(svgText, label) {
  validateSvg(svgText, label);
  const vbMatch = svgText.match(/viewBox="([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)"/);
  if (!vbMatch) throw new Error(`Missing numeric viewBox in ${label}`);
  const [, , , vw, vh] = vbMatch;
  const widthNum = Number(vw);
  const heightNum = Number(vh);
  // Target logical dp height around 32dp for compact/primary, 40dp for symbol
  const targetH = label.includes('symbol') ? 40 : 32;
  const targetW = ((widthNum / heightNum) * targetH).toFixed(2);

  // Strip wrapper <svg>...</svg> and <title>...</title>
  let inner = svgText
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .trim();

  // Convert nested <g transform="translate(tx ty) scale(s)"> ... </g>
  const out = [];
  out.push('<?xml version="1.0" encoding="utf-8"?>');
  out.push(
    `<vector xmlns:android="http://schemas.android.com/apk/res/android"`,
  );
  out.push(`    android:width="${targetW}dp"`);
  out.push(`    android:height="${targetH}dp"`);
  out.push(`    android:viewportWidth="${vw}"`);
  out.push(`    android:viewportHeight="${vh}">`);

  const tokenRx = /<\/g>|<g\s+[^>]*>|<path\s+[^>]*\/>|<ellipse\s+[^>]*\/>/g;
  let match;
  let indent = 1;
  const fillStack = [];
  while ((match = tokenRx.exec(inner)) !== null) {
    const tok = match[0];
    if (tok === '</g>') {
      indent = Math.max(1, indent - 1);
      fillStack.pop();
      out.push(`${'    '.repeat(indent)}</group>`);
    } else if (tok.startsWith('<g')) {
      const tr = tok.match(/translate\(([-\d.]+)\s+([-\d.]+)\)/);
      const sc = tok.match(/scale\(([-\d.]+)(?:\s+([-\d.]+))?\)/);
      const gFill = tok.match(/\bfill="([^"]+)"/)?.[1] ?? null;
      fillStack.push(gFill);
      const attrs = [];
      if (tr) {
        attrs.push(`android:translateX="${tr[1]}"`);
        attrs.push(`android:translateY="${tr[2]}"`);
      }
      if (sc) {
        const sx = sc[1];
        const sy = sc[2] ?? sc[1];
        if (sx !== '1' || sy !== '1') {
          attrs.push(`android:scaleX="${sx}"`);
          attrs.push(`android:scaleY="${sy}"`);
        }
      }
      out.push(`${'    '.repeat(indent)}<group${attrs.length ? ' ' + attrs.join(' ') : ''}>`);
      indent++;
    } else if (tok.startsWith('<path')) {
      const inheritedFill = [...fillStack].reverse().find(Boolean);
      const fill = tok.match(/\bfill="([^"]+)"/)?.[1] ?? inheritedFill ?? '#191F24';
      const fillRule = tok.match(/fill-rule="([^"]+)"/)?.[1];
      const tr = tok.match(/translate\(([-\d.]+)\s+([-\d.]+)\)/);
      const dRaw = tok.match(/\bd="([^"]+)"/)?.[1];
      if (!dRaw) throw new Error(`Path without d attribute in ${label}`);
      const d = dRaw.replace(/\s+/g, ' ').trim();
      const fillTypeAttr = fillRule === 'evenodd' ? ' android:fillType="evenOdd"' : '';
      if (tr) {
        out.push(`${'    '.repeat(indent)}<group android:translateX="${tr[1]}" android:translateY="${tr[2]}">`);
        out.push(
          `${'    '.repeat(indent + 1)}<path android:fillColor="${fill}"${fillTypeAttr} android:pathData="${d}" />`,
        );
        out.push(`${'    '.repeat(indent)}</group>`);
      } else {
        out.push(
          `${'    '.repeat(indent)}<path android:fillColor="${fill}"${fillTypeAttr} android:pathData="${d}" />`,
        );
      }
    } else if (tok.startsWith('<ellipse')) {
      const inheritedFill = [...fillStack].reverse().find(Boolean);
      const cx = Number(tok.match(/cx="([^"]+)"/)?.[1]);
      const cy = Number(tok.match(/cy="([^"]+)"/)?.[1]);
      const rx = Number(tok.match(/rx="([^"]+)"/)?.[1]);
      const ry = Number(tok.match(/ry="([^"]+)"/)?.[1]);
      const fill = tok.match(/\bfill="([^"]+)"/)?.[1] ?? inheritedFill ?? '#FF6500';
      const d = `M${cx - rx},${cy} a${rx},${ry} 0 1,0 ${rx * 2},0 a${rx},${ry} 0 1,0 ${-rx * 2},0 Z`;
      out.push(
        `${'    '.repeat(indent)}<path android:fillColor="${fill}" android:pathData="${d}" />`,
      );
    }
  }
  out.push('</vector>');
  return out.join('\n') + '\n';
}

function walkFiles(dirRel) {
  const abs = assertInsideRepo(dirRel);
  const out = [];
  function walk(cur) {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(REPO_ROOT, full));
    }
  }
  walk(abs);
  return out;
}

const operations = [];
const assetLedgerRows = [];

function addCopy(srcRel, destRel, platform, consumer, transform = 'copy') {
  operations.push({ type: 'copy', srcRel, destRel, platform, consumer, transform });
}

function addGenerated(srcRel, destRel, contentBuf, platform, consumer, transform) {
  operations.push({ type: 'generated', srcRel, destRel, contentBuf, platform, consumer, transform });
}

// 1. Web Theme CSS
addCopy(
  'brand/Markstone/Theme/Web/markstone.css',
  'src/styles/markstone.css',
  'web',
  'src/index.css',
  'theme-adapter-copy',
);

// 2. Web Public Icons & Manifest
for (const srcRel of walkFiles('brand/Markstone/Icons/Web/public')) {
  const sub = path.relative('brand/Markstone/Icons/Web/public', srcRel);
  addCopy(srcRel, path.join('public', sub), 'web', 'index.html / site.webmanifest', 'icon-copy');
}

// 3. Web Outlined SVG Logos
for (const srcRel of walkFiles('brand/Markstone/Logos/SVG')) {
  const file = path.basename(srcRel);
  addCopy(srcRel, path.join('src/assets/brand/logos', file), 'web', 'src/components/ui/MarkstoneLogo.tsx', 'svg-copy');
}

// 4. Active Fonts & OFL Notices (Web, Android, iOS)
const ACTIVE_FONTS = [
  { src: 'brand/Markstone/Fonts/manrope/Manrope_700Bold.ttf', android: 'manrope_bold.ttf', name: 'Manrope_700Bold.ttf' },
  { src: 'brand/Markstone/Fonts/inter/Inter_400Regular.ttf', android: 'inter_regular.ttf', name: 'Inter_400Regular.ttf' },
  { src: 'brand/Markstone/Fonts/inter/Inter_700Bold.ttf', android: 'inter_bold.ttf', name: 'Inter_700Bold.ttf' },
  { src: 'brand/Markstone/Fonts/dm-mono/DMMono_400Regular.ttf', android: 'dm_mono_regular.ttf', name: 'DMMono_400Regular.ttf' },
];
const FONT_LICENSES = [
  { src: 'brand/Markstone/Fonts/manrope/OFL.txt', name: 'manrope-OFL.txt' },
  { src: 'brand/Markstone/Fonts/inter/OFL.txt', name: 'inter-OFL.txt' },
  { src: 'brand/Markstone/Fonts/dm-mono/OFL.txt', name: 'dm-mono-OFL.txt' },
];

for (const f of ACTIVE_FONTS) {
  addCopy(f.src, path.join('src/assets/brand/fonts', f.name), 'web', 'src/index.css @font-face', 'font-copy');
  addCopy(f.src, path.join('android/app/src/main/res/font', f.android), 'android', 'MarkstoneTheme.kt FontFamily', 'font-copy-lowercase');
  addCopy(f.src, path.join('ios/Markstone/Fonts', f.name), 'ios', 'Info.plist UIAppFonts / BrandTypography.swift', 'font-copy');
}
for (const lic of FONT_LICENSES) {
  addCopy(lic.src, path.join('public/licenses/fonts', lic.name), 'web', 'font-license-notice', 'license-copy');
  addCopy(lic.src, path.join('android/app/src/main/assets/licenses', lic.name), 'android', 'font-license-notice', 'license-copy');
  addCopy(lic.src, path.join('ios/Markstone/Fonts', lic.name), 'ios', 'font-license-notice', 'license-copy');
}

// 5. Android Icons + Theme XML + MSBrand.kt
for (const srcRel of walkFiles('brand/Markstone/Icons/Android/app/src/main/res')) {
  const sub = path.relative('brand/Markstone/Icons/Android/app/src/main/res', srcRel);
  addCopy(srcRel, path.join('android/app/src/main/res', sub), 'android', 'AndroidManifest.xml / launcher', 'android-res-copy');
}
for (const srcRel of walkFiles('brand/Markstone/Theme/Android/res')) {
  const sub = path.relative('brand/Markstone/Theme/Android/res', srcRel);
  addCopy(srcRel, path.join('android/app/src/main/res', sub), 'android', 'MSBrand.kt / themes.xml', 'android-theme-xml');
}
addCopy(
  'brand/Markstone/Theme/Android/MSBrand.kt',
  'android/app/src/main/java/com/vitalworks/vitalgeo/ui/theme/MSBrand.kt',
  'android',
  'MarkstoneTheme.kt / Workspace.kt',
  'kotlin-adapter-copy',
);

// 6. Android VectorDrawable Logos (converted deterministically from SVG masters)
const NATIVE_LOGOS = [
  { svg: 'Markstone-compact-colour.svg', android: 'ms_logo_compact_colour.xml', ios: 'MarkstoneCompactColour' },
  { svg: 'Markstone-compact-reverse.svg', android: 'ms_logo_compact_reverse.xml', ios: 'MarkstoneCompactReverse' },
  { svg: 'Markstone-primary-colour.svg', android: 'ms_logo_primary_colour.xml', ios: 'MarkstonePrimaryColour' },
  { svg: 'Markstone-primary-reverse.svg', android: 'ms_logo_primary_reverse.xml', ios: 'MarkstonePrimaryReverse' },
  { svg: 'Markstone-symbol-colour.svg', android: 'ms_logo_symbol_colour.xml', ios: 'MarkstoneSymbolColour' },
  { svg: 'Markstone-symbol-reverse.svg', android: 'ms_logo_symbol_reverse.xml', ios: 'MarkstoneSymbolReverse' },
];

for (const logo of NATIVE_LOGOS) {
  const srcRel = path.join('brand/Markstone/Logos/SVG', logo.svg);
  const svgText = fs.readFileSync(assertInsideRepo(srcRel), 'utf8');
  const vdXml = svgToAndroidVectorDrawable(svgText, logo.svg);
  addGenerated(
    srcRel,
    path.join('android/app/src/main/res/drawable', logo.android),
    Buffer.from(vdXml, 'utf8'),
    'android',
    'MarkstoneLogo.kt',
    'svg-to-android-vectordrawable',
  );

  // iOS single-scale SVG imageset with preserves-vector-representation
  const iosSetDir = path.join('ios/Markstone/Assets.xcassets', `${logo.ios}.imageset`);
  addCopy(srcRel, path.join(iosSetDir, logo.svg), 'ios', 'MarkstoneLogo.swift', 'ios-svg-imageset');
  const contentsJson = JSON.stringify(
    {
      images: [
        {
          filename: logo.svg,
          idiom: 'universal',
        },
      ],
      info: { author: 'xcode', version: 1 },
      properties: {
        'preserves-vector-representation': true,
        'template-rendering-intent': 'original',
      },
    },
    null,
    2,
  ) + '\n';
  addGenerated(
    srcRel,
    path.join(iosSetDir, 'Contents.json'),
    Buffer.from(contentsJson, 'utf8'),
    'ios',
    'MarkstoneLogo.swift',
    'ios-imageset-contents-json',
  );
}

// 7. iOS AppIcon + MSBrand.xcassets + MSBrand.swift
for (const srcRel of walkFiles('brand/Markstone/Icons/iOS/Assets.xcassets/AppIcon.appiconset')) {
  const sub = path.relative('brand/Markstone/Icons/iOS/Assets.xcassets/AppIcon.appiconset', srcRel);
  addCopy(
    srcRel,
    path.join('ios/Markstone/Assets.xcassets/AppIcon.appiconset', sub),
    'ios',
    'Markstone.xcodeproj AppIcon',
    'ios-appicon-copy',
  );
}
for (const srcRel of walkFiles('brand/Markstone/Theme/iOS/MSBrand.xcassets')) {
  const sub = path.relative('brand/Markstone/Theme/iOS/MSBrand.xcassets', srcRel);
  addCopy(
    srcRel,
    path.join('ios/Markstone/MSBrand.xcassets', sub),
    'ios',
    'MSBrand.swift',
    'ios-colorset-copy',
  );
}
addCopy(
  'brand/Markstone/Theme/iOS/MSBrand.swift',
  'ios/Markstone/MSBrand.swift',
  'ios',
  'Brand.swift / MarkstoneApp.swift',
  'swift-adapter-copy',
);

// Step A: Verify theme generator integrity first
execFileSync(process.execPath, [path.join(BRAND_ROOT, 'Theme', 'build.mjs'), '--check'], {
  stdio: 'inherit',
});

// Step B: Execute or verify all operations
let driftCount = 0;
let syncedCount = 0;

for (const op of operations) {
  const srcAbs = assertInsideRepo(op.srcRel);
  const destAbs = assertInsideRepo(op.destRel);
  const srcBuf = fs.readFileSync(srcAbs);
  const outBuf = op.type === 'generated' ? op.contentBuf : srcBuf;

  // Validate content by type
  if (op.destRel.endsWith('.svg')) {
    validateSvg(outBuf.toString('utf8'), op.destRel);
  } else if (op.destRel.endsWith('.png')) {
    const info = readPngHeader(outBuf, op.destRel);
    if (op.destRel.endsWith('AppIcon.appiconset/AppIcon.png') && info.colorType !== 2) {
      throw new Error(`iOS default AppIcon must be opaque RGB (colorType 2), got ${info.colorType}`);
    }
    if (op.destRel.endsWith('AppIcon.appiconset/AppIcon-dark.png') && info.colorType !== 6) {
      throw new Error(`iOS dark AppIcon must have transparent alpha (colorType 6), got ${info.colorType}`);
    }
    if (op.destRel.endsWith('AppIcon.appiconset/AppIcon-tinted.png') && info.colorType !== 0) {
      throw new Error(`iOS tinted AppIcon must be greyscale (colorType 0), got ${info.colorType}`);
    }
  } else if (op.destRel.endsWith('.xml') && op.platform === 'android') {
    const base = path.basename(op.destRel, '.xml');
    if (!/^[a-z][a-z0-9_]*$/.test(base)) {
      throw new Error(`Invalid Android resource filename: ${op.destRel}`);
    }
  }

  const exists = fs.existsSync(destAbs);
  const same = exists && fs.readFileSync(destAbs).equals(outBuf);

  if (WRITE_MODE) {
    if (!same) {
      fs.mkdirSync(path.dirname(destAbs), { recursive: true });
      fs.writeFileSync(destAbs, outBuf);
      syncedCount++;
    }
  } else if (!same) {
    console.error(`DRIFT: ${op.destRel} (${exists ? 'outdated' : 'missing'})`);
    driftCount++;
  }

  assetLedgerRows.push({
    platform: op.platform,
    master: op.srcRel,
    destination: op.destRel,
    transform: op.transform,
    consumer: op.consumer,
    src_sha256_16: sha256(srcBuf),
    dest_sha256_16: sha256(outBuf),
  });
}

// Step C: Update or check docs/brand/assets.csv
const csvHeader = 'platform,master,destination,transform,consumer,src_sha256_16,dest_sha256_16\n';
const csvBody =
  csvHeader +
  assetLedgerRows
    .map((r) =>
      [r.platform, r.master, r.destination, r.transform, r.consumer, r.src_sha256_16, r.dest_sha256_16]
        .map((v) => `"${String(v).replaceAll('"', '""')}"`)
        .join(','),
    )
    .join('\n') +
  '\n';

const assetsCsvAbs = assertInsideRepo('docs/brand/assets.csv');
if (WRITE_MODE) {
  fs.mkdirSync(path.dirname(assetsCsvAbs), { recursive: true });
  fs.writeFileSync(assetsCsvAbs, csvBody, 'utf8');
} else {
  if (!fs.existsSync(assetsCsvAbs) || fs.readFileSync(assetsCsvAbs, 'utf8') !== csvBody) {
    console.error('DRIFT: docs/brand/assets.csv');
    driftCount++;
  }
}

// Step D: Optional static legacy brand guard
if (CHECK_LEGACY) {
  const LEGACY_PATTERNS = [
    { rx: /#245747\b/i, label: 'legacy pine #245747' },
    { rx: /#2451a6\b/i, label: 'legacy cobalt #2451A6' },
    { rx: /#005744\b/i, label: 'legacy Android dark pine #005744' },
    { rx: /#006650\b/i, label: 'legacy Android boundary green #006650' },
    { rx: /#004837\b/i, label: 'legacy Android corner green #004837' },
    { rx: /Color\.pine\b/, label: 'legacy SwiftUI Color.pine' },
    { rx: /Color\.mint\b/, label: 'legacy SwiftUI Color.mint' },
  ];
  const SCAN_ROOTS = ['src', 'android/app/src/main', 'ios/Markstone', 'index.html'];
  const ALLOWLIST_FILES = new Set([
    // Historical DB schema default column value retained for migration compatibility
    'src/db/schema.ts',
    // Legacy tests verifying backwards compatibility or fixtures
  ]);
  let legacyHits = 0;
  function scanTarget(rel) {
    const abs = assertInsideRepo(rel);
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(abs)) {
        if (entry.startsWith('.') || entry === '__tests__' || entry === 'assets' || entry === 'res' || entry === 'MSBrand.xcassets' || entry === 'Assets.xcassets' || entry === 'Fonts') {
          continue;
        }
        scanTarget(path.join(rel, entry));
      }
      return;
    }
    if (!/\.(tsx?|css|html|kt|swift|xml)$/.test(rel)) return;
    if (ALLOWLIST_FILES.has(rel)) return;
    const text = fs.readFileSync(abs, 'utf8');
    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      for (const pat of LEGACY_PATTERNS) {
        if (pat.rx.test(line)) {
          console.error(`LEGACY BRAND REF: ${rel}:${idx + 1} (${pat.label}) -> ${line.trim()}`);
          legacyHits++;
        }
      }
    });
  }
  for (const root of SCAN_ROOTS) {
    if (fs.existsSync(assertInsideRepo(root))) scanTarget(root);
  }
  if (legacyHits > 0) {
    throw new Error(`Found ${legacyHits} unallowlisted legacy brand references`);
  }
  console.log('Legacy brand static guard passed (0 unallowlisted hits)');
}

if (driftCount > 0) {
  throw new Error(`Brand sync check failed with ${driftCount} drifted file(s). Run: node scripts/brand-sync.mjs --write`);
}

if (WRITE_MODE) {
  console.log(`Brand sync complete: ${operations.length} assets managed (${syncedCount} written), docs/brand/assets.csv updated.`);
} else {
  console.log(`Brand sync check passed: ${operations.length} assets verified with zero drift.`);
}
