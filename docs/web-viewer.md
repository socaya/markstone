# Web land viewer | Later delivery phase

**Purpose.** An owner opens a browser, sees their authorised plotted lands together, finds one, inspects its boundaries and understands which revision they are viewing. A reader can inspect only the parcels and fields granted to them. Web v1 is read-only for land geometry. Do not add web boundary editing, automatic title lookup or cadastral certification to this release.

## When to start

Start W1 only after Android and iOS agree on the same multipart example, offline users can explicitly publish a revision through S1 and the access tests demonstrate isolation. A user without an online account may continue using the mobile app indefinitely. A local GeoJSON preview can be delivered separately if selected. It must process files locally, clearly identify the file as local and never publish it implicitly.

## Information architecture

| Route | Main experience | Required empty or error state |
|---|---|---|
| `/lands` | Searchable authorised portfolio, map/list toggle, total plot count, current unit and date of last refresh | No published plots explains how to publish a saved revision. Distinguish a filter with no results. |
| `/lands/map` | Synchronized map, list and selected parcel. Fit all, fit selection and search by alias. | Source outage keeps valid outlines and tables available. Show partial coverage and retry. |
| `/lands/:id` | Overview, multipart breakdown, latest published time, methods, geometry, measurements, vertex table and permitted actions | Missing and unauthorised objects return the same neutral view. A withdrawn plot clears its details. |
| `/lands/:id/revisions` | Owner history, side-by-side changes, timestamp, published ancestor and changed totals | A first publication has no baseline. Never substitute a different plot for comparison. |
| `/lands/:id/print` | A4/A3 preview and a rights-aware table and vector plan | If imagery printing is disallowed, use a plain outline with attribution as required. |
| `/access` and `/preferences` | Owner-managed access grants, expiry, revocation, display units, locale, accessibility and session controls | Expired access removes data and offers a safe return to the authorised list. |

The portfolio and latest revision routes are W1. History, custom print, grants and controlled downloads are W2. Do not expose future routes before their supporting API and permission checks exist. IDs are opaque. Avoid names, coordinates, tokens or exact bounds in shareable URLs, browser analytics and page titles.

## Map workspace

**Desktop.** Use a narrow navigation rail, a 300–360 px searchable list and a flexible map. Open a 340–420 px inspector when width allows. Collapse one side before reducing the map to an unusable sliver. At tablet widths toggle list and inspector. On phones use a map, compact top toolbar and draggable sheet with accessible expand/collapse buttons. Preserve the selected ID, filters and camera across rotations. Offer a table-first view when WebGL is unavailable.

**Layer order.** Base layer, optional administrative context, authorised additional overlays, unselected outlines, selected polygon fill with real cut-outs, boundary line, numbered vertices and labels. Support street, satellite, hybrid, topographic and neutral views by provider rights. Label the imagery source, capture date when known, scale and attribution. Switching styles must not change coordinates, current selection or reported measurements. Show shape, line pattern and text distinctions beyond colour.

**Interaction.** On initial load fit the returned authorised results. A click, a keyboard selection or a table row activates the same ID. Bring all disconnected parts into view, then allow focus on any part or hole. When multiple parcels overlap, offer a chooser. Panning does not clear the filters. Offer “Search this area” instead of silently changing the result set. Fit shortcuts must exclude hidden and unauthorised features. Maintain back/forward navigation without exposing sensitive camera details.

**Search and filter.** W1 uses alias, published date, source method, parts and net-area range with unit-aware numeric conversion. Only filter by fields actually supplied. Filters must disclose their scope. List totals count each parcel once and include only the latest authorised revision. A sum of plot areas can double-count overlapping plots. Label it “Sum of recorded areas”. Show an optional union calculation separately with its method and constraints. Show filtered totals only when all relevant pages or a matching server aggregate have arrived.

## Inspector and comparison

1. Display the approved alias, publication state, version, saved time, published time, measurement basis, source categories and indicative-use notice. Never imply a fresh device reading or a live mobile connection.
2. Show gross, excluded and net area, outer length and all ring lengths. Let users switch units without changing the stored geometry. On any inconsistency show a verification warning and disable official-looking report output.
3. Expand parts and holes. The corner table lists part, ring, sequence, longitude, latitude, outgoing length and true bearing. Suppress the redundant closure row. Highlight the point and outgoing line on focus or selection. Provide copy only under applicable permissions. Do not invent per-corner accuracy when the viewer payload contains only source categories.
4. In W2, compare two permitted revisions of the same parcel. Overlay old and new outlines with a legend, calculate added and removed area through a validated operation and state the difference in net area. Without stable vertex identity, report spatial differences rather than assuming vertex 3 maps to vertex 3.
5. Temporary ruler, bearing and area sketches are session-local overlays. Provide a clear action and mark them as estimates. They cannot alter the parcel. Keep export and print commands distinct from measurement tools.

## Access and sharing

| Capability | Owner | Invited viewer | Anonymous |
|---|---|---|---|
| Latest approved map and summary | Own parcels | Granted parcels until expiry | None |
| Full displayed geometry | Yes | Only when deliberately included in grant | None |
| Earlier revisions | Yes while retained | No by default | None |
| File export or print command | Yes subject to provider terms | Separate explicit capability | None |
| Invite, revoke or withdraw | Yes | No | No |
| Edit surveyed geometry in browser | No in W1/W2 | No | No |

The initial contract is owner-only. W2 needs server-side grant, revocation, history, export and audit endpoints before those features become available. A viewer who receives precise geometry can copy it. Hiding download controls cannot prevent that. For approximate-only sharing generate a separate, server-redacted representation and remove precise coordinates, bounds, detailed metrics, hidden layers and file links from responses.

## Data loading and performance

Begin with authenticated, cursor-paged metadata and load full geometry for the selected revision. For modest portfolios stream authorised pages with cancellation and partial-loading indicators. For large portfolios add a permission-filtered viewport endpoint or private vector tiles derived from indexed geometry. Derive simplifications only for display and carry revision IDs. A selected boundary and any exported measurement use the original validated representation. Cancel obsolete requests on pan or account switch. Reject late responses from the previous account or selection. Do not make a third-party geocoder request using private parcel names.

Proposed performance checks use a documented desktop and midrange mobile device, a fixed network profile, 1,000 plots and one 10,000-vertex feature. Measure first usable view, selection-to-inspector latency, dropped frames, peak memory and request count. Target under 2.5 seconds for the first usable list under the chosen test profile and p95 under 300 ms for cached selection. Report actual results and use smaller pages or workers where needed.

## Viewer acceptance

- **WEB-01.** Publish from Android and iOS independently. Each approved plot appears once. An unpublished edit stays off the website. The displayed timestamp belongs to the chosen revision.
- **WEB-02.** Use the multipart example. The list counts one parcel, the map shows two pieces and one transparent hole, and the net area matches mobile within the shared numerical tolerance.
- **WEB-03.** At 360, 768 and 1440 CSS pixels select a plot by keyboard, focus the last edge, change units, change style, reload a permitted deep link and return to the list. There must be no map-only action.
- **WEB-04.** Disable the provider, fail a geometry request and disconnect the network. Show the last verified state with a time or a neutral unavailable state. Never turn a failure into a zero-acre plot.
- **WEB-05.** Withdraw the plot, revoke a viewer, switch accounts and use browser Back. Protected data must disappear on the next authorisation check. Reject direct requests for every derived resource. Disclose that offline copies already downloaded cannot be recalled.
- **WEB-06.** Inspect printed units and scale, PDF rights, excluded area, attribution and visible revision. Verify that names and precise positions are absent from telemetry, public URLs and unauthorised previews.
