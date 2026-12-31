# Markstone UI Enhancements & Brand Identity v3.0 — Verification & Handover Report

**Date:** 31 December 2026  
**Base Commit SHA:** `4ee57789477eaaafe9fff1e20bab6e1f46b0dbd4`  
**Active Branch:** `main` (preserved all pre-existing uncommitted local Android edits; no push, reset, PR, or deploy performed)  
**Active Specification:** Markstone UI Enhancements & Brand Identity Implementation Plan v3.0 (`Markstone-UI-Enhancement-Plan-v3.0.md`) + approved Markstone Brand Bundle v2.1 (`SHA256SUMS` verified at `docs/brand/SHA256SUMS.handoff`) + `docs/brand/reference/Markstone-Theme-Review.pdf` (Pages 1–5)

---

## 1. Environment & Toolchain Versions

| Tool | Version / Path |
|---|---|
| Node.js (default / Vitest) | `v20.19.6` (default), `v22.23.2` (used for Vitest 5 `Map.groupBy`) |
| npm | `10.8.2` |
| OpenJDK | `21.0.10` (Gradle 8.13, `compileOptions` + `kotlinOptions.jvmTarget = 17`) |
| Android SDK | `~/Library/Android/sdk` (`compileSdk 36`, `minSdk 26`, `targetSdk 36`) |
| Xcode / Swift | `Xcode 26.2 (17C52)` / `Apple Swift 6.2.3` (Host Simulator Runtime: `iOS 18.5 - 22F77`; `iOS 26.2 - 23C53` runtime not installed) |
| Playwright + Chrome | Python 3.11 Playwright driving local Google Chrome |

---

## 2. GitHub Audit Findings Reconciliation (A01–A15)

| Audit ID | Finding Summary | Checkout Status | Resolution & Verification |
|---|---|---|---|
| **A01** | Pre-paint theme & explicit light vs dark OS preference | Present -> **Resolved** | `index.html` pre-paint script reads `markstone_theme` and always sets explicit `data-theme="light"` or `data-theme="dark"` before first paint. Verified in Playwright under emulated dark OS (`R01_explicit_light_wins_on_dark_os: true`) and `auditV3Regressions.test.ts`. |
| **A02** | White text on safety orange (`bg-ms-brand text-white`) contrast failure | Present -> **Resolved** | Eliminated across 35 TSX files; primary actions enforce `--msb-action` (`#FF6500`) + `--msb-on-action` (`#191F24`, `5.63:1`) + `--msb-action-edge` (`#A63A00`). Verified by `build.mjs --check` (`94/94` pairs), `brandSystemV21.test.ts`, and `BrandThemeTest.kt`. |
| **A03** | Global `[class*="rounded"]` & `.border` `!important` CSS overrides + focus ring visibility | Present -> **Resolved** | Removed global `!important` overrides from `src/index.css`; replaced with WCAG focus rings (`--msb-focus`, always white on charcoal `.ms-nav-bar`), `.ms-explorer` grid, and self-hosted fonts (`Manrope 700`, `Inter 400/700`, `DM Mono 400`). |
| **A04** | Synthetic primary markstones flagged `verified` with fabricated accuracy | Present -> **Resolved** | Added `isKnownSyntheticPoint` & `classifySurveyPointProvenance` in `src/engine/ugandaSurveyStandards.ts`. Known synthetic records render `Sample reference · unverified` with `null` accuracy in `SurveyPointsWorkspace`, `UgandaLandBoardPanel`, and charcoal `CODE · Sample` pills in `ParcelVectorCanvas` without mutating stored data. Verified by `auditV3Regressions.test.ts` and Playwright (`R02_synthetic_sample_badge_visible: true`, `V06-control-points-light-1440x864.png`). |
| **A05** | Offline tile pack hardcoded Kampala fallback & fake "Offline Ready" badge | Present -> **Resolved** | Added `resolveOfflinePackAvailability` (`definition_only`, `partial`, `verified`, `unavailable`) in `src/engine/offlineBlobDb.ts`. Removed silent Kampala fallback in `MapLayersWorkspace.tsx`; manifests save `verifiedCachedTiles: 0` and display `"Pack definition saved"` honestly. Verified by `auditV3Regressions.test.ts`. |
| **A06** | Unportalled modals lacking focus trapping / Escape dismissal / trigger restore | Present -> **Resolved** | Refactored `AuthAccountModal.tsx` and modals/drawers in `NavigationOverlays.tsx` (`UnsavedChangesModal`, `WorkspaceContextModal`, `NotificationsDrawer`, `KeyboardShortcutsModal`) to use body-portalled `Dialog.tsx`. Verified in Playwright (`A06_account_dialog_role: true`, `A06_account_dialog_esc_closed: true`). |
| **A07** | Personal vs Practice navigation scoping & narrow Settings layout | Present -> **Resolved** | `MapExplorerWorkspace.tsx` filters nav shortcuts and `Workspaces` overflow through `allowedDestinations` (Personal workspaces hide `Projects`/`Clients`), adds header Search & Notifications icons, and `SettingsHubWorkspace.tsx` adds `<select>` picker below `lg`. Verified in Playwright (`R04_personal_map_hides_projects_clients: true`). |
| **A08** | Explorer drawer geometry, fluid map width, Focus Mode, & deep link routing | Present -> **Resolved** | Verified exact `1440×864` geometry (`66px` nav, `57px` ribbon, `254px` layers, `864×704` map, `322px` details, `37px` status) and all 4 drawer states (`864`, `1186`, `1118`, `1440px` — `0px` deviation), `Esc` Focus Mode, and `?tab=control-points` canonical router preservation (`src/engine/navigationRouter.ts`). |
| **A09** | Compact 57px 12-control GIS Ribbon & basemap synchronization | Present -> **Resolved** | Implemented `MapExplorerRibbon.tsx` matching PDF Page 3, wired `Points` to `tools?tab=control-points`, and synced `externalMapType` into `SatelliteGisMap.tsx` while preserving draft vertices/edit state. |
| **A10** | Embedded Explorer map height (`h-520px` clipping) & overlapping inner toolbars | Present -> **Resolved** | `SatelliteGisMap.tsx` and `ParcelVectorCanvas.tsx` accept `embeddedExplorer`, `darkTheme`, and `showCornerLabels`, filling `h-full` (`704px`), suppressing duplicate inner toolbars, and rendering a clean lower-left scale plate. |
| **A11** | Honest offline vector fallback status when no Google Maps key is set | Present -> **Resolved** | Status bar reports `Offline CAD Vector` whenever `VITE_GOOGLE_MAPS_API_KEY` is absent or quota fallback is active; never claims live satellite imagery offline. |
| **A12** | Android native destination preservation & active capture CTA | Present -> **Resolved (Build/Code)** / **BLOCKED (V04 Device Visual)** | Preserved all 5 native Android destinations (`Field`, `Plots`, `Markstones`, `Review`, `Settings`) with page 0 driving GPS, pre-existing local `markstone/` + `ui/markstones/` modules intact, charcoal app bar with reverse compact logo, and active capture CTA promotion during GPS/Draw/Manual capture vs `Edit boundary` in summary state. `testDebugUnitTest`, `lintDebug` (`0` errors), and `assembleDebug` PASS. |
| **A13** | iOS native destination tags & Field toolbar continuity | Present -> **Resolved (Code/Assets)** / **BLOCKED (Host Runtime)** | Preserved all 4 native iOS destinations and numeric tags (`Field` 0, `Plots` 1, `Review` 2, `Settings` 3), `New plot` + `Save` + `Share/Export` toolbar actions, active capture CTA vs `Edit boundary`, Dynamic Type stacking, iPad side-by-side layout, and `MSBrand` / universal `AppIcon`. Swift compilation passes; simulator build & V05 blocked by missing Xcode 26.2 runtime. |
| **A14** | Public landing hero copy, dark-mode logo contrast, & PWA metadata | Present -> **Resolved** | Updated `PublicLandingSurface.tsx` to `"Map land and review boundaries offline."`, `"Open offline workspace"`, `"Sign in to sync"`, and theme-reactive `MarkstoneLogo` (`reverse` on dark, `colour` on light). Replaced inline green `#245747` favicon in `index.html` with full icon pack + `site.webmanifest`. |
| **A15** | Print Deed Plan title block & standalone QA Certificate branding | Present -> **Resolved** | Added compact Markstone logo in `ReviewWorkspace.tsx` Deed Plan title block, upgraded standalone QA Certificate HTML in `QualitySyncWorkspace.tsx` with inline compact Markstone SVG + Brand v2.1 palette + `@media print` white paper CSS. Verified in `V06-print-plan-light-1440x864.png`. |

---

## 3. Exact Commands & Verification Results

| Platform | Command | Exit Code | Result Summary |
|---|---|---:|---|
| Shared | `node brand/Markstone/Theme/build.mjs --check` | `0` | **PASS** — `30 roles, 94 contrast pairs passed` |
| Shared | `node scripts/brand-sync.mjs --check --check-legacy` | `0` | **PASS** — `170 assets verified with zero drift`, `0 unallowlisted legacy hits` |
| Web | `npm run lint` (`tsc --noEmit`) | `0` | **PASS** — `0` TypeScript errors |
| Web | `npm run build` (`vite build`) | `0` | **PASS** — `dist/assets/index-*.js` (`1,731.99 kB` / `455.37 kB` gzip), `index-*.css` (`69.18 kB` / `12.48 kB` gzip), 4 local TTF fonts + outlined SVGs |
| Web | `PATH=~/.nvm/versions/node/v22.23.2/bin:$PATH npm run test` | `0` | **PASS** — `11/11` test files, `114/114` tests passed (`auditV3Regressions.test.ts`, `brandSystemV21.test.ts`, `navigationWorkflows.test.ts`, `locationAndGeometryV3.test.ts`, `surveyEngine.test.ts`, `serverApi.test.ts`, etc.) |
| Web Visual | `python3 .../verify_web_visuals.py` against `vite preview` | `0` | **PASS** — `12/12` automated Playwright checks `true`; `0` console errors; `0` third-party font requests; `0` horizontal overflow across `1440`, `1024`, `768`, `390`; screenshots captured for V01, V02, V03, V06 |
| Android | `cd android && ANDROID_HOME=~/Library/Android/sdk ./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` | `0` | **PASS** — Unit tests (`FieldTest`, `ImportTest`, `MarkstoneTest`, `BrandThemeTest`), `lintDebug` (`0` errors), and `assembleDebug` APK built |
| iOS | `cd ios && swift test` | `1` | **8/9 PASS, 1 pre-existing baseline failure** — `testExchange` float serialization delta (`0.0006` vs `0.0005999999999999998` in untouched `SurveyCore` on macOS 26 / Swift 6.2) |
| iOS | `cd ios && xcodebuild -project Markstone.xcodeproj -scheme Markstone -destination 'generic/platform=iOS Simulator' -configuration Debug CODE_SIGNING_ALLOWED=NO build` | `65` | **BLOCKED (Host Toolchain)** — All Swift sources compiled cleanly; `actool` failed with `No simulator runtime version from ["22F77"] available to use with iphonesimulator SDK version 23C53` (missing Xcode 26.2 iOS runtime download) |

---

## 4. Visual Acceptance Gates (V01–V06) — Reference vs Implementation

| Gate | Reference | Expected Geometry / Behaviour | Observed Implementation | Status | Evidence |
|---|---|---|---|---|---|
| **V01** | PDF Page 1 (Web Light) | `1440×864`: 66px charcoal nav, 57px light ribbon, 254px layers drawer, `864×704` map, 322px details, 37px mono status | Exact `1440×66`, `1440×57`, `254×704`, `864×704`, `322×704`, `1440×37` (`0px` deviation). Drawer states: `864` / `1186` (left-only) / `1118` (right-only) / `1440` (neither). Focus Mode hides nav & restores on `Esc`. | **PASS** | `docs/brand/evidence/web/V01-explorer-light-1440x864.png`, `V01-explorer-light-layers-only.png`, `V01-explorer-light-both-closed.png`, `V01-explorer-light-focus-mode.png` |
| **V02** | PDF Page 2 (Web Dark) | Same layout & camera in dark appearance: graphite panels, charcoal inset metrics, dark map canvas, white/orange contrast | Dark mode toggle switches `[data-theme="dark"]`, graphite drawers (`#393F44`), charcoal inset (`#282F35`), dark vector map canvas, orange boundary with ink casing & white halo, charcoal synthetic beacon pills. | **PASS** | `docs/brand/evidence/web/V02-explorer-dark-1440x864.png` |
| **V03** | PDF Page 3 (GIS Ribbon) | 57px ribbon, exact 12-control order in both modes, active `Select` orange/ink with edge outline, `More` popover, `Satellite ▾` & Fullscreen at right | All 12 controls in exact order, active `Select` matches light & dark reference, `More` popover opens/closes on `Esc`, `Points` navigates to `tools?tab=control-points`, narrow widths overflow cleanly. | **PASS** | `docs/brand/evidence/web/V03-ribbon-light.png`, `V03-ribbon-dark.png`, `V03-ribbon-more-open.png` |
| **V04** | PDF Page 4 (Android) | Charcoal app bar with compact reverse logo, map controls, rounded surface sheet, aligned Area/Perimeter, orange pill primary action, 5 native bottom tabs (`Field`, `Plots`, `Markstones`, `Review`, `Settings` per Section 0) | Implemented across `Workspace.kt`, `FieldMap.kt`, `Panels.kt`, `MarkstoneTheme.kt`, `MarkstonesScreen.kt`; APK + lint + unit tests pass. Live emulator/device screenshot capture not executed. | **BLOCKED** | APK built (`android/app/build/outputs/apk/debug/app-debug.apk`); requires emulator/device visual run |
| **V05** | PDF Page 5 (iOS) | Native bar + toolbar (`New plot`, `Save`, `Share`), rounded basemap & circular locate/ruler, native sheet, rounded orange primary action, 4 native tabs (`Field`, `Plots`, `Review`, `Settings` per Section 0) | Implemented across `MarkstoneApp.swift`, `FieldMap.swift`, `Panels.swift`, `Brand.swift`, `MSBrand.swift`, `MSBrand.xcassets`, `AppIcon.appiconset`, `Info.plist`. Simulator launch blocked by missing iOS 26.2 runtime. | **BLOCKED** | Requires installing iOS 26.2 Simulator runtime in Xcode > Settings > Components |
| **V06** | Additional Workspaces & Print | Public landing (L/D), Personal & Practice Dashboards (L/D), Control Points provenance, Print Deed Plan, adaptive logos, offline fonts, zero legacy cobalt/pine | Verified via Playwright screenshots across Light & Dark modes, `1024×768`, `768×1024`, `390×844`, and `brand-sync --check-legacy` (`0` hits). | **PASS (Web)** / **BLOCKED (Native visual)** | `V06-public-landing-light/dark-1440x864.png`, `V06-dashboard-practice-light/dark-1440x864.png`, `V06-dashboard-personal-light/dark-1440x864.png`, `V06-control-points-light-1440x864.png`, `V06-print-plan-light-1440x864.png` |

### Visual Discrepancies Found & Fixed During Inspection

1. **V01/V02 Center Map Overlap (Fixed & Retested):** Forwarded `embeddedExplorer`, `darkTheme`, and `showCornerLabels` through `SatelliteGisMap` to `ParcelVectorCanvas` so the Explorer canvas fills `704px` cleanly without overlapping inner toolbars.
2. **V01/V02 Bottom Scale Bar Clipping (Fixed & Retested):** Replaced clipped embedded HUD bar with a dedicated lower-left charcoal scale plate (`bottom-4 left-4`).
3. **Public Landing Dark Hero Logo Contrast (Fixed & Retested):** `PublicLandingSurface` initially rendered the dark-ink `colour` logo on the dark surface card. Added a `MutationObserver` on `document.documentElement[data-theme]` to switch to `treatment="reverse"` in dark mode and stacked the badge beneath the logo.
4. **Control Points Deep-Link Tab Routing (Fixed & Retested):** `parseCanonicalHash` and `buildCanonicalHash` in `src/engine/navigationRouter.ts` dropped `?tab=` on `tools` routes, preventing `#/w/.../tools?tab=control-points` from opening the Control Points tab directly. Fixed in `navigationRouter.ts`, `App.tsx`, and `MapExplorerWorkspace.tsx`; verified in `V06-control-points-light-1440x864.png`.

---

## 5. Audit Regression Cases (R01–R07) & Acceptance Gates (QA01–QA12)

### Audit Regression Suite (R01–R07)

| Case | Status | Evidence |
|---|---|---|
| **R01 · A01–A03** | **PASS** | Explicit `markstone_theme=light` overrides dark OS preference (`R01_explicit_light_wins_on_dark_os: true`), `0` white-on-orange buttons, body-portalled `Dialog` opens with `role="dialog"` and closes on `Escape` (`A06_*` + `auditV3Regressions.test.ts`). |
| **R02 · A04** | **PASS** | Known synthetic primary markstones (`PM-KMP-01`, `PM-WKS-04`) render `Sample reference · unverified` with `null` accuracy in map, ties, and table without rewriting stored records; non-synthetic beacons remain unchanged (`auditV3Regressions.test.ts` + `V06-control-points-light-1440x864.png`). |
| **R03 · A05** | **PASS** | Manifest-only packs resolve `definition_only` (`"Pack definition saved"`), partial packs resolve `partial`, verified packs resolve `verified`, and unavailable stores resolve `unavailable` (`auditV3Regressions.test.ts`). |
| **R04 · A06–A08** | **PASS** | All 4 drawer widths verified (`864`/`1186`/`1118`/`1440px`), Personal workspace Map Explorer hides `Projects`/`Clients` (`R04_personal_map_hides_projects_clients: true`), and all `19` `navigationWorkflows.test.ts` tests pass. |
| **R05 · A09–A11** | **PASS** | Ribbon tools, basemap switching, Focus Mode (`Esc`), and theme toggle preserve active parcel/draft state; offline vector fallback reports `Offline CAD Vector` honestly (`locationAndGeometryV3.test.ts`, `V01/V02/V03`). |
| **R06 · A12–A13** | **PASS (Build/Unit)** / **BLOCKED (Device)** | Native Android 5-tab (`Field`/`Plots`/`Markstones`/`Review`/`Settings`) and iOS 4-tab (`Field`/`Plots`/`Review`/`Settings`) navigation & GPS/capture flows preserved; live rotation/permission device run pending handset/simulator runtime. |
| **R07 · A14–A15** | **PASS** | Fresh asset fingerprints + `site.webmanifest` without clearing local storage; Deed Plan (`V06-print-plan-light-1440x864.png`) & standalone QA Certificate HTML include compact Markstone logo and `@media print` white paper styling (`auditV3Regressions.test.ts`). |

### Acceptance Gates (QA01–QA12)

| ID | Status | Evidence / Notes |
|---|---|---|
| **QA01** | **PASS** | `MarkstoneLogo` threshold tests (`320/319`, `240/239`, `140/139`, `100/99`, `40/39`) pass in `brandSystemV21.test.ts`; outlined SVG masters visually verified across V01, V02, V06. |
| **QA02** | **PASS** | `node scripts/brand-sync.mjs --check` passes with `0` drift across 170 assets; all 4 local TTF fonts loaded in Chromium (`metrics.json`); OFL notices shipped on Web, Android, iOS. |
| **QA03** | **PASS (Build/Static)** / **BLOCKED (Device)** | Web favicons + `site.webmanifest` verified; Android adaptive/round/monochrome icons merged into `@mipmap/ic_launcher` (`lintDebug` clean); iOS universal Any/Dark/Tinted PNG color types verified (`RGB`/`RGBA`/`Greyscale`). Physical device install/upgrade check pending handset. |
| **QA04** | **PASS (Web + Unit)** | Offline local storage, zero mandatory login, honest `Saved locally` / `1 pending sync` status, explicit permission errors preserved. |
| **QA05** | **PASS** | `surveyEngine.test.ts` (`33` tests), `FieldTest.kt` (Android), and `testTwoFields` (iOS) pass; `two-fields.json` and `east-garden.json` unchanged. |
| **QA06** | **PASS** | All `11/11` web suites (`114/114` tests) pass including `auditV2Regressions.test.ts`, `auditV3Regressions.test.ts`, `plotStandards.test.ts`, `ugandaSurveyStandards.test.ts`, `locationAndGeometryV3.test.ts`. |
| **QA07** | **PASS (Web)** | Pan/zoom, layer toggles, light/dark toggle, inspector open/close, focus mode (`Esc`), synthetic beacon distinction, and offline CAD Vector fallback verified in Playwright. |
| **QA08** | **PASS** | `navigationWorkflows.test.ts` (`19` tests), `storesAndRouter.test.ts` (`4` tests), `serverApi.test.ts` (`6` tests), and Playwright keyboard/dialog checks pass. |
| **QA09** | **PASS** | `30` roles / `94` contrast pairs pass (`build.mjs --check`, `brandSystemV21.test.ts`, `BrandThemeTest.kt`); `0` `bg-ms-brand text-white` matches remain. |
| **QA10** | **PASS** | `ReviewWorkspace.tsx` Print Deed Plan (`V06-print-plan-light-1440x864.png`) & `QualitySyncWorkspace.tsx` QA Certificate verified; machine-readable exports (`GeoJSON`, `DXF`, `Shapefile`, `KML`, `CSV`) unchanged (`geodesyAndShapefile.test.ts`). |
| **QA11** | **PASS** | `0` third-party font network requests (`metrics.json` confirms 4 local `/assets/*.ttf` fonts only); production bundle `1,731.99 kB` (`455.37 kB` gzip), CSS `69.18 kB` (`12.48 kB` gzip). |
| **QA12** | **PASS** | `node scripts/brand-sync.mjs --check --check-legacy` passes with `0` unallowlisted legacy hits; `src/db/schema.ts` default column value consciously retained for DB migration compatibility. |

---

## 6. Coverage Summary per Platform

| Platform | Applicable | PASS | FAIL | BLOCKED | NOT RUN | Verified Coverage | Readiness |
|---|---:|---:|---:|---:|---:|---:|---|
| **Web** | 14 | 14 | 0 | 0 | 0 | **100%** (`14/14`) | **Ready for review** |
| **Android** | 9 | 7 | 0 | 2 (V04 emulator/device visual capture) | 0 | **77.8%** (`7/9`) | **Build/Tests/Lint PASS; V04 device visual capture blocked/pending** |
| **iOS** | 5 | 1 | 0 | 4 (Host missing iOS 26.2 Simulator runtime) | 0 | **20.0%** (`1/5`) | **Code/Assets complete; Xcode Simulator build & V05 blocked by missing host runtime** |

---

## 7. Token Mappings & Contributor Guide: Adding a Branded Component

### Semantic Token Mappings (`brand/Markstone/Theme/roles.json`)

| Semantic Intent | Web CSS Variable | Android Compose (`MarkstoneTheme.colors` / `MSBrand`) | iOS SwiftUI (`MSBrand`) |
|---|---|---|---|
| Page canvas | `var(--msb-canvas)` | `MSBrand.canvas()` | `MSBrand.canvas` |
| Elevated surface / card | `var(--msb-surface)` | `MSBrand.surface()` | `MSBrand.surface` |
| Subtle surface / metric inset | `var(--msb-subtle)` | `MSBrand.subtle()` | `MSBrand.subtle` |
| Top charcoal nav bar | `var(--msb-navigation)` / `var(--msb-on-navigation)` | `MSBrand.navigation()` / `MSBrand.onNavigation()` | `MSBrand.navigation` / `MSBrand.onNavigation` |
| Primary action button | `var(--msb-action)` + `var(--msb-on-action)` + `var(--msb-action-edge)` | `MarkstoneActionButton` (`#FF6500` / `#191F24` / `#A63A00`) | `MarkstoneActionStyle()` (`action` / `onAction` / `actionEdge`) |
| Links & active text accent | `var(--msb-link)` (`#A63A00` light / `#FF8533` dark) | `MSBrand.link()` | `MSBrand.link` |
| Focus outline | `var(--msb-focus)` (`#FFFFFF` on `.ms-nav-bar`) | `MSBrand.focus()` | `MSBrand.focus` |
| Parcel boundary overlay | `var(--msb-boundary)` + `var(--msb-casing)` + `var(--msb-halo)` | `MSBrand.boundary()` / `casing()` / `halo()` | `MSBrand.boundary` / `casing` / `halo` |

### Contributor Guide

1. **Colors:** Never hardcode hex values. Use semantic roles from `brand/Markstone/Theme/roles.json`. Never pair `text-white` with safety orange (`--msb-action`); always pair safety orange with charcoal ink (`--msb-on-action`, `5.63:1`).
2. **Logos:** Always render via `MarkstoneLogo` (`src/components/ui/MarkstoneLogo.tsx`, `MarkstoneTheme.kt`, `Brand.swift`). Never tint multicolour pillar artwork or typeset a separate slogan.
3. **Typography:** Use `Manrope 700` (`font-display`) for headings, `Inter 400/700` (`font-sans`) for UI/body, and `DM Mono 400` (`font-mono` / `DmMonoFontFamily` / `BrandFont.mono`) for coordinates, areas, perimeters, bearings, and station codes.
4. **Validation:** Run after any UI or token edit:
   ```bash
   node brand/Markstone/Theme/build.mjs --check
   node scripts/brand-sync.mjs --check --check-legacy
   ```

---

## 8. Rollback Procedure

To roll back a single platform without clearing drafts, local storage keys (`markstone_theme`, `markstone_sidebar_collapsed`), or pre-existing local work:
- **Web:** Revert `index.html`, `src/index.css`, `src/styles/markstone.css`, `src/components/ui/MarkstoneLogo.tsx`, `src/components/ui/DesignSystem.tsx`, `src/components/MapExplorerRibbon.tsx`, `src/components/MapExplorerWorkspace.tsx`, `src/App.tsx`, `src/engine/navigationRouter.ts`, `src/engine/ugandaSurveyStandards.ts`, `src/engine/offlineBlobDb.ts`, and `public/` brand icons. Never clear `localStorage` or IndexedDB user plots.
- **Android:** Revert `AndroidManifest.xml` icon attributes, `res/values*/themes.xml`, `res/values*/ms_brand.xml`, `res/font/`, `res/mipmap-*/`, `ui/theme/MarkstoneTheme.kt`, `ui/FieldMap.kt`, `ui/Workspace.kt`, `ui/Panels.kt`. Preserve `applicationId = "com.vitalworks.vitalgeo"`, Room/SQLite storage, and pre-existing `markstone/` / `ui/markstones/` modules.
- **iOS:** Revert `ios/Markstone.xcodeproj/project.pbxproj`, `ios/Markstone/Info.plist`, `ios/Markstone/Brand.swift`, `ios/Markstone/MSBrand.swift`, `ios/Markstone/MSBrand.xcassets`, `ios/Markstone/Assets.xcassets/AppIcon.appiconset`, and SwiftUI view files. Preserve `PRODUCT_BUNDLE_IDENTIFIER` and `SurveyCore`.
