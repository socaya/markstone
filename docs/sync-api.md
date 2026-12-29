# Owner-controlled publication and synchronisation

Mobile capture works independently of this optional service. The website reads only an explicitly approved projection of a saved record. Publication is not device backup. A full backup, if introduced, must have separate encryption, consent, recovery and deletion semantics.

## Publication sequence

1. Open a saved revision and choose **Make available online**. Preview the exact boundary, alias, measurements, source categories and save time. Explain who receives precise coordinates. Exclude raw evidence, drafts, title scans, valuation and ownership details.
2. Freeze the approved representation under the [parcel contract](../contracts/README.md). Save its operation ID, payload digest and last published revision in the local outbox. Offline state reads “Queued”. Cancelling before dispatch removes the pending item without deleting the plot.
3. Obtain a short-lived authenticated session. Use a standards-based identity flow with PKCE on mobile. The server validates the session, principal, scope and object ownership on every operation. Never accept an owner identity supplied in JSON. A browser backend can hold the API bearer token server-side and issue a protected session cookie to the web client.
4. In one transaction check the scoped operation key, validate the new revision and geometry, lock the current head, compare the base, insert an immutable revision, update spatial indexes and record the outcome. Store publication time separately. Confirm only after commit.
5. If the network breaks after commit, replay the identical request and key. After rechecking current authorisation, return the recorded outcome for the same digest without advancing the head. A changed payload on the same key returns 409. A withdrawal or later access restriction must override a previously cached response.
6. Mobile switches to “Available online” after durable acknowledgement. A later local edit is private until explicitly published. A newly authorised viewer must never gain the device's local evidence through this API.

## HTTP behaviour

See [OpenAPI 3.1](../contracts/openapi.yaml) for request and response schemas. The service is a proposal. All requests use TLS. Bound payload size, vertex count, pagination, recursion and computational cost before heavy processing.

| Request | Behaviour |
|---|---|
| GET /v1/parcels | Return an owner-scoped page of current published summaries sorted by publication time and ID. Opaque cursors bind to subject and snapshot. Limit 1–100. Refresh on expiry. |
| GET /v1/parcels/{parcelId} | Return the latest permitted publication and publication time. No history by guessing revision IDs. |
| POST /v1/parcels/{parcelId}/revisions | Require Idempotency-Key, parcel/body ID equality, matching base, valid schema and recomputed totals. 201 returns the accepted projection. |
| DELETE /v1/parcels/{parcelId} | Require a scoped operation key and X-Base-Revision matching the current head. Record withdrawal, invalidate access and return 204. Retain a tombstone so old queued writes cannot resurrect the record. |

401 pauses sync for authentication. Return the same 404 response for absent and inaccessible parcels. Use 409 for stale base or operation mismatch, 413 for a large body and 422 for a semantic rejection. Retry 429 and transient service errors with bounded exponential backoff and jitter, respecting Retry-After. Never automatically retry a conflict as a new operation. Keep response messages free of sensitive values.

## Conflicts and recovery

If both devices start from R1 and the first publishes R2, a second write based on R1 returns 409. Preserve the other draft locally. Fetch the permitted head. Offer keep online, keep a separate local copy or compare and deliberately publish a reviewed successor based on R2. Do not auto-merge moved markers. On withdrawal, cancel retries and remove the cached online copy. Require a separate explicit republish flow under a fresh publication identity in v1.

Use owner-scoped tables for parcels, revisions, operation results, withdrawals and audits. Index geometry for viewport queries, and enforce ownership before deriving counts or tiles. Keep staging and production credentials separate. Monitor latency, rejected writes and retry depth with aggregate counters. A restore drill must verify withdrawals and revoked access after data recovery.

## Deliberate W2 extensions

Grant management, history, web-generated file downloads, filtered spatial pages and private tiles require new versioned operations, permissions, expiry and audit tests. They are absent from the initial API. The first website may filter the complete authorised summary set locally and fetch the selected geometry on demand. Never infer global totals from a partially loaded page.
