# Markstone App | Delivery plan

**Decision record · 29 December 2026**  
Use native Android and iOS clients for field capture. Deliver a responsive web application for viewing plotted land after the mobile record and exchange format are proven. This repository begins with specifications and test examples. See [status](docs/STATUS.md) before assuming any feature exists.

## Product boundary

A person walks to known markers, records or enters their positions, inspects the resulting geometry and keeps a reliable copy offline. A property can include multiple titled plots. A plot can contain several disconnected parts and exclusions. A later owner-controlled service publishes selected revisions to a private web portfolio. Publishing source documentation must never make owners' parcels public.

The full feature catalogue is [here](docs/field-requirements.md). Every work item needs a visible action, persisted output, failure recovery and a reproducible check. This roadmap governs sequencing if an older reference document uses different milestone names.

## Ordered backlog

| ID | Outcome | Work | Evidence before closure |
|---|---|---|---|
| P0 | Reproducible baseline | Confirm supported OS versions, signing owners and data policy. Adopt shared examples and schema. Bootstrap native builds independently. | Clean checkout instructions, Android build, iOS simulator build, identical parsing of valid and invalid fixtures. |
| P1 | First usable offline plot | Enter four corners, draw, undo, validate, measure, name, save, recover and export on both platforms. | Airplane-mode restart on both phones. Same ordered corners, area, perimeter and outgoing legs. |
| P2 | Reliable field observations | Foreground GPS, quality window, provenance, retakes, no-access path, stale and simulated fixes. | Real phone trials, permission changes and an independent control-point comparison on each platform. |
| P3 | Portfolio and editing | Multipart plots, holes, revisions, selected vertex edits, search, units, archive and private backup. | Revision restore, storage interruption and independent GIS round-trip. |
| P4 | Advanced mobile tools | Add walk, traverse, offline layer packs, satellite and comparison layers, CRS conversion, reporting, import, subdivision, correction receivers and optional property evidence by verified capability. | Per-feature checks in the field catalogue. Unsupported hardware stays explicitly unavailable. |
| S1 | Optional online exchange | After P1–P3 parity, implement authenticated immutable publication, conflicts, tombstones, owner-only lists and explicit withdrawal. | Two-device conflict, idempotent retry, access separation, deletion and recovery evidence. |
| W1 | Web viewer | After S1 passes, implement map plus searchable list, deep links, layer controls, fit, detail inspector and accessible coordinate list. | Selected revision matches both phones. An unauthorised user sees no record, map fragment or derived metrics. |
| W2 | Web review and sharing | Comparison, measurement overlays, exports, controlled invitations, print and performance work. | Revocation and privacy tests, keyboard-only review, large portfolio timing and paper calibration. |
| R1 | Release | Harden each client before its own release. Optional integrations do not block an offline mobile release. | Named release owner signs off on the [release controls](docs/privacy-release.md) and open scope. |

P0–P3 define the shared mobile baseline. Android and iOS can progress concurrently. P4 continues as independently tested milestones. Start web implementation only after both phones can produce the same approved parcel revision and S1 can restrict data to its intended readers. Web discovery and schema review can happen earlier.

## First implementation tickets

1. **DATA-01.** Validate both interchange fixtures. Add a bow-tie, invalid hole, swapped axis and non-finite input rejection test. Record shared tolerances and expected vertex order.
2. **AND-01.** Check for an existing Android build. Preserve any compatible reference source supplied by its owner. Otherwise create a Kotlin Compose project. Implement numeric entry through durable SQLite save and reload.
3. **IOS-01.** Create a SwiftUI project with the same synthetic example. Reopen the saved shape after process termination. Keep model tests independent of the map SDK.
4. **GEO-01.** Compare serialized features, counts, geodesic totals, outgoing bearings and validity decisions. Align implementations before adding GPS.
5. **UX-01.** Implement the capture panel and per-corner provenance. Test denial, stale fix, interrupted save and retry. Confirm that an old callback cannot mark the next corner.
6. **QA-01.** Record exact commands, device models, versions and redacted results in the status ledger. A local demo is insufficient for a field accuracy claim.

## Decisions still requiring product or operational input

- Confirm the minimum iOS version, Apple team and registered bundle ID before distribution. The existing Android package is a compatibility proposal pending integration with the original signing owner.
- Choose map providers after checking coverage in the intended area, offline rights, attribution and print rights. The core cannot depend on a paid style.
- Decide whether operators need cross-device backup of raw observations. The viewer contract below deliberately transfers only geometry, approved summary fields and provenance categories.
- Confirm legal, privacy and retention requirements for the intended markets before collecting titles or identifiable ownership records. No ownership verification service is assumed.
- Record receiver-specific corrections, reference frames and accuracy trials separately. Treat an untested receiver as unsupported.

## Completion policy

Each PR names a requirement, tests, data impact and remaining limitation. Keep source, tests and documentation together as implementation advances. Never report a milestone complete solely because a design, status table or interface exists.
