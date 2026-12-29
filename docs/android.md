# Android implementation

## Baseline and import

The documentation repository has no Android source at initial publication. A separate 0.1.1 development reference exists. Use it only if supplied for the task. Never automatically publish a private project to this public remote. Inspect the existing tree first. If integrating, preserve source history, local SQLite schema, application ID and signing arrangements. The legacy application ID is `com.vitalworks.vitalgeo`. Use Markstone App for the launcher and Markstone in the header. The separate debug APK has a different signer from the earlier prototype. Never uninstall an existing copy to solve a signature conflict if it holds unique data.

The reference baseline uses Kotlin, Compose Material 3, JDK 17, Gradle 8.13, Android Gradle Plugin 8.11.1, SDK 36, Build Tools 35.0.0 and minimum API 26. These are reproducibility inputs. Verify supported release requirements before shipping. If starting fresh, choose supported pinned equivalents and record compatibility. Preserve the Gradle wrapper and its checksum. Store SDK paths and provider configuration outside Git.

## Implementation order

1. **AND-01.** Create or import one working Gradle application in `android/`. Keep field logic testable on the JVM. Use the synthetic rectangle for the first entry, validation, save, relaunch and GeoJSON export journey.
2. **AND-02.** Use a lifecycle-aware ViewModel and immutable state. Use SQLite transactions or tested Room migrations for ordered draft edits, revisions and an evidence journal. Use DataStore for preferences. Keep map cameras and selections across rotation. Drain pending edits safely before leaving the plot.
3. **AND-03.** Add a foreground GPS adapter over LocationManager. Request coarse and fine access together when precision is needed. Handle approximate access, revoked permission, disabled provider and missing GPS explicitly. Use elapsedRealtimeNanos from the fix for age, and retain fix UTC separately. Drop callbacks from invalidated sessions. Treat fused locations as a separately identified provider.
4. **AND-04.** Integrate MapLibre Native. Keep geometry independent of style lifecycle. Cache licensed regions only, retain the local map on failure, and give the map an accessible list equivalent. Render in a background-safe manner, avoid per-frame object creation and test native ABI alignment.
5. **AND-05.** Add walk recording as a user-started workflow. If recording while the app is out of view is necessary, verify location service permissions and foreground-service type for the targeted Android versions. Offer a visible pause/stop notification. Ordinary stationary capture must unregister when no longer active. Use WorkManager for deferrable transfers, never as a GPS sampling clock.
6. **AND-06.** Use system file pickers for import and export, Android Keystore for protected key material and private storage for evidence. Validate backup exclusions by restore tests. Use protected public-client provider configuration. Never embed a server credential.

## Build gates

After a Gradle root exists, run from that root. Select an authorised test device before instrumentation.

```bash
./gradlew --version
./gradlew testDebugUnitTest lintDebug assembleDebug
adb devices -l
./gradlew connectedDebugAndroidTest
```

Check test discovery, exact counts and skips. Inspect the merged manifest, permissions, APK label, signature, ABI and 16 KB alignment where applicable. Test a cold launch on a supported minimum-version device and a current Android device. Verify permission downgrade, process death, disk-full retry, no Play Services, landscape, large text and offline map fallback. Compare a shared geometry fixture on iOS. Use a release keystore controlled by the owner, then verify the signed bundle in a testing track before any production action.

[Location permissions](https://developer.android.com/develop/sensors-and-location/location/permissions/runtime) · [Location semantics](https://developer.android.com/reference/android/location/Location) · [16 KB page sizes](https://developer.android.com/guide/practices/page-sizes) · [Field workbook](Markstone_App_Antigravity_Guide.md)
