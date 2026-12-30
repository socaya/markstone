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

## Source layout

- `src/` — React + TypeScript web viewer (served via `server.ts`, Vite-built).
- `server.ts` — Express v1 API: parcels, surveys, deliverables, shapefile / DXF / GeoJSON / KML exports, persistent webhooks, audit ledger, workspace sync.
- `android/` — Kotlin + Compose Material 3 field app (JDK 17, Gradle 8.13, AGP 8.11.1, minSdk 26). See [docs/android.md](docs/android.md) for the implementation order and [android/docs/DEVICE-CHECKS.md](android/docs/DEVICE-CHECKS.md) for the first-build device protocol.
- `ios/` — SwiftUI field app, iOS Simulator CI in `.github/workflows/ios.yml`.
- `contracts/` — Interchange schemas and synthetic fixtures shared across platforms.
- `docs/design/` — Design system, UI/UX standards, and the audit tracker.

### Running locally

```bash
# Web + server
npm install --legacy-peer-deps
npm run dev          # tsx server.ts
npm run build        # vite build
npm run lint         # tsc --noEmit
npm run test         # vitest run

# Android
cd android
./gradlew testDebugUnitTest lintDebug assembleDebug

# iOS
cd ios && swift test
xcodebuild -project Markstone.xcodeproj -scheme Markstone -destination 'generic/platform=iOS Simulator' -configuration Debug CODE_SIGNING_ALLOWED=NO build
```

Web tests require Node 22+ (vitest ^5 depends on `Map.groupBy`). Use `nvm use 22`.

### Deploying the web viewer to Firebase Hosting

The static web viewer deploys to the Firebase project `markstone-app` (live URL: `https://markstone-app.web.app`). Configuration lives in `firebase.json` + `.firebaserc`; hash-router paths all resolve to `index.html` via the SPA rewrite.

**Manual deploy (requires `firebase login` once per machine):**

```bash
npm run deploy:web                # build + deploy to the live channel
npm run deploy:web:preview        # build + deploy to a preview channel named "preview"
```

**Automated deploy (GitHub Actions):**

- `.github/workflows/firebase-hosting-deploy.yml` builds, typechecks, tests, and deploys to the **live** channel on every push to `main` that touches web-build inputs.
- `.github/workflows/firebase-hosting-preview.yml` deploys **expiring 7-day preview channels** on every pull request from inside this repository.

Both workflows require a GitHub repository secret named `FIREBASE_SERVICE_ACCOUNT_MARKSTONE_APP`. Generate it with:

```bash
firebase init hosting:github      # one-time; adds the secret automatically
# or, from the Firebase console:
#   Project settings → Service accounts → Generate new private key
# then paste the JSON into GitHub repo Settings → Secrets → Actions
```

Firebase Hosting only serves the static `dist/` output. The Express API in `server.ts` (parcels, surveys, audit, webhooks, shapefile/geojson/kml/dxf endpoints) runs separately and is **not** hosted by Firebase Hosting. For an integrated setup, pair it with Cloud Run and add a rewrite in `firebase.json` under `hosting.rewrites` pointing `/api/**` to the Cloud Run service.

**Keep the public repository free of personal information.** Use synthetic fixtures only. Never submit production boundaries, titles, identifiable photographs, API keys, signing files or private field logs.
