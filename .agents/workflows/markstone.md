---
description: Develop Markstone App for Android and iOS first, then the authorised web land viewer
---

1. Read AGENTS.md, README.md, plan.md, docs/STATUS.md and contracts/README.md. Inspect the current tree, branch, tests and local edits. Respect the scope of the user's current request.
2. For a documentation request, update the affected specifications, cross-links, feature coverage and synthetic examples. Validate the results and finish without publishing binaries or private data.
3. For an implementation request, find the first unmet dependency in the root plan. Follow docs/android.md, docs/ios.md, docs/mobile-design.md and docs/survey-engine.md. Use existing source if provided. If only specifications exist, bootstrap the authorised platform following its guide. Do not run nonexistent build commands. Preserve compatible identifiers and data.
4. Deliver one end-to-end journey at a time, from visible action to durable storage, error recovery and automated test. Start with a manually entered plot that survives an offline restart. Add GPS only after geometry and storage agree. Verify both platforms against the same fixtures.
5. Use docs/verification.md. Run the available checks and capture exact results and limitations in docs/STATUS.md. Never use a successful simulator run as field evidence. Keep working on independent items if hardware or a service is missing.
6. After mobile parity implement the optional service in docs/sync-api.md and contracts/openapi.yaml. Verify owner access, replay, withdrawal and stale-base conflicts before starting docs/web-viewer.md. Keep W1 read-only. Never upload all local drafts automatically.
7. Stop at the requested scope. For a full implementation continue through unblocked work, update the evidence ledger and report remaining external dependencies. Never silently deploy or publish.
