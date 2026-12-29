# Mobile interaction specification

The [four target screens](Markstone_App_Design.pdf) use synthetic data. They establish information priority across Android and iOS. The [Android workbook](Markstone_App_Antigravity_Guide.md) supplies exact tokens, detailed states and reproducible exercises. Keep familiar platform navigation, accessibility and system permission surfaces.

## One field journey, two native presentations

| Task | Android | iOS | Shared outcome |
|---|---|---|---|
| Field | Material navigation bar and adaptive bottom sheet | TabView with native sheet detents and safe-area controls | The map remains visible while the next action and quality reason stay reachable. |
| Plots | Search field, list and supporting pane | Searchable list and NavigationSplitView on iPad | Draft status, plot name, source and area remain readable with large type. |
| Review | Lazy list, selected item and contextual actions | List, navigation detail and labelled swipe alternatives | Each row can select, edit or revisit a marker without dragging on a map. |
| Settings | Grouped preference rows | Form with sections and native pickers | Unit, map and threshold settings persist. Changes that restart recording are explained. |

## Screen contracts

**Field.** An empty device opens on a regional overview or offline grid. No mandatory sign-in, fake parcel or permission wall. Select GPS, Draw or Enter. The field panel shows the current part, count, method and one primary action. Keep the north control, scale, reference source, fit and locate available without covering credits. The GPS circle represents the source estimate. Numbered corner markers and line patterns distinguish accepted, preview, exclusion and proposed geometry.

**Capture.** “Waiting for GPS” cannot be tapped as a capture action. “Hold still” gives progress and a stop action. “Ready to mark” enables the numbered corner only for the current eligible session. A source change, screen pause or aged reading clears eligibility. A mark consumed once cannot be replayed. Notify on successful capture without reading every sensor update aloud.

**Plots.** Search locally by display name and reference. Resume a draft or inspect a saved revision. Preserve pending edits before switching. Undo history is scoped to the active parcel. Offer duplicate, archive, restore and explicitly confirmed deletion in context. Never present an account sync badge as proof of backup.

**Review.** Start with net area, outer perimeter and the current measurement method. Expand for gross and excluded area, all edges, reference frame and quality summary. Selecting an invalid edge shows the matching list row and map location. A retake compares old and new coordinates before committing. A manual edit preserves original evidence. Provide Export and rights-aware Print only for valid, frozen snapshots.

**Settings.** Group capture limits, receiver, coordinates, units, offline layers, storage, privacy, accessibility and About. When no provider key or licence exists explain unavailability without repeatedly asking for GPS. Preserve a useful non-imagery mode.

## Design review

Use restrained green action surfaces, dark ink, clear hierarchy and one primary action. Reserve amber for quality concerns and red for blocked operations. Pair each colour with meaning through text and shape. Use Android targets of at least 48 dp and iOS targets of at least 44 pt. Test TalkBack, VoiceOver, Dynamic Type, 200% Android text, reduced motion, keyboard navigation, split views, device rotation, direct sunlight, high contrast and dark mode. Keep a list path for each map-only interaction.

Acceptance scenario: with internet disabled, enter the four corners from [the example](../contracts/examples/east-garden.json), save and relaunch. Select the third point by the list, verify the outgoing leg, change units and export. The coordinates must remain unchanged. Repeat using the other operating system.
