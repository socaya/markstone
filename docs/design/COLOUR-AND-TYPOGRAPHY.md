# Markstone Colour & Typography Standards

## 1. Colour Distribution (60-30-10 Restraint)
- **60% Neutral Canvas**: `#F8F9FA` page backdrop keeps maps and tables calm and legible.
- **30% Structural Surfaces**: `#FFFFFF` panels, `#F3F4F6` secondary controls/headers, `#E3E6E9` hairline borders, `#20252B` primary text, and `#626B75` secondary metadata.
- **10% Brand & Semantic Accent**: `#245747` brand accent concentrated on primary action buttons, active nav indicators, focus rings, and selected map geometry; semantic colours (`#347A50`, `#9A681C`, `#B43C3C`, `#426D96`) reserved strictly for real operational states.

## 2. Contrast Verification (WCAG 2.2 AA)
- `#20252B` on `#FFFFFF`: **15.1:1** (AAA)
- `#20252B` on `#F8F9FA`: **14.3:1** (AAA)
- `#626B75` on `#FFFFFF`: **5.4:1** (AA)
- `#FFFFFF` on `#245747`: **8.2:1** (AAA)
- `#245747` on `#F0F5F2`: **7.5:1** (AAA)
- `#B43C3C` on `#FFFFFF`: **5.6:1** (AA)
- `#9A681C` on `#FBF6EE`: **4.7:1** (AA)

## 3. Typography System (2+1 Font Rule)
Markstone preserves its established, high-legibility geometric/humanist font stack (loaded via `index.html`):
- **Display & Headings**: `Plus Jakarta Sans` (Weights `500`, `600`, `700`) with `text-wrap: balance` and `-0.015em` tracking.
- **Interface & Body**: `Public Sans` (Weights `400`, `500`, `600`) for clean scannability at `12px–14px`.
- **Coordinates, Bearings, Areas & Code**: `JetBrains Mono` (Weights `400`, `500`, `600`) with `font-variant-numeric: tabular-nums` enforced globally on tables and metric readouts.

| Element | Size | Weight | Font Family |
| --- | ---: | ---: | --- |
| Page Title (`h1`) | `22px–24px` | `600` | Plus Jakarta Sans |
| Section Heading (`h2`) | `16px–18px` | `600` | Plus Jakarta Sans |
| Panel Heading (`h3`) | `14px–15px` | `600` | Plus Jakarta Sans |
| Body & Standard Controls | `13px–14px` | `400–500` | Public Sans |
| Navigation Items | `13px` | `500` | Public Sans |
| Table Cells | `13px` | `400` | Public Sans / JetBrains Mono |
| Form Labels | `12px–13px` | `500` | Public Sans |
| Supporting Metadata | `12px` | `400` | Public Sans |
| Coordinates & Metrics | `12px–13px` | `500` | JetBrains Mono (`tabular-nums`) |
