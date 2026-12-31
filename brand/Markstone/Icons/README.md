# Markstone • Precise Boundaries.
Use the folder for your platform. The complete download adds square SVG masters, the original standalone symbols and a 4096 px RGB master. Only integrate the resources used by your target. The preview illustrates possible platform masks. It is not a device screenshot.

## Android
Merge Android/app/src/main/res into the matching application resource directory after reviewing name collisions. In the existing application element set the two attributes from manifest-attributes.txt, replacing the old @drawable/parcel launcher reference. Preserve the application ID, package, signing, data and theme. The values file supplies the white plate. Use compileSdk 33+ for the monochrome field. No library dependency.
- Standard and round fallback mipmaps at 48, 72, 96, 144 and 192 px. API 26+ uses adaptive XML. API 33+ adds the system-tinted layer. Leave transparent padding intact.
- Foreground and themed layers at 108, 162, 216, 324 and 432 px. Dedicated white-alpha notification drawable ic_stat_markstone at 24, 36, 48, 72 and 96 px for existing notifications only.
- Google-Play/Markstone-512.png is a separate 32-bit store image. Do not package the store folder.
- Build and lint the actual app. Test a signed-compatible upgrade, cold launch, round and squircle shapes, themed icons and notification visibility.

## iPhone and iPad
Use iOS/Assets.xcassets/AppIcon.appiconset in the existing ios/Markstone/Assets.xcassets. Replace only the AppIcon set. Keep the existing catalogue and target name. Use Xcode 16+ Single Size with Any, Dark, Tinted. The 1024 px default is opaque RGB, dark uses a transparent background and tinted uses greyscale. The App-Store copy is identical to the default.
- Alternatively use Alternative-All-Sizes/AppIcon.appiconset for explicit light iPhone, iPad and marketing slots. Install only one set named AppIcon. No manually rounded corners.
- Icon-Composer-Inputs contains alternative foreground SVG sources for manual composition, not a compiled .icon. Use a white default background and preview system effects before shipping.
- Build and inspect Settings, Spotlight, Home Screen, dark and tinted appearances, and iPad. Keep the bundle ID and signing unchanged.

## Web
Merge Web/public into the existing public directory. Use Web/head.html in index.html after removing the previous inline green favicon and duplicate theme entries. Adjust absolute paths for subdirectory hosting. If a manifest already exists, merge icons and colours into it and preserve its identity, scope, start URL and display behaviour. The sample assumes a root-hosted standalone app. Keep the icons directory relative to the manifest. Never clear user data to refresh an icon.
- SVG and 16/24/32 PNGs use the approved small orange-dot symbol. 48 px upward uses the full pillar. ICO includes seven sizes. Apple touch artwork has an opaque white background. Use the pinned-tab SVG with a single ink colour.
- Use any for regular icons, maskable for cropped launchers and monochrome for system tint. Test in browser tabs, bookmarks, pinned tabs and a fresh PWA installation including offline relaunch. Confirm the final asset URLs return the correct images.
- The favicon-only ZIP is a subset. Use its own head fragment and retain existing manifest settings.

## Handoff
inventory.csv lists packaged artwork and dimensions. Export checks cover PNG headers, SVG and XML parsing, asset references and archive integrity. Final native builds, store validation and physical device tests remain project-side.
