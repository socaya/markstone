# Markstone UI/UX Audit

Audit Date: 2026-12-29  
Scope: Complete screen-by-screen, component-by-component inspection of `src/` (`App.tsx`, `index.css`, and all 15 components under `src/components/`).

## 1. Executive Summary of Findings

The functional surveying, geodesic, subdivision, Shapefile, and REST API engines in Markstone are solid and verified by automated tests. However, the visual presentation exhibited several high-friction enterprise UI gaps:

1. **Hardcoded Brand Hex Literals Across Components**: Over 180 occurrences of hardcoded `#00634F`, `#004D3D`, `#122E26`, `#E6F4EE`, `#D4F4E4`, and `#F1F5F0` appeared inline inside component class strings rather than centralized design tokens.
2. **Heavy Saturated Dark-Green Sidebar**: `App.tsx` rendered a full-height `#122E26` dark-green navigation rail with embedded amber operator buttons (`bg-amber-500`), reducing neutral calm and creating unnecessary visual weight next to map and table workspaces. The sidebar also lacked desktop collapse/expand (`240px` ↔ `60px` with tooltips).
3. **Missing Geometric Brand Emblem**: Brand header rendered plain text (`Markstone`) with no unified geometric surveying monument mark or matching favicon.
4. **Card-Heavy Dashboard & Decorative Workflow Grid**: `SurveyDashboardWorkspace.tsx` displayed 4 separate clickable feature cards above two tables, competing with real operational data instead of prioritizing recent surveys, measured parcels, active jobs, pending QA reviews, and quick map launch.
5. **Inconsistent Surface & Status Patterns**:
   - `SurfacesWorkspace.tsx` used a full dark-green header banner (`bg-[#122E26] text-white`) in the Platform Operator Console and uppercase monospace kickers (`uppercase tracking-wider`) across Portal/Operator surfaces.
   - `SaasOperationsWorkspace.tsx`, `ParcelInspector.tsx`, and `ReviewWorkspace.tsx` mixed `rounded-full` status pills, nested bordered boxes inside cards, and inconsistent button heights (`py-1.5` vs `py-2`).
6. **Map Viewport Constriction**: In `App.tsx` Plots view, the left portfolio list (`290px`) and right inspector (`370px`) were permanently expanded on desktop with no toggle to collapse side panels for maximum map working area.
7. **Top Bar Utility Gap**: Top navigation bar had no working contextual search/jump bar or explicit offline/sync state indicator.
8. **Missing Focus-Visible Standard**: Global `src/index.css` lacked a unified WCAG 2.2 AA `:focus-visible` outline rule across inputs, selects, buttons, and links.

## 2. Screen-by-Screen Issue Inventory

| Screen / Component | Identified UI/UX Issues | Target Enhancement |
| --- | --- | --- |
| `src/index.css` & `index.html` | Hardcoded evergreen hexes; tinted `#F1F5F0` canvas; missing favicon; no global `focus-visible` standard | Centralized `--ms-*` tokens (`#245747` brand, `#F8F9FA` canvas, `#FFFFFF` surface, `#20252B` text, `#E3E6E9` borders); geometric SVG favicon; WCAG AA focus ring |
| `App.tsx` (Shell) | Saturated `#122E26` sidebar; non-collapsible rail; uppercase section kickers; no contextual search | Neutral `#FFFFFF` collapsible sidebar (`240px`/`60px`) with `MarkstoneLogo`, subtle `#F0F5F2` active state, persistent collapse preference, and wired top-bar quick jump search |
| `SurveyDashboardWorkspace.tsx` | 4 decorative workflow cards competing with operational data; hardcoded hexes | Compact 4-column metric bar + Recent Parcels & Surveys table + Active Job Queue + Pending QA Reviews panel + quick geographic map launch |
| `Plots` + `SatelliteGisMap.tsx` + `ParcelVectorCanvas.tsx` | Fixed side columns reduce map canvas; dark control accents | Collapsible Left Portfolio & Right Inspector toggles + maximized map height + neutral white toolbar controls + CRS/scale/north indicators |
| `PropertiesWorkspace.tsx` | Hardcoded hexes; no search/filter on properties list; amber banner saturation | Neutral tokens, property search & tenure filter, restrained warning banner, clean detail layout |
| `ProjectsClientsWorkspace.tsx` | Hardcoded hexes; plain text status without consistent `StatusIndicator` | Unified tokens, `StatusIndicator` operational dots, structured tables & form heights |
| `QualitySyncWorkspace.tsx` | Hardcoded hexes; plain text QA states | Unified tokens, `StatusIndicator` dots (`approved`/`review`/`rejected`), clean audit table |
| `SaasOperationsWorkspace.tsx` | Hardcoded hexes; card-heavy job & invoice views; mixed pill badges | Unified tokens, clean `StatusIndicator` dots, tabular figures, standardized buttons |
| `ApiGisHubWorkspace.tsx` | Hardcoded hexes; dark terminal preview contrast check | Unified tokens, crisp API key & webhook management layout, standardized tabs & buttons |
| `SurfacesWorkspace.tsx` | Dark-green banner in Operator Console; uppercase kickers | Neutral flat headers, structured tenant/module tables, clean Client Portal delivery cards |
| `FieldCaptureWorkspace.tsx`, `SubdivisionWorkspace.tsx`, `ParcelInspector.tsx`, `ReviewWorkspace.tsx`, `ImportPreviewModal.tsx` | Hardcoded `#00634F`/`#122E26`/`#E6F4EE` tokens throughout | Migrated to centralized `ms-*` design tokens and consistent hairline borders/radii |

## 3. Unimplemented Modules (Honest Record)
Per Section 26 Phase 4, the following planned modules do not yet have standalone implementations in this web repository and are **not** fabricated with empty placeholders:
- **Native Android & iOS Mobile Apps** (`android/`, `ios/`): Planned milestones `P1–P3`; mobile web responsive layout is implemented in this web app.
- **External OIDC / Multi-User Auth Screens & Public Marketing Website**: Local-first offline access without mandatory login is preserved per `AGENTS.md`; authenticated multi-tenant role simulation is provided via the workspace/role switcher.
