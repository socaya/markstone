# Markstone Accessibility Standards (WCAG 2.2 AA)

## 1. Visual & Colour Accessibility
- **Text Contrast**: All body and label text achieves `≥ 4.5:1` contrast (`#20252B` on `#FFFFFF` = `15.1:1`, `#626B75` on `#FFFFFF` = `5.4:1`, `#FFFFFF` on `#245747` = `8.2:1`).
- **Colour-Independent Status**: Operational states (`StatusIndicator`, QA findings, accuracy gates, road access audits) pair semantic colour with explicit text labels and/or icons — never colour alone.

## 2. Keyboard Navigation & Focus Management
- **Global Focus Ring (`src/index.css`)**: All interactive controls (`a`, `button`, `input`, `select`, `textarea`, `[tabindex]`) display a crisp `2px solid #245747` (`outline-offset: 2px`) `:focus-visible` indicator.
- **Logical Tab Order**: Sidebar → Top Bar → Main Workspace controls follow natural DOM order with `aria-label` attributes on icon-only buttons and landmark regions (`<aside>`, `<header>`, `<nav>`, `<main>`).
- **Non-Map Alternatives (`AGENTS.md` / `WEB-03`)**: Every boundary inspection, vertex edit, measurement, coordinate copy, and export available on the map is also fully operable via keyboard in the Portfolio list, Corner Register table, and Field Capture coordinate forms.

## 3. Forms, Modals & Motion
- **Persistent Labels**: Every form input and select uses an explicit `<label>` or `aria-label` (never placeholder-only labelling).
- **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` disables non-essential animations and transitions globally in `src/index.css`.
- **Live Feedback**: Status and error banners apply `role="status"` and `role="alert"` appropriately.
