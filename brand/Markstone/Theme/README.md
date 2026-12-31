# Markstone theme 2.0

Open Preview.html from the extracted package, keeping its sibling Fonts and Logos directories. Switch appearances and expand the review note. This is an offline design sample. The schematic and messages are synthetic.

## Source and validation

Edit colours.json for the brand palette and roles.json for semantic decisions. Each array is [light, dark]. Palette keys reference the original identity. Hex literals are supporting states and dark-mode tints, not extra logo colours. Run node build.mjs to regenerate, then node build.mjs --check. No packages or network are required. Generated files must not be hand-edited. The contrast CSV covers solid pairs only. Check focus against actual neighbours including the dark navigation bar, transient states, maps and translucent overlays in context. Where navigation is charcoal always use a white focus outline. Use a separate white separator where a control meets a similar dark colour.

## Platform wiring

- Web/markstone.css exposes --msb-* variables. Import once after the existing primitive definitions. Map existing --ms-* variables by intent. Use --msb-action with --msb-on-action and --msb-action-edge. Use --msb-link for text. Keep data-theme on the root, resolving system preference before first paint. Preserve explicit user choice and portalled overlays. See the preview for local font face names. Adjust asset URLs for production.
- Android/res merges into the application res folder. Android/MSBrand.kt uses the observed package. Verify R namespace and imports. Call MSBrand.action() etc. in Compose. The XML pairs use night configuration. If the app supports an override, apply it to the resource configuration as well, or map the same roles into explicit light and dark palettes. Do not rely on night resources alone under an in-app-only theme override. Use Material defaults for unassigned roles only after checking for residual brand colours.
- iOS/MSBrand.xcassets is a separate named colour catalogue. Add it and MSBrand.swift to the app target without replacing Assets.xcassets. Use MSBrand.action and MSBrand.onAction in a ButtonStyle. Named colours respond to colourScheme. Do not cache resolved RGBs across theme changes.
- For all clients, apply the typography scale and component contract in the plan. Merge with local architectural conventions. There is no requirement to add a theme switcher if the client follows the system. The theme resources are inputs, not a replacement for migrating each UI component.
