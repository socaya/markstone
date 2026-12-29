# Markstone Architecture Decision Log (ADR)

## ADR-001: Generic Standards-Based Markstone REST API v1 (No Vendor-Specific Bridges)
- **Date**: 2026-12-29
- **Status**: Accepted & Implemented
- **Context**: Earlier prototypes included a vendor-specific architectural bridge label. Product direction requires Markstone's API to be completely generic, reusable by any downstream GIS, CAD, ERP, or real-estate platform.
- **Decision**: Standardize all API resources under `/api/v1/*` with vendor-neutral schemas:
  - `GET /api/v1/parcels/:parcelId/boundary-package?setbackM=3` returning `markstone-boundary-v1` (WGS84 GeoJSON, UTM EPSG, local metric ENU coordinates, inward setback envelope, SHA-256 signature).
  - `POST /api/v1/webhooks/dispatch` & `GET /api/v1/webhooks/deliveries` with strict HTTPS-only and SSRF IP/hostname filtering.
  - `GET /api/v1/parcels/:parcelId/shapefile` & `POST /api/v1/shapefiles/import` for standard ESRI Shapefiles.
  - Remove all vendor-specific bridge branding, endpoints, and scopes across frontend, backend, environment templates, and tests.

## ADR-002: Local-First Geodesic Truth with Separate Immutable Evidence
- **Date**: 2026-12-29
- **Status**: Accepted & Implemented
- **Context**: Field surveyors work offline in rural or low-connectivity regions and must distinguish raw GPS observations from edited legal/draft boundaries.
- **Decision**: Keep all core WGS84 geodesic math (`surveyEngine.ts`) client-capable and offline-first in `localStorage` without forcing login, preserving immutable `observations[]` separately from versioned `history[]` boundary revisions and explicitly disclosing that indicative measurements do not establish legal cadastral boundaries.

## ADR-003: Deny-by-Default RBAC & Strict Surface Separation
- **Date**: 2026-12-29
- **Status**: Accepted & Implemented
- **Context**: Multi-tenant SaaS operations require clear isolation between subscriber surveying teams, external clients viewing shared parcels, and platform operators managing tenants/modules.
- **Decision**: Implement explicit deny-by-default permissions (`ROLE_PERMISSIONS`) across 6 roles (`platform_superadmin`, `org_owner`, `licensed_surveyor`, `qa_reviewer`, `field_surveyor`, `client_viewer`). Hide and deny the Platform Operator Console for all non-`platform_superadmin` roles, and restrict the Client Portal strictly to explicitly granted active revision shares (`status === 'active'`).

## ADR-004: Zero Committed Secrets & Hash-Only API Key Verification
- **Date**: 2026-12-29
- **Status**: Accepted & Implemented
- **Context**: External API access uses `MARKSTONE_API_KEY` and scoped Bearer tokens.
- **Decision**: Store only SHA-256 hashes of generated keys in server memory (`server.ts`), verify using timing-safe comparison (`crypto.timingSafeEqual`), reveal newly generated keys once to authorized roles (`api_keys.manage`), and keep `.env`/`.env.local` excluded via `.gitignore`.

## Open Product, Commercial & Legal Decisions (Pending Owner Sign-Off)
1. **Production Database Target**: Confirm managed PostgreSQL + PostGIS vs Cloud SQL / Firestore for multi-device cloud sync (`S1`).
2. **Payment & Tax Gateway**: Confirm commercial currency defaults (UGX / USD), VAT/withholding tax rules, and Mobile Money / card processor (`R1`).
3. **Licensed Surveyor Digital Seal Format**: Confirm jurisdiction-specific stamp and survey plan compliance layout for Uganda Ministry of Lands / regional registries (`R1`).
4. **Native Mobile Kickoff**: Confirm target external RTK GNSS receiver models (e.g., Emlid Reach, Trimble, Juniper) before starting `android/` and `ios/` native field apps (`P1–P3`).
