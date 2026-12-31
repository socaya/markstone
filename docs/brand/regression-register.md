# Markstone v3.3 — Before / After Feature Regression Register (B0 Baseline)

**Baseline Commit SHA:** `034d859860cc70032d7e6b2cbfc06db20cb4d005`  
**Active Branch:** `main`  
**Baseline Date:** 31 December 2026  
**Baseline Test Results:**
- Shared: `node brand/Markstone/Theme/build.mjs --check` (`30 roles, 94 contrast pairs passed`); `node scripts/brand-sync.mjs --check --check-legacy` (`170 assets verified, 0 unallowlisted legacy hits`)
- Web: `tsc --noEmit` (`0` errors); `vite build` PASS; `vitest run` on Node `v22.23.2` (`11/11` files, `114/114` tests PASS)
- Android: `./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` PASS (`0` lint errors)
- iOS: `cd ios && swift test` (`8/9` PASS; 1 pre-existing baseline failure in untouched `SurveyCore` `testExchange` float delta `0.0006` vs `0.0005999999999999998`); `xcodebuild` simulator blocked by missing host `iOS 26.2 (23C53)` Simulator runtime (`22F77` only installed)

| Feature Area | Entry Point | Roles / Access | State / Data Contract | Baseline Tests | Post-v3.3 Status |
|---|---|---|---|---|---|
| Public Landing & Local Offline Entry | `#/public` (`PublicLandingSurface.tsx`) | Guest / All | `localStorage` (`markstone_theme`, `markstone_parcels_v1`) | `brandSystemV21.test.ts`, Playwright | Preserved & extended |
| Auth & Account Portal | Header Account button (`AuthAccountModal.tsx`) | Guest / Signed-in | Optional Firebase Auth + `Dialog.tsx` portal | Playwright `A06_*` | Preserved |
| Personal & Practice Dashboards | `#/w/<ws>/dashboard` (`SurveyDashboardWorkspace.tsx`) | Personal / Org roles | `platformStore.ts`, `localStore.ts` | `navigationWorkflows.test.ts` (19) | Preserved; non-double-counting child parcels added |
| Web Map Explorer & GIS Ribbon | `#/w/<ws>/map` (`MapExplorerWorkspace.tsx`, `MapExplorerRibbon.tsx`) | All workspace roles | `SatelliteGisMap.tsx`, `ParcelVectorCanvas.tsx`, `panelPrefs` | Playwright V01/V02/V03/A08 | Preserved; Divide land entry + Control Register wired |
| Boundary Editor & Undo | `BoundaryEditorPanel.tsx`, `boundaryEditor.ts` | Editor / Local | Immutable observations separate from edited rings | `locationAndGeometryV3.test.ts` (14) | Preserved |
| GNSS / RTK Field Capture | `FieldCaptureWorkspace.tsx`, `locationService.ts` | Field / Local | 6+ fixes over 5s stability gate, NMEA parser | `locationAndGeometryV3.test.ts` | Preserved |
| Geodesy, COGO & CRS Tools | `CogoToolsWorkspace.tsx`, `geodesyTools.ts` | All workspace roles | WGS84 Karney / Arc 1960 / UTM 36N / Bowditch | `geodesyAndShapefile.test.ts` (7), `surveyEngine.test.ts` (33) | Preserved |
| Survey Control Register / Primary Markstones | `#/w/<ws>/tools?tab=control-points` (`SurveyPointsWorkspace.tsx`, `ugandaSurveyStandards.ts`) | All (writes scoped) | `SurveyPointRecord`, synthetic guard `isKnownSyntheticPoint` | `ugandaSurveyStandards.test.ts` (3), `auditV3Regressions.test.ts` (6) | Upgraded to full Survey Control Register (`SC01`–`SC09`, 32-col CSV, revision staleness) |
| Land Subdivision & Roads | `SubdivisionWorkspace.tsx`, `advancedSurvey.ts`, `plotStandards.ts` | Previously `survey.edit` gated | `SubdivisionResult`, legacy `totalFrontage >= 0.4` | `plotStandards.test.ts` (6) | Unlocked for all users on local/permitted land; upgraded to connected-graph multi-mode access & optimisation |
| Settings & Offline Sync | `#/w/<ws>/settings/*` (`SettingsHubWorkspace.tsx`, `MapLayersWorkspace.tsx`, `offlineBlobDb.ts`) | Role-scoped | `UserPreferences`, `OfflineTilePackManifest`, `SyncQueueItem` | `auditV2Regressions.test.ts` (11), `auditV3Regressions.test.ts` (6) | Extended with `Surveying & Land Planning` (11 modules, UG-draft, versioned rules) |
| Reports, Print Deed Plan & QA Cert | `ReportsHubWorkspace.tsx`, `ReviewWorkspace.tsx`, `QualitySyncWorkspace.tsx` | Workspace roles | GeoJSON / DXF / Shapefile / KML / CSV / Print A4 | `geodesyAndShapefile.test.ts`, Playwright V06 | Preserved & extended with Subdivision Concept Report |
| Clients, Projects, Billing, Sharing, Developer, Operator | `ProjectsClientsWorkspace.tsx`, `SaasOperationsWorkspace.tsx`, `DeveloperWorkspace.tsx`, `ApiGisHubWorkspace.tsx` | Role/tier gated | `saasStore.ts`, `serverApi.test.ts` | `serverApi.test.ts` (6), `storesAndRouter.test.ts` (4) | Preserved with strict permission boundaries |
| Android Native Field App | `MainActivity.kt`, `Workspace.kt`, `FieldMap.kt`, `Panels.kt`, `MarkstonesScreen.kt` | Offline-first | 5 tabs (`Field`, `Plots`, `Markstones`, `Review`, `Settings`), Room/SQLite | `FieldTest`, `ImportTest`, `MarkstoneTest`, `BrandThemeTest` | Extended with Planning Settings, Survey Control Register, Divide Land L01–L08 |
| iOS Native Field App | `MarkstoneApp.swift`, `FieldMap.swift`, `Panels.swift`, `SurveyCore` | Offline-first | 4 tabs (`Field` 0, `Plots` 1, `Review` 2, `Settings` 3), `FieldBook` | `SurveyCoreTests` (`swift test`) | Extended with Planning Settings, Survey Control Register, Divide Land L01–L08 |
