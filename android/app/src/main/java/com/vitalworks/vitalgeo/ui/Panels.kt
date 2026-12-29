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
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import com.vitalworks.vitalgeo.BuildConfig
import com.vitalworks.vitalgeo.FieldModel
import com.vitalworks.vitalgeo.field.*
import net.sf.geographiclib.Geodesic

@Composable
private fun Title(text: String) = Text(text, fontWeight = FontWeight.Bold, fontSize = 22.sp,
    modifier = Modifier.padding(vertical = 8.dp))

@Composable
fun Portfolio(vm: FieldModel, importPlot: () -> Unit, open: (Parcel?) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    var selected by remember { mutableStateOf<Parcel?>(null) }
    val results = vm.saved.filter { it.name.contains(query.trim(), true) }
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Title("My plots")
            OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth(), singleLine = true,
                leadingIcon = { Icon(Icons.Outlined.Search, null) }, label = { Text("Search by name") })
        }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button({ open(null) }) { Icon(Icons.Outlined.Add, null); Text(" New plot") }
                OutlinedButton(importPlot) { Icon(Icons.Outlined.FileOpen, null); Text(" Import GeoJSON") }
            }
        }
        if (results.isEmpty()) item {
            Text(if (vm.saved.isEmpty()) "Save a boundary with at least three corners to see it here." else "No matching plots.")
        }
        items(results, key = { it.id }) { p ->
            val m = remember(p) { Survey.check(p).totals }
            Card(onClick = {
                if (vm.draft.corners > 0 && vm.draft !in vm.saved) selected = p else open(p)
            }, shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                ListItem(leadingContent = { PlotPreview(p) }, headlineContent = { Text(p.name, fontWeight = FontWeight.Bold) },
                    supportingContent = { Text("${p.corners} corners · ${p.groups().size} parts") },
                    trailingContent = { Text(m?.display(vm.unit).orEmpty(), color = MaterialTheme.colorScheme.primary) })
            }
        }
    }
    selected?.let { p ->
        AlertDialog(onDismissRequest = { selected = null }, title = { Text("Replace current draft?") },
            text = { Text("Opening ${p.name} replaces unsaved edits in this draft.") },
            confirmButton = { TextButton({ selected = null; open(p) }) { Text("Open plot") } },
            dismissButton = { TextButton({ selected = null }) { Text("Cancel") } })
    }
}

@Composable
fun ReviewPanel(vm: FieldModel, review: Review, export: () -> Unit) {
    val p = vm.draft
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Title(p.name.ifBlank { "Boundary review" })
            Card(shape = RoundedCornerShape(24.dp), colors = CardDefaults.cardColors(containerColor = Color(0xFF005744), contentColor = Color.White)) {
                Column(Modifier.fillMaxWidth().padding(20.dp)) {
                    Text("NET AREA", fontSize = 12.sp, letterSpacing = 1.sp)
                    review.totals?.let {
                        Text(it.display(vm.unit), fontWeight = FontWeight.Bold, fontSize = 28.sp)
                        Text("Outer ${it.outer.fmt(2)} m  ·  All edges ${it.perimeter.fmt(2)} m")
                        HorizontalDivider(Modifier.padding(vertical = 12.dp), color = Color.White.copy(alpha = .3f))
                        Text("${p.groups().size} parts  ·  ${p.rings.count { ring -> ring.hole }} exclusions")
                        Text("Gross ${it.gross.fmt(2)} m²  ·  Excluded ${(it.gross-it.area).fmt(2)} m²")
                    } ?: Text(review.error.orEmpty())
                }
            }
            Text("Indicative boundary · WGS84. Verify legal boundaries with a registered surveyor.",
                Modifier.padding(vertical = 10.dp), style = MaterialTheme.typography.bodyMedium)
            Button(export, enabled = review.totals != null) { Text("Export GeoJSON") }
        }
        var start = 0
        var part = 0
        p.rings.forEachIndexed { k, r ->
            if (!r.hole) part++
            val title = "Part $part" + if (r.hole) " · Exclusion" else " · Outer"
            val offset = start
            item { Text(title, fontWeight = FontWeight.Bold) }
            itemsIndexed(r.points) { i, v ->
                val b = r.points[(i+1) % r.points.size].p
                val leg = Geodesic.WGS84.Inverse(v.p.lat, v.p.lon, b.lat, b.lon)
                ListItem(leadingContent = {
                    Surface(shape = RoundedCornerShape(50), color = MaterialTheme.colorScheme.primaryContainer) {
                        Box(Modifier.size(34.dp), contentAlignment = Alignment.Center) {
                            Text("${offset+i+1}", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }, headlineContent = { Text("${v.p.lat.fmt(6)}, ${v.p.lon.fmt(6)}") },
                    supportingContent = {
                        Text(v.method.name + (v.samples.lastOrNull()?.let { " · ${v.samples.size} fixes · last ±${it.radius.fmt()} m" } ?: ""))
                        if (i < r.points.lastIndex || r.points.size >= 3)
                            Text("${leg.s12.fmt(2)} m  ·  ${((leg.azi1+360)%360).fmt()}° to next")
                    }, trailingContent = {
                        IconButton({
                            val rings = p.rings.toMutableList()
                            rings[k] = r.copy(points = r.points.filterIndexed { index, _ -> index != i })
                            vm.edit(p.copy(rings = rings))
                        }) { Icon(Icons.Outlined.RemoveCircleOutline, "Remove corner ${offset+i+1}") }
                    })
            }
            start += r.points.size
        }
        item { TextButton({ vm.back() }, enabled = vm.undo.isNotEmpty()) { Text("Undo last edit") } }
    }
}

@Composable
fun Preferences(vm: FieldModel) {
    Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Title("Field preferences")
        Text("Maximum GPS radius", fontWeight = FontWeight.Bold)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(3,5,10).forEach { value ->
                FilterChip(vm.threshold == value, { vm.useRadius(value) }, { Text("$value m") })
            }
        }
        Text("Stand still for at least six readings over five seconds. The circle shows Android’s estimated 68% horizontal radius. A steady signal can still be biased.")
        HorizontalDivider()
        Text("Area units", fontWeight = FontWeight.Bold)
        AreaUnit.entries.chunked(4).forEach { group ->
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                group.forEach { u -> FilterChip(vm.unit == u, { vm.useUnit(u) }, { Text(u.label) }) }
            }
        }
        Text("Preferences are saved on this device. A decimal is one hundredth of an acre.")
        HorizontalDivider()
        Text(stringResource(com.vitalworks.vitalgeo.R.string.app_name), fontWeight = FontWeight.Bold)
        Text(stringResource(com.vitalworks.vitalgeo.R.string.brand_descriptor))
        Text("Privacy and map data", fontWeight = FontWeight.Bold)
        Text("Drafts and saved plots stay on this device. Deleting app data removes them. Export files include exact boundaries. Online layers request map tiles for the visible area from MapTiler.")
        Text("Regional overview © Natural Earth, public domain. Generalised boundaries disappear at close zoom. Use the field grid for sketches only.")
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FieldSheet(title: String, vm: FieldModel, valid: Boolean, layer: Base,
               choose: (Base) -> Unit, change: (String) -> Unit, showMap: () -> Unit) {
    val p = vm.draft
    val close = { change("") }
    ModalBottomSheet(onDismissRequest = close, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Title(title)
            when (title) {
                "New plot" -> {
                    Text("Starting a new plot replaces the current draft. Saved plots remain on this device.")
                    Button({ vm.open(Parcel()); showMap(); close() }) { Text("Start a new plot") }
                }
                "Map layers" -> {
                    Text("Field grid works offline. Online layers share the visible region with the map provider.")
                    Base.entries.forEach { b ->
                        val allowed = b == Base.FIELD || BuildConfig.MAP_KEY.isNotBlank()
                        OutlinedButton({ choose(b); close() }, Modifier.fillMaxWidth(), enabled = allowed) {
                            Text(b.label + if (layer == b) " · Active" else if (!allowed) " · Key required" else "")
                        }
                    }
                    if (BuildConfig.MAP_KEY.isBlank()) Text("This build has no MapTiler key. See the developer setup to enable imagery.")
                }
                "Save plot" -> {
                    var name by rememberSaveable { mutableStateOf(p.name) }
                    OutlinedTextField(name, { name = it.take(100) }, label = { Text("Plot name") }, singleLine = true)
                    val exists = vm.saved.any { it.id == p.id }
                    if (exists) Text("This updates the saved boundary, including its name.")
                    Button({ vm.save(name); close() }, enabled = valid && name.isNotBlank()) {
                        Text(if (exists) "Update plot" else "Save on device")
                    }
                }
                "Boundary tools" -> {
                    Text("Complete each boundary before adding another. Draw exclusions inside the most recent outer boundary.")
                    Button({ vm.edit(p.copy(rings = p.rings + Ring())); close() }, enabled = valid) { Text("Add separate part") }
                    OutlinedButton({ vm.edit(p.copy(rings = p.rings + Ring(true))); close() }, enabled = valid) { Text("Exclude an area") }
                    if (p.rings.size > 1) TextButton({ vm.edit(p.copy(rings = p.rings.dropLast(1))); close() }) { Text("Remove last ring") }
                }
                "Enter coordinates" -> {
                    var lat by rememberSaveable { mutableStateOf("") }
                    var lon by rememberSaveable { mutableStateOf("") }
                    Text("WGS84 decimal degrees · use a minus sign for south or west.")
                    OutlinedTextField(lat, { lat = it }, label = { Text("Latitude") }, singleLine = true)
                    OutlinedTextField(lon, { lon = it }, label = { Text("Longitude") }, singleLine = true)
                    val a = lat.trim().toDoubleOrNull()
                    val b = lon.trim().toDoubleOrNull()
                    val pos = if (a != null && b != null && a in -85.0..85.0 && b in -180.0..180.0) Position(a,b) else null
                    if (pos == null && lat.isNotBlank() && lon.isNotBlank()) Text("Enter latitude within ±85° and longitude within ±180°.")
                    Button({ pos?.let { vm.mark(Vertex(it, Method.MANUAL)) }; close() }, enabled = pos != null) { Text("Add corner") }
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
    val green = MaterialTheme.colorScheme.primary
    Canvas(Modifier.size(56.dp).background(MaterialTheme.colorScheme.primaryContainer, RoundedCornerShape(14.dp))) {
        val west = points.minOf { it.lon }
        val north = points.maxOf { it.lat }
        val scale = kotlin.math.cos(Math.toRadians(north))
        val width = (points.maxOf { it.lon } - west) * scale
        val height = north - points.minOf { it.lat }
        val factor = size.minDimension * 0.72 / maxOf(width, height, 1e-10)
        val outline = Path().apply { fillType = PathFillType.EvenOdd }
        parcel.rings.forEach { ring ->
            ring.points.forEachIndexed { i, v ->
                val x = center.x + (((v.p.lon-west)*scale-width/2)*factor).toFloat()
                val y = center.y + ((north-v.p.lat-height/2)*factor).toFloat()
                if (i == 0) outline.moveTo(x, y) else outline.lineTo(x, y)
            }
            outline.close()
        }
        drawPath(outline, green.copy(alpha = .20f))
        drawPath(outline, green, style = Stroke(1.6.dp.toPx()))
    }
}
