# Markstone Mobile UI Standards

## 1. Current Scope vs Native Mobile Milestones (Honest Status)
- **Web Responsive Layout (Implemented)**: This web application adapts across large desktop (`1440px+`), laptop (`1024px–1439px`), tablet (`768px–1023px`), and mobile (`360px–767px`) viewports.
- **Native Android & iOS Clients (Planned Milestones `P1–P3`)**: No `android/` (Kotlin/Compose) or `ios/` (Swift/SwiftUI) source code exists in this repository yet. The standards below govern both the current mobile web interface and the future native clients.

## 2. Mobile Web Adaptation Rules (Implemented)
- **Collapsible Navigation Drawer**: On viewports `<1024px`, the sidebar collapses into an accessible off-canvas drawer triggered from the `56px` top bar (`Menu` button) with backdrop dismissal.
- **Map & Field Accessibility**: Plots view provides a clean 3-tab switcher (`Portfolio`, `Satellite GIS / Vector`, `Inspector`) so mobile users never lose access to parcel metadata, coordinates, or exports.
- **Touch Targets & Sunlight Readability**: High-contrast `#20252B` text on `#FFFFFF` / `#F8F9FA` surfaces, `≥40px` touch controls on primary mobile capture buttons, and horizontal scroll wrappers on wide data tables (`overflow-x-auto`) to prevent page-level overflow.

## 3. Target Native Mobile Architecture (`P1–P3` Specification)
When native Android and iOS builds are initiated:
- **Bottom Navigation Bar (5 Tabs)**: `Home` | `Map` | `Survey` | `Lands` | `More`.
- **One-Handed Field Capture**: Large bottom-anchored `Capture Point` / `Pause Walk` controls, compact bottom sheets for GNSS accuracy (`HDOP`, fix type, satellite count, receiver connection), persistent offline sync status indicator, and safe-area inset compliance.
- **Accuracy Honesty**: Phone GPS never claims centimetre RTK precision; external Bluetooth GNSS fix status is explicitly labelled.
