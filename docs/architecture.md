# Architecture and record ownership

## Decisions

| Topic | Proposed decision | Reason and consequence |
|---|---|---|
| Clients | Kotlin and Compose for Android, Swift and SwiftUI for iOS | Native permissions, storage, GNSS integrations and accessibility differ. Share contracts, fixtures and business rules. Budget for two sets of UI tests. |
| Geometry | WGS84 interchange, geodesic calculation and independent topology validation | Map projection is a display concern. A provider change must not alter a boundary. Use matched numerical fixtures to detect drift across libraries. |
| Persistence | Transactional local store, private attachment directory and immutable saved revisions | A network outage cannot block recording. Drafts and observations are private until the owner explicitly publishes a selected view. |
| Service | Optional API with PostgreSQL/PostGIS, protected files and background workers | Suitable for spatial queries and version history. Start with one service and separate worker responsibilities. No dependency from local capture to service availability. |
| Web | TypeScript, accessible component library and MapLibre GL JS are candidate choices | Read-only viewing first. Isolate the renderer so the list, evidence summary and printable tables still work without WebGL. |

These are design choices. A maintainer may replace a candidate with a measured alternative through a short decision record covering cost, migration and acceptance tests.

## Proposed layout as code is introduced

Keep the current root for documentation. Use `android/` for the Gradle root, `ios/` for the Xcode project and shared scheme, `contracts/` for interchange and test data, `service/` for the optional API and `web/` for the later viewer. Integrate an existing native project without changing its identity or creating a nested Git repository. Create directories only with working deliverables.

```mermaid
flowchart TD
    A["Android field editor"] --> L["Local Android store"]
    I["iOS field editor"] --> M["Local iOS store"]
    L -->|Owner selects revision| E["Redacted export"]
    M -->|Owner selects revision| E
    E --> F["Offline GIS file"]
    E -->|Opt in| U["Authenticated publication API"]
    U --> V["Validate and commit"]
    V --> R["Private spatial revisions"]
    W["Web viewer"] --> Q["Authorised read API"]
    Q --> R
    Q --> G["Access grants"]
```

### Ownership and lifecycle

A property groups plots without combining their legal identities. A parcel has a stable ID, a working draft and zero or more immutable saved revisions. A draft may be invalid. A saved boundary requires valid geometry. One revision contains ordered parts, each with exactly one outer ring and zero or more inner rings. Coordinates are never primary keys. A marker can have many observations. A revised point references its predecessor. A read projection is a minimal version of a saved revision that the owner permits a viewer to see.

| Local record | Minimum information | In viewer v1 |
|---|---|---|
| Property and private evidence | Internal ID, labels, notes, tenure, optional financial fields and protected file references | Excluded |
| Parcel | UUID, property reference, current local revision and draft ID | Parcel UUID, owner-approved alias |
| Revision | UUID, source revision, time, actor, purpose, validation and metrics versions | Publication ID, previous published ID, save time and nominated metrics |
| Part, ring, vertex | UUIDs, parentage, ordering, coordinates and method | Nested geometry and collection-level source categories only |
| Observation | Time basis, provider, CRS, original sample, quality, acceptance and rejection reasons | Excluded |
| Publication outbox | Operation UUID, payload digest, published base ID, attempt count and acknowledgement | Excluded |
| Grant | Principal, parcel, capability, expiry, issuer and revocation | Server-enforced access only |

Treat draft persistence, saving a revision, and publication as different operations. A device may have newer local data than the website. Show “Saved on this device”, “Queued for publication”, “Available online” and “Conflict” separately. Use a separate publication chain if intervening local revisions were never uploaded. Withdrawal affects online access. It never deletes the local source.

### Performance and failure design

Apply geometry work to a frozen immutable snapshot in a background task. Tag every result with the revision ID and discard stale completions. Bound streams and queues. A failed write retains the last good revision. Store only a simplified display copy at low zoom. Export and totals always use the validated source. Index parcel bounds and maintain stable list order. Use resumable migrations with a verified old fixture, a failure rollback test and a record-count comparison before activation.
