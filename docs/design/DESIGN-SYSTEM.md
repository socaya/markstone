# Markstone Unified Design System

## 1. Design Philosophy
Markstone is engineered as a calm, neutral, map-first and data-first enterprise geospatial platform:
- **Neutral canvas (`#F8F9FA`) and pure white surfaces (`#FFFFFF`)** keep attention on parcel geometry, satellite imagery, coordinates, and tabular survey data.
- **Restrained surveying brand accent (`#245747`)** is reserved strictly for primary actions, active navigation indicators, selected boundaries, and keyboard focus rings.
- **Single-elevation architecture**: Hairline `1px solid #E3E6E9` borders replace drop shadows, gradients, and nested cards.
- **No decorative pills or badges**: Categories, roles, dates, units, and IDs render as plain text; operational states use compact `StatusIndicator` dots (`6px` dot + label).

## 2. Centralized Design Tokens (`src/index.css`)
All components consume Tailwind v4 `@theme` tokens backed by `:root` CSS variables:

| Token CSS Variable | Tailwind Class Prefix | Hex Value | Purpose |
| --- | --- | --- | --- |
| `--ms-brand` | `ms-brand` | `#245747` | Primary buttons, focus rings, active indicators |
| `--ms-brand-hover` | `ms-brand-hover` | `#1C4639` | Primary button hover/active state |
| `--ms-brand-subtle` | `ms-brand-subtle` | `#F0F5F2` | Selected nav row / subtle active surface |
| `--ms-brand-border` | `ms-brand-border` | `#C5D9D0` | Subtle brand selection border |
| `--ms-canvas` | `ms-canvas` | `#F8F9FA` | Main application canvas background |
| `--ms-surface` | `ms-surface` | `#FFFFFF` | Panels, tables, sidebar, top bar, dialogs |
| `--ms-surface-secondary` | `ms-surface-secondary` | `#F3F4F6` | Segmented controls, table headers, secondary controls |
| `--ms-text` | `ms-ink` | `#20252B` | Primary headings, body copy, table primary cells |
| `--ms-text-secondary` | `ms-secondary` | `#626B75` | Supporting descriptions, column labels |
| `--ms-text-muted` | `ms-muted` | `#858D96` | Secondary timestamps, inactive captions |
| `--ms-border` | `ms-border` | `#E3E6E9` | Standard 1px hairline border & table dividers |
| `--ms-border-strong` | `ms-border-strong` | `#CDD3D8` | Hover border on neutral inputs & buttons |
| `--ms-success` | `ms-success` | `#347A50` | Approved, verified, active states |
| `--ms-warning` | `ms-warning` | `#9A681C` | Review pending, accuracy/legal notices |
| `--ms-error` | `ms-error` | `#B43C3C` | Validation errors, revoked, destructive actions |
| `--ms-info` | `ms-info` | `#426D96` | In-progress operations, neutral info banners |

## 3. Spacing, Radii & Shell Geometry (4px Base Grid)
- **Spacing scale**: `4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`, `40px`, `48px`.
- **Corner radii**: `4px` (compact controls/tags), `6px` (standard buttons, inputs, panels), `8px` (modals/dialogs). Never `rounded-2xl` or `rounded-full` on rectangular controls or metadata.
- **Desktop shell**:
  - Expanded sidebar: `240px`
  - Collapsed sidebar: `60px` (icon rail with native tooltips & persistent state)
  - Top bar: `56px`
  - Standard button/input height: `36px` (`h-9`); compact inline controls: `32px` (`h-8`)
  - Table row height: `44px`
