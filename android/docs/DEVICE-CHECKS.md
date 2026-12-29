# Device checks for the first build

These checks are pending until run on a device. Use synthetic plots, never personal title data. Record Android version, phone model, app version and result for each check. Do not share screenshots containing real coordinates.

| Step | Procedure | Pass condition |
|---|---|---|
| 1 | Launch cold in airplane mode and decline precise location | Field grid, portfolio and numeric entry work. No GPS point is accepted. |
| 2 | Enter the four positions from the README, switch tabs and rotate | Four labels, valid area and no duplicated closure. All points are manual. |
| 3 | Use Boundary tools to exclude a small triangle fully inside the rectangle | Area falls while total edge length increases. Outer perimeter stays fixed. |
| 4 | Add a disjoint second part, save and export into a test folder | A valid GeoJSON MultiPolygon opens in QGIS with a hole in the first part. Original GPS samples are absent from the export. |
| 5 | Open an existing plot, remove a point, undo and redo | Review recalculates and the prior saved version is unchanged until Update plot. |
| 6 | Draw a crossing boundary and try to export | No valid area, save or export. Undo lets the operator recover. |
| 7 | With a safe outdoor test location, enable precise GPS. Move during acquisition, stand still, mark and stop. | No early mark during drift. A new window starts after capture. The receiver stops after Stop. |
| 8 | Turn location off during a fix, background the app, restore permission and resume | No previous mark is eligible. New samples are required. |
| 9 | Leave and reopen after confirmed save, including process death | Plot, ring order, sample count and coordinates match. Record draft recovery separately. |
| 10 | Test small display, large type, TalkBack, landscape and dark theme | Controls remain reachable, labels understandable and scale legible. |
| 11 | In a separate client-key build, switch each online style, then interrupt connectivity | Attribution present, parcel unchanged, offline field view recoverable. |
| 12 | Compare known survey marks under the protocol in plan.md | Record position residuals independently of area and report failures as well as successes. |

Record defects with a synthetic reproduction, expected and observed behaviour, severity and retest evidence. Do not report a pass without observing the result.
