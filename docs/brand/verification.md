# Markstone UI Enhancements & Brand Identity v3.3 — Verification & Handover Report

**Date:** 31 December 2026  
**Base Commit SHA:** `034d859860cc70032d7e6b2cbfc06db20cb4d005`  
**Active Branch:** `main` (all v3.3 changes kept strictly local for review; no push, PR, or deploy performed)  
**Active Specification:** Markstone UI Enhancements & Brand Identity v3.3 (`Markstone-UI-Antigravity-v3.3.zip`, `434 files verified`, `314` verification checks)

---

## 1. Environment & Toolchain Versions

| Tool | Version / Path |
|---|---|
| Node.js (default / Vitest) | `v20.19.6` (default), `v22.23.2` (Vitest 5) |
| npm | `10.8.2` |
| OpenJDK / Gradle | `21.0.10` / Gradle `8.13` (`compileSdk 36`, `minSdk 26`, `targetSdk 36`, `jvmTarget = 17`) |
| Xcode / Swift | `Xcode 26.2 (17C52)` / `Apple Swift 6.2.3` (Installed Simulator Runtime: `iOS 18.5 / 22F77`; `iOS 26.2 / 23C53` runtime not installed) |
| Playwright + Chrome | Python 3.11 Playwright driving local Google Chrome |

---

## 2. Exact Verification Commands & Results

| Scope | Command | Exit Code | Observed Result |
|---|---|---:|---|
| Handoff Integrity | `node verify.mjs` | `0` | **PASS** — `434 files verified`, `30 roles, 94 contrast pairs passed`, `314 checks defined` |
| Brand Sync & Guard | `node scripts/brand-sync.mjs --check --check-legacy` | `0` | **PASS** — `170 assets verified with zero drift`, `0 unallowlisted legacy hits` |
| Web Typecheck | `npm run lint` (`tsc --noEmit`) | `0` | **PASS** — `0` TypeScript errors |
| Web Build | `npm run build` (`vite build`) | `0` | **PASS** — `index-*.js` (`1,857.53 kB` / `487.78 kB` gzip), `index-*.css` (`69.81 kB` / `12.58 kB` gzip), 4 local TTF fonts |
| Web Automated Tests | `PATH=~/.nvm/versions/node/v22.23.2/bin:$PATH npm run test` | `0` | **PASS** — `12/12` files, `121/121` tests PASS (including `v33PlanningAndSubdivision.test.ts` P01–P12 + 1,000-lot benchmark in `37 ms`) |
| Web Visual Suite | `python3 verify_v33_web_all.py` against `vite preview` | `0` | **PASS** — `158` distinct Light/Dark captures (`118` UI + `16` Land + `24` Settings), `0` runtime page errors |
| Android Build/Lint/Tests | `cd android && ANDROID_HOME=~/Library/Android/sdk ./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` | `0` | **PASS** — `PlanningAndSubdivisionTest` (incl. 1,000-lot benchmark, commercial dual-mode, grade separation), `FieldTest`, `ImportTest`, `MarkstoneTest`, `BrandThemeTest`, `lintDebug` (`0` errors), APK built |
| iOS Swift Package Tests | `cd ios && swift test` | `1` | **12/13 PASS** — `4/4` new `PlanningEngineTests` PASS (incl. 1,000-lot benchmark in `109 ms`); `1` pre-existing baseline failure in untouched `FieldTests.testExchange` (`0.0006` vs `0.0005999999999999998`) |
| iOS Simulator Build | `xcodebuild ... -destination 'generic/platform=iOS Simulator' build` | `65` | **BLOCKED (Host)** — Missing `iOS 26.2 (23C53)` Simulator runtime for `actool` |
| Official v3.3 Ledger Checks | `check-ui.mjs`, `check-land.mjs`, `check-settings.mjs` | `2` (unfinished native blockers; `0` schema errors) | **Web `146/146` PASS (`100%`)**, **Android `10/84` PASS / `74` BLOCKED**, **iOS `10/84` PASS / `74` BLOCKED** |

---

## 3. Official 314-Check Breakdown by Platform

| Ledger | Web (146) | Android (84) | iOS (84) | Total (314) |
|---|---|---|---|---|
| **UI & Theme (`ui-evidence.json`, 230)** | **118 PASS** / 0 blocked | 0 PASS / 56 blocked (emulator visual) | 0 PASS / 56 blocked (missing iOS 26.2 runtime) | **118 PASS** / 112 blocked / 0 failed |
| **Land Subdivision (`land-evidence.json`, 48)** | **16 PASS** / 0 blocked | 0 PASS / 16 blocked (emulator visual) | 0 PASS / 16 blocked (missing iOS 26.2 runtime) | **16 PASS** / 32 blocked / 0 failed |
| **Planning Settings (`planning-settings-evidence.json`, 36)** | **12 PASS** / 0 blocked | **10 PASS** / 2 blocked | **10 PASS** / 2 blocked | **32 PASS** / 4 blocked / 0 failed |
| **Platform Total** | **146 / 146 PASS (`100%`)** | **10 / 84 PASS (`11.9%` visual-blocked; Build/Tests PASS)** | **10 / 84 PASS (`11.9%` runtime-blocked; Swift Core PASS)** | **166 / 314 PASS (`52.9%`) · 148 BLOCKED · 0 FAILED** |

---

## 4. Major v3.3 Capabilities Implemented

1. **Country-Specific Surveying & Land Planning (`Settings > Surveying & Land Planning`):**
   - All 11 searchable modules wired in `src/components/SurveyingPlanningSettingsPanel.tsx` & `src/engine/planningSettings.ts`, mirrored in Android (`PlanningAndSubdivisionEngine.kt`, `Panels.kt`) and iOS (`PlanningEngine.swift`, `Panels.swift`).
   - Uganda draft profile (`UG-draft-01`, `allowActivation: false`, zero invented statutory values, citing MLHUD official research inputs) + fictional QA fixture (`TEST-draft-01`, `40 ft = 12.192 m`, excluded from production lists).
   - Multi-level hierarchy, cross-boundary per-zone conflict evaluation, declarative rules (no `eval`/formulas, `null` never treated as `0`), binding override protection, lifecycle (`draft`/`reviewed`/`active`/`superseded`/`withdrawn`), diff comparison, restore as new revision, audit trail, idempotent JSON import/export, offline persistence with rollback, and scenario profile pinning.
2. **Survey Control Register (`src/engine/surveyControlRegister.ts`, `SurveyPointsWorkspace.tsx`):**
   - Full `SC01`–`SC09` + Temporary Control + Boundary Monument classifications preserving `"Primary Markstone"` as a searchable legacy alias.
   - 32-column `control-import.csv` bulk parser with RFC-4180 quoting, duplicate detection, synthetic/unverified downgrade (never auto-verifies imported flags), CRS/axis/epoch/unit checks, vertical-only benchmark support, CORS non-visitable guard, NTRIP secret redaction, and `Tie to control point` coordinate-revision staleness flagging.
3. **Comprehensive Land-Use (32) & Road Class (12) Catalogues:**
   - Full `LU01`–`LU32` catalogue + custom local categories without renumbering; separate `existingLandUse`, `proposedLandUse`, `zoningDesignation`, `tenure`, `ownership`, and `developmentPermission`.
   - Full `RC01`–`RC12` road classes with separate legal right-of-way, reserve width, carriageway, footpath, drainage, turning radius, direct-entry permissions, and per-mode access.
4. **Guided Land Subdivision, Connected-Graph Road Access & Optimisation (`L01–L08`):**
   - Decoupled local planning from `survey.edit` so all user types (Personal, Guest/Local, Viewer/Client on local land, Surveyor, Admin) can open `Divide land & plan roads` from Map Explorer, Settings, or Survey Tools, while shared commits stay permission-gated.
   - Connected-graph per-mode BFS evaluator (`evaluateRoadNetworkAccess`) rejecting corner touches (`<= 0.05 m`), separated short fragments, grade-separated false junctions, arterial direct-entry driveways, one-way dead ends, and unpermitted entrances.
   - Commercial dual-mode access (`customer vehicle` + `pedestrian` vs `delivery` / `waste collection` on Rear Commercial Service Lane `RC07`) independently verified.
   - Multi-objective ranking excluding invalid layouts from recommendation & blocking batch commit; strict disjoint area reconciliation (verified on 140×150 m illustrative fixture = 40 lots / 18,600 m² + 2,400 m² roads = 21,000 m² and **1,000-lot benchmark**: Web `37 ms`, Android JVM `< 200 ms`, iOS Swift `109 ms`); non-double-counting linked child parcels (`computeDeduplicatedPortfolioAreaM2`).

---

## 5. Rollback & Recovery Instructions

- **Revert only v3.3 additions cleanly without touching committed v3.0 brand work (`034d859`):**
  - Web: Remove `src/data/planning/`, `src/engine/planningSettings.ts`, `src/engine/surveyControlRegister.ts`, `src/engine/landSubdivisionEngine.ts`, `src/engine/__tests__/v33PlanningAndSubdivision.test.ts`, `src/components/SurveyingPlanningSettingsPanel.tsx`, `src/components/GuidedSubdivisionPanel.tsx`, and revert edits to `navigationRouter.ts`, `SettingsHubWorkspace.tsx`, `SubdivisionWorkspace.tsx`, `SurveyDashboardWorkspace.tsx`, `SurveyPointsWorkspace.tsx`, `MapExplorerWorkspace.tsx`, and `App.tsx`. Never clear user `localStorage` drafts.
  - Android: Remove `planning/PlanningAndSubdivisionEngine.kt` and `PlanningAndSubdivisionTest.kt`, and revert the Surveying & Land Planning section in `Panels.kt`.
  - iOS: Remove `ios/Sources/SurveyCore/PlanningEngine.swift` and `ios/Tests/SurveyCoreTests/PlanningEngineTests.swift`, and revert the NavigationLinks/views in `ios/Markstone/Panels.swift`.
