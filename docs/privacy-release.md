# Privacy, security and release readiness

The source documentation is public. Customer data, field evidence, mobile backups and the future authenticated viewer are private. The following are release requirements, not a declaration that the controls have shipped.

## Data boundaries

| Information | Default | Before sharing or releasing |
|---|---|---|
| Boundary and measurements | Local to the device | Explicit preview of the exact approved revision, recipients and service. A shape alone can identify a property. |
| Original fixes, capture logs, photographs | Local evidence, excluded from viewer | Separate consent and protected evidence export with metadata review. |
| Ownership, titles and valuation | Optional sensitive records | Require tested encrypted storage, recovery, retention and access restrictions before collection. |
| Map tiles and search | Offline grid available | Explain that online providers see the requested region. Do not send private plot names to public geocoders. |
| Receiver corrections | Disabled until configured | Explain location transmission, protect credentials and retain no raw GGA in analytics. |
| Diagnostic data | Minimal aggregate counters | Exclude coordinates, precise bounds, tokens, filenames, plot aliases and raw receiver messages. |

## Engineering checks

- Use the platform secure key facilities and established encryption libraries. Verify locked-device behaviour, key loss, encrypted backup recovery, file permissions and restore exclusions. Never commit live secrets or embed server credentials in a client.
- Establish authenticated ownership on the service. Check every list, geometry, derived tile, file, report and revision separately. Separate tenant and principal cache keys. Prevent unauthorised access to counts, preview thumbnails and historical records.
- Use secure transport and restricted, short-lived sessions. Protect web cookies with Secure, HttpOnly and an appropriate SameSite policy. Apply CSRF protection to mutations, escape aliases, restrict content sources and isolate uploaded files. Keep protected API responses out of shared caches and service-worker storage.
- Restrict imported sizes, decompression ratios and nested geometry. Disable unsafe XML features, remote resource loads and spreadsheet formula execution. Validate file types and output paths. A failure leaves the last valid record intact.
- On sign-out or account change clear private in-memory projections, caches, callbacks and subscriptions. On withdrawal invalidate derived files and grants. Disclose that already downloaded exports remain outside the service's control.
- Document locally applicable law, lawful data handling, support contacts, retention limits, deletion and incident response with the responsible operator before launch. Verify imagery rights independently for display, caching, printing and redistribution.

## Delivery controls

| Gate | Required evidence |
|---|---|
| Pull request | Relevant domain and UI tests, schema checks, no secret or private fixture, migration and rollback notes, accessible failure states |
| Android | Reproducible wrapper build, lint, device tests, native ABI verification, controlled signing, permissions review, data safety disclosures and internal distribution check |
| iOS | Shared scheme, unit and UI tests, real handset, dependency privacy declarations, owner-managed signing and provisioning, archive validation and controlled TestFlight review |
| Service | Authenticated object isolation tests, rollback-compatible migration, protected backup and recovery rehearsal, quotas, monitoring and revocation verification |
| Web | Supported desktop/mobile browsers, keyboard and screen reader review, private caching audit, map attribution, large data profiling, signed-out and expired-session tests |

Begin with internal builds. Promote only the tested artefact. Monitor crashes, storage failures and publication errors without logging precise locations. A rollback pauses affected writes or withdraws the feature flag, preserves the last valid local revision and maintains compatibility with already installed clients. Never resolve an update problem by instructing a user to wipe their only copy of a plot.

[OWASP object authorisation](https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/) · [Apple privacy information](https://developer.apple.com/app-store/app-privacy-details/) · [Android permissions](https://developer.android.com/develop/sensors-and-location/location/permissions/runtime)
