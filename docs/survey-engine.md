# Survey engine and measurement evidence

The same physical parcel should produce equivalent measurements on Android, iOS and the web when given the same ordered vertices and algorithm version. Matching numbers do not prove that an observed marker is in the correct place.

## Capture state machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Acquiring: Start and permit
    Acquiring --> Sampling: Fresh valid input
    Sampling --> Ready: Window passes
    Ready --> Sampling: Drift or quality loss
    Ready --> Committing: Mark and recheck
    Committing --> Saved: Durable acknowledgement
    Committing --> Recovery: Storage failure
    Recovery --> Committing: Retry same operation
    Saved --> Acquiring: Next marker
    Ready --> Idle: Pause or source change
    Sampling --> Idle: Pause or source change
    Acquiring --> Idle: Stop or revoke
```

On expiry, revocation, user stop or loss of foreground eligibility invalidate a ready position immediately. Never reuse an accepted window. An already submitted durable edit remains a storage operation independent of the sensor subscription.

**Initial test profile.** Screen for valid coordinates, current receiver session, increasing fix time, age 0–3 s and positive finite reported radius at or below 5 m. Offer 3 m and 10 m profiles with explanations. Keep at most ten readings over fifteen seconds. Restart after a gap longer than three seconds. Choose the geodesic medoid and require at least six inliers within 2.5 m, at least 80% inliers, five seconds of coverage, the latest point included and no excessive drift. Retain the exact accepted mask and rejected reasons. The [full algorithm](field-requirements.md) defines further checks.

Compute the centre in a tested local tangent plane or reproduce the reference method for very small windows. Assign a new algorithm ID before changing the estimator. Log elapsed time, UTC source time, receiver, quality convention, sample count and spread privately. A steady cluster may be systematically biased. Do not report the chosen threshold as the achieved error. Review repeat occupations against independent control.

## Canonical geometry

- Use named internal coordinates. GeoJSON is longitude then latitude in WGS84 decimal degrees. Keep originals, units, CRS, epoch, transformation and raw evidence separately on the device. The viewer projection uses two dimensions.
- A polygon has an outer ring and zero or more internal holes. A MultiPolygon has disjoint interiors. Close each ring exactly once for exchange. Winding is counter-clockwise for the exterior and clockwise for holes. Reject overlapping parts, crossed lines, repeated interior vertices, zero area and outside holes. Test cases crossing the date line must fail explicitly until supported.
- Use a robust topology library. Metric buffers, subdivision cuts and snapping require an appropriate local projection. Use ellipsoidal geodesics for user-facing horizontal area, perimeter and bearing under the v1 profile. Never measure in Web Mercator pixels or square degrees.
- For WGS84 UTM near Uganda test zones 35 and 36 in both hemispheres. Record the zone and hemisphere, verify the transformation area and decline an unknown Arc 1960 or local transformation. Keep original coordinate values on import. A map image cannot provide datum control.
- Let gross area equal the sum of absolute exterior areas. Excluded area equals the sum of valid holes. Net area equals gross less excluded. Outer perimeter counts exterior edges only. Total boundary length includes hole edges. All include last-to-first segments. Keep usable area after planning constraints separate.
- Base units are metres and square metres. One acre is 4,046.8564224 m², a decimal is 40.468564224 m² and a hectare is 10,000 m². Calculate unrounded and format last. Use explicit scale and north basis for printed bearings. Terrain estimates require a documented elevation source, coverage and vertical datum.
- Display separate statuses for measured, traced, entered, imported and proposed records. Retaking a marker preserves the original observation. An edited measured vertex becomes a derived manual revision. Satellite imagery never changes the underlying observation.

## Receiver qualification

For each supported phone and accessory record OS, firmware, transport, frequency capability, antenna geometry, correction provider and solution semantics. Distinguish fixed, float, differential, autonomous and unavailable. Test expiry of corrections and reconnection. An NTRIP profile must disclose outgoing GGA position and protect credentials. Use a registered surveyor or suitable independent reference source for check marks. Report horizontal bias, RMSE, median and 95th percentile, time to readiness and failed windows by environment. The [verification plan](verification.md) distinguishes synthetic tests from field evidence.
