# Markstone Baseline Repository Audit

Audit date: 2026-12-29  
Scope: Complete inspection of actual repository files before claiming functionality, per `AGENTS.md` and Section 2 of the Markstone SaaS Master Implementation Plan.

## 1. Repository File Inventory

### Original Specification & Contracts (Preserved Unmodified)
- `README.md`, `plan.md`, `AGENTS.md`, `CONTRIBUTING.md`
- `docs/STATUS.md`, `docs/architecture.md`, `docs/survey-engine.md`, `docs/field-requirements.md`, `docs/mobile-design.md`, `docs/android.md`, `docs/ios.md`, `docs/web-viewer.md`, `docs/sync-api.md`, `docs/privacy-release.md`, `docs/verification.md`, `docs/Markstone_App_Antigravity_Guide.md`, `docs/Markstone_App_Design.pdf`
- `contracts/README.md`, `contracts/openapi.yaml`, `contracts/parcel-revision.schema.json`, `contracts/examples/east-garden.json`, `contracts/examples/two-fields.json`

### Web & Server Application Codebase (Implemented in Workspace)
- **Server / REST API (`server.ts`)**: Express + Vite middleware server exposing `/api/v1/*` standards-based REST endpoints (`health`, `openapi.json`, `session/bootstrap`, `workspaces`, `modules`, `audit`, `parcels`, `parcels/:id/revisions`, `parcels/:id/shapefile`, `parcels/:id/boundary-package`, `shapefiles/import`, `subdivisions/plan`, `calculations/validate`, `webhooks/dispatch`, `webhooks/deliveries`, `integrations/tokens`, `integrations/master-key/*`).
- **Survey & GIS Engine (`src/engine/`)**:
  - `surveyEngine.ts`: WGS84 ellipsoidal geodesic area, perimeter, edge distances/bearings, winding normalization, hole/multi-part geometry validation, and unit formatting.
  - `subdivisionEngine.ts`: Automated estate subdivision with guaranteed universal access roads (central spine + double-loaded feeder lanes, zero landlocked lots).
  - `shapefileEngine.ts`: Pure TypeScript ESRI Shapefile binary encoder & decoder (`.shp`, `.shx`, `.dbf`, `.prj`, `.cpg` inside `.zip`).
  - `boundaryPackage.ts`: Vendor-neutral signed `markstone-boundary-v1` boundary package builder (WGS84 GeoJSON, UTM/EPSG, local metric ENU coordinates, inward setback envelope, SHA-256 provenance).
  - `advancedSurvey.ts`: NMEA-0183 GGA/RMC/GST RTK GNSS sentence decoder, WGS84→UTM converter, inward setback calculator.
  - `importers.ts`, `importGuard.ts`, `exporters.ts`: GeoJSON, KML, CSV, Shapefile `.zip`, and Markstone revision import/export with staging guard.
  - `localStore.ts`: Defensive offline-first `localStorage` persistence with corruption recovery, preferences, and SHA-256 verified backup/restore.
  - `saasStore.ts`: Job cards, survey pricing engine, quotes/invoices, and subscription catalog/usage tracking.
  - `platformStore.ts`: Multi-workspace tenants, deny-by-default RBAC (`6` roles, granular permissions), versioned module registry & tier entitlements, land properties with Uganda administrative jurisdiction fields, projects, clients, explicit revision share grants/revocation, quality approval reviews, and audit event ledger.
- **UI Workspaces (`src/components/` + `src/App.tsx`)**:
  - `SurveyDashboardWorkspace.tsx`: Executive practice overview & KPIs.
  - `SatelliteGisMap.tsx` + `ParcelVectorCanvas.tsx` + `ParcelInspector.tsx`: Google Satellite/Hybrid GIS map, offline vector CAD projection, geodesic ruler, RTK NMEA stream, setback ring, corner register, and revision diffing.
  - `FieldCaptureWorkspace.tsx`: Offline GPS/walk/pin/manual coordinate capture, accuracy gating, holes/multi-part editing, and immutable observation separation.
  - `SubdivisionWorkspace.tsx`: Estate subdivision & universal access-road generator with lot commit and `.shp.zip` export.
  - `PropertiesWorkspace.tsx`: Land property portfolio with Uganda administrative hierarchy (`District/County/Subcounty/Parish/Village/Block/Plot/Tenure/Registry Ref`), multi-parcel linking, and explicit legal boundary disclaimer.
  - `ProjectsClientsWorkspace.tsx`: Survey projects, client directory, and explicit owner-controlled revision sharing with immediate revocation.
  - `QualitySyncWorkspace.tsx`: Automated WGS84 QA approval workflow (RBAC-gated approve/reject/audited override) + sync conflict policy & tenant audit log.
  - `SaasOperationsWorkspace.tsx`: Job cards, field planning, pricing/invoicing, and billing plans.
  - `ApiGisHubWorkspace.tsx`: Generic Markstone REST API v1 console, `MARKSTONE_API_KEY` server key provisioning, scoped Bearer tokens, signed `markstone-boundary-v1` packages, HTTPS webhooks, and ESRI Shapefile Studio.
  - `ReviewWorkspace.tsx`: Printable A4/A3 vector survey plans, contract fixture verification suite, and SHA-256 local backup/restore.
  - `SurfacesWorkspace.tsx`: Explicit `Client Portal` (strictly scoped to active share grants) and `Platform Operator Console` (strictly gated to `platform_superadmin`).
- **Automated Tests (`src/engine/__tests__/surveyEngine.test.ts`)**: Vitest suite verifying shared synthetic fixtures (`east-garden.json`, `two-fields.json`), winding/topology, Shapefile round-trip, subdivision road access, generic boundary packages, NMEA RTK decoding, pricing, RBAC deny-by-default, module entitlements, and share grant revocation.

## 2. Explicit Gaps & Missing Components (Honest Assessment)

1. **No Native Mobile Builds in Repository**: There is currently **no `android/` (Kotlin/Compose)** directory and **no `ios/` (Swift/SwiftUI)** directory in this workspace. Native offline mobile apps with hardware Bluetooth/RTK receiver pairing remain planned milestones (`P0–P3`) outside this web/Node.js runtime.
2. **Database Persistence**: Backend server routes currently hold published parcels, API keys (SHA-256 hashes), webhook deliveries, and audit logs in server memory, while subscriber workspaces persist offline-first in browser `localStorage`. Production multi-tenant PostgreSQL + PostGIS (or Firestore) persistence and real IdP/SSO authentication are tracked in `GAP-REGISTER.md`.
3. **Billing & Payment Processor**: Plan entitlements, tier matrix, and invoicing are modelled locally; live Stripe/Mobile Money payment processing is not connected until commercial pricing and entity details are finalised.
4. **Hardware GNSS Verification**: Browser Geolocation API and NMEA-0183 sentence decoding are implemented; true centimetre RTK verification requires physical external GNSS hardware on native Android/iOS builds.
