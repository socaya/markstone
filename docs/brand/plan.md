# Markstone UI and brand implementation plan for Google Antigravity
**Gemini in Antigravity · Web, Android and iOS · Edition 2.1 · 31 December 2026**

Repository [socaya/markstone](https://github.com/socaya/markstone) • Working directory is the repository root. This document supplements the existing delivery plan. Keep the original root `plan.md` intact.

## 1. Start in Antigravity

Extract the companion ZIP into a staging directory. Open the existing Markstone checkout in Antigravity. Copy the supplied `docs/brand/plan.md` and `brand/Markstone/` into matching locations, inspecting collisions before copying. Alternatively attach the extracted folder to the workspace and give Gemini its path. Keep the ZIP outside the public web root. Do not replace repository directories wholesale.

**Gemini command** — Run the complete instruction in GEMINI-COMMAND.txt at the extracted package root. It is reproduced at the end of this plan for standalone use. Keep the existing customer-facing applications in place and implement the new appearance within them.

**Edition 2.1** adds the five-page design review, V01–V06 visual gates, precise ribbon behaviour, panel layouts, phone sheets and responsive rules. Retain the version 2.0 theme assets. If you already installed the earlier bundle, update the plan and reference PDF and compare asset hashes before copying anything else.

**Asset baseline** — The final SVG and high-resolution PNG collection replaces the preliminary artwork. The platform icon packs now include ready-to-merge native resources, Apple appearance variants, browser favicons and manifest inputs. The theme provides tested semantic pairs and platform-specific resources. Use the original identity manual for visual rules and this plan for current paths. Do not merge the old Digital or preliminary Icons folders.

**Success means** a person can open Markstone from a launcher, work offline, inspect a parcel, read its measurements, export a report and reopen the app without seeing a legacy identity or losing functionality. Existing online journeys must remain consistent too. Apply the identity to every implemented entry point, including surfaces absent from the examples below. Do not create unrelated product modules to fill gaps.

## 1A. Visual implementation brief

**Implement the five views in [Markstone-Theme-Review.pdf](reference/Markstone-Theme-Review.pdf) as functioning product screens.** The presentation headings, grey comparison boards, phone frames, mock status bars, sample initials and simulated imagery are review material. Exclude them from production. Use the real map, platform status bars, authorised workspace and existing survey state. Never set a screenshot as the application background.

| Reference | Build and compare | What must be visible in the reference state |
|---|---|---|
| Page 1 · Web light | V01 | Charcoal header, light ribbon, tree and parcels on the left, map in the centre, details on the right, coordinate strip |
| Page 2 · Web dark | V02 | Same layout and camera. Graphite panels, charcoal inset metrics, lighter text, high-contrast handles and action |
| Page 3 · Ribbon | V03 | Same order in both modes, Select active, grouped controls, Satellite and fullscreen at right |
| Page 4 · Android | V04 | Light and dark phone views, branded app bar, map controls, details sheet, filled action and native bottom destinations |
| Page 5 · iOS | V05 | Light and dark phone views, back and share navigation, map controls, sheet and native tabs |

**How to resolve differences.** Use the PDF for composition and hierarchy, the supplied final brand artwork for logos, and Theme/roles.json for component colours. Use the screen specifications below when an older component differs. For instance, keep the 66 px Map Explorer header at the reference size, even if other workspaces use a 44 px header. The small corner radii in the ribbon and panels supersede an older zero-radius convention on these controls. Keep map attribution, real accessibility requirements, device safe areas and functional permissions even when a concept omits them. The HTML preview is a colour study. The PDF governs the actual Explorer layout.

**Working assumptions.** The measurements below are reference targets from the design canvas, not requirements to fix the viewport height. The explicit breakpoints, panel persistence, focus mode and sheet stops are proposed behaviours for screens the artwork does not show. Fit content first. Record justified departures with a screenshot. Use existing user preferences. Default the web client to light for a new user and mobile to system appearance. Keep existing theme controls and expose the web appearance control shown in the header. Do not make an online profile a prerequisite.

## 1B. Web Map Explorer · V01 and V02

Use a 1440 × 864 CSS pixel reference viewport at 100% zoom. The 1920 px raster in the PDF is an export. Do not treat its width as CSS pixels. Centre the map on the parcel only for an explicit target or Fit plot. Preserve existing startup and location preferences.

| Region | Reference geometry | Implementation and interaction |
|---|---|---|
| Top navigation | 66 px high, full width | Compact reverse mark about 178 px wide with 20 px inset. Project switcher, Overview, Map Explorer, Surveys and Reports. Underline the active section in orange. Keep the actual app destinations accessible via existing navigation or overflow. Right side shows real storage status, appearance and account |
| GIS ribbon | 57 px high | One row below navigation. Use 18–20 px line icons and 14 px labels. Active Select has an ink outline and orange fill. Match section 1C |
| Layer drawer | 254 px | 20 px inner padding. Map layers heading and add action, search, Survey group, parcel count and scrollable selectable list. Keep Manage layers reachable at the bottom |
| Map | 864 × 704 px when both panels are open | Fluid centre column. Search about 338 × 44 px near upper left and locate, zoom in and zoom out at upper right. Lower left shows a dynamic scale. Keep room for provider attribution |
| Parcel inspector | 322 px | 24 px inset, close action, parcel name and status, identifier and locality. Area panel, perimeter, length, width and corners. Follow with source, review status, Edit boundary and View report |
| Status bar | 37 px | Actual CRS and pointer or selected coordinates in DM Mono. Show provider, offline or sample state as appropriate. Make unavailable readings explicit |

At the reference size the panel widths sum to 576 px. The map gets the remaining width. The three horizontal bars consume 160 px vertically. Use a parent grid with a flexible map row, independently scrollable drawers and a map column with a minimum track size of zero. Determine actual viewport height after accounting for any existing shell. Avoid double headers and nested page scrolling. A suitable desktop starting point is below.

~~~css
.ms-explorer {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  block-size: 100%;
  min-block-size: 0;
}
.ms-explorer__body {
  display: grid;
  grid-template-columns: var(--layers-width, 254px) minmax(0, 1fr) var(--details-width, 322px);
  min-height: 0;
}
.ms-explorer__body > * { min-width: 0; min-height: 0; }
.ms-explorer__drawer { overflow: auto; overscroll-behavior: contain; }
~~~

Set an explicit containing height and named regions. If a drawer is removed, set its track to zero and keep the map explicitly in column two. Hide collapsed contents from focus and accessibility traversal. Use the provider resize method or a ResizeObserver and preserve centre, zoom, bearing, active tool and unsaved geometry. Do not create a second map instance.

### Adaptive layouts and panel rules

| Available width | Initial proposal | What to retain |
|---|---|---|
| 1280 px or more | Layer drawer open. Open inspector for a selected parcel, as in the PDF. Remember explicit user collapses | Both drawers have independent reopen buttons. Expand the map into each freed track |
| 1024–1279 px | Keep one docked drawer. Prefer inspector during review. Overlay or temporarily replace the other | Keep search, active mode, undo and essential map controls reachable |
| 768–1023 px | Full-width map, drawers presented one at a time | Compact navigation, grouped ribbon overflow, predictable close and focus return |
| Below 768 px | Mobile web map, a layers sheet and a separate parcel sheet | Touch controls, existing list alternative, condensed status and no hover-only actions |

Use available space after zoom, side navigation and safe areas. If text expansion makes the usable map too narrow, collapse a drawer earlier. Keep at least one obvious way to restore each panel. A visible Layers toggle controls the left panel. A details toggle or explicit parcel selection opens the inspector. Closing the inspector does not deselect the parcel. Support all four open/closed combinations.

**Map focus mode.** Hide drawers and nonessential navigation, keep the exit affordance, active operation, confirm/cancel, location status, scale and required attribution. Restore the prior layout on exit. Support Escape on web, back on Android and a visible Done control on iOS if this mode is offered. Dismiss a nested menu before exiting the containing mode. Do not silently cancel an edit. Use a layout-only fallback where browser fullscreen is unavailable.

### Data and selection

- Use one workspace-scoped selected parcel ID for the layer list, map highlight, details, reports and deep links. Avoid selection loops. Discard stale search responses when workspace or selection changes. Clear inaccessible prior details immediately.
- Layer order in the reference is Parcel boundaries, Corner labels, Control points, Road reserves and Contours. Display only available layers, show reasons for unavailable ones and respect user visibility. Filtering the layer list must not hide features. Opening Manage layers keeps a return path to the same viewport.
- Use a subtle selected row plus an orange leading edge and programmatic selection. Counts, area, locality and draft state must come from the underlying data. Use long-name wrapping. Keep central scrolling independent of sticky actions.
- The example rectangle measures 30.48 × 15.24 m. Its displayed area is 464.52 m² and perimeter 91.44 m. The same parcel may show 0.05 ha under the reference rounding rule. Use these as display checks for an equivalent synthetic rectangle only. Never prescribe width or length for arbitrary irregular polygons. If these fields have no valid source, show existing leg measurements or omit them. Preserve hole, part and unit semantics.
- Edit boundary must open the current draft workflow with the current parcel. View report must carry the same revision. A read-only user can still inspect permitted information. Unavailable actions need an accurate reason. Distinguish unsaved changes, saved locally, pending sync, failed and synced without showing invented success.

## 1C. Compact GIS ribbon · V03

Use the existing command handlers for the ribbon, context menus, keyboard and touch alternatives. Define one command registry with identifier, accessible label, icon, group, priority, platform support, capability, enabled reason, active predicate and handler. Reuse any current equivalent. Resolve visibility from permission and state each time the menu opens. Avoid a second set of measurement or editing functions.

| Order | Visible control | Behaviour and completion test |
|---|---|---|
| 1 | Select | Default pointer. Selecting a parcel updates list and inspector. Highlight reflects the actual tool |
| 2 | Draw | Start the existing drawing choices, including remote plotting or road mode when supported. New vertices remain a draft until saved |
| 3 | Edit boundary | Require an editable parcel. Expose vertex actions, lock/pan, undo, redo, confirm and cancel. Preserve evidence |
| 4 | Measure | Use the existing ruler, distance, units and bearing. Clear temporary measurement separately from stored points |
| 5 | Points | Access survey points and available control or Primary Markstone ties. Distinguish observed, synthetic and verified records |
| 6 | Roads | Access available road layers, centreline and reserve tools. Preserve width validation and visibility |
| 7 | Layers | Toggle the layer panel with expanded state, searchable layers and link to offline packs |
| 8 | Fit plot | Fit real bounds with visible-drawer and sheet insets. Disable if geometry has no bounds |
| 9 | My location | Request one fix after an explicit action. Explain permission, timeout and unavailable GPS. Never insert a point automatically |
| 10 | More | Preserve existing features such as Fit all, Follow me, RTK, setback, neighbours, labels, legend, import, export, CAD and the alternative tool list |
| 11 | Basemap | Show actual selected layer. Offer existing satellite, hybrid, terrain, road, grid and vector choices as supported. Expose offline or quota fallback |
| 12 | Fullscreen | Enter or leave focus mode. Keep the exit action reachable with keyboard and touch |

- At full width use icon plus text and thin group separators. Keep strokes consistent and use icons from the existing library. Reduce narrow layouts by moving low-priority actions into More, then compact labels while retaining accessible names. Keep the active tool, confirm/cancel, overflow and exit reachable. Do not allow the page to overflow sideways or let a clipped menu hide active controls.
- Select, draw, edit and measure represent exclusive interaction modes. Panels, location and basemap are independent. Before leaving a dirty edit ask the existing save/discard/continue question. Cancellation restores prior mode and geometry. Pan temporarily without adding points. Avoid duplicate touch and mouse submissions.
- Position popovers outside clipping containers. Keep menus in viewport, support Escape and return focus to the trigger. Give right-click actions equivalent visible and long-press routes. Distinguish tool pressed state from menu expanded state. Use arrow-key navigation when implementing a composite toolbar and standard button focus otherwise.
- Preserve the actual editing command surface on small screens. Expose tools from a bottom sheet or existing overflow. Never squeeze the entire desktop ribbon onto a phone.

## 1D. Phone and tablet · V04 and V05

Use a reference interior of 414 × 870 logical units per phone. Treat this as a comparison frame. Let the OS supply time, indicators, navigation gestures and safe areas. At the illustrated resting position the top of the map is near y=106, the sheet begins around y=498 and the bottom navigation begins around y=780. Keep content accessible on smaller screens and with enlarged text.

| Feature | Android · page 4 | iOS · page 5 |
|---|---|---|
| Navigation | Material 3 charcoal app bar, hamburger, compact reverse mark, search and overflow | Native back to Plots, centred selected parcel name, share action. Match system chrome to appearance |
| Map controls | Satellite selector upper left. Locate and ruler in gently rounded touch surfaces at right | Rounded basemap selector and circular locate and ruler controls. Keep navigation gestures free |
| Details | Surface-coloured sheet with rounded top corners and drag handle. Parcel name, ID, locality and Draft chip | Native sheet with grabber, Parcel details heading, ID, locality and status. Avoid redundant custom top bars |
| Measurements | Two aligned area and perimeter readings, corner count and verification status | Same order with dynamic text and aligned numeric columns |
| Actions | Pill-shaped Edit boundary and separate overflow | Rounded primary button with independent More button. Use native share and confirmation flows |
| Destinations | Map, Plots, Surveys, More in the reference | Plots, Map, Review, More in the reference |

Preserve every existing destination, route identity and access rule. Use the shown tabs where corresponding workflows exist. Map legacy destinations into More if needed, document the mapping and preserve deep links. If a shown destination is absent, report the functional gap and avoid a fake tab. Reserve iOS branding for appropriate surfaces such as the plot library, onboarding or About when the navigation title needs the space.

**Sheet behaviour**

1. No selection shows an unobstructed map and a route to the plot list or field capture. On explicit selection, open the summary. Collapsed shows name and status. Summary shows both metrics and actions. Expanded reveals source, observation details, individual corners, warnings and accessible navigation to additional supported tools.
2. Use platform sheet states or detents. Aim for approximately 42% of total height including bottom navigation for the illustrated summary, adjusting to text and safe areas. Offer accessible expand/collapse controls as well as drag. Preserve a usable map while collapsed. Do not obscure attribution or editing handles.
3. Update visible map padding on sheet and keyboard changes. Avoid zoom jumps on every drag frame. Pin confirmation actions above keyboard and gesture areas. For large text switch the metric pair to stacked rows. Retain all digits and signs.
4. Permission failure leaves the map usable. Keep one-shot locate separate from active tracking. Make stop/pause visible when tracking, and preserve existing lifecycle rules. Follow, recenter and add observation require distinct deliberate actions.
5. Preserve camera, selection, layer state and active draft through theme changes, rotation, app backgrounding and tablet split-view resizing. On wide tablets use a side inspector when space permits. Verify hardware keyboard, screen reader and touch access. Share only the selected authorised revision through existing controls.

## 1E. Visual sign-off and deliverables

Create an isolated synthetic workspace with one selected parcel, neighbouring parcels, four labelled corners and a known draft. Use a fixed map fixture or stable test renderer where available. Mock data sources only in tests. Capture the actual implementation under the same state twice, changing only appearance. Never use the PDF’s illustrative photo as evidence of field measurements.

| Gate | Evidence needed |
|---|---|
| V01–V02 | Desktop 1440 × 864 light and dark at the same zoom, both panels open, each panel alone and both closed. Repeat with a long name and no selection |
| V03 | Full-width ribbon both modes, narrow overflow open, edit mode with unsaved work, keyboard focus and disabled permission state |
| V04 | Android light and dark, collapsed/summary/expanded sheet, one-handed edit, landscape, denied location and offline launch |
| V05 | iPhone light and dark, native navigation and sharing, increased type and iPad split view |
| V06 | Other workspaces, reports and launch artwork from the implementation ledger. Include an actual legacy-screen comparison and platform icon masks |

Save captures and a short reference-versus-implementation table under docs/brand/evidence or the project’s existing test-output location. For each difference record the reference page, expected result, observed result, reason, action and retest. Keep source images and sensitive test artefacts out of production. Measure desktop region sizes at the reference viewport. Investigate unexplained deviations greater than 4 CSS px for fixed bars and 8 CSS px for side panels. These are proposed review tolerances. Prioritise accessibility, attribution and operability. Compare layout and contrast separately from variable imagery and system chrome.

A screen passes only when its real actions work and both appearance captures have been reviewed. Check keyboard and touch equivalence, loading, empty, denied and offline cases. If a native build is unavailable, report its visual gate as blocked. Do not substitute a responsive browser screenshot for a native screen.


## 2. Scope and authority

- The final symbol is a grey concrete survey pillar with an engraved cross, orange centre point and orange boundary line. Retain the charcoal mixed-case wordmark and the light, uppercase, full-width **PRECISE BOUNDARIES.** including its full stop. The slogan denotes care in measurement. It must never imply cadastral approval, guaranteed accuracy or registration.
- Treat `brand/Markstone/Markstone-Brand-Guidelines.pdf` and `Source/Markstone-original.png` as visual references. Use the supplied outlined SVG masters for production. They are close vector redraws. Inspect against the reference before rollout. `Source/field-mockup.png` is illustrative only.
- Keep project instructions, legal notices, platform requirements and user changes intact. For visual conflicts with older design notes, implement this brief, record the change and update affected guidance. Explicitly distinguish brand rules from suggested engineering choices such as new file names.
- No modifications to geodesic calculations, coordinate systems, units, rounding, validations, marker provenance, ownership rules, login, permissions, subscription entitlements, APIs, database schema, identifiers, storage keys, saved projects, signing, Firebase project, MapTiler keys or deep links. Never treat a synthetic control point as verified. Preserve local use without a network connection or login.
- Keep third-party marks, map attribution, required safety conventions, user-selected layer colours and customer logos intact. Maintain tenant branding rules. If a screen is deliberately white-labelled, document its exception. No new analytics, tracking, remote fonts or asset CDN.
- Target all implemented clients in one coordinated change. Work on mobile foundations first, then web. A missing Mac, device or API key blocks only the checks that genuinely require it.

## 3. Inventory before editing

Run read-only discovery first. Read `AGENTS.md`, `README.md`, root `plan.md`, `docs/STATUS.md`, `.agents/workflows/markstone.md`, `contracts/README.md`, local instructions in affected directories and the existing design, verification and release notes. Inspect any uncommitted work. Use the active authorised checkout, preserving newer local files. Never reset, clean, stash automatically, merge an old AI Studio export or switch away from local edits. If a branch is appropriate and the tree is clean, use a local `feature/markstone-brand-v1` branch from the intended base. Do not force branch creation.

~~~sh
git status --short --branch
git rev-parse HEAD
git diff --stat
git diff --cached --stat
git ls-files | grep -Ei 'logo|icon|splash|launch|theme|font|manifest|asset|report|print|export|pdf|mail|storyboard|xcassets|workflow|lock$'
rg -n -i 'vitalgeo|markstone|pine|mint|teal|cobalt|245747|2451a6|85dfc1|parcel.svg|fontsource|brand|theme-color' src android/app/src ios/Markstone index.html
rg -n 'Color\\(|UIColor|foregroundStyle|tint\\(|MaterialTheme|ColorScheme|colorResource|#[a-fA-F0-9]{3,8}|rgba?\\(|fillStyle|strokeStyle|fontFamily|font-family' src android/app/src ios/Markstone
~~~

Use equivalent local tooling if unavailable. Inspect ignored local asset directories selectively without opening secrets. Include generated reports, browser metadata, bundled HTML, SVGs, XML, SwiftUI previews, native canvas rendering, CSS utilities, inline style props, portal roots, offline fallbacks, store artwork sources and documentation screenshots. Identify active code using import graphs, the router, native entry points, build targets and runtime inspection. Record retired files separately.

### Repository observations to verify locally

The following were observed on GitHub main during planning. Older status documentation understates the source present. The actual checkout determines paths and scope.

| Client | Evidence and starting points | Migration risk |
|---|---|---|
| Web | Root package.json, React, TypeScript, Vite, Tailwind v4, src/main.tsx, src/index.css, src/App.tsx, src/components/ui/DesignSystem.tsx and ContextMenu.tsx | Cobalt #2451A6, legacy dark blue, Arial mono alias, green #245747 inline favicon and theme colour, selection:text-white and existing font packages |
| Android | android/app/build.gradle.kts, app/src/main/AndroidManifest.xml, java/com/vitalworks/vitalgeo/MainActivity.kt and ui/Workspace.kt under app/src/main | Compose Material 3, MapLibre, inline green schemes, @drawable/parcel launcher. Preserve com.vitalworks.vitalgeo namespace and applicationId. Observed minSdk 26, compile/target 36 and Java 17 |
| iOS | ios/Markstone.xcodeproj, ios/Markstone/MarkstoneApp.swift, FieldMap.swift, Panels.swift, FieldBook.swift, Receiver.swift, Assets.xcassets | SwiftUI and MapKit. Color.pine, .mint and hardcoded map colours. AppIcon.appiconset references universal AppIcon.png. Verify project membership for new sources |
| Shared | contracts/examples, docs/design if present, docs/verification.md, docs/STATUS.md | Preserve fixtures and all interchange semantics. Do not infer that web and mobile offer identical features |

**Deliverables before migration**

1. Create `docs/brand/coverage.csv` with columns `id,platform,target,route_or_entry,component,source,appearance,state,old_reference,new_role,owner,test,evidence,status,exception`. Use one row per independently testable surface and appearance, linked to a state matrix. Generate the list from the checkout and fill in manually rendered paths. Count nested dialogs, menus, canvases, print and failures.
2. Capture clean baselines using project-supported commands and a synthetic workspace. Record platform, OS, rendering scale, locale, viewport, theme, permissions, commit and failed checks before editing. Never include real coordinates, users, API keys, tokens or private exports in evidence.
3. List every old image and colour by purpose. Classify as replace, retain for functional meaning, third-party, user-owned, dormant or unknown. Trace the logical identity of every old VitalGeo string. Change visible obsolete branding only. A compatibility identifier stays unchanged.
4. If a target is absent, record the search and mark it missing. Do not replace it with a new scaffold. Proceed with available targets. Define the denominator for coverage before migration and update it for newly discovered routes.

## 4. Asset intake and ownership

The corrected handoff contains the plan and a populated `brand/Markstone/` tree. Verify `SHA256SUMS` from the extracted handoff root before modifying it using `shasum -a 256 -c SHA256SUMS` or `sha256sum -c SHA256SUMS`. This is a transport check. Keep checksums for the imported sources in the project. Earlier ZIPs with empty font folders are incomplete. Never substitute a downloaded lookalike.

| Source under brand/Markstone | Required use |
|---|---|
| Logos/SVG/Markstone-{layout}-{treatment}.svg and Logos/PNG/Markstone-{layout}-{treatment}.png | Five layouts × four treatments in each format. Use lowercase names such as primary-colour, compact-reverse and symbol-black. See Logos/Markstone-Logo-Guide.png |
| Icons/Android/app/src/main/res and Icons/Android/manifest-attributes.txt | Launcher, round, adaptive, notification and monochrome resources. Google-Play is store-only |
| Icons/iOS/Assets.xcassets/AppIcon.appiconset | Preferred universal set with three appearances. Alternative-All-Sizes is a mutually exclusive fallback. Icon-Composer-Inputs contains source SVGs only |
| Icons/Web/public and Icons/Web/head.html | Site manifest, PNG, SVG and ICO favicons, Apple touch icons, Safari mask and PWA icon set |
| Icons/Masters, Icons/inventory.csv and Icons/Markstone-Icon-Preview.png | Reproduction sources, inventory and visual review. The inventory is relative to Icons. Do not ship this directory wholesale |
| Theme/colours.json, Theme/roles.json, Theme/build.mjs | Palette, light and dark semantic mapping and deterministic generator. Theme/contrast.csv records the automated checks |
| Theme/Web, Theme/Android, Theme/iOS | Pre-generated adapters to merge into the active project. Keep the platform source of truth traceable |
| Fonts/{manrope,inter,dm-mono,montserrat}/ | Original font families and individual OFL.txt notices. Bundle only used faces with matching notices |
| Source/, PDF | Design and review only. Keep outside application and server static asset bundles |

Use the supplied theme generator for colours. For the remaining assets, create a small deterministic asset sync/check script in existing tooling, or `scripts/brand-sync.mjs` with `--check` and explicit write mode. Read a relative-path mapping, reject traversal and unknown targets, validate expected dimensions/alpha/viewBox, reject SVG scripts and external references, track source and output hashes, and avoid overwriting unrelated files. Use reproducible local tooling for conversions. Keep native builds independent of Node at runtime and avoid a required online generation step. A second sync must yield no new diff. If the repository has a resource pipeline, extend it.

Ship only selected assets, font licences and generated platform resources. Do not copy archives, the field photo, raw references, unused weights or both PNG and SVG of every variation into each client. Verify actual release bundle contents. Record master, generated destination, transformation and consumer in `docs/brand/assets.csv`.

## 5. Logo specification

Build one adaptive logo component per client. Suggested interface `MarkstoneLogo(layout, treatment, availableWidth, background, accessibilityLabel, decorative)`. Keep its ratio, reserve layout dimensions and include clear space. Use the supplied artwork as one image. Never typeset a second slogan, apply a CSS tint, use a generic monument glyph, stretch, crop, rotate, add glow or recolour the pillar.

| Layout | Minimum artwork width on web / print | Placement |
|---|---|---|
| Primary | 320 CSS px / 65 mm | Public landing, wide sign-in, report cover, About when space allows |
| Compact | 140 CSS px / 30 mm | App shell, toolbar, narrow login, print title block |
| Stacked | 240 CSS px / 50 mm | Square onboarding panel, social tile and portrait cover with sufficient height |
| Wordmark | 100 CSS px / 22 mm | Restricted footer where the symbol is already visible |
| Symbol | 40 CSS px / 9 mm | Familiar contexts, navigation and equipment marks |
| Micro | Supplied 16 or 32 px | Tiny browser contexts. Use a purpose-built micro asset where the cross collapses |

Use equivalent logical dp/pt as starting minima on phones and inspect at actual density. The width is for artwork alone. For pillar layouts reserve at least one fifth of symbol height on each side. For the standalone wordmark use one fifth of its height as a conservative spacing rule. Measure the available height as well as width. A 50 px collapsed rail cannot hold a 40 px symbol plus two full margins. Use a 32 px micro asset or enlarge its slot. At a 44 px header use compact only if the protected bounds fit. When text is too small, change layout. Do not squeeze.

- Light surfaces use colour. Dark surfaces use reverse. Print stamps and one-colour vinyl use black or white cut-out artwork. Over photos, aerial imagery and maps use an opaque backing and spacing. Never use the app tile as the full header logo.
- For home links supply a single accessible name such as “Markstone home”. A purely decorative duplicate is hidden from assistive technology. Never make the slogan a repeated screen-reader announcement. The full stop aligns with the final e and the P aligns with the M.
- Use Markstone for visible names, without inserting the slogan in the OS label, browser tab, small toolbar or repeated navigation. Keep the platform’s normal app launch experience. No forced splash delay.

## 6. Shared colour and typography contract

Keep the supplied JSON as the source of truth. Add a semantic mapping for light and dark appearances using existing conventions. Map web CSS variables and Tailwind utilities, Compose colours and SwiftUI named colours to the same roles. Use sRGB and opaque colours unless an explicit overlay is intended. Do not raw-replace every old blue or green with orange.

| Primitive | Hex | Purpose |
|---|---|---|
| ink | #191F24 | Wordmark, main text, dark canvas and foreground on orange |
| orange | #FF6500 | Survey point, baseline, high-priority action and selected accents |
| graphite | #393F44 | Pillar shadow, elevated dark panels |
| slate | #44484E | Slogan, secondary light-mode text |
| stone | #898E94 | Concrete face, functional outline on white |
| silver | #D2D5D8 | Cap, decorative separators and dark secondary text |
| paper | #F4F5F6 | Light workspace canvas |
| white | #FFFFFF | Cards, opaque icon background, dark foreground |
| ember | #B44200 | Underlined light-theme links and readable orange text |
| blue | #2354AC | Focus and information, never the default brand fill |
| error | #AD2637 | Error text and destructive controls on light surfaces |
| success | #35662C | Successful operation with a label and check icon |

Preserve #A6ADB2 and #646C75 inside supplied artwork. No teal, mint or pine as brand accents. Use neutral surfaces for most of the UI. Avoid assigning an arbitrary percentage of every screen to orange.

| Semantic role | Light | Dark |
|---|---|---|
| Canvas / panel / primary text | paper / white / ink | ink / graphite / white |
| Secondary / functional outline | slate / slate | silver / silver |
| Navigation / label | ink / white | ink / white |
| Primary action / label / outline | orange / ink / ink | orange / ink / white edge on graphite |
| Secondary action | white with ink text and slate edge | graphite with white text and silver edge |
| Inline link | ember, underlined | white, underlined with orange indicator |
| Active row or tab | ink text, orange stripe and selected icon | white text, orange stripe and selected icon |
| Focus | 3 px blue ring with white separation | white ring plus dark separation, system focus when stronger |
| Error / success / info / warning text | error / success / blue / ember | Use the supplied light tints on ink or graphite |

Contrast on white is 16.63:1 for ink, 9.20:1 for slate, 5.65:1 for ember and 2.95:1 for orange. Ink on orange is 5.63:1. Never pair white text with safety orange. An essential orange-only icon or boundary on white falls below 3:1. Give it an ink outline or a second visible cue. Verify actual composites for hover, pressed, selected, disabled, dark, focus, charts and map underlays. Target WCAG 2.2 AA, 4.5:1 for normal text, 3:1 for large text and essential component graphics. Use words or shapes as well as colour. Do not treat decorative logo contrast as the standard for controls.

| Role | Face and internal name | Web starting scale | Mobile starting scale |
|---|---|---|---|
| Page heading | Manrope 700, Manrope-Bold | 32/40, up to 40/48 for public hero | 26–32 sp / dynamic title |
| Section heading | Manrope 700 | 22/28 | 20–24 sp / title 2 |
| Body | Inter 400, Inter-Regular | 16/24 | 16 sp / dynamic body |
| Actions, table headers | Inter 700, Inter-Bold | 14/20 or 16/24 | 14–16 sp / headline |
| Supporting copy | Inter 400 | 14/20 | 14 sp / subheadline |
| Coordinates, distances, bearings, point IDs | DM Mono 400, DMMono-Regular | 14–16/20–24 | 14–16 sp / scaled monospaced body |
| Slogan | Montserrat 400, Montserrat-Regular | Reference only | Already outlined in logo |

Use local fallback fonts, system sans and monospace. Match supported weights, avoid faux bold and check fallback glyphs for ° ′ ″ ± − ² ³ and non-English place names. Preserve decimal places, axis order, signs, DMS, precision indicators, metre/foot notation and existing locale formatting. Do not turn a coordinate into an ellipsis. Provide wrapping at safe field boundaries or a copyable detail view. Test scaling and narrow widths. Do not rasterise UI text.

### Theme 2.0 implementation sequence

1. Review [the interactive theme example](../../brand/Markstone/Theme/Preview.html) and [integration notes](../../brand/Markstone/Theme/README.md). The static sample uses synthetic records and is separate from the applications. It must never be used as a substitute for real screen migration. The brand retains the original orange and charcoal. Supporting tints, hover, pressed, disabled and dark status colours are new implementation choices.
2. From the repository root run `node brand/Markstone/Theme/build.mjs --check`. Node 18+ is sufficient. The generator validates 30 roles in both appearances and 94 contrast comparisons. To change an approved mapping, edit the JSON inputs, regenerate without --check, review generated diffs and rerun --check. Do not modify generated copies independently. The check validates packaged outputs only. Compare the actual integrated clients in a separate test.
3. Bootstrap application surfaces first, then navigation, typography, shared interaction states, specialist map layers, standalone dialogs and exports. Keep a temporary legacy alias only while migrating its call sites. Track every exception. Delete aliases when there are no remaining dependencies. Do not introduce an additional theme provider or settings screen if the current appearance system suffices.
4. Bind the same role using the reference conventions below. Web variables are prefixed --msb-. Kotlin uses composable colour accessors. Swift uses named colours. Carry over every role in roles.json. This table illustrates the main integrations.

| Intent | Web variable | Kotlin | Swift |
|---|---|---|---|
| Workspace | --msb-canvas | MSBrand.canvas() | MSBrand.canvas |
| Panel | --msb-surface | MSBrand.surface() | MSBrand.surface |
| Primary label | --msb-text | MSBrand.text() | MSBrand.text |
| Main button fill | --msb-action | MSBrand.action() | MSBrand.action |
| Main button label | --msb-on-action | MSBrand.onAction() | MSBrand.onAction |
| Main button border | --msb-action-edge | MSBrand.actionEdge() | MSBrand.actionEdge |
| Selected view | --msb-selected | MSBrand.selected() | MSBrand.selected |
| Links | --msb-link | MSBrand.link() | MSBrand.link |
| Destructive button | --msb-danger | MSBrand.danger() | MSBrand.danger |
| Survey outline | --msb-boundary | MSBrand.boundary() | MSBrand.boundary |

5. Keep navigation charcoal in both appearances. Use white focus on the navigation bar even in light mode. Use a visible contrasting separator around focused buttons. Pair danger with onDanger, disabled with onDisabled, mapPlate with onMapPlate. Use divider for decoration and outline for essential edges. Dark mode uses light status tints on dark panels. The signature orange is unchanged. Never substitute error, warning, success or information text with the brand fill.
6. Verify initial appearance, manual overrides where present, automatic system changes while running, native recreation, overlays, offline restart and stale cached CSS. Save the selected parcel, map camera, focused field, text selection and unsent edits across changes. Print with a controlled light or one-ink theme independent of the active screen appearance.
7. Add an automated gate for missing tokens and contrast drift. Test font fallback, text clipping, platform native overrides, maps and transparent layers on screen. Record actual exceptions and remediate before closing B1–B5.

## 7. Component migration contract

Implement shared primitives before per-screen overrides. Maintain the existing navigation model, compact desktop geometry, mobile safe areas and efficient field workflows. Retain the current square web treatment unless a component requires a different shape. Use a 4-unit spacing rhythm with 8, 12, 16, 24 and 32 increments. Preserve platform navigation and native gestures. Colours and type should agree across clients even when controls differ.

| Family | Apply and verify |
|---|---|
| Shell | Brand slot, account/workspace switcher, top and bottom bars, navigation drawer, breadcrumbs, sidebar, tab bar and collapsed rail. Retain current destination, badges, keyboard order and hit areas |
| Actions | Primary, secondary, text, destructive, icon-only, split, floating, segmented and toolbar buttons. One clear main action per task group, including loading feedback. Keep delete distinct from save |
| Inputs | Text, password, measurement, search, autocomplete, picker, date, coordinate, select, file, text area and validation. Persistent label, helper, required cue, visible units, clear and error states |
| Choices | Switches, radios, checkboxes, sliders, chips, filter pills and selected list items. Use check, position or border in addition to colour. Preserve mixed and read-only states |
| Information | Cards, metrics, accordions, timelines, metadata panels, callouts, step indicators, charts, tooltips and help. Reserve mono for data. Provide text alternatives for charts |
| Data density | Tables, sticky headings, rows, pagination, sort, bulk action, lists, tree views, version comparisons. Align numeric fields, keep selected and focused states distinct, prevent labels obscuring data |
| Overlays | Dialogs, confirmation prompts, menus, context menus, popovers, drawers, sheets and command palette. Preserve dismiss, focus restoration, keyboard and touch equivalents. Avoid clipped portal content |
| Feedback | Empty, permission denied, locked, retry, error boundary, skeleton, progress, toast, snackbar, offline, pending, conflict and synced. Convey status in words. Announce important changes without reading every GPS fix |
| Maps | Zoom, recenter, follow, layers, legend, search, compass, scale, draw, edit, lock, undo, ruler, satellite fallback, bottom sheet, vertex handles, tie and road layers. Preserve visibility and accuracy cues |
| Technical outputs | Report previews, title blocks, print templates, branded PDF, public share, exported images, help and existing email templates. Preserve machine-readable formats and user documents |

Test each applicable control in default, hover or pointer, focused, pressed, selected, busy, disabled, validation failure, read-only and high contrast. Preserve platform keyboard behaviour. Keep interactive field targets at least 48 dp Android and 44 pt iOS, with 44 CSS px preferred on touch web. On dense desktop tools test at least 24 CSS px targets or the applicable spacing exception. Expand hit areas without overlapping nearby controls. Support reduced motion. Do not encode motion as the only signal of a successful save.

## 8. Android implementation

1. Inspect `android/app/src/main/`, active variants, themes in `res/values*`, launcher resource overlays, manifest, Compose previews, `MainActivity.kt`, `ui/Workspace.kt` and all Kotlin renderers. Record any differences from the observed package. Keep legacy identifiers, Gradle property names and map configuration.
2. In the existing UI package add or extend `ui/theme/MarkstoneTheme.kt`, typography, scheme and semantic role definitions. Replace the colour construction in MainActivity with a single theme wrapping Workspace. Preserve edge-to-edge handling. Provide explicit light and dark Material 3 schemes for surfaces, outlines, on-colours, inverse surfaces, errors and containers. Avoid dynamic wallpaper colours replacing brand assets.
3. Separate text tint from filled-button colour. Choose a readable general Material primary for text/icons, such as Ember on white. Use an explicit orange container and ink content in the branded filled button. Review disabled content, status/navigation bars, splash transition and system icon visibility. Map custom colours via immutable theme properties. Do not tint multicolour artwork through Compose Icon defaults.
4. Place licensed face resources under `res/font/` with lowercase identifiers such as `manrope_bold.ttf`, `inter_regular.ttf`, `inter_bold.ttf`, `dm_mono_regular.ttf`. Bind real weights through FontFamily and named Material styles. Add licence files to the existing notices mechanism. Do not package Montserrat solely for the outlined logo.
5. Render logos with Compose Image and Fit. Use tested vector drawables or lossless density-specific raster resources generated from supplied masters. Resolve transforms and SVG features during conversion. Compare holes in letters and cross alignment. Mark decorative images with null content descriptions. Test TalkBack navigation.
6. Merge the supplied icon resources and theme values separately. Use the notification drawable only for existing notifications. Migrate the launcher from `@drawable/parcel` to a new `@mipmap/ic_launcher` and matching round reference. Keep old resources until all non-launcher uses are accounted for. Use a white background, the transparent 432 px foreground with existing padding and a separate monochrome alpha layer. Use `mipmap-anydpi-v26` adaptive XML and `mipmap-anydpi-v33` for monochrome support. Supply both round and normal names or point both attributes to one tested adaptive icon. Ensure matching resource names on all supported levels.
7. For raster layers use drawable density buckets of 108, 162, 216, 324 and 432 px for mdpi through xxxhdpi. Keep the full 108 dp canvas and inspect the central safe region through circle, squircle, rounded square and themed masks. Never use the PWA maskable or opaque store tile as the adaptive foreground. Only supply legacy 48/72/96/144/192 px launcher fallbacks when supported configurations need them. Keep the 512 px store artwork outside runtime assets.
8. Check launch theme across Android versions, notification small icon if notifications already exist, shortcuts, widgets and recent-task presentation. Check ic_stat_markstone against the system status bar. No repeated wordmark on the Android system splash. Test cold and warm launch without flashes or delays.
9. Inspect MapLibre style recreation, Canvas, offline field grid, plot list, point capture, accuracy, edit/review, exclusions, settings, import/export, saved drafts and any additional discovered modules. Apply map roles after style reload. Keep camera, overlays and draft state on rotation and theme changes. No-network use must remain possible.
10. Run JVM tests, lint, debug build and available device tests. Inspect the merged manifest, packaged resources, launcher and themed launcher on supported emulators. Test an upgrade over the previous compatible test build without clearing app storage. Record unverified device cases.

## 9. iOS and iPadOS implementation

1. Inspect `ios/Markstone.xcodeproj`, shared scheme, project build settings, package targets, `ios/Markstone/Assets.xcassets`, `MarkstoneApp.swift`, `Panels.swift`, `FieldMap.swift`, `FieldBook.swift` and `Receiver.swift`. Keep signing team, deployment target, entitlements, privacy manifest, bundle ID and application container unchanged.
2. Create named sRGB colour sets with Any and Dark values, with high-contrast variants where needed. Add `Brand.swift`, `BrandTypography.swift` and `MarkstoneLogo.swift` or equivalent existing theme files to the application target. Verify target membership and build phases. Keep SwiftUI, resources and UIKit out of portable SurveyCore.
3. Replace `Color.pine`, mint tint and hardcoded fills by usage. Set a readable global accent for text and links. Implement filled action styling with orange background and ink labels. Check navigation titles, focus, toolbar actions, segmented controls, tab icons, sheets, disabled rows and destructive alerts. Respect system accessibility settings and native interaction conventions.
4. Add light and reverse logos as original-rendering image sets, using supported vector assets or @1x/@2x/@3x rasters. Inspect vector conversion and use `.renderingMode(.original)` and scaled-to-fit. Use a meaningful accessibility label only when needed. Keep slogan artwork out of narrow navigation titles.
5. Merge the supplied universal AppIcon.appiconset into the existing asset catalogue. Default AppIcon.png is opaque RGB. AppIcon-dark.png requires its transparent plate and AppIcon-tinted.png must stay greyscale. Keep all three appearance entries for a compatible Xcode target. Never flatten the dark asset. Check settings, launch, home screen and Spotlight. Add MSBrand.xcassets and MSBrand.swift separately. Avoid selecting both app icon sets. Preserve the original minimum OS and project settings.
6. Register the four active fonts through UIAppFonts in the actual target Info.plist configuration, or an equivalent supported app registration path. Include resources once. Verify PostScript names at runtime, scale through Font.custom relativeTo text styles and use dynamic fallbacks. Check large accessibility text, bold text and actual glyph rendering.
7. Inspect existing launch assets or generated launch configuration and the first usable screen for a consistent background. Avoid duplicate splash UI. Verify MapKit overlays and annotations, field grid, sheets, Forms, receiver and location prompts, imports, archive, units, sharing and draft review. Support portrait, landscape, split view and compact width. Test VoiceOver and accessible map alternatives.
8. Run Swift package tests separately from Xcode builds. Portable tests do not establish app target or UI correctness. If the shared scheme still lacks UI tests, add focused tests consistent with the project or capture a reproducible simulator walkthrough. Record missing hardware, signing and toolchain checks separately.

## 10. Web implementation

1. Trace `src/main.tsx` into `src/App.tsx`, public/authenticated layouts, route registry, portal roots, server-rendered HTML and embeds. Inventory every workspace and tab by actual registration, including direct deep links and permission variants. Keep route IDs, URL parameters, hosting base path and auth flow.
2. Replace the inline green data favicon and #245747 in `index.html`. Merge Icons/Web/public into public, preserving icons/ relative to site.webmanifest. Adapt Icons/Web/head.html for the actual deployment prefix. Link favicon.ico, 16/32 px icons, 180 px Apple touch and a single manifest. Preserve existing manifest identity, start URL, scope, language, display mode, shortcuts and installation semantics. Merge supplied icons, theme and background using paths relative to the final manifest location. Use charcoal for dark chrome and an appropriate tested light theme. Preserve launch and viewport settings.
3. Check title, metadata, Open Graph, social preview images, share cards and pinned browser assets. Use a correctly spaced primary logo on a neutral surface for a wide social preview, never a screenshot of private data. Test actual public asset URLs, MIME types and base paths in the built app. Update existing service-worker asset lists/cache versions without purging user data or unsent changes. Do not add a service worker solely for branding.
4. In `src/index.css`, preserve Tailwind v4 integration, existing theme selector, breakpoints, layout dimensions and utility generation. Add primitives and semantic aliases, then update existing @theme mappings. Avoid name recursion, unresolved CSS variables and duplicate palette definitions. Split `--ms-brand` use into action fill, on-action, link, focus and selected states before removing aliases. Audit `text-white`, `selection:text-white`, hover styles, active rail, dark variants, gradients and hardcoded SVG fills. Inspect computed styles.
5. Self-host Manrope 700, Inter 400/700 and DM Mono 400. Use packaged local TTF or validated WOFF2 conversion with preserved licences, real weight descriptors and font-display swap. Ensure proper fallback width, offline loading and no render jump. Replace Arial mono aliases. Trace Bricolage Grotesque and IBM Plex dependencies and remove only if verified unused, with the existing package manager and lockfile. Avoid unrelated dependency changes.
6. Add a typed reusable `src/components/ui/MarkstoneLogo.tsx` or equivalent. Use static asset maps and explicit dimensions. Base layout choice on actual slot dimensions. Ensure correct theme before first paint. Migrate `DesignSystem.tsx`, `ContextMenu.tsx`, InfoHint, buttons, badges, banners, headers, cards, inputs and shared overlay primitives first. Retain existing accessible behaviour and info-hint dismissal. Test portals outside the app root.
7. Work through the surface matrix below. Remove component overrides that defeat the new system. Recheck filters, table sticky columns, long names, mobile panes and map actions in constrained split layouts.
8. Run type checks, all tests, production build and local preview. Inspect generated assets, offline fallback, direct route reload, stale favicon, web font network trace, keyboard navigation and console errors. Use the existing browser harness if available. Never run `deploy:web` or `deploy:web:preview` as a verification step.

### Web route and module sweep

The following groups seed the ledger. Confirm each entry and expand it with any additional components in the checkout.

| Batch | Screens and nested states |
|---|---|
| W1 Public and identity | PublicLandingSurface, account modal, login, registration, password recovery, workspace switch, invitations, error boundary, privacy/help and access-denied views |
| W2 Shell and business | App, NavigationOverlays, SurveyDashboardWorkspace, ProjectsClientsWorkspace, ProjectDetailWorkspace, ClientDetailWorkspace, PropertiesWorkspace, search and recent activity |
| W3 Survey and land | LandRegisterWorkspace, SurveyRecordWorkspace, SurveyPointsWorkspace, FieldCaptureWorkspace, Primary Markstone ties, Land Board panels, coordinate entry and device errors |
| W4 Map Explorer | SatelliteGisMap, SatellitePlaceSearch, ParcelVectorCanvas, MapLayersWorkspace, GIS ribbon, parcel drawer, inspector, layer menus, roads, overlays, offline packs, provider failure and full-screen modes |
| W5 Engineering | BoundaryEditorPanel, SubdivisionWorkspace, CogoToolsWorkspace, SurfacesWorkspace, measurements, lock states, snapping, setbacks, overlap and closure feedback |
| W6 Data lifecycle | ImportPreviewModal, documents library, ReviewWorkspace, QualitySyncWorkspace, conflict history, reports hub, print, downloads, existing share links and export dialogs |
| W7 Administration | Settings, team, roles, SaaS operations, subscription and billing, developer console, GIS/API tools, integration settings, notifications and audit views |

## 11. Geospatial and output rules

- Define renderer-independent roles for selected, adjacent, observed, editable draft, saved, excluded hole, proposed subdivision, tie, control point, road reserve, warning, live position and accuracy radius. Map them into existing web Google Maps and vector rendering, Android MapLibre and SwiftUI MapKit/Canvas. Keep data-driven or user-specified styles intact.
- Selected plot uses a thin orange centre stroke over a wider ink casing on light maps. Add a white outer halo on imagery where needed. Start at 2/4/6 logical units and test at multiple zoom levels. Use low-opacity fills so roads and imagery remain visible. Show neighbouring boundaries in contrasting neutral strokes. Differentiate drafts with dashes, exclusions with patterns and labelled handles, ties with distinct endpoint symbols. Match legends exactly. Never imply legal authority by a brand colour or icon.
- Preserve required layer conventions, road widths, snap radius, touch hit tests, vertex identity, polygon winding and z-order. Use the brand pillar in product identity. A real map station must show its actual identity and provenance. Never show the brand pillar on every GPS point. Provide an equivalent list or inspector action for map-only interactions.
- Check overlays on satellite, roads, hybrid, terrain, grid and offline fallback where implemented. Inspect high-density points, one-handed use, full screen, landscape, collapsed panes, large text and location permission denied. Keep north arrow, attribution and legal notices visible. Never style over provider logos.
- For existing human-readable reports use primary on an adequately sized cover and compact in title blocks. Keep margins, map scale, paper size, line weights, survey signatures, disclaimers, legends, approval status and page breaks. Start at 11 pt body, 15 pt leading, 9 pt captions. Use black masters for one-ink output and 100% K for fine text when supported. Proof A4 and existing plan sizes at 100%, colour and greyscale. Embed permitted fonts or fall back cleanly.
- Do not insert logos, slogans, watermarks, new fields or modified strings into exchange payloads, XML schemas, backups, signed artifacts, observations, CSV, GeoJSON, KML, DXF, shapefiles or their metadata. Respect existing explicit plot layouts. Never rewrite historical reports or customer templates. Preserve all legal text and output redaction.

## 12. Verification sequence

Use the project’s installed toolchain and lockfiles. Record versions and exit codes. Confirm that task names and directories exist before running. Use a separate test profile with synthetic data and no production credentials. Run the baseline and repeat after migration. If a check fails, isolate it, fix regressions at the shared source, rerun affected tests and then the full set. Never weaken a test, hide an error, clear user storage or silently approve all changed snapshots.

### Android

~~~sh
cd android
./gradlew :app:tasks --all
./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
# On a connected test emulator or authorised test handset, if this task exists
./gradlew :app:connectedDebugAndroidTest
~~~

Use the existing wrapper or documented compatible Gradle if no wrapper is tracked. Check API 26, a modern system splash, and API 33+ themed icons including the current target API where available. Inspect light/dark, 1× and 2× font scale, phone/tablet, circle/squircle masks, gesture insets, TalkBack and airplane mode.

### iOS

~~~sh
cd ios
swift test
xcodebuild -list -project Markstone.xcodeproj
xcodebuild -project Markstone.xcodeproj -scheme Markstone -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
xcrun simctl list devices available
~~~

Use the actual scheme and available simulator UDID for a launch and for tests if configured. Test the minimum supported iOS version and a current simulator when installed. Include compact iPhone, larger iPhone, iPad split view, VoiceOver, maximum accessibility type, increased contrast, light/dark, reduced motion and cold launch offline. A simulator build alone is insufficient for visual acceptance.

### Web

From the repository root, select the existing dependency manager. For a tracked package-lock use `npm ci`. For a tracked Bun lock and a Bun-based project use `bun install --frozen-lockfile`. Follow project instructions if several lockfiles exist. Do not create a competing lockfile. With scripts as observed on main, run the equivalent of the following using the selected manager.

~~~sh
npm run lint
npm run test
npm run build
npm run preview
~~~

The observed lint script is TypeScript checking. Report it accurately. Run any existing browser tests and accessibility checks separately. Verify synthetic local preview routes in available Chromium, Firefox and WebKit at 320, 390, 768, 1024, 1440 and 1920 CSS px including 200% zoom, reduced motion, keyboard-only, touch and dark mode. Verify no unintentional page-wide overflow. Keep two-dimensional GIS and data-grid scrolling deliberate and reachable.

### Acceptance scenarios

| ID | Procedure | Required evidence |
|---|---|---|
| QA01 | Compare primary, compact, stacked, reverse, mono and micro assets against the approved reference at minimum sizes | No clipping, distortion, duplicate slogan, missing full stop or poor visibility. Documented differences limited to supplied redraws |
| QA02 | Run asset checks twice, resolve manifest URLs, test native resource names, inspect packaged fonts and notices | All references resolve. Expected face and weight render. Second generation has zero drift |
| QA03 | Clean install and compatible upgrade on test devices. Inspect browser favicon, home screen, app switcher, splash and shortcuts | Correct pillar and dot, safe masks, no old icon after normal refresh, no changed app identity or lost drafts |
| QA04 | Open offline, permit and deny GPS, create or import an indicative plot, save locally, restart, resume and export | Local access survives. States clearly distinguish unreviewed, saved, pending and synced. No new network or sign-in dependency |
| QA05 | Where supported import contracts/examples/two-fields.json, inspect, edit a draft, undo, reopen and export | Compare with existing tests. iOS README reference is two parts, one exclusion, 12 corners, 21,540.88 m² net and 887.58 m outer. Keep the saved revision distinct. No metric or topology change |
| QA06 | Inspect open/closed rings, hole, invalid geometry, duplicate vertex, control point and road overlap where implemented | Existing validation results, tie provenance, error text and required visual distinctions survive |
| QA07 | Pan, zoom, follow, place points, toggle layers, switch appearance, open inspector and trigger provider failure | No lost camera, hidden actions, missing attribution or inaccessible selection. Synthetic controls remain distinguishable |
| QA08 | Exercise navigation, permissions, all menus, overlays, forms, tables, filtering and async outcomes by role | Keyboard, pointer and screen reader operation preserved. No unexpected business or permission changes |
| QA09 | Measure all meaningful foreground/background pairs, inspect focus, disabled controls, forced colours, large type and greyscale | Machine-readable contrast results plus manual evidence for overlays. No colour-only communication |
| QA10 | Print or preview reports and compare exchange files before and after | Human-facing artwork present, plots to scale, numerical values unchanged, identical machine semantics after accounting for legitimate timestamps and IDs |
| QA11 | Compare startup, build size, loaded font faces, network requests, layout shift and map interaction against baseline | Record actual deltas. Investigate regressions, remove redundant assets and confirm no third-party font traffic |
| QA12 | Repeat repository scan and inspect final diff including generated assets | Zero unexplained legacy brand references, no secret or customer data, no unrelated changes, no stale active design examples |

### Repeatable safeguards

- Add tests in the existing suites for logo layout selection immediately above and below thresholds, theme flips, correct alt text, fallback behaviour, token parity and measured contrast. Test brand resources without Google Maps credentials. Native tests should check resource loading, theme changes and state restoration.
- Add a static brand check in the project’s normal verification path. Validate SVG and image inventory, minimum sizes, icon transparency, Android XML references, Apple asset filenames and font registration, licence presence and absence of broken paths. Reject new legacy identity colours in owned UI outside an explicit, explained allowlist. Do not fail on third-party, test or historic data by substring alone.
- Compare screenshots at the same viewport and fixture. Mask unstable live imagery or use deterministic offline layers. Review typography, edges, overflow, contrast and state changes manually before updating visual baselines. Store evidence using `platform/screen/theme-size-state` names. Never upload private screenshots.
- Use PASS, FAIL, BLOCKED, NOT RUN and N/A. N/A requires proof of absence or an explained exclusion. BLOCKED and NOT RUN stay in the denominator. Calculate verified coverage per platform as PASS divided by applicable rows. Report baseline failures separately. Do not claim 100% while applicable rows remain unchecked.

## 13. Delivery and rollback

| Checkpoint | Deliverable | Exit condition |
|---|---|---|
| B0 | Inventory and baseline | Active paths, existing failures, screen list and protected edits recorded |
| B1 | Master assets, notices, semantic mappings and validation | Correct files, repeatable sync and contrast tests pass |
| B2 | Android theme, icon, controls and field surfaces | Build, lint, applicable tests and visual checks recorded |
| B3 | iOS assets, SwiftUI theme, controls and MapKit | Package, target build and simulator evidence recorded separately |
| B4 | Web theme, application shell, routes, metadata and PWA | Production build, automated checks and browser matrix recorded |
| B5 | Cross-client GIS, document output and cleanup | Synthetic parity, accessible controls, legacy exceptions and performance reviewed |
| B6 | Handover | All applicable checks pass or unresolved gates clearly reported. No distribution without separate authority |

Keep each checkpoint reviewable. Isolate source assets, platform changes and cleanup in separate diffs. Remove unused assets only after scanning code, build settings, manifest, dynamic lookups, snapshots and packaged outputs. Retain the existing root delivery plan. Update relevant design documentation, cross-links and the implementation ledger using actual outcomes. Avoid editing unrelated status entries.

If a regression occurs, restore only the affected change set from the recorded pre-change version, preserving user modifications. Roll back the related semantic mapping, theme, asset references and generated resources together. Keep identifiers, caches containing user data and storage contracts intact. For a broken web asset cache, restore compatible asset URLs and update only the owned static cache version. Rebuild, relaunch and recheck offline drafts after rollback. Never use hard reset, mass deletion, uninstall-with-data-loss or force push.

Add V01–V06 evidence to the corresponding checkpoints. Require both functional QA and visual sign-off for the affected client.

### Required final response from Gemini

1. Give the base SHA, active branch, platforms and source locations changed. Summarise asset additions, replaced references and consciously retained identifiers.
2. Return links or paths to `docs/brand/coverage.csv`, `docs/brand/assets.csv`, `docs/brand/verification.md` and the synthetic visual comparison folder. Include token mappings and a short contributor guide for adding a branded component.
3. Report per-platform counts of applicable, passed, failed, blocked and untested checks. List exact commands, toolchain versions, test counts, devices and preview results. Separate build success from UI verification.
4. State any deviations from the guide, unresolved dependencies, performance changes and rollback steps. Mark each platform ready for review or blocked. No fabricated test passes or deployment claims.

## 14. Implementation references

- [Markstone repository](https://github.com/socaya/markstone) and [supplied identity manual](../../brand/Markstone/Markstone-Brand-Guidelines.pdf)
- [Android adaptive icon guidance](https://developer.android.com/develop/ui/compose/system/icon_design_adaptive)
- [Apple app icons](https://developer.apple.com/design/human-interface-guidelines/app-icons)
- [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

## 15. Full Gemini instruction

Copy this complete block into Gemini after opening the repository in Google Antigravity.

~~~text
Implement the Markstone brand refresh in this existing Antigravity repository. Work as the responsible web, Android and iOS engineer. Execute the changes, test, fix regressions and hand over evidence. A proposal or a theme demonstration alone does not complete this assignment.

FIRST VISUAL TARGET
Open docs/brand/reference/Markstone-Theme-Review.pdf and inspect all five pages. Use docs/brand/plan.md as the implementation contract. If the user provided a standalone Markdown file instead, use that file and the attached PDF. Follow its written screen targets when a reference is missing and log any visual comparison that remains blocked.
Build the real light and dark desktop Map Explorer, compact GIS ribbon, independent side panels, map focus mode, Android field screen and iOS field screen. Reuse the existing map, actions, roles and data. Never use the screenshot as a UI or add mock controls. Prioritise a usable map and reversible editing. Keep user settings and platform conventions.
Capture the selected-parcel view in both themes at 1440 × 864 and the native equivalent of the 414 × 870 reference. Compare geometry, active state, actions, map contrast and responsive behaviour against pages 1–5. Record V01–V06 separately from QA01–QA12. Fix visible discrepancies and rerun affected checks.

READ AND PROTECT
1. Locate the supplied 2.1 bundle using START-HERE.md and docs/brand/plan.md. If it is staged separately, verify its SHA256SUMS in staging first. Inspect the active branch, git status, diffs, AGENTS.md, workflow instructions, README, root delivery plan and status ledger. Merge supplied docs/brand and brand/Markstone into the checkout by path. Preserve the existing root plan.md, unrelated files, newer work and local changes. Use the supplied plan including sections 1A–1E as the detailed specification through B0–B6. Record any local divergence. Never unpack obsolete ZIPs over the repository.
2. Read brand/Markstone/Markstone-Brand-Guidelines.pdf, Theme/README.md and Icons/README.md. Inspect the logo and icon preview sheets and Theme/Preview.html. Run node brand/Markstone/Theme/build.mjs --check. Treat the 2.1 plan as the authority for file locations. Use only the supplied masters. Keep the original exact logo spelling, regular uppercase slogan PRECISE BOUNDARIES. with its final period, spacing and physical survey pillar. No teal, pine, mint or cobalt brand accents.
3. Inspect real routes, shared components, native views, portals, maps, assets, offline states, reports, help, print outputs, metadata and store source images. Create the coverage and asset ledgers before edits. Record the current tests and synthetic visual baseline. Classify exceptions including legal marks, provider attribution, user map colours, data symbols and tenant rules.

IMPLEMENT IN SMALL CHECKPOINTS
4. Integrate Theme/colours.json and Theme/roles.json as the shared two-mode specification. Keep the generator deterministic. Use the supplied CSS, Android XML/Kotlin and Swift/asset catalogue as adapters. Resolve any package changes in the generation source before regenerating. Map every role to existing theme APIs. Keep explicit user choice and system appearance, including startup and native configuration changes. Audit actual rendered contrast. Orange buttons take charcoal labels. Use Ember for light-theme links, high-contrast focus, text-plus-icon status and separate destructive actions. Install local Manrope Bold, Inter Regular and Bold, DM Mono Regular with corresponding licences. Use supplied outlined lettering for the logo. Never fetch fonts at runtime.
5. Implement responsive logo selection, spacing, accessible names and shared primitives first. Apply them to every discovered screen and its failure, loading, disabled, empty, focus, pressed, selected, validation and permission states. Cover the entire component table and W1–W7 matrix in the plan. Keep UI density useful and touch targets accessible. Preserve navigation and platform conventions.
6. Android first. Merge Icons/Android/app/src/main/res and Theme/Android/res into the existing app resources, handling collisions. Wire launcher and round references, themed artwork, splash and applicable notification resources. Integrate MSBrand.kt, Material 3 schemes, typography, controls, MapLibre and Canvas overlays throughout. Preserve applicationId, namespace, signing and install continuity.
7. iOS and iPadOS. Install one AppIcon set from Icons/iOS/Assets.xcassets in the existing catalogue. Preserve default RGB, transparent dark and greyscale tinted assets. Add Theme/iOS/MSBrand.xcassets and MSBrand.swift to the correct app target. Wire named colours, scalable type, launch, navigation, sheets, native inputs, SwiftUI and MapKit. Preserve identifiers, entitlements and the portable core.
8. Web. Integrate Theme/Web/markstone.css with the existing React and Tailwind theme. Migrate utilities and direct styles by intent. Replace old inline favicons and metadata. Merge Icons/Web/public and head.html with existing manifest, base path and safe static caching. Test direct navigation and offline restart. Apply branding to all public, signed-in, admin, technical and error surfaces, overlays, GIS tools and human-facing documents.
9. Verify maps with light and dark imagery, grids and offline fallbacks. Keep all geodetic computations, geometry, angular and linear precision, observation provenance, permissions, saved drafts, existing data contracts, offline storage and customer documents unchanged. Never imply official verification from a logo, synthetic marker or GPS fix. Never delete or reset data. Avoid unrelated feature changes.

PROVE AND REPORT
10. Run the full verification sequence and QA01–QA12 from the plan. Check uploaded artwork references, launcher masks, native target membership, dark mode, accessibility, report printing and synthetic workflow parity. Run all available builds, type checks, lint, tests and local previews. Fix introduced defects and rerun. Inspect the actual client, not only the included demo. If tools, credentials or devices are missing, mark only affected checks blocked and continue independent work. No fabricated evidence or silent snapshot acceptance.
11. Update docs/brand/coverage.csv, assets.csv and verification.md. Return exact commands, target versions, counts, changed paths, screenshots using synthetic records, before/after results, exceptions, outstanding hardware checks and rollback instructions. Report each platform separately. Require all applicable checks to pass for an unqualified completion claim.
12. Remain local. Do not publish, push, deploy, change signing, access production services, discard edits or add new tracking. Do not pause for routine implementation choices. If a material collision cannot be safely resolved, isolate it and continue all unaffected work. Begin with discovery now.
~~~
