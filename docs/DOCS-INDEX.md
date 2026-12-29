# Markstone Documentation Index

Single navigable index linking the original Markstone repository specifications with the SaaS Master Implementation Plan tracking artifacts. Original specification documents are preserved unmodified as the baseline reference.

## 1. Repository Baseline & Specifications

| Document | Scope |
| --- | --- |
| [`README.md`](../README.md) | Public repository overview, core principles, and contract fixtures |
| [`plan.md`](../plan.md) | Cross-platform delivery sequence (Android/iOS field first, web viewer & sync) |
| [`AGENTS.md`](../AGENTS.md) | Engineering, privacy, offline capture, and verification rules |
| [`docs/STATUS.md`](./STATUS.md) | Original repository status snapshot |
| [`docs/architecture.md`](./architecture.md) | Local-first data model, immutable observation vs edited boundary separation |
| [`docs/survey-engine.md`](./survey-engine.md) | WGS84 ellipsoidal geodesic area, perimeter, edge bearing, winding, and validation rules |
| [`docs/field-requirements.md`](./field-requirements.md) | Offline field capture, GNSS accuracy gates, holes, multi-part parcels, photos |
| [`docs/mobile-design.md`](./mobile-design.md) | Mobile field UX, accessibility, and non-map fallback requirements |
| [`docs/android.md`](./android.md) | Android native field client target specification |
| [`docs/ios.md`](./ios.md) | iOS native field client target specification |
| [`docs/web-viewer.md`](./web-viewer.md) | Web client inspection, print plans, and verification scope |
| [`docs/sync-api.md`](./sync-api.md) | Parcel revision schema, publish/withdraw sync contract, and token boundary |
| [`docs/privacy-release.md`](./privacy-release.md) | Privacy boundaries, synthetic fixture discipline, and release controls |
| [`docs/verification.md`](./verification.md) | Geometry fixtures, tolerance checks, and verification criteria |
| [`contracts/README.md`](../contracts/README.md) | Contract schema, OpenAPI spec, and shared synthetic fixtures (`east-garden.json`, `two-fields.json`) |

## 2. SaaS Master Implementation Tracking (`docs/implementation/`)

| Document | Purpose |
| --- | --- |
| [`docs/implementation/BASELINE-AUDIT.md`](./implementation/BASELINE-AUDIT.md) | File-by-file inventory of what exists in the repository vs what is absent (including native Android/iOS gap) |
| [`docs/implementation/GAP-REGISTER.md`](./implementation/GAP-REGISTER.md) | Requirement-by-requirement register (`implemented`, `partial`, `missing`, `blocked`, `not applicable`) mapped to milestones `P0–P4`, `S1`, `W1`, `W2`, `R1` |
| [`docs/implementation/DECISION-LOG.md`](./implementation/DECISION-LOG.md) | Architecture Decision Records (ADRs) and open commercial/legal decisions requiring owner input |
| [`docs/implementation/IMPLEMENTATION-STATUS.md`](./implementation/IMPLEMENTATION-STATUS.md) | Live increment ledger with exact verification commands, test results, remaining gaps, and next executable slice |

## 3. UI/UX & Design System Standards (`docs/design/`)

| Document | Purpose |
| --- | --- |
| [`docs/design/UI-UX-AUDIT.md`](./design/UI-UX-AUDIT.md) | Codebase-grounded screen-by-screen UI/UX audit and enhancement targets |
| [`docs/design/DESIGN-SYSTEM.md`](./design/DESIGN-SYSTEM.md) | Centralized CSS tokens, spacing grid, radii, and shell geometry |
| [`docs/design/COMPONENT-STANDARDS.md`](./design/COMPONENT-STANDARDS.md) | Shared `DesignSystem.tsx` primitives (Logo, Buttons, StatusIndicator, Tables, Forms) |
| [`docs/design/COLOUR-AND-TYPOGRAPHY.md`](./design/COLOUR-AND-TYPOGRAPHY.md) | 60-30-10 palette, WCAG AA contrast ratios, and Plus Jakarta Sans / Public Sans / JetBrains Mono scale |
| [`docs/design/MAP-UI-STANDARDS.md`](./design/MAP-UI-STANDARDS.md) | Map-first workspace layout, collapsible drawers, and geospatial stroke/fill rules |
| [`docs/design/MOBILE-UI-STANDARDS.md`](./design/MOBILE-UI-STANDARDS.md) | Responsive web layout standards and planned native Android/iOS mobile conventions |
| [`docs/design/ACCESSIBILITY-STANDARDS.md`](./design/ACCESSIBILITY-STANDARDS.md) | WCAG 2.2 AA contrast, focus rings, keyboard workflows, and reduced-motion rules |
| [`docs/design/UI-ENHANCEMENT-TRACKER.md`](./design/UI-ENHANCEMENT-TRACKER.md) | Module-by-module redesign audit, applied changes, and verification tracker |

