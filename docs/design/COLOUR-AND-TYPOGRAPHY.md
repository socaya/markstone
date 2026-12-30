# Markstone Colour, Geometry & Typography Standards

## 1. Calm, Soft, Borderless Concrete Palette (`0px` Radius)
Markstone adopts a calm, soft, architectural surface system engineered for long surveying sessions without visual clutter:
- **Zero Border Radius (`0px`)**: Every plane, button, input, select, tab, modal, badge, and logo mark uses crisp `0px` corners globally.
- **Borderless Tonal Elevation**: Instead of harsh wireframe box borders, visual structure is defined through soft tonal separation across cool neutral mist and concrete planes:
  - **Page Canvas**: `#EAEEF2` calm architectural mist
  - **Top Bar**: `#F4F6F9` soft drafting header (`44px` height, ambient `1px` shadow)
  - **Primary Planes & Cards**: `#FFFFFF` crisp paper plane
  - **Recessed Controls, Inputs & Table Headers**: `#F2F5F8` (`#E7ECF2` hover, soft inset `#2451A6` focus)
  - **Navigation Rail (Calm Matte Slate)**: `#181F2A` (`214px` expanded / `50px` collapsed), `#222B3A` tonal controls, `#2A3547` hover, `#E5EAF1` labels, `#8F9CAE` secondary labels, and `#2451A6` Calm Architectural Cobalt active state.
- **Primary Accent & Semantic Colours**: `#2451A6` Architectural Cobalt (`#1C428A` hover, `#EBF1FA` subtle interactive tint) paired with calm semantic signals (`#16794B` Verified, `#A85509` Caution, `#B82828` Error).

## 2. Interactive & Compact Density Principles
- **High-Density Chrome**: `214px` / `50px` rail, `44px` top bar, `10px–12px` viewport gutters, `28px–32px` compact controls, and dense `py-1.5 px-3.5` data tables maximize spatial viewport area.
- **Tactile Micro-Feedback**: All interactive planes, KPI tiles, table rows, buttons, and inputs respond smoothly in `140ms cubic-bezier(0.16, 1, 0.3, 1)` with subtle tonal hover lifts and `scale(0.985)` press response.

## 3. Contrast Verification (WCAG 2.2 AA)
- `#141C27` on `#FFFFFF`: **16.9:1** (AAA)
- `#141C27` on `#EAEEF2`: **14.5:1** (AAA)
- `#4A5668` on `#FFFFFF`: **7.4:1** (AAA)
- `#E5EAF1` on `#181F2A`: **13.8:1** (AAA)
- `#FFFFFF` on `#2451A6`: **7.9:1** (AAA)
- `#2451A6` on `#EBF1FA`: **6.8:1** (AA+)

## 4. Compact Typography System (Self-Hosted 2+1 Font Rule)
Self-hosted WOFF2 fonts via `@fontsource` (imported in `src/main.tsx`) guarantee reliable offline and online rendering:
- **Display & Headings**: `Bricolage Grotesque` (Weights `500`, `600`, `700`) with `-0.025em` display tracking.
- **Interface & Body**: `IBM Plex Sans` (Weights `400`, `500`, `600`) at a compact `13px` (`0.8125rem`) body baseline.
- **Coordinates, Bearings, Areas & Code**: `IBM Plex Mono` (Weights `400`, `500`, `600`) with `tabular-nums`.

| Element | Size | Weight | Font Family |
| --- | ---: | ---: | --- |
| Page Title (`h1`) | `19px` | `700` | Bricolage Grotesque |
| Section Heading (`h2`) | `14.5px–16.5px` | `600` | Bricolage Grotesque |
| Panel Heading (`h3`) | `13px` | `600` | Bricolage Grotesque |
| KPI Numerals | `20px` | `600` | IBM Plex Mono (`tabular-nums`) |
| Body & Standard Controls | `12.5px–13px` | `400–500` | IBM Plex Sans |
| Navigation Items | `12.5px` | `400–500` | IBM Plex Sans |
| Table Cells | `12px–12.5px` | `400` | IBM Plex Sans / IBM Plex Mono |
| Supporting Metadata | `11px–11.5px` | `400` | IBM Plex Sans |
