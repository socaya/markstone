# Markstone Component Standards

Shared primitives live in `src/components/ui/DesignSystem.tsx` and govern all authenticated workspaces.

## 1. Brand Identity (`MarkstoneLogo`)
- Geometric hexagonal survey monument icon (`24×24px`, `#245747` fill with crisp white boundary hexagon and centre station dot) paired with the `Markstone` wordmark in `Plus Jakarta Sans` Semibold (`15px`).
- Supports `collapsed` mode for the `60px` desktop sidebar rail.
- Used consistently in the application sidebar, Client Portal, print plans, and SVG favicon.

## 2. Buttons (`Button`)
Standardized to 5 variants (`h-9` standard / `h-8` compact, `rounded-[6px]`, `whitespace-nowrap shrink-0`, `150ms` transitions):
- **`primary`**: `#245747` fill, white text, `#1C4639` hover. Strictly one dominant primary CTA per header or action group.
- **`secondary`**: `#F3F4F6` neutral fill, `#20252B` text, `1px solid #E3E6E9`.
- **`outline`**: `#FFFFFF` fill, `#20252B` text, `1px solid #E3E6E9`, `#F5F6F8` hover.
- **`ghost`**: Transparent background for subtle toolbar/icon controls.
- **`destructive`**: `#FFFFFF` fill, `#B43C3C` text & border, `#FDF2F2` hover — used only for delete/revoke confirmations.

## 3. Operational Status Indicators (`StatusIndicator`)
- Replaces coloured capsule chips and pill badges across tables and record headers.
- Renders a `6px` semantic dot + plain medium-weight text (`draft`, `planned`, `in_progress`, `review`, `approved`, `active`, `rejected`, `revoked`, `overdue`, `archived`).
- Ordinary metadata (survey types, tenure categories, units, roles, dates, IDs) must remain plain unboxed text.

## 4. Tables
- Flat `#FFFFFF` surface with `1px solid #E3E6E9` container border.
- Subtle `#F3F4F6` header row (`12px` medium `#626B75`, no all-caps shouting).
- `44px` minimum row height, `1px solid #E3E6E9` light row separators, `#F5F6F8` row hover.
- Left-aligned text columns, right-aligned numeric/currency/area columns with `font-mono tabular-nums`.

## 5. Forms, Headers, Notices & Empty States
- **`PageHeader`**: `22px` semibold title, optional concise 1-line description, right-aligned primary + secondary actions, `1px solid #E3E6E9` bottom divider. No hero banners or promotional copy.
- **Forms**: Persistent visible `<label>` above every control, `h-9` input height, `#FFFFFF` background, `1px solid #E3E6E9` border, explicit validation and save/cancel controls.
- **`NoticeBanner`**: Subtle semantic surface (`info`, `warning`, `error`, `success`) with thin full-perimeter border (zero thick left accent stripes).
- **`EmptyState`**: Explains what is missing, why, and the next concrete action — zero decorative illustrations.
