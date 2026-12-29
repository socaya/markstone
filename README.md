# Markstone App

**Land mapping & measurement** · Android and iOS first · Web viewer later

Markstone helps people record markers, map separate pieces of land, exclude internal areas and inspect how the measurements were obtained. The field app must work without a connection or account. An owner can later choose which saved revisions to make available on the web.

**Repository status** — Development documentation, design proposals and synthetic interoperability fixtures. This repository does not currently distribute an Android app, iOS app or hosted service. Measurements are indicative. A plot outline is not an official cadastral determination.

## Start here

1. Read the [delivery plan](plan.md) for release order, requirements and the first engineering tasks.
2. Read [architecture and data ownership](docs/architecture.md) and the [survey and accuracy specification](docs/survey-engine.md).
3. Use the [mobile experience](docs/mobile-design.md), [design sheets](docs/Markstone_App_Design.pdf), [Android guide](docs/android.md) and [iOS guide](docs/ios.md) to implement equivalent field journeys.
4. Validate using [shared test cases](docs/verification.md) and [synthetic examples](contracts/examples/). Record results in [project status](docs/STATUS.md).
5. After mobile parity, implement [optional sync](docs/sync-api.md) and the [web land viewer](docs/web-viewer.md). Apply [privacy and release controls](docs/privacy-release.md) throughout.

## Gemini in Antigravity

Open this repository as the workspace root. Read [AGENTS.md](AGENTS.md) and use the [Markstone workflow](.agents/workflows/markstone.md). If the workspace recognises it, run `/markstone`. Otherwise paste the workflow steps into Gemini. Start with a real offline plot on both platforms. Keep web implementation behind the mobile and data readiness checks.

## Engineering references

- [Full field feature catalogue](docs/field-requirements.md) and [Android design and development workbook](docs/Markstone_App_Antigravity_Guide.md)
- [Versioned parcel interchange](contracts/README.md), [JSON Schema](contracts/parcel-revision.schema.json) and [proposed HTTP contract](contracts/openapi.yaml)
- [Contribution and review process](CONTRIBUTING.md)

**Keep the public repository free of personal information.** Use synthetic fixtures only. Never submit production boundaries, titles, identifiable photographs, API keys, signing files or private field logs.
