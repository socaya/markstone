# Markstone Navigation & Workflows Restructuring — Authoritative Implementation Record

- **Specification Adopted**: `MARKSTONE-AI-STUDIO-NAVIGATION-AND-WORKFLOWS.md` (v1.0, 30 December 2026)
- **Repository Baseline**: `markstone-web-viewer` v`0.1.0` (container workspace without `.git` history; all changes applied additively without overwriting working survey, geodesy, satellite GIS, or backend functionality)
- **Database Status**: Cloud SQL PostgreSQL (`integral-phalanx-n4flp`, `europe-west2`) schema applied additively and verified live (`surveys`, `deliverables`, `workspaces.experience`, `projects.linked_parcel_ids_json`, `projects.archived_at`, `survey_points.survey_id`, `share_grants.survey_id/deliverable_id/project_id`, `quality_reviews.survey_id/project_id`).

---

## 1. Two Distinct Workspace Experiences

Workspace experience is driven by `WorkspaceTenant.experience: 'personal' | 'professional'` (never inferred solely from role or billing tier):

### Personal Workspace (`ws-personal` — Offline-First, Zero Mandatory Cloud/Clients/Projects)
- **Primary CTA**: `New Survey` (creates a durable local draft immediately with zero login, client, project, job card, or invoice required)
- **Sidebar Primary Links (6 items, logical gaps)**:
  1. `Dashboard`
  2. `Map Explorer` *(gap after)*
  3. `My Land`
  4. `My Surveys` *(gap after)*
  5. `Survey Tools`
  6. `Reports`
- **Sidebar Footer**: `Settings`
- **Explicitly Hidden**: `Clients`, `Projects`, `Jobs`, `Invoicing`, `Client Portal`, `Team`, `Developer / Webhooks`, `Workspace Audit Log` (all blocked in sidebar, search, routes, and settings).

### Professional Workspace (`ws-meridian` — Full Practice Hierarchy)
- **Primary CTA**: Role-appropriate (`New Project` for managers/owners, `Review Queue` for QA reviewers, `Resume Survey` for assigned fieldworkers, `New Survey` for surveyors)
- **Sidebar Primary Links (7 items, logical gaps)**:
  1. `Dashboard`
  2. `Map Explorer` *(gap after)*
  3. `Clients`
  4. `Projects`
  5. `Land & Properties` *(gap after)*
  6. `Survey Tools`
  7. `Reports`
- **Sidebar Footer**: `Settings`
- **Direct Shortcuts**: `New Survey`, `My Assignments`, `Review Queue`, `Needs Linking` (on Projects/Dashboard), plus `Survey Tools` and `Reports & Exports`.
- **Single-Row Contextual Tabs**: All detail pages (`ClientDetailWorkspace`, `ProjectDetailWorkspace`, `SurveyRecordWorkspace`, `LandRegisterWorkspace`) render a single bounded primary tab bar (<=5 primary tabs) with a `More` overflow menu. Stacked horizontal tab rows are eliminated.

---

## 2. Canonical Hash Router & Complete Legacy Compatibility Map

Canonical URL format: `#/workspace/w/<workspaceId>/<destination>[/<recordId>][?tab=...&view=...&rev=...&section=...]`
Separate surfaces remain isolated: `#/portal`, `#/operator`, `#/public`.

| Legacy Label | Legacy Route ID | Professional Canonical Target | Personal Canonical Target |
|---|---|---|---|
| Survey Dashboard | `dashboard` | `dashboard` | `dashboard` |
| Plots & Satellite GIS | `plots` | `map` (`tab=map`) | `map` (`tab=map`) |
| Field Capture | `field` | `surveys` (`view=new`) | `surveys` (`view=new`) |
| Survey Points & Beacons | `points` | `tools` (`tab=control-points`) | `tools` (`tab=control-points`) |
| COGO & Geodesy | `cogo` | `tools` (`tab=cogo`) | `tools` (`tab=cogo`) |
| Map Layers & Offline | `layers` | `map` (`tab=layers`) | `map` (`tab=layers`) |
| Subdivision & Roads | `subdivision` | `surveys` (`tab=design`) | `surveys` (`tab=design`) |
| Quality & Approvals | `quality` | `projects` (`view=review`) | `surveys` (`tab=quality`) |
| Properties & Titles | `properties` | `land` (`view=properties`) | `land` (`view=properties`) |
| Documents & Vault | `documents` | `reports` (`tab=documents`) | `reports` (`tab=documents`) |
| Projects & Clients | `projects` | `projects` | `surveys` |
| Job Cards & Dispatch | `ops-jobs` | `projects` (`view=jobs`) | `surveys` |
| Quotes & Invoicing | `ops-invoicing` | `projects` (`view=financials`) | `reports` |
| Shapefile & CAD Exports | `gis-shapefiles` | `reports` (`tab=export`) | `reports` (`tab=export`) |
| API Keys & Tokens | `gis-api` | `settings` (`settingsSection=developer`, `tab=api`) | `settings` (`settingsSection=general`) |
| Webhooks & Events | `gis-webhooks` | `settings` (`settingsSection=developer`, `tab=webhooks`) | `settings` (`settingsSection=general`) |
| Print Survey Plans | `review` | `reports` (`tab=print`) | `reports` (`tab=print`) |
| Team & Staff | `team` | `settings` (`settingsSection=team`) | `settings` (`settingsSection=general`) |
| Workspace Settings | `settings` | `settings` (`settingsSection=general`) | `settings` (`settingsSection=general`) |
| Sync, Conflicts & Audit | `sync-audit` | `settings` (`settingsSection=offline-sync`) | `settings` (`settingsSection=offline-sync`) |
| Billing & Subscription | `ops-billing` | `settings` (`settingsSection=subscription`) | `settings` (`settingsSection=subscription`) |

- Distinct mappings guaranteed: `#/workspace/review` -> Print Plans (`reports?tab=print`), `#/workspace/quality` -> QA Review Queue (`projects?view=review`), `#/workspace/ops-billing` -> Subscription (`settings?section=subscription`).
- Short hashes (`#/projects?tab=shares`, `#/plots`, etc.) resolve once and canonicalize via `history.replaceState` with zero redirect loops.
- Missing/cross-workspace records and missing explicit `rev=<id>` render a neutral unavailable/restricted screen with a safe return button — never silently falling back to the first record or latest revision.

---

## 3. Data Model, Persistence, Migrations & Rollback

### Schema & Types Added
- **Client Types (`/src/types/parcel.ts`)**: `WorkspaceExperience`, `SurveyType`, `SurveyStatus`, `SurveyRevisionRecord`, `SurveyRecord`, `DeliverableFormat`, `DeliverableRecord`, `SyncState`, `SyncQueueItem`, plus additive fields on `WorkspaceTenant`, `SurveyProjectRecord`, `SurveyPointRecord`, `ShareGrantRecord`, and `QualityReviewRecord`.
- **Cloud SQL PostgreSQL (`/src/db/schema.ts`, `/src/db/repository.ts`)**: Added `surveys` and `deliverables` tables plus additive columns (`workspaces.experience`, `projects.linked_parcel_ids_json`, `projects.archived_at`, `survey_points.survey_id/survey_revision_id`, `share_grants.survey_id/deliverable_id/project_id`, `quality_reviews.survey_id/project_id`). Applied live via `cloudsql.UpdateSchema`.
- **REST API (`/server.ts`)**: Added `GET /api/v1/surveys`, `POST /api/v1/surveys` (strictly enforcing `projectId` for professional workspaces while allowing standalone drafts in personal workspaces), and `GET /api/v1/surveys/:surveyId`.

### Idempotent Migration & Rollback Toggle
- `migratePlatformStateIdempotent(state, parcels)` in `/src/engine/surveyWorkflow.ts`: pure, additive, idempotent backfill of `workspaces[].experience` and unambiguous `projects[].linkedParcelIds` without creating dummy clients/projects or duplicating records.
- Reversible rollback flag: `isNavV2Enabled()` / `setNavV2Enabled(boolean)` in `/src/engine/navigationRouter.ts` (persisted in `localStorage` under `markstone_nav_v2_enabled` with in-memory fallback for non-browser runtimes).

---

## 4. Files Created & Modified

### Created
- `/src/engine/surveyWorkflow.ts`
- `/src/components/ClientDetailWorkspace.tsx`
- `/src/components/ProjectDetailWorkspace.tsx`
- `/src/components/LandRegisterWorkspace.tsx`
- `/src/components/SurveyRecordWorkspace.tsx`
- `/src/components/ReportsHubWorkspace.tsx`
- `/src/components/SettingsHubWorkspace.tsx`
- `/src/engine/__tests__/navigationWorkflows.test.ts`
- `/docs/implementation/NAVIGATION-AND-WORKFLOWS-IMPLEMENTATION.md`

### Modified
- `/src/types/parcel.ts`
- `/src/db/schema.ts`
- `/src/db/repository.ts`
- `/server.ts`
- `/src/engine/cloudSyncClient.ts`
- `/src/engine/platformStore.ts`
- `/src/engine/navigationRouter.ts`
- `/src/components/ui/DesignSystem.tsx`
- `/src/components/SurveyDashboardWorkspace.tsx`
- `/src/components/NavigationOverlays.tsx`
- `/src/components/SurfacesWorkspace.tsx`
- `/src/App.tsx`
- `/src/engine/__tests__/serverApi.test.ts`

---

## 5. Verification Commands Executed & Actual Results

1. **`npm test` (`vitest run`)**: **PASS** — `5 passed (5)` test files, `68 passed (68)` tests:
   - `src/engine/__tests__/navigationWorkflows.test.ts`: 19 tests passed (covering `N01`–`N24`)
   - `src/engine/__tests__/surveyEngine.test.ts`: 33 tests passed
   - `src/engine/__tests__/storesAndRouter.test.ts`: 4 tests passed
   - `src/engine/__tests__/geodesyAndShapefile.test.ts`: 7 tests passed
   - `src/engine/__tests__/serverApi.test.ts`: 5 tests passed (including `GET/POST /api/v1/surveys`)
2. **`npm run lint` (`tsc --noEmit`)**: **PASS** — exit code 0, zero TypeScript errors.
3. **`npm run build` (`vite build`)**: **PASS** — production bundle compiled cleanly.
4. **Cloud SQL Schema Push & Verification**: **PASS** — `cloudsql.UpdateSchema` succeeded; `cloudsql.ExecuteSql` confirmed `surveys` and `deliverables` tables and additive columns exist in PostgreSQL.

---

## 6. Acceptance Scenarios Verification Matrix (`N01`–`N24`)

| Scenario | Scope | Verification Status | Method & Notes |
|---|---|---|---|
| **N01** | Personal sidebar (6 items + Settings, zero Clients/Projects/Jobs/Invoicing) | **PASS** | Automated unit test (`navigationWorkflows.test.ts`) + UI implementation (`App.tsx`) |
| **N02** | Personal `New Survey` offline local draft without login/client/project | **PASS** | Automated unit test + REST API test (`ws-personal` POST `/api/v1/surveys`) |
| **N03** | Offline capture & idempotent sync queue without duplicates on retry | **PASS** | Automated unit test (`enqueueSyncOperation` idempotency) + local store persistence |
| **N04** | Personal survey explicit Save/Link to `My Land` without silent overwrite | **PASS** | Automated unit test (`linkPersonalSurveyToLand` create + idempotent retry + link existing) |
| **N05** | Professional sidebar (7 items + Settings) & Projects highlight for surveys | **PASS** | Automated unit test + UI implementation (`App.tsx`) |
| **N06** | Professional `Client -> Project -> Survey` creation & contextual breadcrumbs | **PASS** | Automated unit test (`createSurveyRecord` + `buildContextualBreadcrumbs`) + REST API guard |
| **N07** | Review revision freeze (`R1`), `changes_requested` -> `R2`, approve, reopen `R3` | **PASS** | Automated unit test (`submitSurveyForReview`, `recordSurveyReviewDecision`, `reopenSurveyAsNewRevision`) |
| **N08** | Professional Survey Quick-Start enforces active project & rejects archived/missing | **PASS** | Automated unit test + `SurveyRecordWorkspace` Project Picker UI |
| **N09** | Multi-survey (`S1`, `S2`) on shared parcel `L1`, explicit adoption diff preview, safe unlink | **PASS** | Automated unit test (`previewBoundaryAdoption`, `adoptSurveyBoundaryIntoParcel`, `unlinkParcelFromProject`) |
| **N10** | Survey-scoped points + shared control benchmarks, unlinked legacy records & client financial isolation | **PASS** | Automated unit test (`getSurveyScopedPoints`, `getSurveyScopedDocuments`, `getUnlinkedLegacyRecords`, `getClientIsolatedFinancials`) |
| **N11** | Fieldworker (`field_surveyor`) scoped to assigned `S1`; denied `S2`, Clients, Financials, Audit | **PASS** | Automated unit test (`canAccessDestination`, `validateScopedLocation`, `canAccessSettingsSection`) |
| **N12** | Canonical Deliverable ID across Survey/Project/Reports & share revocation | **PASS** | Automated unit test (`generateDeliverableFromSurvey`, `revokeDeliverableShare`) |
| **N13** | All 21 legacy routes + distinct `review` / `quality` / `ops-billing` targets | **PASS** | Automated unit test over `ALL_NAV_ROUTES` |
| **N14** | Legacy short hashes & query params canonicalize once with zero redirect loops | **PASS** | Automated unit test (`parseCanonicalHash` + `buildCanonicalHash` roundtrip) + `App.tsx` `replaceState` |
| **N15** | Missing/cross-workspace record or explicit `rev` renders neutral unavailable (no silent fallback) | **PASS** | Automated unit test (`validateScopedLocation`) + `App.tsx` guard screen |
| **N16** | Workspace switcher isolates `W1`/`W2`/`W3`, clears stale selection & guards async sync responses | **PASS** | Automated unit test + `workspaceSwitchSeqRef` race guard in `App.tsx` |
| **N17** | Role & tier visibility denies unauthorized destinations, search results & settings | **PASS** | Automated unit test (`canAccessDestination`, `canAccessSettingsSection`) + `NavigationOverlays.tsx` |
| **N18** | `Settings -> Offline & Sync` available without `audit.read`; `Audit Log` stays gated | **PASS** | Automated unit test + `SettingsHubWorkspace.tsx` |
| **N19** | Idempotent additive migration preserves records/links/shares without duplication | **PASS** | Automated unit test (`migratePlatformStateIdempotent` double-run check) |
| **N20** | Single-row contextual tabs (<=5 primary + `More`), bounded sidebar (<=7), keyboard/ARIA | **PASS** | Automated unit test + responsive layout across detail workspaces |
| **N21** | Responsive mobile drawer Escape & focus return + accessible tabular coordinate fallback | **PASS (Web) / Partial (Native)** | Web responsive drawer & accessible coordinate table implemented & tested; native Android/iOS GPS/Bluetooth RTK hardware handoff cannot be executed in this container environment |
| **N22** | Reversible Navigation V2 rollback toggle (`isNavV2Enabled` / `setNavV2Enabled`) | **PASS** | Automated unit test (toggle `false` -> `true`) |
| **N23** | Zero regression on WGS84 ellipsoidal math, Satellite GIS + Remote Plotting, DXF & Shapefile ZIP | **PASS** | Automated unit tests (`surveyEngine.test.ts`, `geodesyAndShapefile.test.ts`, `navigationWorkflows.test.ts`, `serverApi.test.ts`) |
| **N24** | Independent `Survey Tools` (COGO/CRS) requires explicit target survey & editable revision | **PASS** | Implemented & enforced in `App.tsx` (`toolsTargetSurveyId` / `toolsTargetRevisionId` guard) + smart Capture search in `NavigationOverlays.tsx` |
