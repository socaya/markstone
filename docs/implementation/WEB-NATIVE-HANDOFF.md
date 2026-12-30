# Markstone Web ↔ Native (Android & iOS) Handoff Contract (V3.0)

**Producer**: Markstone Web, Backend & SaaS Engineering  
**Consumer**: Antigravity (Android & iOS Native Engineering)  
**Boundary**: No Android or iOS native files were modified by Web/Backend. This document specifies the live backend contracts and geometry semantics so native apps stay 100% compatible.

---

## 1. Parcel Revision v1 Schema Purity & Vertex Lock Metadata (`G09`, `G11`)

- `ParcelRevision` (`schemaVersion: 1`) remains **strictly unchanged** (no extra root properties are permitted by `validateAndAnalyzeRevision` or `contracts/openapi.yaml`).
- Stable per-vertex identity and lock state are carried **outside** `ParcelRevision`:
  - **Local / Sync Record**: `LocalParcelRecord.metadata.vertexMeta` (persisted in PostgreSQL `parcels.metadata_json`).
  - **REST API Header (`POST /api/v1/parcels/:parcelId/revisions`)**: Optional `X-Markstone-Vertex-Meta` JSON array header:
    ```json
    [
      {
        "vertexId": "v-0-0-0",
        "partIndex": 0,
        "ringIndex": 0,
        "vertexIndex": 0,
        "lon": 32.580000,
        "lat": 0.340000,
        "locked": true
      }
    ]
    ```
- **Server-Side Enforcement**:
  - Both `POST /api/v1/parcels/:parcelId/revisions` and `POST /api/v1/sync/push` verify every previously locked vertex directly against the submitted GeoJSON `geometry` coordinates (within `1e-7` deg tolerance).
  - Moving or deleting a locked vertex without an explicit prior unlock returns **HTTP `409 Conflict`** with error code **`VERTEX_LOCK_VIOLATION`** (or adds an item to `conflicts[]` on sync push).
  - Unlocking a vertex must be an explicit user action; simultaneous silent unlock + coordinate jump is rejected.

---

## 2. Exact Polygon Overlap Engine Semantics (`G01–G06`, `G14`, `G18`)

- Web and backend overlap detection uses exact Martinez-Rueda boolean polygon clipping (`polygon-clipping`) across MultiPolygons and interior holes:
  - Shared boundary edges and touching corner vertices have **0.0 m²** intersection area and are classified as non-overlapping (`shared_edge` / `shared_point`), NOT encroaching overlaps.
  - True positive overlaps (`> 0.01 m²`) are classified into `partial_overlap`, `containment`, or `duplicate_footprint`, with exact `overlapAreaM2`, exact clipped intersection rings, and deterministic `findingSignature` (used to invalidate stale user dismissals).
  - Archived, soft-deleted, and cross-workspace parcels are excluded from overlap comparisons.
- Native clients should match these classifications and never use bounding-box overlap alone as an encroachment warning.

---

## 3. Current Location & Capture Provenance (`L01–L08`)

- **No Synthetic Fixes in Live Positioning**: Simulated/training GPS fixes must remain isolated to explicit training tools and must NEVER be injected as live device location fixes.
- **Explicit Target Precedence**: Opening a specific plot, parcel, or survey deep-link MUST center on that target rather than auto-panning to current device GPS.
- **Intentional Capture**: Viewing current location ("My location" / "Follow me") must never automatically mutate or save parcel geometry. Adding a corner from GPS must be an explicit user action ("Use as point" / "Capture point") recording accuracy, timestamp, and provenance (`gps` vs `map` vs `manual`).

---

## 4. Active Backend Endpoints for Mobile Sync & Field Packs

- `GET /api/v1/health` — Backend & engine readiness (`wgs84-geodesic-v1`).
- `POST /api/v1/sync/push` & `GET /api/v1/sync/pull` — Workspace-scoped delta sync with per-operation acknowledgements (`operationAcks`) and conflict reporting (including vertex-lock conflicts).
- `POST /api/v1/surveys` — Personal workspace (`ws-personal` / `experience: 'personal'`) accepts `projectId: null`; Professional workspace requires a valid `projectId` (`422 PROJECT_REQUIRED`).
- `GET /api/v1/surveys/:surveyId?revision=<revisionId>` — Strict revision lookup (`404` when requested revision does not exist; never silently falls back to latest).
- `POST /api/v1/parcels/:parcelId/revisions` — Requires `Idempotency-Key`, validates WGS84 geometry, enforces `X-Markstone-Vertex-Meta` locks (`409 VERTEX_LOCK_VIOLATION`).
- `GET /api/v2/assignments` & `contracts/survey-assignment-v2.schema.json` — Joint mobile field pack v2 contract (`contracts/examples/joint-field-pack-v2.json`).
