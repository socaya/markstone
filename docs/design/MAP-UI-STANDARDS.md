# Markstone Map UI Standards

## 1. Map-First Workspace Architecture
- In the **Plots & Satellite GIS** workspace, the interactive map occupies the primary centre surface (`min-h-[620px]` / `calc(100vh - 148px)` on desktop).
- Both the **Left Portfolio Explorer** and **Right Parcel Inspector** are collapsible docked panels on desktop (`PanelLeftClose` / `PanelRightClose` toolbar controls) so surveyors can maximize the map across the full width when digitizing, inspecting satellite imagery, or reviewing large estates.
- On mobile and tablet viewports, a compact 3-pane switcher (`Portfolio` | `Map` | `Inspector`) ensures zero hidden or map-only functionality.

## 2. Neutral Map Chrome & Controls
- All map toolbars, basemap selectors (`Satellite`, `Hybrid`, `Terrain`, `Roadmap`), geodesic ruler controls, RTK NMEA controls, setback controls, and fit-to-parcel actions use `#FFFFFF` neutral surfaces with `1px solid #E3E6E9` hairline borders and `#20252B` / `#245747` active icons.
- Never float oversized opaque cards over the centre of the map viewport.
- Bottom coordinate status bar displays live **WGS84 DD**, **UTM Zone/EPSG**, **North indicator**, **CRS reference (`EPSG:4326`)**, and **boundary legend** in crisp tabular monospace.

## 3. Geospatial Feature Styling Rules
| Feature Type | Stroke Colour | Stroke Style / Weight | Fill Opacity |
| --- | --- | --- | --- |
| Selected Land Parcel | `#245747` (vector) / `#22C55E` (satellite contrast) | Solid `2.5px` | `0.14–0.20` (preserves imagery visibility) |
| Non-selected Portfolio Parcel | `#64748B` / `#CBD5E1` | Solid `1.5px` | `0.08` |
| Exclusion Hole Ring | `#B43C3C` | Dashed `2px` | `0.0` (cutout) |
| Buildable Setback Envelope | `#D97706` | Dashed `1.8px` | `0.06` |
| Comparison / Diff Revision | `#426D96` | Dashed `2px` | `0.06` |
| Subdivision Access Roads | `#475569` | Solid `1.5px` | `0.35` |
| Subdivision Buildable Lots | `#245747` | Solid `1.5px` | `0.16` |
| Geodesic Measurement Ruler | `#F59E0B` | Solid `2px` + vertex dots | n/a |

All polygon fills stay low-opacity so roads, fences, trees, and structures remain clearly visible on satellite and hybrid basemaps.
