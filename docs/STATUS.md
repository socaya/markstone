# Development status

**29 December 2026 · documentation baseline**

| Area | Evidence | Next acceptance gate |
|---|---|---|
| Repository | Product requirements, native guides, design reference, proposed contracts and synthetic examples | Review P0, record maintainer decisions and select authorised source integration path |
| Android | Separate 0.1.1 reference built outside this repository. Twelve JVM tests passed. Lint reported zero errors and 13 warnings. No device or field verification. | Integrate authorised source or bootstrap an equivalent native implementation. Preserve the previous installation and data. |
| iOS | SwiftUI and Core Location design only | Create the Xcode build and prove the first offline plot on a simulator and handset |
| Geometry | Positive synthetic reference examples and specified negative cases | Run the same examples on both mobile clients, then compare independent physical control points |
| Publication | Proposed owner-only API and JSON Schema | Implement only after mobile parity. Verify conflict, withdrawal and isolation tests. |
| Web | Later read-only viewer specification | Verify W1 prerequisites before building the portfolio and parcel inspector. |
| Release | No distributed production build, deployed service or live viewer established by this repository | Follow the platform-specific privacy and release checklist |

## Implementation ledger

One entry per tested increment. Include date, commit, affected requirement, platform, observed result, exact commands and test counts, device and OS where applicable, synthetic evidence link, remaining limitation and next action. Preserve failed attempts when they explain a known limitation. Mark blocked work explicitly. Never include actual titles, locations, credentials or customer screenshots.
