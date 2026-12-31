package com.vitalworks.vitalgeo.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import com.vitalworks.vitalgeo.BuildConfig
import com.vitalworks.vitalgeo.FieldModel
import com.vitalworks.vitalgeo.planning.ConnectedSubdivisionPlanner
import com.vitalworks.vitalgeo.planning.CountryPlanningProfile
import com.vitalworks.vitalgeo.planning.PlanningCatalogue
import com.vitalworks.vitalgeo.field.*
import com.vitalworks.vitalgeo.ui.theme.AppearanceMode
import com.vitalworks.vitalgeo.ui.theme.DmMonoFontFamily
import com.vitalworks.vitalgeo.ui.theme.MarkstoneActionButton
import com.vitalworks.vitalgeo.ui.theme.MarkstoneLogo
import com.vitalworks.vitalgeo.ui.theme.MarkstoneLogoLayout
import com.vitalworks.vitalgeo.ui.theme.MarkstoneLogoTreatment
import com.vitalworks.vitalgeo.ui.theme.MarkstoneTheme
import net.sf.geographiclib.Geodesic

@Composable
private fun Title(text: String) = Text(
    text,
    style = MaterialTheme.typography.headlineMedium,
    color = MarkstoneTheme.colors.ink,
    modifier = Modifier.padding(vertical = 8.dp),
)

@Composable
fun Portfolio(vm: FieldModel, importPlot: () -> Unit, open: (Parcel?) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    var selected by remember { mutableStateOf<Parcel?>(null) }
    val results = vm.saved.filter { it.name.contains(query.trim(), true) }
    val c = MarkstoneTheme.colors

    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Title("My plots")
            OutlinedTextField(
                query,
                { query = it },
                Modifier.fillMaxWidth(),
                singleLine = true,
                leadingIcon = { Icon(Icons.Outlined.Search, null) },
                label = { Text("Search by name") },
            )
        }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                MarkstoneActionButton(onClick = { open(null) }) {
                    Icon(Icons.Outlined.Add, null)
                    Spacer(Modifier.width(6.dp))
                    Text("New plot", fontWeight = FontWeight.Bold)
                }
                OutlinedButton(
                    onClick = importPlot,
                    modifier = Modifier.heightIn(min = 48.dp),
                    shape = RoundedCornerShape(50),
                ) {
                    Icon(Icons.Outlined.FileOpen, null)
                    Spacer(Modifier.width(6.dp))
                    Text("Import GeoJSON", fontWeight = FontWeight.Bold)
                }
            }
        }
        if (results.isEmpty()) item {
            Text(
                if (vm.saved.isEmpty()) "Save a boundary with at least three corners to see it here." else "No matching plots.",
                color = c.secondary,
            )
        }
        items(results, key = { it.id }) { p ->
            val m = remember(p) { Survey.check(p).totals }
            OutlinedCard(
                onClick = {
                    if (vm.draft.corners > 0 && vm.draft !in vm.saved) selected = p else open(p)
                },
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.outlinedCardColors(containerColor = c.surface),
                border = BorderStroke(1.dp, c.divider),
            ) {
                ListItem(
                    colors = ListItemDefaults.colors(containerColor = c.surface),
                    leadingContent = { PlotPreview(p) },
                    headlineContent = { Text(p.name, fontWeight = FontWeight.Bold, color = c.ink) },
                    supportingContent = { Text("${p.corners} corners · ${p.groups().size} parts", color = c.secondary) },
                    trailingContent = {
                        Text(
                            m?.display(vm.unit).orEmpty(),
                            fontFamily = DmMonoFontFamily,
                            fontWeight = FontWeight.Medium,
                            color = c.link,
                        )
                    },
                )
            }
        }
    }
    selected?.let { p ->
        AlertDialog(
            onDismissRequest = { selected = null },
            title = { Text("Replace current draft?") },
            text = { Text("Opening ${p.name} replaces unsaved edits in this draft.") },
            confirmButton = { TextButton({ selected = null; open(p) }) { Text("Open plot") } },
            dismissButton = { TextButton({ selected = null }) { Text("Cancel") } },
        )
    }
}

@Composable
fun ReviewPanel(vm: FieldModel, review: Review, export: () -> Unit) {
    val p = vm.draft
    val c = MarkstoneTheme.colors

    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Title(p.name.ifBlank { "Boundary review" })
            OutlinedCard(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.outlinedCardColors(containerColor = c.surface, contentColor = c.ink),
                border = BorderStroke(1.dp, c.divider),
            ) {
                Column(Modifier.fillMaxWidth().padding(20.dp)) {
                    Text(
                        "ESTIMATED NET AREA",
                        style = MaterialTheme.typography.labelSmall,
                        color = c.secondary,
                        letterSpacing = 1.sp,
                    )
                    Spacer(Modifier.height(6.dp))
                    review.totals?.let {
                        Surface(
                            color = c.subtle,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                it.display(vm.unit),
                                fontFamily = DmMonoFontFamily,
                                fontWeight = FontWeight.Medium,
                                fontSize = 26.sp,
                                color = c.ink,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                        Text(
                            "Outer ${it.outer.fmt(2)} m  ·  All edges ${it.perimeter.fmt(2)} m",
                            fontFamily = DmMonoFontFamily,
                            fontSize = 13.sp,
                            color = c.ink,
                        )
                        HorizontalDivider(Modifier.padding(vertical = 12.dp), color = c.divider)
                        Text(
                            "${p.groups().size} parts  ·  ${p.rings.count { ring -> ring.hole }} exclusions",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.secondary,
                        )
                        Text(
                            "Gross ${it.gross.fmt(2)} m²  ·  Excluded ${(it.gross - it.area).fmt(2)} m²",
                            fontFamily = DmMonoFontFamily,
                            fontSize = 12.5.sp,
                            color = c.secondary,
                        )
                    } ?: Text(review.error.orEmpty(), color = c.error)
                }
            }
            Text(
                "Indicative boundary · WGS84. Verify legal boundaries with a registered surveyor.",
                Modifier.padding(vertical = 10.dp),
                style = MaterialTheme.typography.bodySmall,
                color = c.secondary,
            )
            MarkstoneActionButton(onClick = export, enabled = review.totals != null) {
                Icon(Icons.Outlined.IosShare, null, Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Export GeoJSON", fontWeight = FontWeight.Bold)
            }
        }
        var start = 0
        var part = 0
        p.rings.forEachIndexed { k, r ->
            if (!r.hole) part++
            val title = "Part $part" + if (r.hole) " · Exclusion" else " · Outer"
            val offset = start
            item { Text(title, style = MaterialTheme.typography.titleSmall, color = c.ink) }
            itemsIndexed(r.points) { i, v ->
                val b = r.points[(i + 1) % r.points.size].p
                val leg = Geodesic.WGS84.Inverse(v.p.lat, v.p.lon, b.lat, b.lon)
                OutlinedCard(
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.outlinedCardColors(containerColor = c.surface),
                    border = BorderStroke(1.dp, c.divider),
                ) {
                    ListItem(
                        colors = ListItemDefaults.colors(containerColor = c.surface),
                        leadingContent = {
                            Surface(shape = RoundedCornerShape(50), color = c.selected) {
                                Box(Modifier.size(34.dp), contentAlignment = Alignment.Center) {
                                    Text(
                                        String.format("P%02d", offset + i + 1),
                                        fontFamily = DmMonoFontFamily,
                                        fontSize = 11.sp,
                                        color = c.ink,
                                    )
                                }
                            }
                        },
                        headlineContent = {
                            Text(
                                "${v.p.lat.fmt(6)}, ${v.p.lon.fmt(6)}",
                                fontFamily = DmMonoFontFamily,
                                fontSize = 13.5.sp,
                                color = c.ink,
                            )
                        },
                        supportingContent = {
                            Column {
                                Text(
                                    v.method.name + (v.samples.lastOrNull()?.let { " · ${v.samples.size} fixes · last ±${it.radius.fmt()} m" } ?: ""),
                                    color = c.secondary,
                                    style = MaterialTheme.typography.bodySmall,
                                )
                                if (i < r.points.lastIndex || r.points.size >= 3) {
                                    Text(
                                        "${leg.s12.fmt(2)} m  ·  ${((leg.azi1 + 360) % 360).fmt()}° to next",
                                        fontFamily = DmMonoFontFamily,
                                        fontSize = 12.sp,
                                        color = c.secondary,
                                    )
                                }
                            }
                        },
                        trailingContent = {
                            IconButton({
                                val rings = p.rings.toMutableList()
                                rings[k] = r.copy(points = r.points.filterIndexed { index, _ -> index != i })
                                vm.edit(p.copy(rings = rings))
                            }) { Icon(Icons.Outlined.RemoveCircleOutline, "Remove corner ${offset + i + 1}", tint = c.error) }
                        },
                    )
                }
            }
            start += r.points.size
        }
        item { TextButton({ vm.back() }, enabled = vm.undo.isNotEmpty()) { Text("Undo last edit") } }
    }
}

@Composable
fun Preferences(
    vm: FieldModel,
    appearance: AppearanceMode = AppearanceMode.SYSTEM,
    onAppearanceChange: (AppearanceMode) -> Unit = {},
    onImport: () -> Unit = {},
    onExport: () -> Unit = {},
    canExport: Boolean = false,
) {
    val c = MarkstoneTheme.colors
    val isDark = c.canvas == com.vitalworks.vitalgeo.ui.theme.MarkstoneTokens.Ink

    Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Title("Field preferences")
        Text("Appearance", style = MaterialTheme.typography.titleSmall, color = c.ink)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            AppearanceMode.entries.forEach { mode ->
                FilterChip(
                    selected = appearance == mode,
                    onClick = { onAppearanceChange(mode) },
                    label = { Text(mode.label) },
                )
            }
        }
        HorizontalDivider(color = c.divider)
        Text("Maximum GPS radius", style = MaterialTheme.typography.titleSmall, color = c.ink)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(3, 5, 10).forEach { value ->
                FilterChip(vm.threshold == value, { vm.useRadius(value) }, { Text("$value m") })
            }
        }
        Text(
            "Stand still for at least six readings over five seconds. The circle shows Android’s estimated 68% horizontal radius. A steady signal can still be biased.",
            style = MaterialTheme.typography.bodySmall,
            color = c.secondary,
        )
        HorizontalDivider(color = c.divider)
        Text("Area units", style = MaterialTheme.typography.titleSmall, color = c.ink)
        AreaUnit.entries.chunked(4).forEach { group ->
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                group.forEach { u -> FilterChip(vm.unit == u, { vm.useUnit(u) }, { Text(u.label) }) }
            }
        }
        Text("Preferences are saved on this device. A decimal is one hundredth of an acre.", style = MaterialTheme.typography.bodySmall, color = c.secondary)
        HorizontalDivider(color = c.divider)
        Text("Data exchange", style = MaterialTheme.typography.titleSmall, color = c.ink)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(onClick = onImport, modifier = Modifier.heightIn(min = 48.dp)) {
                Icon(Icons.Outlined.FileOpen, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Import GeoJSON")
            }
            OutlinedButton(onClick = onExport, enabled = canExport, modifier = Modifier.heightIn(min = 48.dp)) {
                Icon(Icons.Outlined.IosShare, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Export draft")
            }
        }
        HorizontalDivider(color = c.divider)
        Text("Surveying & Land Planning", style = MaterialTheme.typography.titleSmall, color = c.ink)
        val ugProfile = remember { CountryPlanningProfile.ugandaDraft() }
        var selectedUseIdx by rememberSaveable { mutableStateOf(0) }
        var selectedRoadIdx by rememberSaveable { mutableStateOf(3) }
        var disconnectRearLane by rememberSaveable { mutableStateOf(false) }
        val activeUse = PlanningCatalogue.landUseCategories[selectedUseIdx]
        val activeRoad = PlanningCatalogue.roadClasses[selectedRoadIdx]
        val livePlan = remember(activeUse.first, disconnectRearLane) {
            if (activeUse.first == "LU02") {
                ConnectedSubdivisionPlanner.planCommercialRearServiceLane(
                    extentW = 80.0,
                    extentH = 40.0,
                    lotW = 15.0,
                    serviceLaneW = 6.0,
                    minFrontageM = 10.0,
                    disconnectRearLane = disconnectRearLane,
                )
            } else {
                ConnectedSubdivisionPlanner.planMultiSpine(
                    extentW = 140.0,
                    extentH = 150.0,
                    lotW = 15.0,
                    lotD = 31.0,
                    roadW = 8.0,
                    minFrontageM = 12.0,
                )
            }
        }
        OutlinedCard(
            colors = CardDefaults.outlinedCardColors(containerColor = c.surface),
            border = BorderStroke(1.dp, c.divider),
            shape = RoundedCornerShape(12.dp),
        ) {
            Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Jurisdiction: ${ugProfile.label} (${ugProfile.profileId} v${ugProfile.version} · ${ugProfile.status.name.lowercase()})",
                    style = MaterialTheme.typography.labelLarge,
                    color = c.ink,
                )
                Text(
                    "32 Land Uses (LU01–LU32) · 12 Road Classes (RC01–RC12) · 9 Survey Control types (SC01–SC09, Primary Markstone alias preserved). Draft profile cannot auto-activate without authoritative verification.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.secondary,
                )
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(0, 1, 2, 6, 8, 24).forEach { idx ->
                        val item = PlanningCatalogue.landUseCategories[idx]
                        FilterChip(
                            selected = selectedUseIdx == idx,
                            onClick = { selectedUseIdx = idx },
                            label = { Text("${item.first} ${item.second}") },
                        )
                    }
                }
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(0, 2, 3, 6, 8).forEach { idx ->
                        val rc = PlanningCatalogue.roadClasses[idx]
                        FilterChip(
                            selected = selectedRoadIdx == idx,
                            onClick = { selectedRoadIdx = idx },
                            label = { Text("${rc.first} ${rc.second}") },
                        )
                    }
                }
                if (activeUse.first == "LU02") {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = disconnectRearLane,
                            onClick = { disconnectRearLane = !disconnectRearLane },
                            label = { Text(if (disconnectRearLane) "Rear service lane disconnected" else "Rear service lane connected") },
                        )
                    }
                }
                Text(
                    "Divide land (${livePlan.label}): ${livePlan.lots.size} plots · ${livePlan.connectedCount} connected in model · ${livePlan.failedCount} failed · Reconciled: ${if (livePlan.reconciled) "PASS" else "FAIL"} (${activeRoad.first})",
                    fontFamily = DmMonoFontFamily,
                    fontSize = 11.sp,
                    color = if (livePlan.eligibleForBatchCommit) c.ink else c.error,
                )
            }
        }
        HorizontalDivider(color = c.divider)
        Text("Coordinate reference system", style = MaterialTheme.typography.titleSmall, color = c.ink)
        Text(
            "Markstone on Android captures and displays WGS84 decimal degrees. " +
                "Reprojection to Arc 1960 / UTM and other national CRSes is done in the Markstone web viewer on export.",
            style = MaterialTheme.typography.bodySmall,
            color = c.secondary,
        )
        HorizontalDivider(color = c.divider)
        OutlinedCard(
            colors = CardDefaults.outlinedCardColors(containerColor = c.surface),
            border = BorderStroke(1.dp, c.divider),
            shape = RoundedCornerShape(14.dp),
        ) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                MarkstoneLogo(
                    layout = MarkstoneLogoLayout.PRIMARY,
                    treatment = if (isDark) MarkstoneLogoTreatment.REVERSE else MarkstoneLogoTreatment.COLOUR,
                    height = 46.dp,
                    contentDescription = stringResource(com.vitalworks.vitalgeo.R.string.app_name),
                )
                Text(stringResource(com.vitalworks.vitalgeo.R.string.brand_descriptor), style = MaterialTheme.typography.bodySmall, color = c.secondary)
                Text(
                    stringResource(com.vitalworks.vitalgeo.R.string.prefs_about_version, BuildConfig.APP_VERSION_NAME),
                    fontFamily = DmMonoFontFamily,
                    fontSize = 12.sp,
                    color = c.secondary,
                )
                Text(
                    "Typography: Manrope, Inter, DM Mono (SIL Open Font License 1.1; bundled offline under assets/licenses).",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.secondary,
                )
            }
        }
        Text("Privacy and map data", style = MaterialTheme.typography.titleSmall, color = c.ink)
        Text(
            "Drafts and saved plots stay on this device. Deleting app data removes them. Export files include exact boundaries. Online layers request map tiles for the visible area from MapTiler.",
            style = MaterialTheme.typography.bodySmall,
            color = c.secondary,
        )
        Text(
            "Regional overview © Natural Earth, public domain. Generalised boundaries disappear at close zoom. Use the field grid for sketches only.",
            style = MaterialTheme.typography.bodySmall,
            color = c.secondary,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FieldSheet(title: String, vm: FieldModel, valid: Boolean, layer: Base,
               choose: (Base) -> Unit, change: (String) -> Unit, showMap: () -> Unit) {
    val p = vm.draft
    val close = { change("") }
    val c = MarkstoneTheme.colors
    ModalBottomSheet(
        onDismissRequest = close,
        containerColor = c.surface,
        contentColor = c.ink,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Title(title)
            when (title) {
                "New plot" -> {
                    Text("Starting a new plot replaces the current draft. Saved plots remain on this device.", color = c.secondary)
                    MarkstoneActionButton(onClick = { vm.open(Parcel()); showMap(); close() }) {
                        Text("Start a new plot", fontWeight = FontWeight.Bold)
                    }
                }
                "Map layers" -> {
                    Text("Field grid works offline. Online layers share the visible region with the map provider.", color = c.secondary)
                    Base.entries.forEach { b ->
                        val allowed = b == Base.FIELD || BuildConfig.MAP_KEY.isNotBlank()
                        OutlinedButton(
                            onClick = { choose(b); close() },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                            enabled = allowed,
                        ) {
                            Text(b.label + if (layer == b) " · Active" else if (!allowed) " · Key required" else "")
                        }
                    }
                    if (BuildConfig.MAP_KEY.isBlank()) {
                        Text("This build has no MapTiler key. See the developer setup to enable imagery.", color = c.secondary, style = MaterialTheme.typography.bodySmall)
                    }
                }
                "Save plot" -> {
                    var name by rememberSaveable { mutableStateOf(p.name) }
                    OutlinedTextField(name, { name = it.take(100) }, label = { Text("Plot name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    val exists = vm.saved.any { it.id == p.id }
                    if (exists) Text("This updates the saved boundary, including its name.", color = c.secondary)
                    MarkstoneActionButton(
                        onClick = { vm.save(name); close() },
                        enabled = valid && name.isNotBlank(),
                    ) {
                        Text(if (exists) "Update plot" else "Save on device", fontWeight = FontWeight.Bold)
                    }
                }
                "Boundary tools" -> {
                    Text("Complete each boundary before adding another. Draw exclusions inside the most recent outer boundary.", color = c.secondary)
                    MarkstoneActionButton(onClick = { vm.edit(p.copy(rings = p.rings + Ring())); close() }, enabled = valid) {
                        Text("Add separate part", fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(onClick = { vm.edit(p.copy(rings = p.rings + Ring(true))); close() }, enabled = valid, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text("Exclude an area")
                    }
                    if (p.rings.size > 1) {
                        TextButton(onClick = { vm.edit(p.copy(rings = p.rings.dropLast(1))); close() }) {
                            Text("Remove last ring", color = c.error)
                        }
                    }
                }
                "Enter coordinates" -> {
                    var lat by rememberSaveable { mutableStateOf("") }
                    var lon by rememberSaveable { mutableStateOf("") }
                    Text("WGS84 decimal degrees · use a minus sign for south or west.", color = c.secondary)
                    OutlinedTextField(lat, { lat = it }, label = { Text("Latitude") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(lon, { lon = it }, label = { Text("Longitude") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    val a = lat.trim().toDoubleOrNull()
                    val b = lon.trim().toDoubleOrNull()
                    val pos = if (a != null && b != null && a in -85.0..85.0 && b in -180.0..180.0) Position(a, b) else null
                    if (pos == null && lat.isNotBlank() && lon.isNotBlank()) {
                        Text("Enter latitude within ±85° and longitude within ±180°.", color = c.error)
                    }
                    MarkstoneActionButton(
                        onClick = { pos?.let { vm.mark(Vertex(it, Method.MANUAL)) }; close() },
                        enabled = pos != null,
                    ) {
                        Text("Add corner", fontWeight = FontWeight.Bold)
                    }
                }
            }
            TextButton(close) { Text("Close") }
        }
    }
}

@Composable
private fun PlotPreview(parcel: Parcel) {
    val points = remember(parcel) { parcel.rings.flatMap { it.points }.map { it.p } }
    if (points.isEmpty()) return
    val c = MarkstoneTheme.colors
    Canvas(Modifier.size(56.dp).background(c.subtle, RoundedCornerShape(12.dp))) {
        val west = points.minOf { it.lon }
        val north = points.maxOf { it.lat }
        val scale = kotlin.math.cos(Math.toRadians(north))
        val width = (points.maxOf { it.lon } - west) * scale
        val height = north - points.minOf { it.lat }
        val factor = size.minDimension * 0.72 / maxOf(width, height, 1e-10)
        val outline = Path().apply { fillType = PathFillType.EvenOdd }
        parcel.rings.forEach { ring ->
            ring.points.forEachIndexed { i, v ->
                val x = center.x + (((v.p.lon - west) * scale - width / 2) * factor).toFloat()
                val y = center.y + ((north - v.p.lat - height / 2) * factor).toFloat()
                if (i == 0) outline.moveTo(x, y) else outline.lineTo(x, y)
            }
            outline.close()
        }
        drawPath(outline, c.boundary.copy(alpha = 0.22f))
        drawPath(outline, c.casing, style = Stroke(3.2.dp.toPx()))
        drawPath(outline, c.boundary, style = Stroke(1.8.dp.toPx()))
    }
}
