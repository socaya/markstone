# iOS and iPadOS implementation

## Establish a native baseline

Start with Swift, SwiftUI and Core Location. Use iOS 17 as a proposed minimum pending target-device review. Record the chosen Xcode version, deployment target, owner-approved bundle identifier, team and supported devices. Do not invent an Apple team ID or assume the Android ID is available. Create `ios/Markstone.xcodeproj` with a shared `Markstone` scheme, app target, unit tests and UI tests. Pin Swift packages and commit the resolved versions where appropriate. Simulator work must not require a production signing identity.

| Responsibility | Proposed implementation | Test |
|---|---|---|
| Navigation and presentation | TabView, NavigationStack, iPad split view, accessible sheet detents and observable state on the main actor | Dynamic Type, VoiceOver and a hardware keyboard can complete manual entry and export. |
| Local record | Transactional SQLite repository through a maintained Swift adapter, or a proven equivalent. Serialise changes through a dedicated actor. | Interrupt a transaction, relaunch, migrate a v1 fixture and check sample ordering and draft IDs. |
| Measurement | Tested ellipsoid geodesic library through Swift or a C bridge and a robust topology implementation such as GEOS through a maintained binding | Shared fixture thresholds, hole containment, winding and invalid shapes. Verify licence, simulator and device architectures before adopting a native dependency. |
| Mapping | MapLibre Native for iOS through a SwiftUI representable and coordinator. Keep MapKit an optional separate renderer if justified. | Replacing a style restores selection, camera, overlays and mandatory attribution. No tile extraction between providers. |
| Storage and export | Application Support for private records, explicit file protection, Keychain for tokens and keys, fileImporter and fileExporter for scoped exchange | Denied access, file picker cancel, file protection while locked, overwrite confirmation and incomplete archive recovery. |

## Core Location contract

1. Show a purpose explanation when GPS is chosen. Supply a specific `NSLocationWhenInUseUsageDescription` explaining corner capture. Ask for When In Use for normal surveying. Opening a saved plot requires no position permission.
2. Inspect authorisation status and accuracy authorisation on entry and changes. When accuracy is reduced, keep navigation clearly approximate and block precision corner acceptance. Offer numeric entry or drawing. If temporary full accuracy is justified, supply a matching purpose key and usage explanation. Respect refusal and avoid repeated prompts.
3. Use a single session owner with a monotonically increasing session token. Process each CLLocation update once. Reject negative or non-finite horizontal accuracy, missing time, invalid coordinates and out-of-session data. Apply the common positive-radius threshold. Record timestamp and the app's monotonic receipt instant separately.
4. Core Location supplies a wall-clock sample date. Check sample age against the receipt wall clock, reject delayed and future readings outside policy, then add elapsed monotonic time since receipt for eligibility. Reject duplicate timestamps and reset on a clock discontinuity. Never invent an Android elapsed-fix timestamp or assign an Android confidence convention to an Apple radius.
5. Clear the current window on scene inactivity for ordinary capture, reduced accuracy, provider change or stale data. Do not record a simulated fix as real. Record accessory and simulation indicators where supplied. A missing indicator means unknown. Keep system altitude and its stated reference separate from ellipsoidal height and vertical accuracy.
6. Walking while the screen is locked is a separate, disclosed mode. Configure only the background capabilities and authorisation needed for the selected Core Location API. Show recording and stop controls. Test suspension, interruptions, lock, termination, low-power mode, gaps and relaunch. Do not imply uninterrupted recording after force quit.
7. For external receivers, prefer supported BLE profiles through Core Bluetooth or a validated vendor/accessory integration. Do not assume arbitrary Android serial Bluetooth protocols are available on iOS. Publish a tested compatibility matrix. Preserve receiver time, fix mode, correction age and reference frame or report them unavailable.

## Build and release

From `ios/` on a Mac after the project exists, verify the actual scheme and select an installed simulator identifier.

```bash
xcodebuild -version
xcodebuild -list -project Markstone.xcodeproj
xcrun simctl list devices available
xcodebuild -project Markstone.xcodeproj -scheme Markstone \
  -destination "platform=iOS Simulator,id=${SIMULATOR_UDID}" test
```

Run XCTest for calculation and storage, XCUITest for the complete journey and controlled GPX playback for UI behaviour. Verify exact positions, receiver reliability and background behaviour separately on physical iPhones. Review App Privacy information, permission explanations, privacy manifests and third-party SDK declarations against actual usage. Validate a signed archive and TestFlight installation under the owner's account before seeking production approval.

[Core Location accuracy](https://developer.apple.com/documentation/corelocation/cllocationmanager/accuracyauthorization) · [Background location](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background) · [App privacy disclosures](https://developer.apple.com/app-store/app-privacy-details/)
