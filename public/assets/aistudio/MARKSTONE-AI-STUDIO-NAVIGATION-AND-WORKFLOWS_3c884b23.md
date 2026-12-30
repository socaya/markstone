# Markstone | Sidebar, menus and surveying workflows

**Google AI Studio implementation brief · 30 December 2026 · Version 1.0**

**Project** [socaya/markstone](https://github.com/socaya/markstone) · **Target** Existing subscriber web application, including responsive mobile web. Preserve existing native field workflows, portal, public pages and platform administration.

## 1. Start here in Google AI Studio

Attach this specification to the existing Markstone project. Paste the following instruction into the coding chat.

```text
Implement the attached Markstone navigation and workflow specification in the active project. Inspect the actual source first. Preserve newer changes in this workspace. Use this specification for navigation and workflow decisions and keep the existing master plan for privacy, offline behaviour, entitlements, data contracts and release gates.

Build the Personal path from New Survey to a saved, reopenable survey, without requiring a client or project. Build the Professional path from Client to Project to Survey to reviewed Deliverable. Let authorised staff jump directly into assigned work. Keep land records reusable across surveys. Make each action operate on the explicitly selected record and revision.

Start with a short inventory mapping every current sidebar entry, hidden route, secondary tab and action to its new home. Then make the changes in code in the same session. Work through all unblocked stages in section 12. Preserve old links, permissions, drafts, history, calculations, imports and exports. Reuse working components. Do not replace the app with a demo or stop at a menu mockup.

Test both workspace types, restricted roles, direct links, browser history, offline recovery and the same parcel surveyed twice. Use synthetic data. Run the project's available checks. Report changed files, evidence for each acceptance test, remaining gaps and any exact steps that need an unavailable environment. Do not deploy, push changes, migrate production data or activate paid services.
```

If the source is missing, identify the missing files and work from the available code. Provide a reviewable patch for any blocked changes. Do not invent successful connections, approvals, data or tests.

## 2. Make the hierarchy clear

A **client** commissions work. A **project** organises an engagement. A **survey** records a specific measurement exercise. A **parcel** is a land record that can outlive all three. A **deliverable** identifies the survey revision used to create it.

| Decision | Personal workspace | Professional workspace |
|---|---|---|
| Starting point | New Survey, My Land or a map selection | Open an assigned survey, choose a project or start from a client |
| Required parent for a new survey | Personal workspace only | An authorised project with a commissioning client |
| Land association | Optional at capture. Link or create a parcel when ready | Select or propose project land. Allow reconnaissance before boundaries exist |
| Completion | Save privately, review measurements and export | Submit a revision, review, prepare deliverables and explicitly share |
| Fast return | Resume draft from Dashboard or My Surveys | Open My Assignments, Review Queue, search or recent work |
| Ongoing ownership | Land remains accessible after a survey is archived | Project closure preserves parcel history and restricted work records |

**One action, one record.** Opening a survey from a map, assignment, client, project or search result must lead to the same survey ID. A shortcut never creates another project or survey. An item can appear in several filtered views while retaining one canonical detail page.

**Scope of this change.** This brief replaces the earlier flat subscriber menu grouping in the master plan. Keep the existing module identifiers and capabilities behind the new navigation. Avoid introducing a new billing model, redesigning the public website or replacing map providers as part of this work.

## 3. Build the two sidebars

Use this order. Blank rows are omitted entirely. Settings is a bottom utility. Keep workspace selection in the header of the sidebar, separate from the account menu.

| Position | Personal | Professional | Purpose |
|---|---|---|---|
| 1 | Dashboard | Dashboard | Resume work, see tasks and exceptions |
| 2 | Map Explorer | Map Explorer | Find authorised land, inspect geometry and manage map layers |
| 3 | My Land | Clients | Personal register or professional client directory |
| 4 | My Surveys | Projects | Personal survey history or professional engagements |
| 5 | Survey Tools | Land & Properties | Independent calculations or permanent land register |
| 6 | Reports | Survey Tools | Personal outputs or independent calculations |
| 7 | — | Reports | Cross-project reporting and authorised deliverables |
| Footer | Settings | Settings | Workspace preferences and permitted administration |

This gives **six Personal** and **seven Professional** primary destinations before permissions. Do not pad a restricted menu with inaccessible items. Omit empty sections and avoid a heading for a single item. Use a small gap after Map Explorer and before Survey Tools. Do not display every nested tab in the global sidebar.

### Sidebar and header actions

- **Personal** — Show **New Survey** above the navigation. On My Land, offer **Survey this parcel**. On My Surveys, offer **Resume** for an existing draft. None of these paths may request business details.
- **Professional** — Use **New Project** for project managers in the directory, **New Survey** inside an eligible project, **Resume survey** for an assigned fieldworker and **Review next** for a reviewer with a queue. Place the main action once per view. Keep other permitted actions under **New** or the record menu.
- **Professional quick start** — From Dashboard, Map Explorer or search, **New Survey** opens a searchable project selector showing project code, title and client. If the user can create projects, offer **Create project** inline. Return to the pending survey after creation. If they have only field assignments, show eligible assignments or an explanatory empty state.
- **Utilities** — Provide search, recent work, notifications, sync status, help and account controls outside the primary links. The sync indicator opens the user's queue directly. An audit permission must not be required to see the user's own pending uploads.
- **Switching** — Derive the experience from the active workspace. Use a real membership switcher for people with both workspaces. A workspace change cannot upgrade a subscription, change a role or transfer records. Preserve each workspace's last safe location separately.

## 4. Design the record pages

On wide screens, retain the slim global sidebar and put the record name, context and primary action above a local navigation row. Show the frequent tabs listed below. Put the remaining tabs under **More** with useful labels. Promote the selected overflow tab into view or show its label on the overflow trigger. Keep the tab URL addressable. Never stack client, project and survey tab rows on one page.

### 4.1 Clients · Professional

Directory columns include client name, contact, active projects, last activity and next action, subject to permission. Search by name, reference or permitted contact detail. Open a client without requiring entry through a project.

| Local destination | Content and actions |
|---|---|
| Overview | Primary contact, open engagements, recent activity and **New Project** |
| Projects | Filtered project list, open project, create with this client preselected |
| Properties | Land linked through explicit relationships. Show the recorded relationship to the client |
| Documents | Upload and view client-scoped records, with separate sharing controls |
| More | Contacts, Financials, Communications, Activity and Portal Access where available |

Client financials aggregate authorised project transactions. A client record does not imply verified ownership, active portal access or permission to see a survey. **Invite**, **Share revision** and **Revoke** remain separate actions.

### 4.2 Projects · Professional

The global Projects destination lists all projects the user can access, with filters for client, assignment, status, lead and due date. Provide **My assignments** and **Review queue** as saved views or links with counts from actual authorised records. A fieldworker should reach their next survey directly from the dashboard.

| Local destination | Content and actions |
|---|---|
| Overview | Project code, client, lead, dates, progress based on tasks, next action |
| Planning | Jobs, schedule, tasks, assignments, team, equipment and checklists |
| Land & Parcels | Link an existing property or parcel, propose a new one, inspect history or unlink without deleting |
| Surveys | Create, assign, open, resume, submit and compare survey records by type and status |
| Map | Project extent, associated parcels, survey layers and selected revision |
| More → Documents | Briefs, agreements, project evidence and file versions |
| More → Deliverables | Review output versions, generate eligible plans, manage grants and record delivery |
| More → Financials | Estimates, quotations, costs, invoices and payments for this project |
| More → Settings | Project preferences, access, archive and controlled reopening |

Keep job cards as scheduled work. Link them to a survey where applicable. A project can contain several jobs and several surveys. Payment, project completion and survey approval are separate events.

### 4.3 Survey workspace · Both experiences

Use a shared survey editor. Personal mode omits the business fields. The persistent heading shows survey title, type, current revision, status and save state. Professional pages also identify the project and client where authorised.

| Local destination | Required behaviour |
|---|---|
| Overview | Scope, type, dates, assignment, linked land, method, units, coordinate reference system and next action |
| Map | Select boundaries and points, inspect layers, switch to an accessible coordinate list |
| Capture | Open supported manual, import, map or device capture. Save observations, flag poor quality and recover drafts |
| Points | Review coordinates, beacons, source, time, accuracy, exclusions and retakes |
| Calculations | Run relevant COGO, area, distance, bearing, traverse or geodesy operations against selected inputs |
| More → Design | Subdivision, access roads or boundary proposals, where relevant to the survey type |
| More → Quality | Geometry, coordinate, observation and closure checks with actionable findings |
| More → Evidence | Attach notes, photos, field books and documents to this survey or revision |
| More → Review | Submit, request corrections, compare versions, record decision and reason |
| More → Outputs | Generate or open coordinate schedules, reports, print plans and GIS/CAD exports |
| More → History | Inspect revisions, provenance and prior results without editing a frozen revision |

Adjust defaults to the work. A personal area measurement needs Map, Capture, Points, Measurements and Outputs. A professional traverse adds legs, closure and adjustment under Calculations. A subdivision exposes Design with source and proposed parcels. A reviewer lands on findings and revision comparison. Hide inapplicable actions while preserving legitimate access to older results.

### 4.4 My Land and Land & Properties

Use the same underlying register. Default to a searchable parcel list with a map toggle. Provide **Properties**, **Parcels**, **Boundaries**, **Titles & Tenure**, **Land Use**, **Ownership Records** and **Disputes** as applicable views or record tabs. On a parcel, show Overview, Map, Survey History, Boundaries, Documents and linked records. The property detail groups its parcels.

- Separate a property holding from an individual parcel. Preserve multipart boundaries, exclusions, area units and prior revisions.
- **Survey this parcel** passes the parcel ID. In Professional mode require a compatible project or offer an authorised link step. In Personal mode open the draft directly.
- A newly approved survey never replaces the current parcel boundary silently. **Adopt boundary** previews differences and creates an attributed parcel revision after explicit confirmation by an authorised user.
- Unlinking a parcel from a project must preserve the land record, survey evidence and historical outputs. A parcel shared by two engagements must not expose one client's documents or finances to another.

### 4.5 Shared destinations and settings

| Destination | Behaviour |
|---|---|
| Dashboard | Personal shows drafts, recent land, saved outputs and sync failures. Professional shows assigned work, active projects, due tasks and review items appropriate to the role |
| Map Explorer | Use Layers, Basemaps, Offline Maps, Search, Measure, Draw, Import and a feature inspector as map controls. Show the active scope and a deliberate return to the project or survey |
| Survey Tools | Offer searchable independent calculators. Require an explicit survey and revision before saving a result. A tool opened from a survey inherits its inputs with a visible return link |
| Reports | Personal shows own outputs. Professional filters by client, project, survey, date, status and format. Use the same generated file and revision from Survey Outputs, Project Deliverables and Reports |
| Settings | Group General, Survey Defaults, Units & CRS, Maps, Offline & Sync, Security, and permitted subscription settings. Professional adds Team & Access, Integrations, Developer, Audit and organisation controls as authorised |

Keep workspace documents without a parent discoverable through a **Document library** search action and a link from the relevant Documents view. If the user has no such parent view, provide an accessible library link under Reports. Retain existing unassigned files without fabricating associations.

## 5. Implement the end-to-end workflows

### A. Personal · Measure land from scratch

1. Select **New Survey**. Create a durable local draft with a stable ID. Offer a short name and measurement method. Use supported defaults and allow editing later.
2. Choose an existing parcel, start without one or import an authorised file. If a location permission is denied, retain the draft and offer manual entry or import.
3. Capture or enter corners, undo a mistake, inspect point order, close the shape and review measurements and warnings. Preserve the source of each observation.
4. **Save survey** retains the draft or finished measurement independently. **Save to My Land** offers a new parcel or a proposed revision of an existing parcel. Cancelling the link must leave the survey intact.
5. Reopen from **My Surveys**, inspect the associated land, generate an available private output or export, and explicitly choose whether to share. Do not require a client, project, invoice, professional approval or cloud publication for a personal save.

### B. Professional · Commission to delivery

1. Under **Clients**, create or find a client. Select **New Project**. Preselect that client. From **Projects → New Project**, instead search for a client or create one inline. Verify the association before saving.
2. Set scope, lead, dates and tasks. Link available land and assign staff. Make optional financial fields skippable. A missing property must not result in assignment to the first property in the list.
3. Under **Surveys**, create a survey with a type, project, optional initial parcel, intended method and assignee. Derive the client from the project. Show the project and client before the first save.
4. The assignee opens **Dashboard → My assignments → Resume**. Capture or import observations, inspect points, run relevant calculations, attach evidence and resolve quality issues. Record the exact inputs and output revision.
5. **Submit for review** freezes the submitted revision. The reviewer opens the queue, checks the revision and findings, then approves internally or requests changes with an actionable reason. A correction creates a successor, preserving the submitted evidence and decision.
6. Produce a plan from the approved revision. Confirm any parcel boundary update separately. In **Deliverables**, select an output, recipient, scope and expiry. Preview the exact access, grant it explicitly and record the result. A failed share remains retryable and must not mark the job delivered.
7. Invoice through **Financials** where permitted. Close the project when the agreed work is complete. Retain restricted history, deliverables and grant controls. A subsequent survey of the same parcel starts a new record.

### C. Direct entry and exception paths

| Entry or interruption | Expected result |
|---|---|
| Map selection with no survey | Open parcel inspector. Offer View land, Survey this parcel and eligible existing surveys |
| Old fieldwork link with no survey ID | Offer eligible drafts or assignments and a permitted creation path. Never write to a guessed survey |
| Reviewer receives a deep link | Resolve the precise submitted revision with its scope. Hide unauthorised parent details |
| Existing professional work has no project | Offer an authorised **Needs linking** view under Projects. Preserve access to the source and require confirmation before linking |
| Lost connectivity during capture | Save locally where supported, show pending state and retry without duplicate records. Keep unsupported online actions visibly unavailable |
| Unavailable hardware or web capability | Show the supported alternative, such as manual entry, import or opening the existing native workflow. Never simulate a receiver or listening session |
| Project archived during fieldwork | Preserve pending edits. Explain the conflict and allow authorised recovery, without writing into a different project |
| Role changes or workspace switch | Stop stale requests, clear private views, isolate pending records and recheck access before restoring context |

### State and action rules

Map these user-facing states to the current domain types. Preserve old values through adapters or reviewed migrations.

| Record | Progression | Guard |
|---|---|---|
| Personal survey | Draft → In progress → Completed → Archived | Reopening completed work creates a revision. Personal completion conveys no professional sign-off |
| Professional survey | Draft → In progress → Submitted → In review → Approved | Changes requested → successor draft → resubmit. Enforce mandatory checks and reviewer permissions |
| Project | Planning → Fieldwork → Review → Delivered | Support multiple surveys in different states. Never close the project after just one survey is approved |
| Deliverable | Draft → Ready → Shared → Withdrawn or expired | Track each share grant independently. Watermark permitted preliminary outputs. Withdrawing access preserves history |
| Synchronisation | Local → Pending → Synced, Failed or Conflict | Keep sync separate from workflow status and publishing. Preserve both conflicting boundary versions |

## 6. Migrate every current entry

The reviewed [GitHub snapshot](https://github.com/socaya/markstone/tree/a55bac5ddc4e2d700d53566f10f2bc48d07401cf) contained 18 menu labels and 21 route IDs. Compare with the active AI Studio project first. Preserve newer functionality and add any extra routes to this inventory. The old IDs below are compatibility inputs. They need not remain visible navigation items.

| No. | Current label | Legacy route ID(s) | New home and compatibility behaviour |
|---|---|---|---|
| 01 | Dashboard | `dashboard` | Dashboard for the active workspace and role |
| 02 | Plots & Satellite GIS | `plots` | Map Explorer. Resolve permitted parcel and map selection, then offer land detail |
| 03 | Field Capture & GNSS | `field` | Survey → Capture. Resolve assignment, use a selector or start a personal draft explicitly |
| 04 | Points & Beacons | `points` | Survey → Points. Keep shared control-point search under Survey Tools for cross-survey use |
| 05 | COGO & Geodesy | `cogo` | Survey → Calculations when explicitly scoped, otherwise Survey Tools with any valid inputs |
| 06 | Map Layers & Offline | `layers` | Map Explorer → Layers or Offline Maps. Preserve supported tab selection |
| 07 | Subdivision & Roads | `subdivision` | Survey → Design. With only a parcel, select or start a compatible survey before saving |
| 08 | Quality & Approvals | `quality` | Survey → Quality or Review. Without a target, open the permitted review queue or personal checks |
| 09 | Properties & Titles | `properties` | My Land or Land & Properties → Properties. Resolve property, title or tenure context |
| 10 | Documents & Evidence | `documents` | Authorised document library or the selected record's Documents or Evidence view |
| 11 | Projects & Clients | `projects` | Professional Projects, Clients or existing grants according to tab and scope. Preserve the old shares view |
| 12 | Jobs, Invoicing & Plans | `ops-jobs`, `ops-invoicing`, `ops-billing` | Project Planning, Project Financials and Settings → Subscription respectively. Projectless jobs and invoices remain discoverable through authorised Projects views |
| 13 | Shapefiles & CAD DXF | `gis-shapefiles` | Map Explorer → Import or Reports → Export Centre. Retain file preview, validation and supported formats |
| 14 | API Keys & Webhooks | `gis-api`, `gis-webhooks` | Settings → Developer → API Keys or Webhooks. Retain existing package functions and grant checks |
| 15 | Reports & Print Plans | `review` | Reports or selected Survey → Outputs. Preserve the parcel and revision. This legacy ID means printing and reporting |
| 16 | Team & Staff | `team` | Settings → Team & Access. Project team assignment remains in Planning |
| 17 | Workspace Settings | `settings` | Settings → appropriate subsection with the previous permitted preference selected |
| 18 | Sync, Conflicts & Audit | `sync-audit` | Settings → Sync & Conflicts or restricted Audit. Keep self-service sync status separate from audit access |

When a legacy link has multiple possible destinations, use its valid tab and record context first. Otherwise show a scoped chooser with clear actions. Do not drop a user on an unrelated dashboard, select the first object or disclose an inaccessible tenant. Keep subscription plans, survey drawings and planning tasks distinct in menus, search terms and breadcrumbs.

## 7. Routes, state and code changes

### Work with the existing implementation

The source reviewed uses React, TypeScript, a hash router and shared workspaces. Read the active project's AGENTS.md, README.md, plan.md and docs/STATUS.md. Compare documentation with the actual source before editing. The repository already contains a web implementation. Do not scaffold a second web application.

| Existing location | Refactoring task |
|---|---|
| `src/App.tsx` | Replace the static SIDEBAR_GROUPS and separate matching logic with projections of one navigation registry. Move record selection out of incidental component defaults. Preserve collapse, mobile drawer and application surface switching |
| `src/engine/navigationRouter.ts` | Extend parsed locations, parsing, serialisation, aliases, breadcrumb metadata and route checks together. Preserve all legacy IDs and existing hash prefixes |
| `src/components/NavigationOverlays.tsx` and `SurveyDashboardWorkspace.tsx` | Use the same permitted destinations for search, shortcuts, notifications, recent records, dashboard actions and queues |
| `src/components/ProjectsClientsWorkspace.tsx` | Separate client and project list/detail entry points. Reuse existing forms and grants. Bind active sections to URL state. Remove automatic first-client, first-property and first-revision targeting for writes or sharing |
| `src/components/SaasOperationsWorkspace.tsx` and `ApiGisHubWorkspace.tsx` | Expose contextual views for jobs, quotes, invoice registers, billing, import/export, packages, keys and webhooks. Preserve action-specific guards |
| `src/components/FieldCaptureWorkspace.tsx`, `SurveyPointsWorkspace.tsx`, `CogoToolsWorkspace.tsx` and `SubdivisionWorkspace.tsx` | Accept an explicit survey context for survey writes. Share calculator logic with independent tools. Retain parcel and revision provenance |
| `src/components/PropertiesWorkspace.tsx`, `ParcelInspector.tsx`, `MapLayersWorkspace.tsx` and `SatelliteGisMap.tsx` | Reuse land/map controls in global, project and survey contexts. Limit features to the selected scope |
| `src/components/QualitySyncWorkspace.tsx`, `ReviewWorkspace.tsx`, `DocumentsLibraryWorkspace.tsx` and `TeamSettingsWorkspace.tsx` | Separate review decisions, report printing, personal sync, audit and administration. Filter evidence and documents by explicit relationships |
| `src/types/parcel.ts`, `src/engine/{localStore,platformStore,saasStore,cloudSyncClient}.ts` | Add or reuse typed relationships, scoped selectors, persistence, migration and sync support. Verify offline evidence references |
| `src/db/schema.ts`, `src/db/repository.ts`, `server.ts` and `src/middleware/auth.ts` | Inspect real storage and endpoints. Apply additive, tested schema and server changes needed for scoping and access where supported |
| `src/components/ui/DesignSystem.tsx` and `src/index.css` | Reuse design tokens for sidebar, tabs, focus, layout, map panels and compact record tables |

Paths describe the reviewed snapshot. If the active source differs, map the equivalent responsibilities before coding. Do not overwrite newer local changes with GitHub files.

### Canonical routing proposal

Keep hash navigation unless the active project already changed routers. Use one stable detail address per entity. Derive and validate the hierarchy from the record links. Client and project names never belong in URLs. Examples use synthetic IDs.

```text
#/workspace/w/W1/dashboard
#/workspace/w/W1/map?parcel=L17
#/workspace/w/W1/clients/C4/projects
#/workspace/w/W1/projects/P8/surveys
#/workspace/w/W1/surveys/S31/capture
#/workspace/w/W1/surveys/S31/review?revision=R3
#/workspace/w/W1/land/parcels/L17/history
#/workspace/w/W1/reports?project=P8
#/workspace/w/W1/settings/team
#/workspace/w/W2/surveys
#/workspace/w/W2/surveys/S44/outputs
```

- First recognise the new workspace prefix, then legacy routes such as `#/workspace/plots?parcel=L17`, `#/projects?tab=clients` and `#/workspace/review?parcel=L17`. Preserve supported `parcel`, `property`, `tab` and revision fields. Preserve public, portal and operator aliases and their separate shells.
- Use one typed registry with a stable destination ID, surface, supported workspace kinds, parent, label, icon, path builder, module keys, access rules, valid tabs, search aliases, required context and legacy mappings. A screen can have several guarded actions. An aggregate group must never inherit just its first child's permission.
- Use the same resolver for clicks, cold starts, reloads, Back, Forward, search, keyboard commands and notifications. Push actual navigation, replace legacy aliases once and avoid history loops. Parse and encode IDs safely. Unsupported tabs fall back only to a permitted tab on the same record.
- Load membership, record, parent links and access before rendering sensitive titles or actions. Reject mismatched workspace, project, parcel, survey or revision context. An explicitly missing revision must never fall back to the latest one. Show a neutral unavailable state with a safe return.
- In the reviewed App.tsx, selection can fall back to the first workspace parcel. Remove that fallback for scoped navigation and writes. A collection view may show its extent with nothing selected. Confirm recipient, scope and revision before granting access.
- Breadcrumb example for a professional user is **Clients → Acacia Estates → Kira Estate → Boundary survey → Capture**. Personal example is **My Surveys → East garden → Points**. Make only permitted ancestors clickable. Keep Projects active on a professional survey and My Surveys active on a personal survey.
- Returning to a list restores its filters, page, scroll and focus. Returning to a map restores extent, layer visibility and selection if still allowed. Keep this state scoped by account and workspace. Do not put raw coordinates, contact details or tokens into browser history.

## 8. Preserve relationships, permissions and existing records

### Data changes to verify before implementation

The reviewed types include a project with a client and a single property reference, optional job associations, invoices linked to jobs, parcel-based points and parcel-revision reviews. The reviewed database schema did not show a dedicated surveys table. Inspect the active contracts before deciding how to persist a survey. A new tab cannot supply a missing data relationship.

| Record | Minimum rule |
|---|---|
| Workspace | Use an explicit Personal or Professional experience, separate from paid tier, user role and subscription state. Respect an existing authoritative field. If absent, add a versioned setting and an owner-confirmed setup path for ambiguous workspaces |
| Client and project | Each new professional project has a validated commissioning client in the same workspace. Use project.clientId as the source of client context. Do not infer the client from a name, property owner or list order |
| Survey | Stable ID, workspace, optional project for Personal, required project for new Professional surveys, type, title, status, assignee, current revision and timestamps. Reuse a domain entity only if its lifecycle matches |
| Land associations | Preserve current property IDs and parcel IDs. Add project–parcel and survey–parcel links as needed for multiple parcels and repeat work. Preserve the historical revision used for each engagement |
| Observations and points | Retain immutable observation identity and source. Link to the intended survey or an explicit shared reference set. Keep a beacon reusable while preserving separate observations from different visits |
| Revisions and reviews | Scope review to the actual survey revision and any referenced parcel revision. A parcel-level decision must not approve every later survey of that land |
| Documents | Retain existing entity types and blob keys. Extend valid links to surveys and revisions, or add an association table. Check read and download permission per attachment |
| Jobs and invoices | Resolve job → project → client using validated links. If the relationship is incomplete, show it in an authorised reconciliation view. Never duplicate payments or infer a project from a client name |
| Deliverables and grants | Pin each output to its source revision and file version. Link grants to the intended recipient, scope, expiry and revocation state. New revisions do not inherit earlier grants automatically |

**Migration sequence**

1. Inventory existing persisted workspace keys, IDs, relationships, current module flags, routing preferences, open drafts, shares and pending outbox operations. Use synthetic copies for testing. Record before/after counts without exposing private records.
2. Introduce compatible nullable fields or link tables first. Keep legacy readers working. Resolve unambiguous links only. Preserve valid IDs, units, revision chains and timestamps.
3. For ambiguous records, keep their previous access controls and surface **Needs linking** only to authorised staff. Never create dummy clients or projects, infer survey ownership from a common parcel, or automatically reassign data from a different workspace.
4. Make migrations repeatable and restartable. Run twice against the same fixtures and verify unchanged record counts, links, geometry, hashes, grants and totals on the second run. Test older clients where the contract is shared.
5. Preserve a rollback path to the old navigation using the existing configuration mechanism or a reversible change. Check backward reads and recovery of newly written records. If downgrade would lose changes, keep the data and roll back only the UI.

### Permissions and mode selection

Compute access from active membership, workspace experience, enabled module, effective entitlement, role, record scope and action. Apply the same decision to links, search results, counts, exports, map features, queued mutations and server handlers. A workspace experience changes presentation. It does not itself grant access.

| User | Expected experience |
|---|---|
| Personal owner | Own land, surveys, private outputs and available personal settings. No CRM or project setup required |
| Organisation owner or authorised manager | Client and project workflows within current grants. Financials, team, keys and billing each require the corresponding permission |
| Assigned field surveyor | Assigned surveys, permitted land, collection and correction tasks. No automatic invoice, client-directory, team or approval access |
| QA reviewer | Authorised queue, submitted evidence, revision comparison and allowed decisions. Enforce configured separation of duties |
| Client viewer | Explicitly shared records in the client portal. No workspace editing or automatic access to linked parcels |
| Platform operator | Existing operator surface. No automatic access to subscriber records through the new sidebar |

Inspect current permission keys before adding any. In particular, distinguish `survey.capture`, `survey.edit` and `survey.approve`. Check project reading separately from project management. Keep `team.manage`, `api_keys.manage`, `billing.manage` and `audit.read` isolated. Add narrow read or action permissions where genuinely missing. Test permissions on both the client and server. Preserve offline local capture without forcing cloud sign-in.

## 9. Interface and responsive behaviour

- Use white or soft neutral surfaces, dark text, subtle separators and one restrained brand accent. Reuse approved Markstone assets and existing typography. Use one outline icon family. Remove decorative chips, coloured icon blocks, gradients, repeated page titles and large filled cards.
- Keep the desktop sidebar about 232–248 px wide and its collapsed rail about 56–64 px. Show one active destination using text weight and a thin indicator. Put accessible names and tooltips on collapsed controls. Use restrained status text such as **Saved on device**, **3 pending** or **Changes requested**.
- Use compact tables with filters, sort and list/map views where appropriate. Keep measurements aligned with tabular numerals and visible units. A chart or count must derive from real scoped records.
- At tablet widths, collapse the global sidebar before crowding the map. On phones, use a drawer, a short record title, a local section selector and one reachable primary action. Return focus to the opener after closing a drawer. Prevent sticky controls from hiding the last row or a focused input.
- Keep the native **Home, Map, Survey, Lands, More** structure intact. Where a native handoff already exists, preserve the assignment and revision after authorisation. Do not make native capture depend on a live web session.
- Maintain keyboard access, visible focus, meaningful labels, non-colour status cues, screen-reader announcements for save and sync, reduced motion and a non-map route to points and land records. Check at 200% zoom.
- Provide useful loading, empty, offline, unsaved, restricted, expired-link, error and retry states. Empty states must offer only permitted actions. Preserve an unfinished form on validation failure or cancelled navigation.

## 10. Search, reporting and cross-project access

Keep frequently used actions discoverable after removing them from the sidebar. Support a visible Search action and Ctrl/Cmd + K where available. Include current names and legacy synonyms such as plots, GNSS, beacons, COGO, DXF, jobs, invoices, print plans and webhooks.

| Search intent | Result |
|---|---|
| “Capture” with a selected editable survey | Open that survey's Capture section |
| “Capture” with no selected survey | Offer eligible drafts, assignments or New Survey with the correct parent selection |
| “Beacon B17” in multiple projects | Show only permitted matches with enough context to distinguish them |
| “Invoices” outside a project | Open an authorised cross-project financial view with project and client filters |
| “Plans” | Distinguish survey drawings, project planning and subscription management by name and permission |
| “Documents” | Open the authorised library, with context filters and safe access to unassigned items |
| “Print” or “DXF” | Select a valid revision and supported format. Keep draft output labelled and separate from approved delivery |

Keep collection views available through saved views, quick actions and search. Do not force a user to search for a hidden feature as the only way to reach it. Every original enabled action needs an ordinary clickable route.

## 11. Acceptance tests

Use synthetic workspaces W1 Professional and W2 Personal. In W1 create clients C1 and C2, projects P1 and P2, two surveys S1 and S2 of the same parcel L1, and revisions R1 and R2 of S1. Give a fieldworker access to S1 only. Include an unlinked job, a client invoice, an unassigned file, one expired grant and a pending local capture. Exercise a separate workspace with no access as a negative case.

| ID | Test | Required result |
|---|---|---|
| N01 | Fully entitled Personal and Professional sidebars | Six and seven primary links in the specified order, plus Settings. No repeated process links |
| N02 | Personal first run with no records | New Survey starts without creating a client, project, job or invoice |
| N03 | Personal offline or local-capable session | Save points, close and reopen. Draft geometry and order survive. Unsupported environments are recorded as untested |
| N04 | Save a personal survey without a parcel, then link it | One survey ID before and after linking. No duplicate parcel on retry |
| N05 | Create from Client and from Projects | Correct client is inherited or explicitly selected. Cancelling inline creation leaves no unwanted links |
| N06 | Professional quick start with no project | Project selection or permitted creation is required before saving. No arbitrary parent is used |
| N07 | Assigned staff open an assignment | One click from a visible assignment reaches the intended survey without requiring client-directory access |
| N08 | S1 and S2 share L1 | No mixing of observations, review decisions, documents, client financials or grant visibility |
| N09 | Submit R1, request changes and approve R2 | R1 remains intact. R2 decision, author and evidence are traceable. Unauthorised approval fails |
| N10 | Adopt a boundary or unlink land | Preview and explicit adoption create a revision. Unlinking does not remove land history |
| N11 | Generate and revoke a deliverable | All authorised views use the same output ID. Revocation blocks future access to the shared version |
| N12 | Resolve every old menu and route | Test all 18 labels and all 21 legacy IDs, including short hashes, combined tabs, parcel and property parameters |
| N13 | Open legacy review, quality and billing links | Reports, QA and subscription settings remain distinct and use their own permissions |
| N14 | Refresh, Back and Forward from a survey tab | Same scope and valid selection return. No redirect loop, repeated save or wrong active parent |
| N15 | Supply a missing revision or incompatible project | No first-record or latest-revision fallback. No private record details leak |
| N16 | Switch workspace during a slow fetch or dirty form | No stale result, cross-workspace save, lost draft or cached map selection from another workspace |
| N17 | Deny access or disable a module | No exposed shortcut, searchable title, badge count, API result, file or map feature outside scope |
| N18 | Trigger a sync conflict and retry | Pending records survive. Duplicate operations do not duplicate work. A fieldworker can inspect own queue without general audit access |
| N19 | Check portal, operator and public URLs | Separate surfaces and existing access checks still work independently |
| N20 | Upgrade legacy data twice and exercise rollback | Same counts and valid links. No unintended grants. Unresolved records remain accessible to authorised users |
| N21 | Open at 1440, 1024, 768 and 390 px plus keyboard and zoom | Navigation, local sections, map, tables, focus and actions remain usable without page-level overflow |
| N22 | Use every enabled action by clicking through the interface | No dead controls, forced search-only paths, decorative placeholders or duplicate forms |
| N23 | Export a known parcel before and after refactoring | Same ordered coordinates, units, revision, geometry and measurements within the existing test tolerances |
| N24 | Search, then open Reports, Survey Tools and Settings under restricted roles | Results and destination data remain authorised. Independent calculations cannot overwrite a survey implicitly |

## 12. Implementation order and completion evidence

1. **Baseline.** Record the active source version, route inventory, storage and API dependencies, working commands and existing failures. Read the current project's instructions. Capture the old menu and critical workflow states with synthetic records where rendering is available.
2. **Navigation foundation.** Add the typed registry, scoped resolver, old-link translations and tests before retiring old menu entries. Connect sidebar, breadcrumbs, dashboard actions, search and browser history.
3. **Personal journey.** Implement and verify New Survey → Save → Reopen → My Land → Reports. Preserve direct offline and local paths.
4. **Professional journey.** Implement and verify Client → Project → Survey → Review → Deliverable. Test assignment shortcuts, repeat surveys and shared land isolation. Add the minimum data support required for each step.
5. **Remaining capabilities.** Move tools, documents, financials, settings, map controls, integrations and sync into their specified homes. Verify each old action has a replacement before removing duplicate navigation.
6. **Regression and rollout.** Exercise responsive layouts, links, permissions, record migrations and recovery. Remove obsolete navigation definitions once coverage is demonstrated. Preserve compatibility aliases.

Extend `src/engine/__tests__/storesAndRouter.test.ts` and the relevant server and survey tests where present. Add parameterised alias and permission tests plus rendered workflow checks. Use the repository's existing package manager. The reviewed package declares these scripts, shown with Bun because the repository includes a Bun lockfile.

```sh
bun run lint
bun run test
bun run build
```

If Bun is unavailable and the existing environment uses npm with dependencies already installed, use `npm run lint`, `npm run test` and `npm run build`. Check the actual scripts first. A passing TypeScript check or build alone does not verify workflows. Use an isolated test environment for database tests and synthetic local records for preview.

Keep one implementation record in the existing documentation area. Include the final two menus, legacy-to-new route inventory, data changes, any missed functionality, rollback steps and a test table with **Passed**, **Failed**, **Blocked** or **Not run** and evidence for each ID. Report the actual changed files and commands. Distinguish browser preview from durable server behaviour and native field verification. Complete all unblocked work before returning the report.

