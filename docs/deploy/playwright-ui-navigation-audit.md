# Markstone Web — Playwright UI & Navigation Audit Report

- **Audit Date:** 2026-12-31
- **Tooling:** Headless Chromium via `playwright-core` (`scripts/playwright-ui-audit.mjs`)
- **Viewports Tested:**
  - Desktop: `1440 × 900`
  - Tablet: `820 × 1180`
  - Mobile: `390 × 844`
- **Target:** Local running Markstone Web Platform (`http://127.0.0.1:3000`)

---

## 1. Executive Summary

Automated Playwright audits (`Pass 1` and `Pass 2`) were executed across public marketing routes (`/`, `/#/features`, `/#/pricing`, `/#/contact`), the full-bleed **Map Explorer** (`/#/w/ws-meridian/map`), and all seven canonical workspace modules (`Dashboard`, `Projects`, `Land`, `Surveys`, `Reports`, `Tools`, `Settings`).

Every critical layout, map-visibility, Select/Pan interaction, ribbon deduplication, navigation consistency, measurement-unit formatting, and console-error issue was resolved and re-verified with **0 console errors**, **0 page errors**, **0 horizontal overflows**, and **100% pixel-stable map canvas height** across Desktop (`1440×900`), Tablet (`820×1180`), and Mobile (`390×844`).

---

## 2. Issues Found by Playwright & Fixed

| # | Severity | Finding | Fix Applied | Re-Audit Result |
|---|----------|---------|-------------|-----------------|
| 1 | Critical | **Active map tools (`Plot on map`, `Edit boundary`, `GNSS/RTK`, `Ruler`) and notices shrank or obscured the Map Explorer canvas.** | Portaled all active tool controls into the always-mounted Right Details Pane (`#ms-explorer-tool-portal`) and anchored Map Explorer notices at bottom-left without layout shift. | **PASS** — Map canvas height stayed 100% identical (`734px` Desktop, `1014px` Tablet, `678px` Mobile) during Plot and Edit. |
| 2 | Critical | **Select mode remained stuck in Pan mode instead of allowing corner & boundary selection.** | Separated `Select` (default, disables drag-panning, clickable corners and boundary edges with coordinate/length/bearing readout in Details Pane) from explicit `Pan` mode in both Satellite GIS and Offline CAD Vector engines. | **PASS** — `selectActiveByDefault: true`, `panActivated: true`, `selectRestored: true`. |
| 3 | High | **Ribbon contained duplicate commands across tabs and a hardcoded `50×100` plot button.** | Streamlined the 4-tab ribbon (`Home`, `Land & Subdivision`, `Survey & GNSS`, `View & Output`) to 24 unique commands with zero duplicates, removed `50×100` from the ribbon, and replaced it with arbitrary **Custom Size (Feet / Meters)** Width × Depth plotting inside the docked tool pane. | **PASS** — `ribbonHas50x100: false`, `ribbonDupes: []`, `customSizeVerified: true`. |
| 4 | High | **Navigation switched abruptly between topbar (Map Explorer) and left sidebar (other modules).** | Built one unified persistent 56px Charcoal top navigation bar (`WorkspaceTopNav`) shared across Map Explorer, Dashboard, Projects, Land, Surveys, Reports, Tools, and Settings. | **PASS** — `hasUnifiedTopNav: true`, `hasLegacySidebar: false` on every route. |
| 5 | High | **Search field & floating controls overlaid notifications; mobile Map Explorer expanded past `390px`.** | Docked search into Ribbon Row 1 (`ribbon-map-search`), constrained `.ms-explorer` grid to `minmax(0, 1fr)`, and moved Zoom/Locate controls to bottom-right. | **PASS** — `searchOverlapsMap: false`, `overflowX: false` on all 3 viewports. |
| 6 | Medium | **Informal measurement abbreviations (`ac`, `dec`, `ha`, `ft`) across dashboards & inspectors.** | Standardized `formatArea` / `formatLength` and UI labels to full professional names (`acres`, `decimals`, `hectares`, `sq ft`, `meters`, `feet`, `yards`, `miles`). | **PASS** — `hasFullUnits: true`, `hasInformalAc: false`, `hasInformalDec: false`. |
| 7 | Medium | **Dashboard needed stronger executive visual hierarchy and portfolio insights.** | Redesigned Practice and Personal Dashboards with borderless surface elevation, dual-unit KPI cards, interactive Spatial Portfolio Footprint SVG, Land Tenure Distribution bar, Survey Pipeline, and searchable Parcel Register. | **PASS** — `rendered: true`, `hasPortfolioSvg: true`, `overflowX: false`. |
| 8 | Polish | **Verbose ribbon group headers and heavy browser scrollbars.** | Removed group captions (`74px` expanded / `34px` collapsed) and enabled slim `6px` transparent-track scrollbars (`scrollbar-width: thin`). | **PASS** — `ribbonHeight: 74`, `scrollbarWidth: "thin"`. |

---

## 3. Verified Playwright Matrix (Pass 2)

| Audit Check | Desktop (`1440×900`) | Tablet (`820×1180`) | Mobile (`390×844`) |
|---|---|---|---|
| Public pages (`Home`, `Features`, `Pricing`, `Contact`) — Zero X overflow & `<h1>` | PASS | PASS | PASS |
| Typography — Arial (`Arial, "Helvetica Neue", Helvetica, sans-serif`) | PASS | PASS | PASS |
| Slim scrollbars (`scrollbar-width: thin`) | PASS | PASS | PASS |
| Unified Top Navigation (`workspace-top-nav`) across all 8 workspace destinations | PASS (`sidebar: false`) | PASS (`sidebar: false`) | PASS (`sidebar: false`) |
| Map Explorer — Zero X overflow & exact viewport width | PASS (`1440px`) | PASS (`820px`) | PASS (`390px`) |
| Compact Ribbon height (`74px` expanded / `34px` collapsed) | PASS | PASS | PASS |
| Zero duplicate ribbon commands across all 4 tabs (`8 / 5 / 4 / 7`) | PASS (`0 dupes`) | PASS (`0 dupes`) | PASS (`0 dupes`) |
| No hardcoded `50×100` on ribbon; arbitrary Custom Size (`Feet` / `Meters`) in docked pane | PASS | PASS | PASS |
| `Select` active by default & `Select ↔ Pan` toggle | PASS | PASS | PASS |
| `Plot on map` & `Edit boundary` docked in `#ms-explorer-tool-portal` with 100% unchanged map height | PASS (`734px → 734px`) | PASS (`1014px → 1014px`) | PASS (`678px → 678px`) |
| Docked Search inside Ribbon (zero overlap with map) | PASS | PASS | PASS |
| Split-pane drag-to-resize handles (`left` & `right`) | PASS (`1`, `1`) | Hidden (`<1024px`) | Hidden (`<1024px`) |
| Enhanced Dashboard — Spatial Footprint SVG + full units (`acres`, `hectares`, `decimals`) | PASS | PASS | PASS |
| All Workspace Modules (`Projects`, `Land`, `Surveys`, `Reports`, `Tools`, `Settings`) — Zero X overflow | PASS | PASS | PASS |
| Console Errors / Uncaught Page Errors | `0 / 0` | `0 / 0` | `0 / 0` |

---

## 4. Documented Gaps & Prioritized Next Enhancements

The following genuine UI, UX, and navigation enhancements were identified during the Playwright audit and are queued for future iterations:

### Priority 1 — Mobile Remote Plotting & Touch Ergonomics
1. **Compact mobile `Plot from Satellite` bar (`remote-plot-bar` height `208.5px` on `390×844`):**
   - On phone screens, the Satellite remote-plotting bar wraps into multiple stacked rows (~25% of screen height).
   - **Next enhancement:** Collapse secondary controls (`Go`, `Close-Up Zoom`, place search) behind a compact `More` toggle on `< 640px` so the phone remote-plotting bar stays under `72px` while keeping `Trace Plot`, `50×100`, `Mark Road`, `Undo`, `Save`, and `Close` immediately tappable.
2. **Touch scroll affordance for the horizontal ribbon on `< 768px`:**
   - Because slim scrollbars are subtle on touch screens, off-screen ribbon tools (`Ruler`, `Setback`, `RTK`, `Legend`) can be missed by first-time mobile users.
   - **Next enhancement:** Add subtle auto-hiding left/right scroll-chevron buttons or edge fade indicators on `.ms-ribbon-scroll` when `scrollWidth > clientWidth`.

### Priority 2 — Satellite vs. Offline CAD Vector Feature Parity
3. **Uganda `50×100 ft` template stamp & `Mark Road` corridor tool in Offline CAD Vector mode:**
   - Satellite GIS runs the full guided `Trace Plot`, `Uganda 50×100 ft` orientation stamp, and `Mark Road` reserve width tool; offline CAD Vector mode currently launches free-hand polygon trace (`Plot on Map`).
   - **Next enhancement:** Port the `50×100 ft` rectangular template stamp and road-corridor centerline width tool directly into `ParcelVectorCanvas.tsx` for full offline field parity.
4. **Dock remaining Satellite GIS overlays (`Ruler` and `Overlap Notice`) into flex flow:**
   - `ParcelVectorCanvas` now docks its Draw and Ruler bars above the canvas, while `SatelliteGisMap` still renders `ruler-bar` and `overlap-notice` with `absolute top-3 left-3`. They no longer collide with search, but docking them into normal flex flow above `<GoogleMap>` will make both map engines 100% consistent and prevent any overlap with top-left parcel vertices.

### Priority 3 — Keyboard & Navigation Continuity
5. **Global `Escape` handling & keyboard shortcut reference inside Map Explorer:**
   - Pressing `Escape` currently exits Focus Mode; extending `Escape` to close active slide-over overlays (`Offline packs`, `Subdivision`, `Control Register`) and active `Plot from Satellite` / `Ruler` modes (with a confirmation prompt if unsaved vertices exist) will speed up desktop CAD workflows.
6. **URL query persistence for active Explorer tool state:**
   - Deep-linking active ribbon tab (`?tab=plot`), basemap (`?basemap=hybrid`), and open slide-over (`?overlay=subdivide`) into the hash route will preserve exact workspace context across browser reloads and shared team links.
7. **Unified flat borderless polish on secondary workspace modules:**
   - Map Explorer, Ribbon, Properties Drawer, and PageHeader use the calm surface-contrast hierarchy without harsh borders. Secondary hub modules (`ReportsHubWorkspace`, `ProjectsHubWorkspace`, `SettingsHubWorkspace`, `SurveyDashboardWorkspace`) still retain legacy `border border-ms-border` card outlines that should be harmonized to surface-contrast elevation in the next visual pass.
8. **Active tool pill/indicator in the bottom Map Explorer status bar:**
   - Displaying the currently active interaction mode (`Select`, `Edit Boundary`, `Plot 50×100 ft`, `Mark Road`, `Geodesic Ruler`) alongside a 1-click `Reset to Select` action in the bottom status bar will keep spatial context clear even when the ribbon is collapsed.

---

## 5. How to Re-Run This Audit

```bash
node scripts/playwright-ui-audit.mjs
```

The script boots headless Chromium against `http://127.0.0.1:3000` (override with `AUDIT_URL=...`) and emits structured JSON geometry, overlap, overflow, and console-error telemetry across Desktop (`1440×900`), Tablet (`820×1180`), and Mobile (`390×844`).
