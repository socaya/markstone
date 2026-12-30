# Markstone Web, Backend & SaaS Implementation Completion Tracker (V3.0)

**Last Verified**: 2026-12-30  
**Scope**: Web application, Public Website, Client Portal, Backend (`server.ts`), Cloud SQL PostgreSQL (`src/db/*`), Sync Services, Developer Workspace, and SaaS Operator Console.  
**Native Boundary**: Android and iOS native source code, native tests, signing, and native docs are owned independently by Antigravity and were NOT modified.

---

## 1. Automated & Live-Backend Verification Evidence

| Verification Gate | Command / Target | Result |
| --- | --- | --- |
| TypeScript strict check | `npx tsc --noEmit` | **PASS** (0 errors) |
| Unit & integration suites | `npm test` (Vitest) | **PASS** (7/7 test files, 94/94 tests passing) |
| Production bundle build | `compile_applet` (`npm run build`) | **PASS** |
| Lint check | `lint_applet` | Executed on final check |
| Live server health & API v1/v2 | `http://localhost:3000/api/v1/*`, `/api/v2/assignments` | **PASS** (`200` health, `200` catalogue 4 packages, `422` pro survey without project, `201` personal survey, `404` missing revision, `409 VERTEX_LOCK_VIOLATION` on locked-vertex tamper, `200` v2 assignments) |
| 1,000-plot overlap benchmark (`G17`) | `locationAndGeometryV3.test.ts` | **PASS** (< 50 ms with sweep-and-prune spatial index + `polygon-clipping`) |

### Distinct Environment Verification Matrix (No Fabrication)
- **Embedded iframe geolocation (AI Studio preview)**: `metadata.json` now requests `"requestFramePermissions": ["geolocation"]`, and `locationService.ts` detects Permissions-Policy iframe blocking (`embedded_blocked`) separately from user denial (`permission_denied`). **Status**: Implemented & unit-tested; requires live click test inside the hosted AI Studio iframe.
- **Standalone browser geolocation (HTTPS tab)**: Deterministic permission probe (`queryBrowserLocationPermission`), one-shot **My location**, continuous **Follow me** (with pause-on-pan & explicit **Stop**), and single deduplicated watcher (`sharedGeolocationController`) are implemented and unit-tested. **Status**: Implemented & unit-tested; requires interactive browser session verification.
- **Physical device GNSS positioning**: Accuracy-tiered zoom, approximate/stale badges, and intentional **Use as point** capture are implemented. **Status**: Requires physical outdoor mobile/desktop device testing.
- **Live Google Satellite imagery rendering**: `APIProvider` + `GoogleMap` (`internalUsageAttributionIds` & `VITE_GOOGLE_MAPS_API_KEY` intact), error/quota fallback to Offline CAD Vector preserving active edit sessions, and separate imagery vs positioning diagnostics. **Status**: Implemented & built; requires live visual browser check with active Maps billing/quota.

---

## 2. Priority Summary

| Priority | Scope | Status |
| --- | --- | --- |
| **Priority 1 (`L01–L08`)** | Satellite map current location, permissions, camera intent, Follow me, deduplicated watcher | **Implemented & unit-tested** (browser/device check pending) |
| **Priority 2 (`G01–G18`)** | Exact `polygon-clipping` overlap engine, shared interactive boundary editor, vertex locks (`409 VERTEX_LOCK_VIOLATION`), parallel edge resize, numeric WGS84/UTM edit, local recovery | **Verified** (engine, UI wiring, & live server/DB lock enforcement) |
| **Priority 3 (`G15` & §2.6)** | Accessible `InfoHint` (`ⓘ`), concise neutral enterprise interface, verbose copy cleanup | **Verified** |
| **Priority 4 (`N01–N24`, `R01–R12`, `A01–A24`)** | Personal & Professional workflows, RBAC, Cloud SQL persistence, deliverables, evidence blobs, sync | **Verified** (automated + live API checks) |
| **Priority 5 (§5–§7)** | Developer Workspace, SaaS Operator Console, Versioned Price Settings, billing webhooks | **Verified (Sandbox)** — Commercial pricing schedule (`USD 0/49/149/399` vs legacy `29/99/299`) explicitly flagged as staged pending operator sign-off; live payments intentionally inactive |
| **Priority 6 (§8–§10)** | 106-scenario crosswalk & Antigravity handoff specification | **Completed** |

---

## 3. 106-Scenario Acceptance Crosswalk

Legend: `Verified` = automated test and/or live HTTP test passed; `Implemented (browser/device check pending)` = code + unit tests pass, requires live browser/device observation; `Sandbox / Staged` = implemented in non-production billing/integration mode per safety rules.

### A. Satellite Map Current Location & Permissions (`L01–L08`)
| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| `L01` | General map auto-locates once when granted; explicit target wins | `Implemented (browser/device check pending)` | `resolveInitialCameraIntent` tested in `locationAndGeometryV3.test.ts`; wired in `SatelliteGisMap.tsx` |
| `L02` | Explicit **My location** requests fresh fix & centers by accuracy | `Implemented (browser/device check pending)` | `sharedGeolocationController.requestSingleFix({ maximumAge: 0 })` + `zoomForFixAccuracy` |
| `L03` | Accuracy label, approximate (>150m) & stale (>60s) indicators, Copy | `Verified` (logic) / `Implemented` (UI) | `formatAccuracyLabel`, `isLocationFixApproximate`, `isLocationFixStale`, `SatelliteGisMap.tsx` |
| `L04` | Prompt state shows compact **Use my location** without Kampala default | `Implemented (browser/device check pending)` | `SatelliteGisMap.tsx` prompt strip + `resolveInitialCameraIntent` |
| `L05` | Distinct error diagnostics (`permission_denied`, `embedded_blocked`, `insecure_context`, `timeout`, `position_unavailable`, `unsupported`) + Retry / Search / Enter coordinates | `Verified` (classifier) / `Implemented` (UI) | `classifyGeolocationError`, `isGeolocationAllowedByEnvironment`, `metadata.json` (`geolocation`), `SatelliteGisMap.tsx` |
| `L06` | Separate **My location**, **Follow me** (with Stop & pause-on-pan), and intentional **Use as point**; no simulated fix injected into live GPS | `Verified` (state rules) / `Implemented` (UI) | `shouldMoveCameraForFix`, `SatelliteGisMap.tsx`, `ParcelVectorCanvas.tsx` (simulated fallback removed) |
| `L07` | Late fix never hijacks camera after user pan, search, selection, or edit | `Verified` | `shouldMoveCameraForFix` tested in `locationAndGeometryV3.test.ts`; `cameraIntentRef` guarded in `SatelliteGisMap.tsx` |
| `L08` | Single deduplicated foreground `watchPosition` across all web components with unmount teardown | `Verified` | `grep` confirms `navigator.geolocation.watchPosition` exists ONLY in `src/engine/locationService.ts`; `SatelliteGisMap`, `ParcelVectorCanvas`, and `FieldCaptureWorkspace` all use `sharedGeolocationController` |

### B. Exact Polygon Overlaps & Shared Interactive Boundary Editor (`G01–G18`)
| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| `G01` | Exact partial overlap area & clipped polygon geometry | `Verified` | `analyzePortfolioOverlaps` (`polygon-clipping`) in `locationAndGeometryV3.test.ts` |
| `G02` | Full containment & duplicate footprint classification | `Verified` | `locationAndGeometryV3.test.ts` |
| `G03` | Touching shared edge / shared vertex produces zero area (no false overlap) | `Verified` | `locationAndGeometryV3.test.ts` |
| `G04` | MultiPolygon parts & interior exclusion holes handled accurately | `Verified` | `locationAndGeometryV3.test.ts` |
| `G05` | Union unique coverage, multiply-covered (≥2), and triple-covered (≥3) area | `Verified` | `locationAndGeometryV3.test.ts` |
| `G06` | Concave & L-shaped non-overlapping polygons (bbox collides, true area = 0) | `Verified` | `locationAndGeometryV3.test.ts` |
| `G07` | Draggable unlocked vertex; single drag = 1 undo step | `Verified` | `commitDragGesture` + `undoBoundaryEdit` in `locationAndGeometryV3.test.ts`; wired in `SatelliteGisMap.tsx` |
| `G08` | Midpoint `+` edge insertion projects onto segment preserving area | `Verified` | `insertPointOnBoundaryEdge` in `locationAndGeometryV3.test.ts`; wired on map & `BoundaryEditorPanel.tsx` |
| `G09` | Locked points persist across save/reload/sync & enforced server-side (`409 VERTEX_LOCK_VIOLATION`) | `Verified` | `serverApi.test.ts` (live PostgreSQL + `assertVertexLocksPreserved`), `repository.ts`, `server.ts`, `App.tsx` |
| `G10` | Parallel edge offset (drag & numeric Inward/Outward); blocked if either endpoint locked | `Verified` | `offsetBoundaryEdgeParallel` + `projectPointerToEdgeOffset` in `locationAndGeometryV3.test.ts` & `BoundaryEditorPanel.tsx` |
| `G11` | Server rejects tampered geometry even if client spoofs vertexMeta header | `Verified` | `assertVertexLocksPreserved` checks actual submitted GeoJSON geometry; tested in `serverApi.test.ts` |
| `G12` | Inline numeric WGS84 & UTM editing rejects blank/malformed, preserves `0` | `Verified` | `parseNumericCoordinate`, `parseUtmPairInput` in `locationAndGeometryV3.test.ts` & `BoundaryEditorPanel.tsx` |
| `G13` | Topology validation blocks self-crossing bowtie, zero-length edges, escaped holes | `Verified` | `validateEditableSnapshot` in `locationAndGeometryV3.test.ts` |
| `G14` | Dismissed overlap banner re-appears whenever `findingSignature` changes | `Verified` | `findingSignature` test in `locationAndGeometryV3.test.ts`; wired via `dismissedOverlapSig` in `SatelliteGisMap.tsx` |
| `G15` | Clean neutral UI with keyboard/tap-accessible `InfoHint` (`ⓘ`) | `Verified` (code) / `Implemented` (visual check pending) | `InfoHint` in `DesignSystem.tsx` (single open popover, Escape focus restore), `PageHeader`/`SectionCard`, `BoundaryEditorPanel`, `SatelliteGisMap`, `SurfacesWorkspace`, `PublicLandingSurface` |
| `G16` | Scoped local auto-recovery draft (`account:workspace:parcel`), inline unsaved confirmation, survives Vector fallback | `Verified` (storage) / `Implemented` (UI) | `saveEditorRecoveryDraft`/`loadEditorRecoveryDraft`/`clearEditorRecoveryDraft` wired in `SatelliteGisMap.tsx` |
| `G17` | 1,000-plot portfolio overlap performance benchmark | `Verified` | 1,000 plots analyzed in ~20 ms in `locationAndGeometryV3.test.ts` |
| `G18` | Workspace, archived, deleted, and active-draft exclusion scoping | `Verified` | `analyzePortfolioOverlaps` scoping tests in `locationAndGeometryV3.test.ts` |

### C. Audit V2 Regressions (`R01–R12`)
| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| `R01–R12` | Dynamic fieldworker assignment, reviewer RBAC, project/client context, strict revision navigation, PostgreSQL persistence, pro validation (`422`), sync lineage, per-op acks, real evidence blob attachment, binary `%PDF-1.4` / DXF / GeoJSON / SHP deliverables, rollback/recovery, v2 mobile integration | `Verified` | `auditV2Regressions.test.ts` (11/11), `serverApi.test.ts` (6/6), `deliverableGenerator.ts`, `server.ts`, `repository.ts` |

### D. Navigation V2 & Dual Workspaces (`N01–N24`)
| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| `N01–N24` | 6-item Personal sidebar, 7-item Professional sidebar, Personal survey without project, Pro survey requiring project, contextual breadcrumbs, canonical URLs (`#/w/:wsId/...` and `#/workspace/w/:wsId/...`), parcel adoption preview, cross-workspace isolation, role visibility, workspace switching | `Verified` | `navigationWorkflows.test.ts` (19/19), `storesAndRouter.test.ts` (4/4), `serverApi.test.ts` |

### E. Application Workflows, Geodesy & SaaS Platform (`A01–A24`, `T01–T20`)
| Group | Coverage | Status | Evidence |
| --- | --- | --- | --- |
| `A01–A24` | WGS84 geodesic area/perimeter/bearing/closure, MultiPolygon + holes, UTM/Arc1960 conversions, DXF/Shapefile/GeoJSON/CSV/KML import & export, subdivision solver, traverse adjustment, setback envelope, offline capture | `Verified` | `surveyEngine.test.ts` (33/33), `geodesyAndShapefile.test.ts` (7/7), `serverApi.test.ts` |
| `T01–T20` | Developer Workspace (API keys, scopes, sandbox, webhooks + SSRF protection + HMAC rotation), SaaS Operator Console, versioned Price Settings (integer minor units, multi-currency USD/UGX), idempotent billing webhooks, Client Portal | `Verified` (`Sandbox / Staged` for live payments) | `auditV2Regressions.test.ts`, `serverApi.test.ts`, `DeveloperWorkspace.tsx`, `SurfacesWorkspace.tsx`, `commercialCatalogue.ts` |

---

## 4. Open External / Non-Code Blockers (Explicitly Documented)
1. **Live Commercial Tariff Approval**: Seeded `USD 0 / 49 / 149 / 399` catalogue defaults reconcile legacy `29 / 99 / 299` draft proposals, but live customer billing remains intentionally disabled until operator commercial sign-off and live payment provider keys are configured.
2. **Real Browser & Outdoor Device Verification**: Geolocation permission prompts (standalone HTTPS & embedded AI Studio iframe), physical GNSS fix reception, and live Google Satellite tile rendering require manual interactive verification in a real browser / mobile device.
3. **Native Android & iOS Parity**: Handed off to Antigravity via `/docs/implementation/WEB-NATIVE-HANDOFF.md`.
