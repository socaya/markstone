# Acceptance and field verification

Keep repeatable software tests separate from independent physical measurements. The reference cases in [contracts](../contracts/README.md) are synthetic. Use the same input files on each platform. A reader must be able to reproduce every reported result from the commit, configuration, environment and fixture version.

## Minimum test matrix

| ID | Exercise | Expected evidence |
|---|---|---|
| V01 | Validate both example envelopes, geographic ranges and geometry independently | Positive schema and topology checks. Negative tests reject extra sensitive fields, malformed rings and an invalid hole. |
| V02 | Recompute every ring on WGS84 in both native clients and the service | Net, gross, excluded, outer and all-edge totals within example tolerances. Winding reversal preserves magnitude after canonicalisation. |
| V03 | Cold start in airplane mode, manually enter, rotate, save, terminate and reopen | No account, no tile requirement, same points, method and revision. Cancel export without modifying data. |
| V04 | Deny location, grant reduced or approximate permission, revoke while sampling, restart, send stale callback | Active mark disabled until fresh qualifying observations. Manual entry always reachable. |
| V05 | Replay a stationary window, duplicates, drift, outliers, mock input and clock discontinuity | No duplicate mark. Reset on ineligibility. No false accuracy claim. Preserve rejection evidence. |
| V06 | Start a delayed write, advance the draft, acknowledge only the old write, then fill storage | No false saved status. Retry the same operation exactly once. Verify the last durable revision survives a kill. |
| V07 | Hole outside parent, crossing, repeated point, shared segment, overlapping parcels, wrong CRS | Explain the issue. Prevent invalid publication. Keep editable drafts. Do not silently repair geometry. |
| V08 | Open export in a second GIS, import and compare all parts | Correct axes, ring parentage, methods where supported, documented losses and no private attachments. |
| V09 | Simulate signal drop during walking or fixed-to-float receiver transition | Preserve the gap, stop precision eligibility, require a new qualified window after recovery. |
| V10 | Two updates from one base, retry after lost response, withdraw with stale operation still queued | Idempotent outcome, explicit conflict and no resurrection. |
| V11 | Two isolated accounts request list, detail, file, tile, history and direct URLs | No leakage in body, counts, previews, logs or cached responses. Repeat after sign-out, account switch and revocation. |
| V12 | Web selects multipart record, switches units and basemap and opens the last edge by keyboard | Two disjoint parts, one true hole, same selected ID and exact source coordinates throughout. |
| V13 | Android TalkBack and iOS VoiceOver, large text, dark mode, split view and phone landscape | Controller reaches every essential action without map gestures or clipped units. |
| V14 | Compare a paper scale bar, printed corner table and permission-restricted basemap | Correct frozen revision, attribution, scale and visible indicative-use notice. |
| V15 | Subdivide a synthetic 200 × 200 ft rectangle with and without an edge road | Eight 50 × 100 ft lots before reservations. A 20 × 200 ft road leaves 36,000 ft². Recompute valid fit and residuals after reserving the road. |

## Field study

Use independent control coordinates of adequate quality, a documented datum, epoch and observation method. A proposed pilot includes at least ten marks across open sky, trees and built-up settings, three independent visits per mark and representative Android and iOS devices. Repeat visits in different time windows. Test each receiver profile separately, with and without corrections where appropriate. Keep tuning data separate from evaluation.

For every occupation record source and OS, environment, time to readiness, accepted count, operator height setup if relevant, reported radius, reference error and availability. Compute east and north residuals in a common validated local frame. Report horizontal RMSE, median, 95th percentile, bias, maximum, failed windows, closure and area error. A sequence of adjacent one-second fixes is one occupation, not independent trials. A correctly sized parcel in the wrong position fails the positioning test.

Set intended-use thresholds before evaluation. Report unavailable results as well as accepted readings. Publication of accuracy requires results for the actual device, software and receiver configuration. Independent legal boundary verification remains outside the app.

## Evidence record

For every test run record feature, commit, implementation and algorithm versions, fixture digest, device/OS, commands, expected versus actual, pass/fail/blocked, issue reference and retest date. Store raw data privately. Add only synthetic reproductions or cleared aggregate results to [status](STATUS.md).
