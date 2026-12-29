# Markstone App | Field requirements

## 1. Scope and interpretation

This catalogue preserves the complete field scope, including advanced capabilities beyond the first release. It describes targets, not shipped functionality. [The root roadmap](../plan.md) sets delivery order. [The interchange contract](../contracts/README.md) defines shared data. The Kotlin source paths, SDKs, tools, permission rules and sample commands in this catalogue apply to the Android reference. Implement corresponding outcomes through [native iOS services](ios.md). Use the [web specification](web-viewer.md) for the later viewer. All thresholds are proposed test profiles. The optional external portfolio integration requires a separate agreement.

## 2. Product outcomes and release boundaries

| User | Task | Evidence of success |
|---|---|---|
| Owner of a small plot | Stand on known markers, record corners and return later | Can locate the exact saved revision, inspect each source and compare dimensions |
| Farmer with disconnected fields | Record three sections and an excluded area | One property, three polygons, correct net area, one export with three parts |
| Field technician | Revisit a weak point with an external receiver | Both occupations, horizontal separation and receiver evidence remain available |
| Planner | Divide a parent parcel while reserving roads | Children, reservations and residuals reconcile to the parent with zero overlap within documented tolerance |
| GIS analyst | Exchange geometry without losing the CRS or holes | Round-trip through QGIS with a validation and loss report |

**Scope rules.** A property can reference several independently titled parcels. A single parcel may itself have disconnected parts. Do not automatically merge adjoining titles. A hole excludes land from the geometric area. A constraint such as a wetland can reduce usable area without changing the ownership outline. Physical fences, observed boundary stones, title plans and planning scenarios may disagree. Keep them as separate layers with dates and sources.

Every phone measurement, traced boundary and planning layout is indicative. The record can reference an independently verified survey document. The app cannot confer a legal boundary, resolve ownership, certify an instrument or approve subdivision. Keep survey evidence, measurement quality and legal status in separate fields.

**First-run scenario.** An owner launches the app with no SIM, creates a plot without registering, grants precise location on demand, captures corners or enters known coordinates, checks the closing edge, saves, restarts and exports a usable GeoJSON file. On refusal of location permission the owner can still enter, draw, import, inspect and export.

## 3. Mobile interaction design

### 3.1 Information architecture

Use four bottom destinations on compact phones. The map is the home screen. Place less frequent functions in contextual sheets and property detail screens. Preserve camera, selection, scroll, draft and operation across navigation. Use a rail and a persistent side inspector on expanded displays.

| Destination | Primary actions | Secondary journeys |
|---|---|---|
| Field | Start GPS, draw, enter, mark or retake, fit boundary | Walk, traverse, reference layers, add part, exclude, connect receiver, undo and redo |
| Plots | Find, create, open, resume, organise and compare | Property profile, attachments, title references, history, subdivision scenarios, bulk export |
| Review | Investigate issues, see area, perimeter, bearing and coordinates | Source ledger, closure check, units, select revision, preview report, import and export validation |
| Settings | Choose units, quality thresholds, visibility and coordinate display | Offline packs, provider rights, receiver profiles, privacy, backup, accessibility, diagnostics |

### 3.2 Visual system and field ergonomics

- Use Material 3 with a restrained evergreen primary (#00634F), ink (#122E26), pale field background (#F1F5F0) and mint selection (#D4F4E4). Pair every meaning with text or a shape. Use blue for live position, amber for a quality warning and red for a blocking issue. Set an equivalent high-contrast dark palette.
- Use the Android system sans family. Prefer 22–24 sp page titles, 28–32 sp numeric totals, 16 sp actions and 14 sp supporting text. Keep the units adjacent to values. Align coordinates and bearings using tabular numerals. Use 4 dp spacing increments, 16 dp gutters, 16–22 dp radii and light elevation only where controls cover a map.
- Keep a visible scale, north direction, attribution, layer control and fit/locate controls. Show numbered points with a contrast halo, a solid observed outline, dashed proposed or unmeasured closure edges and a translucent fill. Cut out holes with an even-odd fill. Make labels readable on bright imagery.
- Keep the dominant action near the thumb with a 52–56 dp minimum height. All touch targets at least 48 dp. Keep overlays clear of attribution, cutouts, IME and Android gesture insets. Collapse secondary details before reducing the map to an unusable height. Offer a full-screen field mode with a compact quality bar, pause, capture and a visible exit.
- Use TalkBack labels such as “Corner four, manual, latitude ...”. Expose a list alternative to every map gesture, including coordinate edits, reordering, retaking and selecting a shared edge. Announce quality transitions without reading every fix. Support 200% font scale, contrast of 4.5:1 for normal text, reduced motion, haptic confirmation and optional sound.
- Provide a deliberate empty state with instructions. Never insert sample plots into an owner's inventory. A training workspace must show a persistent simulation banner and keep exports separate.

### 3.3 Screen behaviour and acceptance

| ID | Interaction contract | Acceptance check |
|---|---|---|
| UX01 | Explain precise location when GPS is selected. Show approximate, denied, permanently denied, provider off, acquiring, weak, moving, stable, stale and disconnected states with the next action. | Permission refusal leaves the non-GPS modes usable. Recovery never reuses an expired fix. |
| UX02 | The bottom panel shows current part, corner count, accepted area, capture source, age, reported radius, sample count, spread and the active action. | Switching units or layers leaves coordinates bit-for-bit unchanged. |
| UX03 | A tap in Draw selects a draft point. GPS mode prevents accidental map edits. Dragging a measured point creates a linked manual revision and shows displacement. | Undo restores coordinates and original evidence. A retake creates a new occupation. |
| UX04 | Explain why a shape cannot be saved. Select a validation error to zoom to its location and highlight implicated edges. | Crossing, duplicate, outside hole, zero area and overlap each have a recovery path. Draft remains recoverable. |
| UX05 | Show all parts and exclusions in a selectable hierarchy. Move back into any ring. Confirm replacing an unsaved draft, removing a complete part or overwriting a saved revision. | Incomplete rings can be removed without touching other parts. Process death restores the last committed operation. |
| UX06 | Portfolio filters by name, place, reference, acreage, tenure, date and status. Support list/map views, archives, restore and explicit deletion. | Duplicate names have independent IDs. Returning from details restores filters and camera. |
| UX07 | Review offers gross, excluded, net and usable areas, external and total edge lengths, a source legend and clear export scope. | Selecting a row highlights its point and outgoing leg. Reports match the selected saved revision. |
| UX08 | Progress, cancellation, retry and low-space recovery exist for downloads, imports, exports, backups and sync. | Killing a job cannot leave a half-imported property or mark a partial map pack ready. |

## 4. System architecture

For the Android target, start with one app and pure Kotlin domain packages. Keep platform APIs behind small interfaces as the second adapter appears. Split Gradle modules only where a tested boundary or build benefit warrants it. Keep the measurement code independent of Android views and the map SDK.

```mermaid
flowchart TD
    UI["Compose screens"] --> VM["Feature ViewModels"]
    VM --> Capture["Capture session"]
    VM --> Editor["Parcel editor"]
    VM --> Output["Reports and GIS exchange"]
    Capture --> Phone["Android GPS or fused fixes"]
    Capture --> Receiver["External GNSS and corrections"]
    Capture --> Ledger["Observation ledger"]
    Editor --> Spatial["JTS, GeographicLib and PROJ"]
    Editor --> Store["Local parcel revisions"]
    Ledger --> Store
    Output --> Store
    Store --> Sync["Optional sync outbox"]
    VM --> Map["MapLibre and layer adapters"]
    Map --> Cache["Licensed tiles and local data"]
```

| Boundary | Initial files or target package | Responsibilities and exclusions |
|---|---|---|
| Shell and state | MainActivity, FieldModel, ui | Compose, lifecycle, UI state, commands, saved-state restoration. No coordinate maths in composables. |
| Field | field/PhoneGps, Capture, future receiver and walk packages | Normalise timestamped samples, quality gate, recording state, reasons and evidence. Only one active provider per session. |
| Spatial | field/Survey then spatial | Topology, geodesics, CRS transforms, subdivision, unit conversion. Deterministic inputs and outputs. |
| Persistence | data/FieldStore and Codec then Room | Durable transactions, version migrations, revision graph, file integrity, spatial index and export snapshots. |
| Maps | ui/FieldMap then maps | Style lifecycle, projection, camera, source registry, overlays and offline packs. A rendering provider never decides land area. |
| Exchange | exchange and reports | Scoped Storage Access Framework streams, format adapters, loss reports, PDF layout and preview. |
| Background | work and optional sync | WorkManager handles deferred downloads, backup and sync. A user-started continuous walk requires an appropriate location foreground service, visible stop action and lifecycle controls. |

**State and concurrency.** Expose immutable state through StateFlow and collect with lifecycle awareness. Use one ordered command stream per active draft. Authoritative changes complete locally before reporting success. Tag heavy validation and render results with revision IDs and discard stale responses. Run IO and geometry off the UI thread. Stop the provider on pause, mode change or permission loss. Close streams, unregister callbacks and release native map resources. Keep the database as the source of truth after process death.

**Data model.** Use UUIDs independent of names, UTC instants for evidence, monotonic ticks for elapsed calculations, double precision coordinates and explicit units. Preserve original source text for imports. Values unknown to the receiver are null.

| Entity | Minimum fields and relationships |
|---|---|
| Property / Parcel | ID, parent, display name, reference, location, tenure, lifecycle status, active revision, timestamps |
| Revision / Part / Ring | Parent revision(s), author/device, purpose, geometry version, outer or hole, containing part, order, validation and metrics version |
| Vertex / Edge | Stable ID, ring, order, coordinates, method, observation or previous vertex, edited reason, next edge, optional shared marker ID |
| Session / Occupation | Provider, receiver, firmware, antenna, threshold profile version, start/end, accepted sample IDs, rejected reasons, result and repeat group |
| Observation | Sample ID, source time, elapsed tick and boot/session ID, original CRS, lat/lon, h and datum, radius and confidence convention, quality, DOP, satellites, age, correction status, mock flag |
| Attachment / Note | Property or marker ID, type, private path, checksum, capture date, consent, geotag policy and revision links |
| Layer / Pack | Dataset ID, provider attribution, rights flags, version, bounds, zoom range, expiry, byte count and completeness |
| Scenario / Export / Outbox | Input revision, parameters, result revision, warnings, format and hash, operation ID, base version, retry status and acknowledgement |

Migrate schema v1 in place. Decode each stored parcel, verify IDs, count rings and sample rows, compare coordinates and geodesic totals before activating the new schema. Preserve the draft separately. Test downgrade rejection and failed migration rollback. Never enable destructive migration. Persist settings with DataStore, store searchable summaries and optional R-tree bounds in SQLite, and use GeoPackage as an exchange boundary. Keep sensitive binary files out of database rows.

## 5. Positioning and field capture

### 5.1 Receiver and quality model

GPS01 starts with Android LocationManager GPS_PROVIDER for satellite-derived fixes. Add a fused adapter for navigation, clearly labelled by source. Do not blend a network position into a stationary GNSS occupation or silently switch to phone GPS when an external receiver fails. A phone that lacks Google Play services must retain the platform path.

| Profile | Input and decision | What to show |
|---|---|---|
| Standard | Phone GPS, configurable screening limit initially 10 m | Indicative position and last reported horizontal radius |
| Enhanced corner | Stationary phone window, default 5 m limit, selectable 3 m or custom tighter gate | Accepted count, duration, centre, spread, reported radius, reason for waiting |
| External | Identified Bluetooth receiver with documented solution and uncertainty fields | Model, fix mode, uncertainty convention, correction age and antenna metadata |
| RTK | Verified real-time corrections and receiver status, validated profile and repeat checks | Fixed, float, differential or autonomous state, baseline where reported, age and quality history |

These limits screen observations. They do not guarantee a 3 m, sub-metre or centimetre error. Android's horizontal radius is an estimated 68% measure for the individual fix. Receiver RMS, CEP, 95% bounds and standard deviations require documented interpretations. Keep them apart. A small cluster can be consistently displaced. Never divide the reported error by the square root of the sample count to claim precision.

### 5.2 Stationary corner algorithm

1. **GPS02.** Start a fresh occupation only on user action. Check fine permission, provider, fresh source, time base, supported capability, expected coordinate frame, antenna configuration and device orientation guidance. Show the last known fix only as a labelled navigation aid. Prompt the operator to stand over the marker with an open sky view.
2. **GPS03.** For each callback record source, coordinates, receiver time, device UTC, elapsed tick, radius, speed, altitude and optional uncertainty. Require finite and ranged coordinates, positive finite radius, increasing monotonic ticks and age between zero and 3,000 ms. Flag mock data and exclude it from normal capture. Reset after an unacceptable fix, source change, lifecycle pause or gap greater than 3 s. Audit rejection reasons when recording a session.
3. **GPS04.** Start with 1 Hz requests. The initial profile retains up to 10 samples in 15 seconds. Require at least six good distinct fixes spanning five seconds. Find the medoid by minimising summed geodesic distance. Keep readings within 2.5 m of it. Require at least 80% inliers, the latest sample included, and at least five seconds of accepted coverage. Reject if endpoint drift or maximum residual exceeds 2.5 m. The reference algorithm uses a circular longitude mean and arithmetic latitude mean for small clusters. Extend to a local east-north-up estimator for configurable windows, preserving the raw observations and estimator version. Test the chosen thresholds across devices before changing defaults.
4. **GPS05.** Offer extended occupations of 30, 60 or 120 seconds. Record inlier mask, median reported radius, maximum residual, radial RMS and window duration. Include a motion test across subwindows and a slow-drift test. Persist the threshold profile. Never silently relax it. When the requested quality is unavailable explain how to wait, move away from obstruction, change receiver or save a separate approximate observation.
5. **GPS06.** Recheck the latest sample's age and active session at tap time. Commit the point, evidence, source and draft operation atomically. Prevent double taps and accidental duplicate points. Start a new window for each occupation. Preserve original fixes when a vertex is manually moved. A retake never overwrites the prior observation.
6. **GPS07.** On reoccupation after leaving and returning, show displacement and time separation side by side. Compare against a configurable project tolerance. Flag disagreement for review. Distinguish a measured return to the starting beacon from the software edge that closes a polygon. Only the former can establish a closure residual.
7. **GPS08.** In GNSS diagnostics, display satellites seen and used by constellation, carrier-to-noise density, frequency when available, and capabilities. Detect dual-frequency use from available measurements. Never infer it from handset marketing. Present missing DOP, vertical uncertainty or reference height as unknown. Android altitude and orthometric height must carry their own datum and geoid model.

### 5.3 Capture methods

| ID | Method | Implementation and edge cases |
|---|---|---|
| CAP01 | Corner | Default. Wait for quality, mark, annotate or photograph a beacon, reoccupy if needed, then review the closing edge. |
| CAP02 | Walk | Start, pause, resume, finish and cancel explicitly. Preserve the unsmoothed track. Sample by time and distance with accuracy and speed checks. Mark gaps in signal, avoid connecting travel during pauses, preview simplification and require confirmation of inferred lines. |
| CAP03 | Map drawing | Tap or use centre crosshair, pinch zoom and pan. Save map source, zoom and time. Imagery alignment errors never become GPS accuracy. |
| CAP04 | Manual | Enter decimal degrees, degrees/minutes/seconds, UTM or supported local coordinates with hemisphere and CRS. Validate the signs, axis order, range and units, then preview before committing. |
| CAP05 | Traverse | Supply starting point, true/grid/magnetic north, quadrant or azimuth, leg distance and horizontal or slope basis. Convert bearings with documented convergence or dated declination. Use geodesic direct solutions or a validated local grid. Show misclosure before optional adjustment. Preserve original and adjusted traverses. |
| CAP06 | File | Preview source, CRS, unit mapping, extents, geometry problems and duplicates. Confirm selected features as one transaction. |
| CAP07 | Hybrid | Mix GPS, entered, traced, imported and constructed vertices. Preserve each origin. Never assign the best receiver's accuracy to the whole plot. |

### 5.4 Bluetooth and corrections

**GNSS01.** Abstract Bluetooth Classic serial and device-specific BLE transports. Request only necessary Android permissions at connection time. Pair deliberately, show the receiver identity, support reconnect with backoff, a manual disconnect and explicit phone fallback. Route incomplete, duplicate or out-of-order frames through a bounded parser. Test NMEA checksums, GGA solution and correction age, RMC time, GST estimates, GSA/GSV and vendor-specific quality. Reconcile the UTC date at midnight and never combine records from different epochs.

**GNSS02.** Support a profile for receiver-managed corrections and one for an app-managed authenticated NTRIP stream. Store host, port, TLS, mountpoint and optional GGA requirement. Use protected credential storage, disclose reference-position transmission, and only send GGA on opt-in. Forward compatible RTCM messages to the selected receiver. Track bytes, last valid correction, solution status and receiver-reported correction age separately. Stop on invalid trust or expired credentials. Never log caster secrets or exact GGA strings.

**GNSS03.** Verify the rover reference frame, epoch, antenna height and pole setup. Start with a configurable fixed-only gate requiring consecutive fixed epochs, fresh corrections and receiver quality within a documented profile. Pause precision capture immediately on float, unknown quality, stream staleness or source loss. Require a new window after reconnect. A fixed flag alone is insufficient. Validate against independent control before allowing a precision label. Without connectivity the phone and local base modes remain available where configured.

## 6. Geometry, coordinate systems and measurements

**GEO01.** Support Point and MultiPoint for markers, LineString and MultiLineString for fences and disconnected paths, Polygon and MultiPolygon with holes for parcels. One exterior ring per part, zero or more attached interior rings. Store unique vertices once, add the closing coordinate only at serialization. Use GeoJSON longitude then latitude and named Kotlin fields to avoid swaps. Emit exterior rings counter-clockwise, holes clockwise. Keep extra elevation or measure ordinates only with known semantics.

**GEO02.** Validate every draft before totals, save and exchange. Test finite ranges, duplicates, collinearity, zero length, self-crossings, holes outside or crossing their parent, hole overlap, overlapping parts, shared segments and slivers. Different parcels may share an edge. Valid parts of a MultiPolygon may touch at a point. A common edge belongs in a union or separate polygons. Keep gaps, ownership overlap and invalid geometry as separate issues. Use a local metric tolerance for snapping. Never snap in screen pixels alone. Reject unsupported antimeridian or polar operations until tested unwrapping and clipping exist.

**GEO03.** Build commands for add, insert, reorder, move, remove, translate, reshape, split, merge, subtract, snap, undo, redo and restore. Preview before any transformation or automatic repair. Show area and displacement differences. Preserve separate titles and locked monuments. Shared-edge edits require an impact preview of all affected parcels and a single transaction. Keep a revision diff with point movement, section, method, date and actor.

**CRS01.** Treat WGS84 geographic coordinates as the ordinary mobile interchange view. Retain original CRS identifier or WKT, axis order, units, coordinate epoch, transformation operation and grid version. Never treat raw local eastings as degrees. Use PROJ with a pinned offline database and licensed grids. Restrict candidate operations by area of use, epoch and accuracy. Reject missing grids and undocumented ballpark transforms. Test forward and inverse operations against independent published check points. Longitude 30°E divides UTM zones 35 and 36. Test both sides and the equator. Use EPSG 32635, 32636, 32735 and 32736 only for the appropriate WGS84 zone and hemisphere. Confirm each legacy Arc 1960 or Uganda Geodetic Reference Framework definition and transformation with the competent authority and survey metadata. Never guess an official datum conversion. A parcel spanning zones needs one documented working projection or geodesic measurement across its entirety.

**MET01.** Use GeographicLib on the WGS84 ellipsoid for horizontal geodesic distances, forward azimuths, direct positions and polygon measurements. Use JTS in a documented local projection for metric overlay, buffering and intersections. Do not derive area from Web Mercator pixels or JTS degrees squared. Support a separate grid-area report when required by the survey plan, with projection and scale documented.

| Output | Computation and verification |
|---|---|
| Gross and net area | Sum absolute outer ring areas, subtract each valid interior once. Sum disjoint parts. Compute usable area by subtracting the clipped union of selected constraints, avoiding double subtraction. |
| Perimeter and fencing | Show exterior sum and all rings separately. Fencing estimator selects actual runs, deducts gates, deduplicates shared runs and applies optional waste and post spacing. |
| Edges and angles | Include last-to-first distance. Normalise true azimuth to [0,360). Account for direction and concavity when computing interior angles. State north reference. |
| Centre | Use an area-weighted projected centroid with holes. Provide a separate guaranteed interior label point for concave or disjoint geometry. |
| Elevation and slope | Record vertical accuracy, datum, DEM resolution and no-data coverage. Report min/max and slope in degrees or percent only for comparable heights. Estimate terrain surface from a clipped triangulation or DEM with coverage and resolution shown. Keep horizontal area separate. |
| Uncertainty | Show per-corner source, occupation spread and independent checks. If modelling area sensitivity, document covariance assumptions and report the scenario separately from measured area. Never imply a formal confidence interval without validation. |

**MET02.** Store metres and square metres unrounded. Display distances in m, km, ft, yd and mi using 1, 1,000, 0.3048, 0.9144 and 1,609.344 metres per unit. Area divisors for m², km², ft², yd², ha, acres and decimals of an acre are 1, 1,000,000, 0.09290304, 0.83612736, 10,000, 4,046.8564224 and 40.468564224 m². Round only on display. Support a precision policy tied to evidence and configurable report units.

**Reference cases.** A level 100 ft by 100 ft rectangle in an engineering plane gives 929.0304 m², about 0.229568 acres, 22.95684 decimals and 121.92 m perimeter. This is a unit test, not a universal definition of a plot. A 12.50 + 4.25 + 3.75 acre holding with a 0.50 acre internal exclusion yields 20.00 acres. A rigidly shifted rectangle can have the correct area and the wrong location. Validate position separately.

## 7. Maps, satellite imagery and offline field packs

**MAP01.** MapLibre Native owns the primary camera. Keep longitude, latitude, zoom, bearing, tilt, selected object and layer stack in state. Reset bearing to north on demand. Handle style loading, timeout, token expiry and fallback explicitly. Rebuild sources in order after a style switch. Hide stale layers and retain the editable geometry even on a blank map. Support coordinate grid, scale bar, live position, heading, accuracy circle, locate, fit, layer order, opacity, independent visibility, comparison slider, date selector when available and a full-screen field control.

| Source family | Target implementation | Constraints |
|---|---|---|
| Local overview and grid | Packaged regional overview at low zoom and field grid at parcel scale | Generalised context only. Never infer boundaries or roads from the grid. |
| Streets, satellite, hybrid, terrain and topographic | Licensed MapTiler or equivalent styles, raster tiles, terrain DEM and contours. Offer optional Google Maps SDK as a separate renderer. | Require rights and attribution for each provider. Never extract Google tiles into another renderer. |
| OpenStreetMap | Hosted or self-hosted vector dataset with a suitable style and attribution | Do not bulk-download public standard tiles. Check underlying data and tile-provider rights separately. |
| Administration and cadastral | Authorised vector tiles, GeoPackage, WMS or WMTS with date, publisher, precision and source | Verify layer CRS and permissions. Clearly distinguish user plots from official records. |
| User overlays | GeoJSON, KML, GeoPackage, local raster tiles and georeferenced imagery via validated adapters | Validate bounds, zoom levels, CRS and size. Offer transformation preview. |
| Historical imagery | Available licensed dated imagery pairs with slider or side-by-side comparison | Label capture date, resolution and unknown dates. Never move measured points to match imagery automatically. |

**MAP02.** Every source declares whether streaming, temporary caching, offline use, printing, screenshots, derivative export and redistribution are permitted. Default to blocked for unverified actions. Show credits in the active view and in permitted exports. Keep user-specific and server credentials out of packaged resources. A mobile map key embedded at build time is recoverable. Restrict its permissions, provider scope, budget and rotation.

**MAP03.** Let users select a rectangle, polygon or buffered plot, styles and zoom range. Estimate tiles and disk space before confirmation. Intersect with licensed limits. Download authorised packs using the SDK offline API or a compatible local provider. Track manifest, byte count, integrity, coverage and version. Pause, resume, retry, update atomically, delete and handle expiry. Keep the previous pack usable until replacement passes verification. Simulate network loss mid-download and cold-start in airplane mode. A cached viewport alone never counts as offline coverage.

## 8. Parcel and property management

**LAND01.** Create, rename, duplicate as a new record, edit, archive, restore and explicitly delete a property. Flag duplicate plot references within the relevant jurisdiction, without assuming name uniqueness. Keep revision IDs and modification times. Support one property containing several titled plots. Make active, historical and proposed geometries independently selectable.

**LAND02.** Record country, district, city, county, subcounty, division, parish, village and a free location description as applicable. Store source and edition of administrative codes. Capture block, plot and title references, owner and contact details, ownership shares, optional tenure (Customary, Freehold, Mailo, Leasehold or other), dates and lease reminders. Leave unavailable fields blank. Permit future authorised lookup of land services behind a separate integration contract. Do not assume a public cadastral API.

**LAND03.** Attach signed plans, titles, agreements, site photographs, geotagged marker images, notes, disputed status and reminders. Link evidence to a property, occupation or marker. Use system pickers, private copies with hashes and an explicit redaction preview. Capture purchase price, currency, acquisition date, dated estimates, valuation source and supporting notes. Financial values remain optional and excluded from normal GIS exchange. No implied transfer or valuation certification.

**LAND04.** Maintain an immutable history of geometry versions, capture sessions and significant metadata changes. Restore by creating another revision. Compare revisions using changed area, moved marker distances, added or removed features, author and reason. Display a local-only activity trail without recording coordinates in analytics.

## 9. Subdivision and land-use planning

**SUB01.** Create a named scenario from a locked parent revision. Import or draw exclusions. Model access roads with width and centreline, rights of way, public utility corridors, wetlands, protected land and setbacks as dated planning inputs. Use operator-supplied or authoritative local rules. Do not encode a guessed minimum area, frontage or road width as a legal rule.

**SUB02.** Support manual cut lines, target count, equal area, specified acreage, custom width and depth, 50 × 100 ft and 100 × 100 ft presets. Allow a reference edge, frontage alignment, start corner, rotation, row direction and reserved access. Preview numbered lots and a separate residual polygon before saving.

1. Validate and project the parent into a suitable local metric working frame. Densify where transformation error merits it. Preserve original coordinates.
2. Clip constraints to the parent and union overlapping reservations. Compute developable parts, holes and connected components. Report empty or disconnected results.
3. For equal area use a sweep along the chosen direction, intersect and solve cumulative area with bounded bisection. For rectangular plots construct a rotated lattice, test each footprint and preserve rejected fragments as residuals. Never label a clipped undersized footprint as a full plot.
4. Validate every child, frontage, access path, minimum dimension and constraint clearance. Detect narrow slivers and inaccessible parcels. Offer alternatives or fewer plots for infeasible requests. Let users adjust cuts without silently moving parent markers.
5. Reconcile the disjoint union of children, reservations and remainder to the parent. Check gaps and overlaps independently in the working projection. Start with a numerical tolerance of max(0.01 m², 0.000001 × parent area), adjustable for the geometry precision model. Report projection differences separately from survey uncertainty.
6. Persist inputs, solver version, numbering and result. Show gross, net, allocated, excluded and unallocated land. Export a proposed plan with parent ID, scale, bearings, lot table and disclaimer. Adoption as working child records requires explicit confirmation.

**Fixture.** A flat 200 × 200 ft synthetic rectangle fits eight 50 × 100 ft lots before reserves. A 20 × 200 ft road along one edge leaves 36,000 ft² developable. The planner must recompute fit and residuals. A simple area quotient cannot guarantee seven accessible lots.

## 10. File exchange and reporting

All exchanges use file pickers and explicit scope. Preview original CRS, coordinate order, dimensions, attributes, count and bounding box. Normalise into a staging transaction. Reject malformed, ambiguous or unsafe files with per-feature diagnostics and let the user map columns. Apply decompressed size, nesting, feature, vertex and attachment limits. Reject path traversal, external XML entities and macros. Avoid evaluating spreadsheet formulas. Preserve the original and produce a loss manifest before lossy conversions.

| ID | Format | Direction and test |
|---|---|---|
| IO01 | GeoJSON | Read and write features and collections per RFC 7946. Test all six geometry families, closure, winding, Unicode and hole parenting. Include a minimal share profile. |
| IO02 | KML / KMZ | Read and write placemarks, paths, inner rings and MultiGeometry. Package authorised attachments. Never fetch remote links automatically. |
| IO03 | GPX | Exchange waypoints, routes, tracks and segments. Warn that a closed track does not carry full polygon and hole semantics. Require explicit polygon conversion. |
| IO04 | CSV / XLSX | Import and export tables with property, part, ring, hole, sequence, coordinate fields, CRS, method, time and units. Preview delimiter and locale. Defend against formula injection. |
| IO05 | Shapefile | Import and export ZIP sets with SHP, SHX, DBF, PRJ and encoding metadata. Validate CRS and mapping of truncated attributes. Use separate layers for different geometry families. |
| IO06 | GeoPackage | Read and write named feature tables, metadata, CRS and spatial indices. Validate in a second GIS. Never execute arbitrary imported SQL. |
| IO07 | DXF | Read/write supported points, lines and closed polylines. Require units, local origin and projection. Preserve layer names. Flag unsupported arcs or annotation losses. |
| IO08 | PNG / PDF | Export labelled maps and print reports. Use an original vector boundary drawing if imagery printing rights are absent. |
| IO09 | Native backup | Versioned encrypted archive with schema, observations, revisions, attachments, hashes and manifest. Restore as a preview with conflict handling and count verification. |

**REP01.** Build vector-first A4 and A3 portrait/landscape layouts. Select paper, margin, orientation, scale, language, units, imagery rights and report sections before exporting. Freeze a saved revision. Compute bounds at physical page size and choose a scale that fits a north-oriented plot. Add a scale bar, north direction, CRS, date, source, measurement method, legend, reference and issue number. Use a separate overview or page per part when disconnected areas make the plan unreadable.

**REP02.** Include property identification and location, numbered markers, labelled boundary lengths, bearings, coordinate register, corner quality, exclusions, gross/net and perimeter totals, timestamps, original capture methods and explanatory notes. Paginate long tables with repeated headers. Include optional authorised imagery with credits. Show “Indicative measurement” or “Proposed subdivision” on every relevant sheet. A QR code is opt-in, points to an access-controlled record and must never encode private owner fields or coordinates by default.

**REP03.** Verify 100% print size using a known calibration bar. Inspect a 4-corner, 100-corner, multipart and narrow plot in both sizes. Check no clipped labels, hidden attribution, collisions, mixed revisions or precision claims. Compare every printed number with the frozen measurement result. Provide cancel, retry and a share preview.

## 11. Privacy, resilience and optional connected services

**PRV01.** Limit location access to an explicit user session. Use coarse and fine permission handling appropriate to the Android version. Explain a visible foreground notification for continuous walking and support stop from the notification. Avoid background location permission for ordinary corner capture. Revoke listeners on exit. Request camera, Bluetooth, notification and document access only where used.

**PRV02.** Keep source files private, disable unapproved platform backup and redact analytics, logs, crash reports and thumbnails. Prior to supporting sensitive ownership and title records, implement authenticated encryption for the database and attachments with audited libraries and Android Keystore-backed key wrapping. Offer app lock, optional biometric unlock, recovery-key guidance, key invalidation handling, export redaction and explicit retention/deletion rules. Verify backup exclusions using actual restore tests. Never store secrets in Git, Gradle output or issue attachments.

**SYN01.** Keep cloud disabled by default. Add optional user-managed backup and later account-based sync using Kotlin with Spring Boot, PostgreSQL/PostGIS and private object storage if selected. Authenticate clients through a standard identity provider. Authorise every record and file by account and role. Use TLS, expiring links, quotas, deletion propagation and revocation. Test separation using two independent accounts.

**SYN02.** Use UUID operation IDs, base revision, content digest and an ordered local outbox. Example contract includes GET /changes?cursor=, POST /operations and an attachment upload session. Repeated submissions return the prior outcome. Acknowledge only after durable commit. Handle 401 by pausing for reauthentication, 409 by preserving both versions and showing a spatial diff, 429 and temporary failure by bounded retry. Deletions use tombstones. Never use silent last-write-wins for competing boundary changes. Keep the local copy readable throughout.

**INT01.** The portfolio connector is an optional integration. Allow the owner to select a property, portfolio identifier, area, value, valuation date and currency. Preview outgoing fields and request explicit opt-in. Share a reference and summary by default. Keep owner records, title images, raw observations and exact geometry private unless separately selected. Verify the destination API, stable identifiers, revocation, duplicate suppression and offline retry before enabling.

## 12. Engineering budgets and project controls

These are proposed acceptance targets. Record actual results and devices before claiming them.

| Area | Initial engineering target | Verification |
|---|---|---|
| Offline | Zero mandatory network calls for local capture, calculation, save, review and GeoJSON export | Airplane-mode cold start and network inspection |
| Responsiveness | Feedback within 100 ms for ordinary taps, p95 under 300 ms to validate a 500-vertex edit on the selected midrange phone | Timed instrumentation, recomposition and frame tracing |
| Scale | 1,000 saved parcels, 10,000-vertex walk and multipart portfolio | Profile storage, spatial query, rendering, file export and peak memory. Simplify display only. |
| Reliability | Zero acknowledged edits lost in scripted interruption cases | Kill after each operation, restore and compare ordered observations and totals |
| Power | Characterise a two-hour walk under fixed brightness and GNSS settings | Record battery, heat and missing intervals by device. Establish a budget from measurements. |
| Accessibility | Core journey with TalkBack, large text, dark mode and one hand | Real phone plus accessibility checks, landscape and split screen |
| Privacy | No coordinates, owner names or credentials in routine logs and diagnostics | Inspect release build output, network requests and exported files |

Track dependencies and licences. Pin Gradle, Kotlin, Android, MapLibre and scientific library versions. Review native ABI and 16 KB page compatibility. Generate checksums and a dependency inventory before release. Restrict repository workflows to minimal permissions. Keep release signing outside the source tree. No production data in test fixtures or CI. Document decisions on positioning, map rights, geodesics, datum transformation, migration and conflict handling in short decision records.

## 13. Test protocol and release evidence

### 14.1 Deterministic checks

Run from the root with JDK 17, Android SDK platform 36 and Build Tools 35.0.0. Use the project wrapper. Treat every failed command as a separate issue. Do not skip a check by renaming the task or suppressing the diagnostic.

```bash
./gradlew --version
./gradlew testDebugUnitTest lintDebug assembleDebug
adb devices -l
# With a selected authorised test device and instrumented tests in place
./gradlew connectedDebugAndroidTest
```

Before a distribution build, verify the current Android release requirements, sign with the protected release configuration, inspect dependency licences, check 16 KB alignment and test the packaged output on supported ABIs. A debug APK is an internal development artefact.

| Test ID | Inputs or interruption | Expected observation |
|---|---|---|
| T01 | WGS84 rectangle (lat, lon) (0,0), (0,0.001), (0.001,0.001), (0.001,0) and reversed winding | About 12,309.072 m² and 443.788 m. Reversing preserves the magnitudes. |
| T02 | Hole in first square and a disjoint second square | Net equals outer sum less hole. All edges include the exclusion, outer excludes it. GeoJSON round-trip preserves nesting. |
| T03 | Bow-tie, shared segment, duplicate, self-touch, outside hole and overlapping parts | No misleading total or valid export. Preserve draft and identify the correction. |
| T04 | Replay stale, future, zero-radius, mock, duplicate, biased, drifting and spiked fixes | Gate closes on unacceptable samples. Spike cannot drag the estimate. Stable bias remains visibly possible. |
| T05 | Change threshold, permission, clock, source, orientation and app lifecycle during occupation | Clear stale eligibility and require fresh readings. No background listener remains without visible recording. |
| T06 | Lose internet during style load, pack refresh, walk, backup and sync | Local work survives. Old usable pack retained. Explicit retry and no duplicate sync. |
| T07 | Wrong zone, swapped axes, unknown grid, cross-equator property, missing altitude | Reject or request clarification. Never produce a plausible-looking undocumented transform or invented elevation. |
| T08 | Export, re-import and open independently in QGIS for each supported format | Feature, vertex, part and hole counts match the documented loss policy. Check extent, axes and numeric tolerances. |
| T09 | Subdivision with overlapping reservations, narrow fragment, no access and infeasible lot count | No duplicate deduction or impossible accepted layout. Residuals, violations and source revision visible. |
| T10 | Storage full, corrupted archive, process death and duplicate operation replay | Last confirmed revision survives or gives a recoverable error. No phantom “Saved” result. |
| T11 | Voice navigation, 200% text, portrait, landscape and sunlight | All primary actions reachable, visually distinct and announced. Labels and report units never clipped. |
| T12 | Loss of RTK fixed status or stale corrections mid-window | Precision action disables immediately. Restart with fresh evidence. No automatic rebranding as fixed. |

### 14.2 Field accuracy study

- Use a registered surveyor or authorised reference data to establish independent marks with known reference frame, epoch, horizontal uncertainty and measurement procedure. Document equipment, pole height, sky visibility and local obstructions. Do not use imagery pixels as control.
- Pilot with at least three compatible Android device models, including a single-frequency and a dual-frequency device where available. Use a proposed minimum of ten marks across open sky, tree cover and built-up areas. Reoccupy each mark at least three times in separate time windows. Add a closed test parcel with surveyed corners and include small plots, where metre-level shifts materially affect area. Expand sampling before generalising to a device population.
- Run standard, enhanced and each connected receiver profile separately. Do not tune and evaluate on the same occupations. Count failed windows, rejected captures, time to first accepted result, reacquisition time, satellite conditions, battery impact and correction availability. Treat independent occupations as observations, not the individual 1 Hz fixes.
- Transform reference and measured coordinates into the same validated frame and epoch. Compute east and north residuals, horizontal error, bias, RMSE, median, empirical 95th percentile, maximum, repeat separation, closure, absolute area error and percentage area error. Report by device, environment and solution class. State sample count and uncertainty of estimates. A low area error cannot excuse a displaced boundary.
- Set intended-use tolerances before trials. A proposed internal experiment may evaluate a 5 m phone target, a 1 m corrected target and a 3 cm fixed-RTK target separately. Require sufficient independent reference quality and report the proportion within tolerance as well as unavailable results. No public accuracy statement until the specific hardware, service and environment support it.
- Store pseudonymised results privately with consent. Commit only synthetic fixtures and aggregate evidence cleared for sharing. Use the results to calibrate the warning policy and quality defaults.
