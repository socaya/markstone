# MARKSTONE — SaaS Master Implementation Plan

**Product:** Markstone | Land Surveying & Geospatial Platform  
**Repository:** https://github.com/socaya/markstone  
**Execution environment:** Google AI Studio / Gemini  
**Version:** 1.0 | 29 December 2026  
**Status:** Proposed implementation specification; validate against repository before coding.

## 1. Product vision

Survey. Map. Manage. Markstone shall provide an offline-first field surveying experience on Android and iOS, a professional browser-based geospatial workspace, private land portfolios, survey collaboration, quality review and configurable SaaS administration. It shall serve individual landowners, professional surveyors, surveying firms, estates, infrastructure teams and organisations. Consumer mapping must be clearly distinguished from legally recognised cadastral surveying. A map, title upload or internal approval is not proof of ownership or statutory approval.

### Non-negotiable principles

- Preserve existing native applications, contracts, stored data and offline functionality. Do not replace them with a browser wrapper.
- Treat original observations, derived coordinates, survey jobs, parcel geometry, property portfolios and published revisions as separate concepts.
- Support offline capture without a subscription check or network dependency during an authorised field session; define secure offline entitlement expiry and recovery.
- Never claim centimetre accuracy from a phone alone. Display measured/estimated uncertainty, method, receiver, correction status and quality limitations.
- Private by default; explicit owner-controlled sharing, revocation, audit and tenant isolation.
- Every enabled menu must lead to a functional page with authorised actions, validation, loading, empty, error and offline states. Unimplemented modules must be disabled or clearly labelled preview.
- Do not introduce fake integrations, fabricated coordinates, demo records in production, or simulated success messages.

## 2. Instructions for Google AI Studio / Gemini

Use this document as the master specification. Google AI Studio may generate or edit a web application in its build environment, but repository access, native SDKs, shell execution, deployment and credentials depend on the environment actually available. Do not claim access or execution that has not occurred. If repository import is available, import the existing repository; otherwise request a source snapshot or produce reviewable patches for the developer to apply locally. Never initialise a replacement repository over existing work.

First inspect README.md, AGENTS.md, CONTRIBUTING.md, plan.md, docs/, contracts/, android/ and ios/. Read current git status and branch if available. Inventory actual features, routes, models, migrations, dependencies, tests and outstanding defects. Record evidence by file path. The previously reviewed repository root had no web directory; verify whether this remains true. Existing plan milestones P0–P4, S1, W1, W2 and R1 remain authoritative dependencies until reconciled explicitly.

Create `docs/implementation/BASELINE-AUDIT.md`, `GAP-REGISTER.md`, `DECISION-LOG.md` and `IMPLEMENTATION-STATUS.md`. Classify each requirement as implemented, partial, missing, blocked or not applicable, with evidence, dependency, acceptance test and target milestone. Do not mark a requirement complete merely because a component or endpoint exists.

Work in small vertical slices. If Git is available, use a feature branch such as `feature/saas-foundation`, preserve uncommitted changes, commit coherent tested changes, and never force-push or deploy production without explicit authorisation. Where tools are unavailable, output file-level patches and exact commands for local verification. Use synthetic test data only. Keep secrets in server-side environment configuration, never in client bundles or prompts. Do not automatically enable paid APIs or provision billable resources.

## 3. Product surfaces and navigation

| Surface | Route / target | Purpose |
|---|---|---|
| Public website | `/` | Marketing, pricing, onboarding, support |
| Authentication | `/auth/*` | Sign in, registration, verification, recovery, MFA |
| Subscriber workspace | `/workspace/*` | Surveying and land management |
| Client portal | `/portal/*` | Explicitly shared records and requests |
| SaaS operator | `/platform/*` | Tenant, module, subscription and operational administration |
| Android | Existing native app | Offline field capture and review |
| iOS | Existing native app | Offline field capture and review |

Workspace context must be selected explicitly and validated server-side. Deep links preserve workspace context without granting access. Sidebar groups: Overview; Surveying; Land & Maps; Operations; Administration. Search, breadcrumbs, recent items, notifications, workspace switcher and profile are persistent utilities. On mobile web use a collapsible drawer; native apps use Home, Map, Survey, Lands, More. Do not expose operator navigation to subscribers.

## 4. Complete workspace module catalogue

All paths below are relative to `/workspace`. Each collection supports appropriate search, filters, sort, pagination, saved views, export and bulk actions, with destructive actions confirmed and audited. Detail pages support contextual actions and record-level permissions. Bulk operations must report partial failures.

| Module / stable ID | Route | Submenus and capabilities |
|---|---|---|
| Dashboard / dashboard | `/dashboard` | Overview, survey and land statistics, tasks, approvals, field activity, notifications, recent projects, sync health |
| Map Explorer / maps | `/maps` | Interactive map, my lands, survey maps, parcel maps, project maps, satellite, terrain, historical imagery where licensed, 3D where supported, saved maps, shared maps, bookmarks |
| Surveys / surveys | `/surveys` | All, new, drafts, active, submitted, under review, approved, completed, archived, templates, revision history |
| Land Parcels / parcels | `/parcels` | All, add, my parcels, mapped, unmapped, boundaries, subdivisions, consolidations, adjacent parcels, overlaps, disputes, history, archive |
| Properties / properties | `/properties` | All, add, my properties, portfolios, residential, commercial, agricultural, industrial, estates, ownership claims, titles, tenure, land use, valuation, history |
| Projects / projects | `/projects` | All, new, active, completed, calendar, tasks, assignments, deliverables, budgets, templates, archive |
| Survey Points / points | `/points` | Boundary points, control points, benchmarks, beacons, traverse points, waypoints, raw observations, collections, import, export, history |
| Map Layers / layers | `/layers` | Vector, raster, basemaps, cadastral, administrative, satellite, DEM, contours, infrastructure, land use, WMS/WMTS/WFS, styles, offline packs, access |
| Survey Tools / tools | `/tools` | Area, perimeter, distance, bearing, CRS conversion, units, traverse, closure, Bowditch/transit adjustment, intersection, resection, offsets, COGO, split, merge, geometry editor, overlap, buffer, elevation, contours, cut/fill, stakeout, validation |
| Field Operations / field-operations | `/field-operations` | Assignments, teams, schedule, sessions, checklists, field notes, evidence, equipment, GNSS, RTK/NTRIP, calibration, offline status, reports |
| Clients / clients | `/clients` | Individuals, companies, landowners, developers, stakeholders, requests, projects, documents, portal access, communications |
| Documents / documents | `/documents` | Titles, plans, cadastral documents, deeds, agreements, field books, photos, videos, templates, versions, shared, archive |
| Reports / reports | `/reports` | Survey, parcel, property, coordinates, boundaries, traverse, accuracy, subdivision, topographic, project, field, custom, report designer, print, exports |
| Quality / quality | `/quality` | Review queue, accuracy, coordinates, geometry, closure, duplicates, overlaps, checklists, approvals, rejections, compliance, audit, credentials |
| Business / business | `/business` | Services, quotes, estimates, contracts, invoices, payments, expenses, timesheets, revenue, statements |
| Team / team | `/team` | Members, invitations, teams, departments, roles, permissions, assignments, project access, activity, access reviews |
| Integrations / integrations | `/integrations` | Catalogue, connected services, maps, GNSS, RTK, QGIS, ArcGIS, AutoCAD, storage, registry, payments, API keys, webhooks, logs |
| Sync / sync | `/sync` | Devices, uploads, downloads, failures, conflicts, offline packs, history, backup and recovery |
| Settings / settings | `/settings` | General, organisation, branding, survey defaults, CRS, units, thresholds, numbering, custom fields, reference data, notifications, security, retention, subscription, billing, usage |

### 4.1 Survey detail

`/surveys/:id` tabs: Overview, Map, Observations, Coordinates, Boundary Points, Traverse, Measurements, Elevation, Accuracy, Notes, Evidence, Documents, Team, Review, Revisions, Reports. Actions: create, assign, start/resume, capture/import, edit draft, calculate, validate, submit, request changes, approve internally, publish selected revision, export, duplicate, archive. Approved or published revisions are immutable; corrections create a new revision. Require reason and audit for overrides.

Survey types: land boundary, area measurement, cadastral, topographic, subdivision, consolidation, beacon recovery, control, traverse, engineering, construction setting-out, route/corridor, agriculture, asset, as-built, reconnaissance and custom. Each template declares required observations, calculation methods, quality checks, deliverables and permitted roles. Advanced types remain disabled until validated.

### 4.2 Parcel and property details

Parcel tabs: Overview, Map, Boundary, Measurements, Survey History, Adjacency, Overlaps, Ownership Claims, Documents, Evidence, Revisions, Activity. Actions: create from approved survey revision, import, link property, compare boundaries, propose split/merge, flag dispute, export, archive. Preserve parent/child lineage; never silently replace an approved boundary.

Property tabs: Overview, Parcels, Map, Parties, Tenure, Titles, Land Use, Valuation, Documents, History, Sharing. One property may contain multiple parcels; a parcel may have time-bound relationships and competing claims. Uganda reference fields: district, county, subcounty, parish, village, block, plot, tenure and registry reference, configurable by jurisdiction. Do not assume uploaded title documents are authenticated.

### 4.3 Other module actions and acceptance

| Module | Essential actions | Acceptance condition |
|---|---|---|
| Maps | Pan, zoom, locate, select, measure, layer toggle, save view, share | Selected features match authorised data; attribution visible |
| Projects | Create, assign, schedule, link surveys, track milestones, close | Progress derives from real tasks and deliverables |
| Points | Capture/import, inspect provenance, classify, export | Raw observations remain immutable; derived points link inputs |
| Layers | Import, style, reorder, inspect, cache, publish | CRS and licence recorded; invalid files rejected |
| Tools | Enter inputs, preview calculation, compare, save result | Reproducible output with algorithm, units and inputs |
| Field operations | Assign session, checklist, equipment, evidence, close | Offline work survives restart; location sharing opt-in |
| Clients | Create, link project, invite, revoke, communicate | Portal cannot see unshared records |
| Documents | Upload, preview, version, download, share, archive | Malware checks, file limits, access and version history |
| Reports | Select revision, configure layout, generate, export | Report identifies revision, CRS, method and limitations |
| Quality | Validate, review, reject, approve, override with reason | Failed mandatory checks block approval unless authorised policy permits override |
| Business | Quote, invoice, record payment, reconcile, export | Financial records tenant-scoped; no fake payment success |
| Team | Invite, assign roles, revoke, review access | Revocation enforced server-side |
| Integrations | Connect, test, rotate, disconnect, inspect logs | Secrets encrypted; failed connections visible |
| Sync | Retry, inspect conflicts, resolve, restore | Idempotent replay; no silent loss of observations |
| Settings | Configure, preview, save, audit | Changes validated; sensitive changes require elevated permission |

## 5. Public, client and platform administration

Public navigation: Home, Product, Solutions, Features, Pricing, Resources, Downloads, Company, Support, Sign In, Get Started. Include product demonstrations using synthetic data, accessibility, privacy, terms, support and clear accuracy limitations. Registration creates or joins a workspace after verification. Pricing is configurable; do not hardcode unapproved prices.

Client portal navigation: Dashboard, Properties, Parcels, Surveys, Maps, Requests, Progress, Documents, Reports, Quotes, Invoices, Communications, Profile. Clients may view only explicitly shared revisions, submit requests, upload authorised evidence, comment and download when allowed. They cannot edit source geometry or approve surveys by default. Revocation invalidates access and short-lived links; downloaded copies cannot be recalled.

| Platform module | Route relative to `/platform` | Submenus |
|---|---|---|
| Dashboard | `/dashboard` | Tenant growth, usage, operational health, alerts |
| Organisations | `/organisations` | Tenants, workspaces, onboarding, status, limits, lifecycle |
| Users | `/users` | Accounts, invitations, verification, suspensions, sessions |
| Modules | `/modules` | Catalogue, stable IDs, dependencies, permissions, platforms, flags, entitlements, limits |
| Plans | `/plans` | Packages, versions, features, quotas, pricing, trials |
| Subscriptions | `/subscriptions` | Active, trial, expired, changes, cancellations, overrides |
| Billing | `/billing` | Invoices, transactions, refunds, reconciliation, tax configuration |
| Survey configuration | `/survey-config` | Types, templates, quality profiles, numbering |
| Geospatial | `/geospatial` | CRS registry, basemaps, provider configuration, layer catalogue, quotas |
| Integrations | `/integrations` | Providers, credentials, health, webhook delivery |
| Reference data | `/reference-data` | Countries, administrative units, tenure, units, classifications |
| Content | `/content` | Public pages, help, announcements, release notes |
| Notifications | `/notifications` | Templates, channels, delivery, preferences |
| Support | `/support` | Tickets, incidents, approved support access |
| Operations | `/operations` | Jobs, queues, storage, backups, restore drills, service health |
| Security | `/security` | MFA policy, sessions, access policies, incidents, secrets metadata |
| Audit | `/audit` | Events, filters, retention, export |
| Analytics | `/analytics` | Adoption, module usage, performance, cost, privacy-safe metrics |
| Releases | `/releases` | Versions, flags, staged rollout, compatibility |
| Settings | `/settings` | Platform identity, domains, defaults, policies |

Platform operators must not have routine unrestricted access to private land records. Support access requires explicit scope, reason, expiry, audit and appropriate approval.

## 6. SaaS entitlements and permissions

Proposed packages (commercial decisions pending): Personal — private mapping, basic capture, parcels, properties and exports; Professional — advanced survey tools, reports, QA and receiver support when validated; Business — projects, teams, clients, portal and business operations; Enterprise — SSO, advanced policy, integration, support and configurable limits. Maintain a versioned module registry with dependencies, route definitions, supported surfaces, permission keys, feature flags and quota definitions. Enforce entitlements in APIs, background jobs and UI. Downgrade must preserve data and allow policy-defined export; never delete land records automatically.

Roles: platform superadmin, platform support, organisation owner, workspace admin, project manager, licensed surveyor, field surveyor, assistant, GIS analyst, QA reviewer, land manager, finance, client, landowner, viewer. Use deny-by-default RBAC plus tenant/workspace/project/record scope. Example permission keys: `survey.create`, `survey.capture`, `survey.submit`, `survey.review`, `survey.approve`, `parcel.revise`, `revision.publish`, `document.share`, `billing.manage`, `module.configure`. Separate approval from capture where policy requires. Test cross-tenant access, guessed IDs, expired invitations and role changes. Avoid trusting client-supplied tenant IDs.

## 7. Architecture and technology decisions

Retain current native stack and contracts after audit. Proposed web stack: TypeScript, React, accessible component system, MapLibre GL JS or equivalent after licensing/provider evaluation. Proposed backend: modular API service, PostgreSQL/PostGIS, object storage, durable background queue, OIDC-compatible identity. Select framework based on repository conventions and deployment constraints; record ADRs before introducing dependencies. Google AI Studio preview is not a substitute for a production backend or native build. If Firebase is selected for identity or notifications, keep spatial authoritative storage and tenant enforcement explicit; do not assume Firestore alone provides PostGIS functionality.

```mermaid
flowchart TD
 A[Android offline store] --> S[Authenticated sync API]
 I[iOS offline store] --> S
 W[Web workspace and portal] --> G[API gateway]
 P[Platform administration] --> G
 S --> D[Domain services]
 G --> D
 D --> DB[(PostgreSQL / PostGIS)]
 D --> O[Private object storage]
 D --> Q[Durable jobs]
 D --> AU[Audit and observability]
```

Suggested repository additions (adapt to actual structure): `web/`, `server/`, `contracts/`, `docs/`, `infra/`, `tests/` with existing `android/` and `ios/` unchanged. Prefer modular monolith initially over unnecessary microservices. Shared OpenAPI/JSON Schema contracts, generated clients where practical, versioned migrations, contract tests and backwards-compatible sync protocol. Avoid sharing UI code at the expense of native reliability.

## 8. Data model and invariants

| Entity | Essential fields / relationships |
|---|---|
| Tenant, Workspace, Membership | IDs, status, role, scope, policy, timestamps |
| Module, PlanVersion, Entitlement, Subscription | Stable key, dependencies, quotas, effective dates |
| Project, Task, Assignment | Workspace, client, assignee, schedule, status |
| Survey, SurveyRevision | Type, project, author, status, parent revision, immutable approved snapshot |
| Observation | UUID, survey/session, raw coordinate, CRS, timestamp, receiver, uncertainty, fix/correction status, source payload reference |
| SurveyPoint | Derived coordinate, input observation IDs, method, transformation, uncertainty |
| Parcel, ParcelRevision | Geometry, CRS, area method, source survey revision, lineage, status |
| Property, PropertyParcel | Portfolio metadata, time-bound parcel links |
| Party, OwnershipClaim, TitleReference | Claimant, source evidence, verification status, validity dates |
| Layer, OfflinePack | Source, licence, CRS, bounds, style, expiry |
| Document, DocumentVersion, Evidence | Object key, hash, classification, access, retention |
| QualityCheck, Review, Approval | Rule version, inputs, result, reviewer, reason |
| Publication, ShareGrant | Selected revision, audience, expiry, revocation |
| Device, SyncOperation, Conflict | Device ID, operation UUID, base revision, sequence, status |
| Quote, Invoice, Payment | Currency, amounts, provider reference, status |
| AuditEvent, Notification, Integration | Actor, scope, action, correlation ID, delivery status |

Use UUIDs generated offline, UTC timestamps with original observation time retained, explicit units and CRS identifiers. Store geometry with declared SRID; validate polygon rings, holes, multipart geometry, self-intersections and bounds. Preserve source CRS and transformations; GeoJSON interchange uses WGS84 longitude/latitude order. Use appropriate spatial indexes and tenant-scoped queries. Distinguish estimated area from legally certified area. Use decimal monetary values, not floating point. Define deletion, retention, legal holds and tombstones before production.

## 9. API contract catalogue

Use versioned `/api/v1` routes; validate payloads, return structured errors, correlation IDs, pagination and optimistic concurrency tokens. The following are proposed resource families, not claims about existing endpoints.

| Resource | Operations |
|---|---|
| `/workspaces`, `/memberships`, `/invitations` | List/create/update, invite, accept, revoke |
| `/modules`, `/entitlements`, `/subscriptions` | Read effective access; operator configuration and billing transitions |
| `/projects`, `/tasks`, `/assignments` | CRUD and workflow transitions |
| `/surveys`, `/surveys/:id/revisions` | Draft CRUD, submit, review, approve, publish |
| `/observations`, `/points` | Append raw observations, derive points, query/export |
| `/parcels`, `/parcels/:id/revisions`, `/properties` | CRUD draft, compare, split/merge proposals, link, archive |
| `/layers`, `/offline-packs`, `/spatial/query` | Metadata, authorised tiles/features, pack manifests, spatial filters |
| `/calculations` | Validate and compute with explicit algorithm/version |
| `/documents`, `/uploads`, `/reports` | Signed upload, version, scan status, async generation, authorised download |
| `/quality-checks`, `/reviews`, `/approvals` | Run checks, record review and transitions |
| `/publications`, `/shares` | Publish selected immutable revision, grant/revoke |
| `/sync/push`, `/sync/pull`, `/sync/conflicts` | Idempotent batch, cursor, conflict resolution |
| `/clients`, `/quotes`, `/invoices`, `/payments` | Scoped business workflows |
| `/integrations`, `/webhooks`, `/audit`, `/notifications` | Configuration, delivery, authorised history |
| `/platform/*` | Operator-only tenant, plan, module, policy and operational actions |

Require idempotency keys for mutations that may be retried, signed webhook verification, upload content validation, rate limits, bounded spatial queries and async processing for expensive exports. Document HTTP 400/401/403/404/409/422/429 semantics. Use server-side entitlement and record checks for every route.

## 10. Native field surveying and accuracy engineering

Android and iOS must provide equivalent core workflows: create/select project and survey, download offline resources, capture observations, inspect quality, form boundary, calculate area, save locally, export, synchronise and inspect conflicts. Support manual coordinate entry, single fix, averaged stationary observations, walk-boundary capture, map digitisation and import. Add external GNSS, RTK, traverse, offsets and stakeout only after receiver and algorithm validation.

Capture screen: live map, current fix, horizontal/vertical reported accuracy, coordinate format, receiver/source, correction status where available, observation age, satellite information where exposed, recording state, point count, battery and offline state. Provide large capture/undo controls, haptic feedback where supported, clear quality warnings and manual notes. Never invent unavailable sensor metrics. Preserve raw observations when undoing or excluding a point, with explicit exclusion metadata.

Use native location APIs with user consent; request background access only for an explicit recording workflow. Handle permission denial, stale fixes, poor accuracy, interruptions, battery restrictions and receiver disconnection. Avoid recording outside active sessions. Distinguish GNSS ellipsoidal height from orthometric height; require a documented geoid model for conversion. Record antenna height and datum where applicable.

Stationary averaging: collect a configurable sample window, reject stale/invalid samples using documented rules, retain sample count and dispersion, and report uncertainty without assuming independent errors. Walking capture: configurable time/distance interval, pause/resume, preserve timestamps, prevent accidental polygon closure, show simplification as a derived operation. External receivers: adapter interface, supported device/protocol list, correction age and fix status, disconnect handling, field-tested compatibility. NTRIP credentials remain protected; RTK fixed status alone is not proof of absolute accuracy.

### 10.1 Geospatial calculations

- Geodesic distance and area on a documented ellipsoid for geographic coordinates; projected calculations only with suitable CRS and distortion considerations.
- Explicit CRS transformation pipeline, axis order, datum and grid availability; do not silently substitute a transformation. Uganda deployments may span UTM zones 35 and 36; choose CRS from location and project requirements rather than a single national default.
- Traverse: bearings, distances, angular and linear misclosure, relative closure, Bowditch/transit adjustment with unadjusted and adjusted results retained. Reject degenerate inputs.
- Geometry: polygon validation, multipart and holes, adjacency and overlap with configurable tolerance; subdivision/consolidation preview, area balance and lineage.
- Stakeout: target coordinate, direction/distance, uncertainty and arrival tolerance; no guarantee of legal boundary location.
- Topography and terrain: elevation provenance, contour interval, interpolation method, surface coverage and cut/fill reference surface. Disable unsupported computations.

### 10.2 Accuracy acceptance programme

Establish project-specific thresholds with qualified surveyors before release. Test against independently established control points, using multiple devices, operators, environments and sessions. Record reference uncertainty, receiver model, method, correction status, weather/site conditions where relevant, sample count, horizontal and vertical residuals, bias, RMSE, median, 95th percentile and failure rate. Separate phone-only, averaged and external receiver results. Publish limitations and supported configurations. Synthetic fixtures validate algorithms but cannot establish field accuracy. Never market unvalidated precision.

## 11. Offline storage, sync and publication

Use the existing native persistence layer where suitable; require transactional writes, schema migrations, encrypted sensitive storage and secure key management. Maintain an outbox with operation UUID, entity ID, base revision, dependency IDs and retry state. Pull changes with a durable cursor; commit cursor and applied changes atomically. Retry with backoff; duplicate delivery must not create duplicate observations. Upload evidence resumably with hashes. Show local, pending, synced, failed and conflict states.

Conflict policy: append-only observations merge by unique identity; independent metadata edits may merge only under explicit rules; concurrent boundary edits create competing revisions for review; delete/update and permission conflicts require explicit resolution. Never use silent last-write-wins for approved geometry. Preserve tombstones and lineage. Test network interruption, app kill, clock skew, duplicate batches, reordered operations, storage exhaustion, account revocation and migration.

Publication is separate from sync. Owners select an immutable revision, audience and permissions; web viewer reads only published/authorised data. Withdrawal revokes future access, invalidates caches and signed links according to policy. Do not publish raw observations or sensitive title documents by default. Define offline cache expiry and explain that previously downloaded copies cannot be remotely recalled reliably.

## 12. Professional UI/UX and design system

Create a coherent Markstone visual identity using approved brand assets if available. Proposed fallback: restrained neutral surfaces, deep green/charcoal primary, high-contrast semantic states and clear cartographic colours. Treat palette as provisional, not approved branding. Use typography hierarchy, consistent spacing, accessible icons and responsive layouts. Avoid decorative dashboards, excessive cards, gradients and nested navigation.

Desktop workspace: collapsible sidebar, top context bar, full-width content; map-centric pages use map canvas, searchable left layer/record panel and contextual right inspector. Support keyboard navigation, resize panels, fullscreen map, coordinate readout, scale bar, north indicator, legend, attribution and accessible non-map record lists. Use colour plus text/shape for status; distinguish draft, approved, published and disputed boundaries.

Key screens:

| Screen | Required layout and interactions |
|---|---|
| Dashboard | Real metrics, work queue, recent surveys, map preview, sync alerts; no invented KPIs |
| Survey list | Status tabs, type/project filters, table, map toggle, create action |
| Survey editor | Map and observation table, quality panel, draft save, explicit submit |
| Parcel explorer | Search, layer filters, geometry selection, detail inspector, revision comparison |
| Property portfolio | Property cards/table, parcel count, total area with method, documents and sharing |
| Field capture | One-handed controls, live quality, offline badge, point list, undo and finish |
| QA review | Side-by-side revision map, check results, evidence, reviewer comments, decision |
| Report designer | Paper size, scale, title block, legend, preview, generation status |
| Platform modules | Registry table, dependencies, plan matrix, permission configuration, audit |
| Sync centre | Device status, pending operations, conflict comparison, retry and recovery |

Every screen must implement loading, empty, error, permission-denied, offline and success states where applicable. Target WCAG 2.2 AA for web; native accessibility labels, scalable text, contrast and touch targets. Support metric and imperial display units without changing canonical values. Localisation-ready strings, dates and currencies. Test low-end devices and small screens.

## 13. Reports, imports and exports

Support staged delivery of PDF, CSV, GeoJSON, KML/KMZ, GPX, XLSX, DOCX, Shapefile, GeoPackage, DXF, LandXML, RINEX, PNG/JPEG/SVG and GeoTIFF where relevant and validated. Do not advertise a format until round-trip or interoperability tests pass. RINEX export requires genuine compatible raw receiver observations. Validate file size, geometry, CRS, encoding, archive traversal and malware. Provide import preview, field mapping, duplicate handling and explicit confirmation.

Survey reports include project, survey type, revision, date, surveyor, coordinate reference system, method, receiver, quality results, coordinates, boundary dimensions, area/perimeter, map, notes, limitations and approval status. Print layouts A4/A3/A2/A1 as supported, with scale, north arrow, legend, grid, title block and attribution. Use a fixed revision snapshot and reproducible report configuration. Legal certification/signatures only through jurisdiction-approved workflows.

## 14. Security, privacy and operational readiness

Threat-model tenant escape, insecure direct object references, stolen devices, malicious imports, coordinate tampering, public-link leakage, API abuse and insider access. Require TLS, secure token storage, short-lived access tokens, refresh rotation, MFA for privileged roles, server-side authorization, encrypted storage, secret rotation, audit and dependency scanning. Use private object buckets and short-lived scoped URLs. Redact coordinates, titles and tokens from routine logs. Apply rate limits and quotas to map tiles, imports, exports and APIs.

Review Uganda Data Protection and Privacy Act 2019 and applicable regulations, cadastral requirements, professional licensing, provider terms and cross-border hosting obligations with qualified advisers. Determine lawful basis, consent where required, retention, data subject rights, breach response and processor agreements. No automatic public sharing of landowner identity or precise location. Define backups, point-in-time recovery, restore tests, incident runbooks, monitoring and service objectives. Proposed initial targets for validation: 99.9% online API availability, p95 ordinary API latency below 500 ms under agreed load, RPO 24 hours or better and RTO 4 hours or better; revise based on infrastructure and risk. Offline capture must remain usable independently of online availability.

## 15. Implementation roadmap and gates

| Phase | Deliverables | Exit gate |
|---|---|---|
| 0 — Audit | Repository inventory, gap register, ADRs, contracts, test baseline | Existing builds and limitations documented; no destructive changes |
| 1 — Native core (P0/P1) | Offline survey, numeric entry, geometry, save/export | Android/iOS core parity; restart and offline tests |
| 2 — Accuracy (P2) | Observation provenance, quality, control-point trials | Real-device evidence and documented limitations |
| 3 — Portfolio (P3/P4) | Properties, parcels, revisions, advanced native workflows as validated | Immutable revisions and geometry fixtures pass |
| 4 — SaaS foundation (S1) | Identity, tenancy, permissions, sync, owner publication | Isolation, replay, conflict and withdrawal tests pass |
| 5 — Web viewer (W1) | Private portfolio, map explorer, parcel/survey details | Only authorised published revisions visible |
| 6 — Collaboration (W2) | Projects, teams, clients, QA, reports, sharing | End-to-end review and portal revocation pass |
| 7 — SaaS operations | Platform modules, plans, billing, support, monitoring | Entitlements enforced; billing sandbox and restore drill pass |
| 8 — Professional tools | GNSS/RTK, GIS, COGO, terrain, integrations | Algorithm and receiver-specific acceptance evidence |
| 9 — Business and expansion | Business workflows, advanced portal, CAD/drone and other extensions | Separate feature gates, licences and validation |
| 10 — Release (R1) | Security review, accessibility, store builds, deployment, support | Signed release checklist and rollback plan |

Web shell and design prototypes may be developed in parallel using synthetic fixtures, but must not bypass S1 before real private data is connected. Prioritise a complete working vertical slice over generating all menu shells. Advanced modules: Markstone GIS, CAD, Drone, Terrain, Agriculture, Estates, Infrastructure, Registry, Intelligence, Marketplace, Developer and Enterprise. AI assistance may summarise, classify or flag anomalies with human review; it must never silently modify coordinates, certify ownership or approve boundaries.

## 16. Testing and acceptance matrix

| Test ID | Scenario | Pass condition |
|---|---|---|
| T01 | Capture offline, kill app, reopen | All committed observations and draft geometry restored |
| T02 | Duplicate sync request | One logical operation, no duplicate points |
| T03 | Concurrent boundary edits | Both revisions preserved; explicit conflict |
| T04 | Cross-tenant ID access | No record, metadata, tile or document leakage |
| T05 | Publish and withdraw revision | Authorised view works; subsequent access denied after withdrawal |
| T06 | Multipart parcel with hole | Geometry and area match trusted reference within documented tolerance |
| T07 | CRS conversion | Matches independent control fixtures within specified tolerance |
| T08 | Poor or stale GNSS fix | Warning and policy enforcement; no false precision |
| T09 | External receiver disconnect | Clear status; no mislabelled RTK observations |
| T10 | Mandatory QA failure | Approval blocked or authorised audited override |
| T11 | Plan downgrade | Restricted actions blocked; data retained and export policy applied |
| T12 | Portal sharing | Client sees only explicitly granted revisions |
| T13 | Malicious upload | Rejected/quarantined; no execution or data leakage |
| T14 | Export round trip | Geometry, CRS and attributes preserved within format limitations |
| T15 | Backup restore | Verified data and access policies recovered within agreed objectives |
| T16 | Accessibility | Keyboard, screen reader, contrast and touch checks pass |
| T17 | Native parity | Shared contract fixtures pass on both platforms |
| T18 | Every enabled route | Functional authorised page; no dead controls or placeholder success |
| T19 | Billing webhook replay | No duplicate charges or entitlement transitions |
| T20 | Revoked device and expired entitlement | Policy enforced without silent loss of local drafts |

Use unit tests for calculations, property-based geometry tests, API integration tests against real test database, contract tests, browser end-to-end tests, native instrumentation tests and physical field trials. CI must run lint, type checks, builds, tests, dependency/secret scanning and migration checks. Record exact commands and actual results; distinguish not run from passed. Use independent GIS reference fixtures and qualified surveyor review.

## 17. Documentation deliverables

Maintain a single navigable documentation index under `docs/`. Reuse existing files instead of duplicating conflicting specifications.

```text
docs/
  product/PRODUCT-VISION.md
  product/SAAS-MODULE-CATALOGUE.md
  product/NAVIGATION-ARCHITECTURE.md
  product/FEATURE-REQUIREMENTS.md
  product/SUBSCRIPTION-PACKAGES.md
  product/PRODUCT-ROADMAP.md
  surveying/SURVEY-TYPES.md
  surveying/GPS-ACCURACY.md
  surveying/GNSS-RTK-INTEGRATION.md
  surveying/COORDINATE-SYSTEMS.md
  surveying/SURVEY-CALCULATIONS.md
  surveying/QUALITY-ASSURANCE.md
  architecture/SYSTEM-ARCHITECTURE.md
  architecture/DATA-MODEL.md
  architecture/MULTI-TENANCY.md
  architecture/OFFLINE-SYNCHRONISATION.md
  architecture/API-SPECIFICATION.md
  architecture/SECURITY-ARCHITECTURE.md
  design/DESIGN-SYSTEM.md
  design/WEB-UI-UX.md
  design/MOBILE-UI-UX.md
  design/COMPONENT-CATALOGUE.md
  implementation/BASELINE-AUDIT.md
  implementation/GAP-REGISTER.md
  implementation/DECISION-LOG.md
  implementation/IMPLEMENTATION-STATUS.md
  implementation/TESTING-STRATEGY.md
  implementation/ACCEPTANCE-CRITERIA.md
```

Keep README setup commands, environment variable examples without secrets, API examples, migration instructions, release notes, architecture decisions and operational runbooks current. Link each requirement to implementation files and tests.

## 18. Copy-ready Google AI Studio execution prompt

```text
Act as the senior product architect, geospatial engineer, native mobile engineer,
full-stack engineer, UX designer and QA lead for Markstone.

Use MARKSTONE-SAAS-MASTER-IMPLEMENTATION-PLAN.md as the master requirements.
Existing repository: https://github.com/socaya/markstone
Preserve Android, iOS, contracts, existing data and the original plan milestones.

1. Inspect the actual source available to you. Report inaccessible files and tools.
2. Produce a baseline audit, gap register, architecture decisions and phased backlog.
3. Reconcile the current native roadmap with the SaaS roadmap. Do not restart the project.
4. Establish the shared design system, route registry, permission and module model.
5. Implement the next unblocked vertical slice end-to-end, including persistence,
   APIs, authorization, UI states, validation, tests and documentation.
6. For web preview, use synthetic data clearly labelled as development fixtures.
   Never expose real land records before tenancy, sync and publication gates pass.
7. Run available checks and report actual results. If native builds, repository writes,
   backend services or deployment are unavailable, provide exact patches and local commands.
8. Continue through the roadmap in dependency order while maintaining a traceable
   implementation status. Do not stop at a visual mockup or menu shell.
9. Do not invent credentials, integrations, GPS precision, legal approval or test results.
10. Do not force-push, overwrite existing work, provision paid services, publish private
    data or deploy to production without explicit approval.

Begin with the baseline audit and the first unblocked implementation slice.
At the end of each iteration report changed files, requirement IDs, tests run,
remaining gaps, blockers, assumptions, and the next executable task.
```

## 19. Definition of done and unresolved decisions

A feature is done only when its route, actions, persistence, authorization, validation, accessibility, error states, audit requirements, documentation and acceptance tests are complete. Native field features additionally require offline and real-device validation. Production release requires operational readiness, security review, privacy/legal review and supported receiver evidence.

Decisions requiring confirmation: final web/backend stack and hosting; identity provider; map imagery and offline tile licences; supported receivers; jurisdiction-specific survey tolerances and legal workflows; brand assets; commercial pricing and quotas; payment providers; retention and residency; release budget and infrastructure. These are proposed requirements, not verified current implementation. The plan is based on the previously inspected repository root and plan.md, not a fresh exhaustive code audit. No repository changes or deployments are made by generating this document.
