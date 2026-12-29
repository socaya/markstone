# Markstone Colour & Typography Standards

## 1. Colour Distribution (Concrete & Engineering Palette)
Built like real-world civil engineering and GIS workstations (Trimble Business Center, AutoCAD Civil 3D, Esri ArcGIS Pro), Markstone uses pure neutral concrete grays, deep architectural charcoal, and authoritative engineering cobalt blue—completely avoiding trendy AI sage/mint washes or decorative gold accents:
- **Navigation Rail (Deep Architectural Charcoal)**: `#111827` rail backdrop, `#1F2937` controls, `#2D3748` hairline dividers, `#F3F4F6` primary labels, `#9CA3AF` muted labels, and solid `#1D4ED8` Engineering Cobalt active states with crisp white icons.
- **Concrete Canvas & Drafting Surfaces**: `#E5E7EB` architectural concrete page backdrop, `#F8FAFC` crisp top bar, `#FFFFFF` elevated data cards and forms, `#F1F5F9` cool concrete table headers, `#CBD5E1` structural borders, `#0F172A` primary ink, and `#475569` secondary text.
- **Primary Brand & Semantic Signal Colours**: `#1D4ED8` Engineering Cobalt (`#1E40AF` hover) concentrated strictly on primary actions, active navigation, focus rings, and GIS boundary vectors. Industrial semantic colours (`#15803D` Verified, `#B45309` Caution/Review, `#B91C1C` Error/Overdue, `#1D4ED8` Active) are reserved exclusively for operational status.

## 2. Contrast Verification (WCAG 2.2 AA)
- `#0F172A` on `#FFFFFF`: **17.9:1** (AAA)
- `#0F172A` on `#E5E7EB`: **14.3:1** (AAA)
- `#475569` on `#FFFFFF`: **7.6:1** (AAA)
- `#F3F4F6` on `#111827`: **16.1:1** (AAA)
- `#FFFFFF` on `#1D4ED8`: **6.7:1** (AA+)
- `#1D4ED8` on `#EFF6FF`: **6.2:1** (AA+)
- `#B91C1C` on `#FFFFFF`: **6.5:1** (AA+)
- `#B45309` on `#FFFBEB`: **4.8:1** (AA)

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
