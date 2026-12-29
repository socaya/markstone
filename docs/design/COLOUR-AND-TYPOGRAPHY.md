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

## 3. Typography System (Self-Hosted 2+1 Font Rule)
Markstone bundles self-hosted WOFF2 fonts directly via `@fontsource` (imported in `src/main.tsx`) so typography renders immediately and reliably both online and completely offline without external CDN failures:
- **Display & Headings**: `Bricolage Grotesque` (Weights `500`, `600`, `700`) — distinctive architectural neo-grotesque with crisp ink-trap proportions, `text-wrap: balance`, and `-0.025em` display tracking.
- **Interface & Body**: `IBM Plex Sans` (Weights `400`, `500`, `600`) — engineered precision UI typeface with clean scannability across tables, forms, and navigation on a native `16px` root `rem` scale.
- **Coordinates, Bearings, Areas & Code**: `IBM Plex Mono` (Weights `400`, `500`, `600`) — matched monospace family with `font-variant-numeric: tabular-nums` enforced globally on tables and metric readouts.

| Element | Size | Weight | Font Family |
| --- | ---: | ---: | --- |
| Page Title (`h1`) | `26px` | `700` | Bricolage Grotesque |
| Section Heading (`h2`) | `16px–18px` | `600` | Bricolage Grotesque |
| Panel Heading (`h3`) | `14px–15px` | `600` | Bricolage Grotesque |
| KPI Numerals | `24px` | `600` | IBM Plex Mono (`tabular-nums`) |
| Body & Standard Controls | `14px` | `400–500` | IBM Plex Sans |
| Navigation Items | `13px` | `500` | IBM Plex Sans |
| Table Cells | `13px–14px` | `400` | IBM Plex Sans / IBM Plex Mono |
| Form Labels | `12px–13px` | `500` | IBM Plex Sans |
| Supporting Metadata | `12px` | `400` | IBM Plex Sans |
| Coordinates & Metrics | `12px–13px` | `500` | IBM Plex Mono (`tabular-nums`) |
