# Markstone UI/UX Enhancement Tracker

Tracks every screen, audited issue, applied design system enhancement, and verification result across the redesign.

| Screen / Module | Key Audited Issues | Applied Enhancement | Functional Verification | Status |
| --- | --- | --- | --- | --- |
| Design Tokens (`src/index.css`, `index.html`) | Hardcoded `#00634F`/`#122E26` hexes, tinted canvas, no global focus ring, missing favicon | Centralized `--ms-*` CSS variables + Tailwind `@theme` tokens, neutral `#F8F9FA` canvas, geometric SVG favicon, WCAG AA `:focus-visible` | Visual & `tsc --noEmit` + Vite build | `completed` |
| Shared Primitives (`src/components/ui/DesignSystem.tsx`) | Repeated button/header/status markup, inconsistent radii & pills | Created `MarkstoneLogo`, `Button` (5 variants), `StatusIndicator` (dot + text), `PageHeader`, `NoticeBanner`, `EmptyState` | Imported & verified across shell & workspaces | `completed` |
| Application Shell (`src/App.tsx`) | Saturated dark-green sidebar, non-collapsible rail, uppercase kickers, no top-bar search | Neutral `#FFFFFF` collapsible sidebar (`240px`/`60px` + tooltips + persistence), `MarkstoneLogo`, clean top bar with live quick-jump search, workspace/role switcher, and surface tabs | Sidebar collapse, quick search, role/surface switching verified | `completed` |
| Dashboard (`SurveyDashboardWorkspace.tsx`) | 4 decorative workflow cards competing with operational tables | Compact 4-column structured KPI bar + Recent Measured Parcels & QA status + Active Field Jobs + compact Operations Quick-Launch strip | All table actions, filters & route links working | `completed` |
| Map-First Workspace (`Plots`, `SatelliteGisMap.tsx`, `ParcelVectorCanvas.tsx`) | Permanently open side panels reduced map area; legacy hex styling | Added desktop collapsible Left Portfolio & Right Inspector toggles, maximized map viewport height, neutral `#FFFFFF` map toolbar, CRS/North/Legend readouts | Google Satellite/Hybrid, offline CAD, RTK NMEA, ruler & setbacks preserved | `completed` |
| Properties & Tenure (`PropertiesWorkspace.tsx`) | Hardcoded hexes; no search/filter on property register | Unified tokens, live search & tenure filter, `PageHeader`, `NoticeBanner` legal disclaimer, clean administrative grid & multi-parcel linker | Create/link/unlink/delete property & area rollup verified | `completed` |
| Projects, Clients & Sharing (`ProjectsClientsWorkspace.tsx`) | Hardcoded hexes; plain status labels | Unified tokens, `StatusIndicator` dots, structured tables, standardized `h-9` forms, immediate share revocation | Project tasks, client creation & Client Portal revocation verified | `completed` |
| Quality, Sync & Audit (`QualitySyncWorkspace.tsx`) | Hardcoded hexes; inconsistent QA state text | Unified tokens, `StatusIndicator` dots, RBAC-gated approval/override actions, merged local + server audit table | Automated WGS84 QA checks & RBAC gate verified | `completed` |
| Practice Operations (`SaasOperationsWorkspace.tsx`) | Hardcoded hexes; mixed pills & button sizes | Migrated to `ms-*` tokens, `StatusIndicator` dots, tabular figures, standardized action hierarchy | Job cards, survey pricing/invoicing & billing preserved | `completed` |
| Markstone API & Shapefiles (`ApiGisHubWorkspace.tsx`) | Hardcoded hexes; uneven control heights | Migrated to `ms-*` tokens, `StatusIndicator`, standardized `h-9` buttons & clean live REST explorer | `MARKSTONE_API_KEY`, tokens, webhooks & `.shp.zip` round-trip verified | `completed` |
| Client Portal & Operator Console (`SurfacesWorkspace.tsx`) | Dark-green banner header; uppercase kickers | Neutral flat headers, `MarkstoneLogo`, `StatusIndicator`, structured tenant & module registry tables | Strict operator role gate & active-share filtering verified | `completed` |
| Field Capture, Subdivision, Inspector & Review | Hardcoded `#00634F`/`#122E26`/`#E6F4EE` tokens | Systematic token migration across all 5 components preserving 100% of geodesic, GNSS, road-access, print & backup workflows | 31/31 Vitest tests, `tsc --noEmit`, Vite build & live API verified | `completed` |
| Native Android / iOS, Auth & Public Website | Not present in this web repository | Documented honestly in `UI-UX-AUDIT.md` & `MOBILE-UI-STANDARDS.md`; zero deceptive placeholders added | n/a (tracked for future milestones) | `not applicable (deferred)` |

## Verification Log

- **Legacy Hex & Branding Sweep (`grep` on `src/`)**: `0` occurrences of legacy `#00634F`, `#004D3D`, `#122E26`, `#E6F4EE`, `#D4F4E4`, `#F1F5F0` remain; `0` occurrences of `VitalArchitect` across `src/`, `server.ts`, and `docs/design/`.
- **TypeScript Type-Check (`npm run lint` / `tsc --noEmit`)**: Passed (`0` errors).
- **Production Bundle (`npm run build`)**: Passed (Vite production build succeeded).
- **Automated Test Suite (`npm test` / Vitest)**: `31 / 31` tests passed (`src/engine/__tests__/surveyEngine.test.ts`).
- **Live Server Check (`http://localhost:3000`)**: `/` returned `HTTP 200`, `/api/v1/health` returned `HTTP 200` (`markstone-api` v1.3.0, `wgs84-geodesic-v1`).

