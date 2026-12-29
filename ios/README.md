# Markstone for iPhone and iPad

Open [Markstone.xcodeproj](Markstone.xcodeproj) on a Mac with Xcode 16 or newer. Select the shared Markstone scheme and a simulator running iOS 17 or later. The bundle identifier is provisional. Set the owner's team and registered identifier before installing onto a real device. Keep signing credentials outside this repository.

Run the following from this directory.

```sh
swift test
xcodebuild -project Markstone.xcodeproj -scheme Markstone -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

The package runs the portable geometry, capture, archive and exchange tests. It uses the [repository fixtures](../contracts/examples) directly. The Xcode app target builds those same sources with SwiftUI, MapKit and Core Location. Run package tests separately. The shared app scheme currently contains no UI tests.

**Try the offline path.** Copy the synthetic [Two Fields](../contracts/examples/two-fields.json) file to Files. In Plots, import it and approve the draft. Review should show two parts, one exclusion, 12 corners, 21,540.88 m² net area and 887.58 m outer length. Save, quit and reopen. Export the geometry from Review. Check that saved and draft versions remain distinct after removing one corner and undoing that change.

**Storage.** The protected Application Support archive contains a separate draft, named plots and private observations. Atomic replacement serialises the full file on each edit. Test storage limits before using large portfolios. Neither cloud backup nor version history is implemented. Exporting geometry omits raw GPS readings. Files contain exact positions.

**Mapping.** Field grid is an independent offline sketch view. The starting view is centred in Kampala until the operator enters, imports or locates a point. Streets, Satellite and Hybrid use Apple Maps. The offline grid gives a visual reference only. The survey engine calculates metrics independently of screen pixels and imagery.

**Geometry dependency.** [GeographicLib C v2.2](https://github.com/geographiclib/geographiclib-c/tree/v2.2/src) supplies unmodified geodesic.c and geodesic.h under its [MIT licence](GEODESIC-LICENSE.txt). Both targets compile the same pinned code. Local planar topology checks conservatively reject rings that touch or nest across parts. Review borderline or disputed boundaries independently. The app provides indicative measurements.

See [implementation notes](../docs/ios.md) and the [test ledger](../docs/STATUS.md) before field use.
