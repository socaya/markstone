# Markstone App
## Android design and development guide for Gemini in Antigravity

**Land mapping & measurement** · Vitalworks Limited · Edition 1.0 · 29 December 2026

Use this guide to build a field tool that someone can operate outdoors with one hand. The owner should be able to stand at a marker, understand the quality of the reading, record a corner, check the boundary and save it on the phone. The first test is whether they can do that without an account, mobile data or a manual.

**Primary deliverable for Gemini** — a working increment to the existing native Android application, with device evidence where available. The companion `plan.md` defines the complete product, identifiers and longer-term engineering requirements. `docs/STATUS.md` records the actual build. `docs/Markstone_App_Design.pdf` illustrates proposed screens with synthetic data. The design sheets show the intended experience. Treat the running build as the authority on implementation status.

## 1. Scope

Read [the root plan](../plan.md) and [workflow](../.agents/workflows/markstone.md) first. This workbook guides a future integration of the Android reference. Its file-level observations apply only if that source is available. No Android code or signing assets are included here. In a fresh checkout follow the [Android bootstrap](android.md). Run Gradle commands from the Android build root after it exists. Keep the public repository free of operational secrets and private records.

### Identity and compatibility

| Surface | Decision |
|---|---|
| Android launcher, project title, support and reports | **Markstone App** |
| Compact wordmark and conversational references | **Markstone** |
| Product descriptor | **Land mapping & measurement** |
| Repository | `socaya/markstone`. Inspect the actual remote first. No repository creation is implied by this guide. |
| Android identity | Retain `com.vitalworks.vitalgeo`, the installed signing lineage, existing database name, record IDs and compatible export fields. Changing visible text needs no data migration. |
| Map configuration | Prefer `MARKSTONE_MAPTILER_KEY`. Preserve the legacy property as a fallback. Never commit a real key. |
| Icon | Use the M and survey marker shown in the app resources as the working mark. Test circular and rounded-square masks, monochrome launcher treatment and legibility at small sizes. |
| Release wording | Use “indicative measurement” and “proposed subdivision” where appropriate. Avoid promises about official boundaries or centimetre accuracy. |

Before a commercial launch, confirm name clearance, store-listing availability, map licences and any regulated professional claims with the owner. A fresh debug key can prevent installation over a prior debug build even when the package ID is unchanged. Use an isolated test device or compatible signing configuration. Preserve the old installation if it contains any unique observations.

## 2. Understand the existing product before designing

Follow the code from a tap to the stored record. Find the concrete behaviour before changing it. The paths below are relative to `app/src/main/java/com/vitalworks/vitalgeo/`. Reconcile them against any later refactor.

| Current entry point | Decision for the next increment | Acceptance evidence |
|---|---|---|
| `MainActivity.kt` and `ui/Workspace.kt` | Extract one theme and a responsive application shell. Preserve the four destinations. Move location orchestration away from screen rendering in small, tested changes. | Rotate or resize during a draft without a second listener, lost selection or extra mark. |
| `ui/FieldMap.kt` | Separate camera state, base style and overlay drawing. Reuse rendering objects. Keep attribution visible. | Switch layers and compare the exact original coordinates and zoom. |
| `ui/Panels.kt` | Make every ring and point reachable in Review. Separate guidance from the primary button. Persist preference changes. | Correct a marker without a map gesture and restore the earlier observation. |
| `FieldModel.kt` | The current draft changes before its queued write finishes. Expose pending, committed and failed revisions. Bound the write queue and let a failed write be retried. | Cancel or interrupt a write. Never show a false save confirmation or lose a previously confirmed edit. |
| `data/FieldStore.kt` and `data/Codec.kt` | Retain existing SQLite records and original samples. Add a tested migration before changing schema. Freeze one revision for every export. | Migrate an old fixture, reopen and compare IDs, coordinates, holes, source types and totals. |
| `field/PhoneGps.kt` and `field/Capture.kt` | Keep fresh, monotonic readings and capture sessions isolated. Make rejection reasons and the inlier count inspectable. | Replay stale, duplicated, simulated, drifting and consistently biased tracks. |
| `field/Survey.kt` | Reuse validated geodesic measurements. Extend edits to a selected ring and surface the problem coordinate for invalid shapes. | Invalid topology suppresses final totals. A hole is subtracted once. |

**First observation exercise.** Start without internet. Enter three corners, deny location access, rotate, add a fourth, save, reopen and export. Write down each confusing label, lost state or point where the user has no next action. Attach technical evidence to the corresponding issue. Keep the working paths intact while correcting the failures.

## 3. Visual language

### 3.1 Design for the map

Give most of the usable field screen to the boundary. Make the visible plot and the next action the strongest elements. Keep brand identification small during capture. On an empty workspace show the regional overview and a sentence explaining how to start. With a draft, restore its camera and active part. Use one map surface and one bottom sheet. Avoid nested cards, floating decorations, unsolicited tutorials and dashboard statistics above the map.

Give the map a quiet, warm background. The selected outline and numbered corners must remain readable on aerial images, light grids and dark terrain. Use a white edge halo and adjust the halo for snow, glare or very light tiles. Render source differences with line pattern and label, as well as colour. Never put translucent text directly over unpredictable imagery.

### 3.2 Colour and dimensions

These are design defaults. Validate the final foreground/background pairs in the running themes. Keep the map palette separate from general Material colour roles.

| Role | Light | Dark | Use |
|---|---|---|---|
| Brand action / text on action | `#00634F` / `#FFFFFF` | `#85DFC1` / `#00382C` | Main action and focused state |
| Canvas / ink | `#F1F5F0` / `#122E26` | `#0E1B18` / `#E6F2EB` | Page background and primary text |
| Surface / secondary text | `#FAFCF9` / `#52675E` | `#11221E` / `#B5C9C0` | Sheets, lists and supporting labels |
| Selection / text | `#D4F4E4` / `#074A39` | `#154C3E` / `#BBF6DC` | Selected mode, tabs and current ring |
| Caution / text | `#FFF0CC` / `#674400` | `#493300` / `#FFE2A1` | Weak fix or incomplete transfer |
| Blocking error / text | `#FFE5E1` / `#8E201B` | `#551A18` / `#FFDAD6` | Invalid shape or failed storage |

Use the platform sans family and tabular numerals. Titles 22–24 sp, dominant area 28–32 sp, controls 16 sp, supporting text 14 sp, compact labels 12 sp minimum. Respect system scaling. Keep units attached to their value and use consistent grouping. Distinguish a display rounded for convenience from the full stored precision.

Use 4 dp increments. Start with 16 dp margins, 8 dp related spacing, 16 dp between groups and 24 dp between sections. Use 16 dp corner radii on primary controls, 24 dp on sheets and circles for individual map tools. Reserve elevation for overlapping surfaces. Keep touch targets at least 48 × 48 dp, the main capture action at least 56 dp high and independent targets separated. Aim for 4.5:1 text contrast and 3:1 for essential graphical controls. Test in bright light.

### 3.3 Layout behaviour

| Available window | Layout rule |
|---|---|
| Compact, below 600 dp wide | Four labelled bottom destinations. Map above a collapsible sheet. Keep one action visible when the sheet is collapsed. |
| Medium, 600–839 dp | Use a rail if vertical space permits. In a short landscape window, place controls beside the map. Keep the field action reachable when the keyboard opens. |
| Expanded, 840 dp and wider | Rail, flexible map and a 320–400 dp inspector. Plots uses a list beside the selected record. Preserve selection while resizing. |
| Large screen, foldable or multi-window | Do not force a desktop layout on a narrow pane. Respect the hinge and insets. Keep the main action and its supporting data on one side. |
| 200% text, small height or keyboard visible | Allow control rows to stack and body content to scroll. Keep the focused field visible. Never crop coordinates or cover a destructive confirmation. |

Use small transitions that explain a change, such as a selected row focusing its vertex. Honour reduced motion. Never recenter the map on every fix after the operator pans away. Provide a visible “Follow position” action.

## 4. Design the core journey

### Field · capture the next corner

The compact header holds the wordmark, a new-plot action and Save. The map shows the active layer, north, scale, numbered corners, the live position circle, fit and locate. Favour a single layers button and an overflow sheet for less common tools. Keep undo and redo together. When the plot cannot yet be saved, show the reason where the person is already looking.

The lower panel names the current plot, current part, point count and the most useful measurement. Use a segmented selector for **GPS**, **Draw** and **Enter**. Each selection changes the action and explains what happens. A GPS tap adds the current qualified observation. Draw adds a traced point only after deliberate map input. Enter opens labelled latitude and longitude fields. Separate the instruction “Tap the map to add a corner” from the button “Review boundary”.

| Condition | Visible message | Available action |
|---|---|---|
| No location permission | “Use your location to mark a corner.” | Start GPS, Draw or Enter |
| Approximate only | “Precise location is off. You can still enter coordinates.” | Open settings or Enter |
| First samples | “Hold still over the marker. 4 of 6 readings.” | Stop. Keep marking disabled until every check passes. |
| Enough samples and quality accepted | “Ready to mark. Last estimated radius 3.2 m.” | Mark corner 4 |
| Signal lost or too old | “Waiting for a fresh position.” | Retry or switch method. Disable the previous action immediately. |
| Drift or weak fix | “Readings are moving. Stay still or try a clearer view.” | Keep waiting, inspect details or cancel |
| Three valid points | “Estimated area” with perimeter and a preview closing edge | Add another point or Review boundary |
| Crossed edges | “Two edges cross. Select an edge to review it.” | Show problem, Undo, Edit point |
| Write failed | “This corner is still on screen. It hasn’t been saved.” | Retry save or export a valid draft. Protect the last committed record. |

### Plots · find and resume work

Show the search field and a concise recent list. Use a real miniature outline when it helps identify a parcel. Each row shows the name, area, place or reference, updated date and draft state. No decorative satellite imagery on unrelated rows. Provide a labelled create action and a useful empty state. Keep recently edited drafts discoverable after relaunch.

Open a saved plot in details with map, measurements, evidence and revisions. “Edit boundary” creates a draft linked to its source. If another draft has pending edits, offer “Keep editing”, “Save draft and switch” or an explicitly confirmed discard. Duplicating a plot creates a new identifier and a source link. Search must tolerate case and spaces. Keep duplicate names distinguishable.

### Review · understand and correct the shape

Lead with net area and outside perimeter. Show gross area, excluded area and all edges in the breakdown. Label the active unit. Selecting a ring filters its numbered list and focuses its shape. Each row identifies method, coordinates, quality evidence if measured, and the outgoing distance and bearing. The last row explicitly refers back to the first.

Selecting a point offers **Retake**, **Edit coordinates**, **Insert after** and **Remove** as appropriate. Before replacing a measured corner, show the displacement, old and new sources and resulting area change. A coordinate edit becomes a manual revision linked to the original. Undo restores the previous evidence. Highlight a bad edge on the map and in the list. Leave invalid drafts recoverable.

### Settings · make consequences clear

Group area and length units, coordinate display, GPS quality, receivers, maps and storage, privacy, accessibility and About. Show the current value beside the preference. Apply harmless changes immediately. Warn if changing a threshold will restart an active sampling window. Persist settings locally. Opening a settings sheet must never upload a parcel or start a download.

## 5. Components and interaction contracts

Build the controls below as stateless Compose elements receiving values and actions. A screen owns navigation. A ViewModel coordinates work. Persistence and geometry services perform operations. Extract a shared component when two real screens need it or when it has a stable, testable contract.

| Component | Required state and events | Verification |
|---|---|---|
| FieldTopBar | Display title, new, save, saving indicator, reason for disabled action | Enlarged text never displaces the active Save button. |
| LayerControl | Current source, styles, attribution, connectivity, offline coverage, permissions | A failed tile request cannot clear the draft or hide the geometry. |
| CapturePanel | Method, active part, quality state, count, main action, stop and help | No double mark during rapid taps. Screen rotation preserves progress safely or explicitly restarts sampling. |
| PositionDetails | Last radius, timestamp, accepted count, spread, provider, mock and correction status | Missing values read “Unavailable”. Manual coordinates never display a GPS radius. |
| MeasurementSummary | Selected unit, net, gross, external perimeter, all edges, validity | Only valid totals are highlighted. Unit changes leave stored coordinates identical. |
| VertexRow | Global label, ring, method, position, next leg, warning and actions | Accessible by keyboard and TalkBack. Selecting the row and marker choose the same ID. |
| DraftStatus | Active revision, latest durable revision, write state, retry and leave guard | An older write completion cannot mark a newer draft saved. |
| ExportSheet | Frozen revision, included fields, rights, destination, cancel and retry | File picker cancellation changes nothing. Restoring the screen cannot export a different draft. |

**Accessibility contract.** Give every actionable icon a verb and object. Announce a quality transition once, without reading each GPS tick. Provide a textual alternative to all map gestures. Support logical focus order, labelled validation, large text, physical keyboard and system Back. Restore focus to the launching control when a sheet closes. Avoid red/green-only status and unexplained symbols. Provide resource-based text, correct singular/plural labels and locale-aware display. Keep machine exchange syntax locale independent.

## 6. Accuracy, measurement and confidence

A landowner observes where a fence or marker appears to be. The application computes geometry from those observations. Keep the evidence and the calculation separate so a precise calculation cannot disguise a poor input.

### Capture policy

1. Start a new session for each receiver, capture method or threshold change. Tie every callback to that session. A delayed callback from a previous session cannot re-enable Mark.
2. Check elapsed time from the fix, permission, coordinate range, mock status and a positive finite reported horizontal radius. Screen out readings older than three seconds, future ticks and non-increasing sample time. Use UTC for the audit record and monotonic time for freshness.
3. Preserve the original profile as a test baseline. Its standard threshold is 5 m with 3 m and 10 m alternatives. It evaluates up to ten readings in fifteen seconds, requires at least six inliers over five seconds, checks an 80% inlier share, and screens 2.5 m spread and movement around the selected centre. See `field/Capture.kt` for the exact ordering. Recalibrate only with recorded evidence.
4. Show the last reported radius, the spread of retained readings and the number accepted separately. Reported Android horizontal accuracy is a 68% estimate for an individual fix. A stable cluster may be displaced. Never label the selected threshold as achieved accuracy.
5. On capture, recheck age, active session ID and foreground eligibility. Consume the accepted window once. Save raw readings, exclusions, algorithm version, source, time and estimated point together. Give feedback for acceptance and for durable persistence as separate events.
6. After the user revisits a marker, compare the two independent readings. Present their geodesic separation, time difference and receiver states. Preserve both. Flag a difference exceeding the declared tolerance. Never silently average away a disputed point.

### Geometry and GIS

- For each part, store one exterior and its interior exclusions. Retain ring and vertex IDs when points are inserted or reordered. Persist distinct points, and close loops during measurement and exchange. Never treat a synthetic closing edge as a repeated field observation.
- Keep GeoJSON coordinate order as longitude, latitude. Show entry fields as explicitly labelled latitude, longitude. Validate WGS84 ranges and document renderer limits. Require projection, zone, hemisphere, datum, units and transformation details for UTM and local grids. Flag conversions with missing grid files.
- Use JTS for topology and GeographicLib for WGS84 geodesics. Perform metric snapping and subdivision in a justified working projection. Validate before displaying net area. Test winding, overlaps, holes, self-intersection and repeated points. Never use map pixels to calculate the physical area.
- Distinguish ownership area, mapped exclusions and usage constraints. Overlapping reservations are counted once. Explain whether perimeter includes internal edges. Display bearings with a stated north reference. Label altitude and height datum separately.
- Show an estimated horizontal area by default. Terrain surface estimates require an appropriate elevation source and a coverage statement. The paper or digital report must identify the measurement method and quality limitations.

### Connected receivers

Provide an optional receiver page only when its connection path works. Show source, last update, solution status, correction age, antenna height and reference frame. Separate Bluetooth transport health from GNSS solution quality. A connected device may have no position. An RTK solution can lose fixed status while data still arrives. Stop precision capture on loss of eligibility, preserve the evidence and require a fresh window. Request disclosure and consent before transmitting a receiver position to a correction service.

## 7. Local data, privacy and failure recovery

Store the committed parcel separately from the working draft. Use revision numbers or IDs to tie the map, measurements and exported file to one immutable input. A valid boundary and a successful disk write are independent conditions.

| Event | Model and persistence behaviour | User-visible result |
|---|---|---|
| Add point | Assign an operation ID, validate and apply optimistically, enqueue a bounded ordered write | New point appears with “Saving…” |
| Write succeeds | Update the durable revision only for the acknowledged operation | “Saved on this device” only if it is still the latest revision |
| Disk full or write fails | Retain the in-memory draft, preserve the previous commit, stop unsafe transitions and expose retry | Clear recovery action and pending count |
| Switch plots | Complete or explicitly resolve outstanding changes. Keep undo stacks scoped to a draft. | Undo cannot bring an unrelated parcel into the current edit. |
| Process restart | Rebuild from the last durable snapshot and journal. Never restore a ready-to-mark GPS state. | Draft resumes with correct part, selection and an explicit need for fresh GPS. |
| Export | Keep a pending export request referencing the frozen revision through the system picker | File and preview match even if another record has since been opened. |

Minimise data collection. Keep private attachments under app control. Before accepting titles, agreements or owner details, implement encrypted storage, access protection, tested recovery and backup exclusions. Treat debug builds as test tools. Do not log coordinates, photos, credentials or legal documents. Use synthetic plots in tests and screenshots. Explain that online tiles reveal the viewed region to the provider. Share only fields selected by the owner. A geometry export is not a complete backup.

## 8. Extend without crowding the field screen

Place advanced workflows in context. Preserve access to the ordinary capture path after each feature is added.

| Capability | Entry point and interaction | Completion proof |
|---|---|---|
| Walk and traverse | Field → More methods. Separate pause, resume and finish. Keep gaps visible. Retain original legs, north basis and adjustment history. | A pause during travel does not create a false straight boundary. |
| Map catalogue | Layers → Sources. Street, satellite, hybrid, terrain, contours, administrative, authorised cadastral and personal layers. Show source, credits, age and opacity. | Same camera and geometry survive switching, key expiry and offline fallback. |
| Offline packs | Layers → Download area. Select bounds, zoom, storage and permitted sources. Offer pause, resume, verification and deletion. | Cold launch in airplane mode inside and outside the selected bounds. |
| Property history | Plot details → History. Compare dated outlines and changed markers. Link notes, geotagged photos, ownership, tenure and reference documents with access controls. | Restoring an old version creates a new revision. |
| Subdivision | Plot details → Plan subdivision. Freeze the parent. Preview equal-area lots, 50 × 100 ft, 100 × 100 ft or custom dimensions with roads, setbacks and excluded land. | Children, reservations and residuals reconcile to the original. Report constraints and inaccessible lots. |
| GIS exchange | Plots → Import or Review → Export. Preview CRS, counts, unsupported fields and geometry conversion for GeoJSON, KML/KMZ, GPX, CSV, XLSX, GeoPackage, SHP and DXF. | Independent GIS round-trip with documented losses. Reject unsafe archives and unknown CRS. |
| Reports | Review → Create report. Select A4/A3, orientation, scale, map rights and privacy. Include corner register, bearings, north, bar scale, units and source notes. | Print at actual size, check a calibration bar, test dense labels and include the chosen revision. |
| Optional services | Settings → Backup and integrations. Explain upload scope, conflict handling, revocation and linking a selected an external portfolio record. | Opt-out keeps field capture working. Conflicting revisions remain independently recoverable. |

## 9. Verify the experience with reproducible examples

### Fixture A · four known corners

Use Enter with a new synthetic plot named **East Garden**. Enter these WGS84 pairs in order. Do not repeat point one.

| Point | Latitude | Longitude | Expected next leg |
|---|---:|---:|---|
| 1 | 0.000000 | 32.000000 | East, about 111.32 m |
| 2 | 0.000000 | 32.001000 | North, about 110.57 m |
| 3 | 0.001000 | 32.001000 | West, about 111.32 m |
| 4 | 0.001000 | 32.000000 | South, about 110.57 m |

Expect approximately **12,309.07 m²** and **443.79 m** outer perimeter, with manual source and no GPS badge. Changing to hectares should display about 1.23 ha. Export and confirm the first coordinate pair is [32, 0]. Reverse the ring and confirm the absolute area is unchanged. Reorder to 1, 3, 2, 4 and confirm that an intersection prevents final export.

### Fixture B · multipart property

Reopen the original square. Add a square exclusion spanning latitudes 0.0001–0.0006 and longitudes 32.0001–32.0006. Add a second square with latitude 0.002–0.003 and longitude 32.002–32.003. Expected net area is approximately **21,540.88 m²**. The exported MultiPolygon has two parts. The first contains two rings and the second contains one. Changing map style or device orientation cannot change the result.

### Fixture C · receiver and interruption

Feed six synthetic fixes one second apart through a test adapter, with radii of 3 m and effectively stationary coordinates. Check that Mark is initially disabled, becomes eligible after five seconds and becomes ineligible after expiry. Replay duplicate timestamps, a 9 m reading, a signal interruption and a source change. Test the release path separately on physical hardware. Never enable production acceptance of simulated GPS to make a test pass.

### Fixture D · storage and navigation

Delay the first write, add another point, then acknowledge the first. Confirm that Saving remains visible for the second. Fail the second write, then retry without doubling the vertex. Reopen after a successful save and verify the same ordered ring. Open another plot and press Undo. It must never mutate the previous plot. Test cancelling an export and returning from the file picker after process recreation.

## 10. Delivery sequence for Gemini

Work in the first incomplete row whose prerequisites are present. Use the root plan for cross-platform dependencies. Keep a small, reviewable change set for each outcome.

| Order | Implementation | Gate to close |
|---|---|---|
| 01 | Establish baseline and compatibility. Confirm app name, package, icon, signing, schema and existing tests. | Record successful build and actual launch separately. |
| 02 | Fix draft acknowledgement, retry, plot switching and captured-session invalidation. | Fixture D and stale-fix tests pass. No confirmed operation is lost. |
| 03 | Extract theme and responsive shell. Implement Field and its states. | Review compact and expanded screens, landscape, IME, dark mode and 200% text. |
| 04 | Add selected-ring editing, source-preserving retake and accessible Review. | Fixtures A and B plus point-edit and undo tests pass. |
| 05 | Persist preferences, improve Plots and protect old data through migration. | Old and new fixtures migrate and restore without changed observations. |
| 06 | Implement licensed map packs, layers, walk, traverse, CRS and file/report exchange. | Each advertised method works offline where promised, with failure tests and independent checks. |
| 07 | Integrate external positioning, planning and optional services independently. | Pass receiver-specific field trials, area reconciliation and consent checks before enabling claims. |

### Required build and review loop

```bash
git status --short
git branch --show-current
./gradlew --version
./gradlew testDebugUnitTest lintDebug assembleDebug
```

Use JDK 17 and the checked-in wrapper. Run instrumentation on an authorised device after adding the tests. Confirm the test count. A task with no tests does not prove a user journey. Compare the visible UI with the accompanying reference, capture evidence for light and dark themes, and document any deliberate deviations. Test 360 × 800, 412 × 915, 800 × 360 and 1280 × 800 dp or equivalent resizable windows. Verify a low-memory restart, no mobile data, approximate permission, provider off, storage failure and an interrupted export. Repeat primary actions with TalkBack.

**Proposed engineering budgets.** Target feedback within 100 ms for normal taps and p95 below 300 ms for validation of a 500-vertex edit on a named midrange test device. Profile a 10,000-point walk, a library of 1,000 plots and a two-hour field session. Record memory, battery, response time and dropped frames. Move expensive work off the main thread and discard obsolete results using revision IDs. Treat budgets as open until measured.

**Field evidence.** Compare separate occupations against independently surveyed control marks. Record device, receiver, environment, correction settings, datum, sample count, rejected attempts and unavailable results. Report horizontal error distribution and systematic offset alongside area error. A correct area on a displaced parcel is a failed positioning test. Refer to the field protocol in `docs/field-requirements.md` before making any accuracy claim.

### Handover record

```text
Requirement IDs and user action
Observed problem and reproduction
Changed files and reason
Data compatibility and rollback
Commands, test counts and results
Android versions, device and visual evidence
Field measurements or explicit evidence gap
Remaining blocker and next independently runnable step
```

A feature is complete only when the intended action is reachable, persists correctly, fails safely and has evidence for its claimed scope. Keep separate statuses for implementation, successful compilation, device verification and independent field verification.

## 11. Developer references

- [Antigravity workflows](https://antigravity.google/docs/ide/workflows/) and [workspace rules](https://antigravity.google/docs/rules/)
- [Compose adaptive window classes](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes) and [accessible controls](https://developer.android.com/develop/ui/compose/accessibility/api-defaults)
- [Location accuracy and elapsed timestamps](https://developer.android.com/reference/android/location/Location) and [runtime location permissions](https://developer.android.com/develop/sensors-and-location/location/permissions/runtime)
- [GeographicLib polygon calculations](https://geographiclib.sourceforge.io/html/java/net/sf/geographiclib/PolygonArea.html), [JTS validation](https://locationtech.github.io/jts/javadoc/org/locationtech/jts/operation/valid/IsValidOp.html) and [GeoJSON](https://www.rfc-editor.org/rfc/rfc7946)
- [MapLibre Android](https://maplibre.org/maplibre-native/android/examples/geojson-guide/) and [MapTiler map styles](https://docs.maptiler.com/cloud/api/maps/)

