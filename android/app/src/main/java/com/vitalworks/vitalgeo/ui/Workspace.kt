package com.vitalworks.vitalgeo.ui

import android.Manifest.permission.*
import android.content.pm.PackageManager
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.NoteAdd
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.lifecycle.*
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import com.vitalworks.vitalgeo.FieldModel
import com.vitalworks.vitalgeo.field.*
import com.vitalworks.vitalgeo.markstone.MarkstoneViewModel
import com.vitalworks.vitalgeo.ui.markstones.MarkstonesScreen
import com.vitalworks.vitalgeo.ui.theme.AppearanceMode
import com.vitalworks.vitalgeo.ui.theme.DmMonoFontFamily
import com.vitalworks.vitalgeo.ui.theme.MarkstoneActionButton
import com.vitalworks.vitalgeo.ui.theme.MarkstoneLogo
import com.vitalworks.vitalgeo.ui.theme.MarkstoneLogoLayout
import com.vitalworks.vitalgeo.ui.theme.MarkstoneLogoTreatment
import com.vitalworks.vitalgeo.ui.theme.MarkstoneTheme
import kotlinx.coroutines.*
import java.util.Locale

private enum class Mode { GPS, MAP, MANUAL }
private enum class SheetDetent { COLLAPSED, SUMMARY, EXPANDED }

internal fun Double.fmt(n: Int = 1) = String.format(Locale.US, "%,.${n}f", this)
internal fun Metrics.display(unit: AreaUnit): String {
    val x = area / unit.divisor
    return (if (x < 0.0001) "<0.0001" else x.fmt(if (x < 1) 4 else 2)) + " " + unit.label
}

@Composable
private fun GpsSession(vm: FieldModel, active: Boolean) {
    val ctx = LocalContext.current
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(active, owner, vm.sampling, vm.threshold) {
        vm.fix = null
        vm.quality = Quality("Waiting for GPS")
        if (!active) return@LaunchedEffect
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            try {
                coroutineScope {
                    val started = SystemClock.elapsedRealtime()
                    val sampler = Capture(vm.threshold.toDouble())
                    launch {
                        while (isActive) {
                            delay(500)
                            val last = vm.fix ?: continue
                            if (SystemClock.elapsedRealtime() - last.tick > 3000) {
                                vm.quality = Quality("Signal lost · wait for GPS")
                                vm.fix = null
                            }
                        }
                    }
                    phoneFixes(ctx).collect { s ->
                        if (s.tick < started) return@collect
                        vm.quality = sampler.add(s, SystemClock.elapsedRealtime())
                        vm.fix = s.takeUnless { it.mock || it.radius <= 0 || SystemClock.elapsedRealtime() - it.tick !in 0L..3000L }
                    }
                }
            } catch (e: CancellationException) { throw e }
            catch (_: SecurityException) { vm.quality = Quality("Allow precise location in Settings") }
            catch (_: Exception) { vm.quality = Quality("Check GPS settings, then retry") }
            finally {
                vm.fix = null
                if (!isActive) vm.quality = Quality("Waiting for GPS")
            }
        }
    }
}

@Composable
fun Workspace(
    vm: FieldModel,
    appearance: AppearanceMode = AppearanceMode.SYSTEM,
    onAppearanceChange: (AppearanceMode) -> Unit = {},
) {
    var page by rememberSaveable { mutableIntStateOf(0) }
    var sheet by rememberSaveable { mutableStateOf("") }
    var mode by rememberSaveable { mutableStateOf(Mode.GPS) }
    var gps by rememberSaveable { mutableStateOf(false) }
    var layer by rememberSaveable { mutableStateOf(Base.FIELD) }
    var locate by remember { mutableIntStateOf(0) }
    var sheetDetent by rememberSaveable { mutableStateOf(SheetDetent.SUMMARY) }
    var editingBoundary by rememberSaveable { mutableStateOf(false) }
    var overflowMenuOpen by remember { mutableStateOf(false) }
    var navMenuOpen by remember { mutableStateOf(false) }
    val ctx = LocalContext.current
    val c = MarkstoneTheme.colors

    val permission = rememberLauncherForActivityResult(RequestMultiplePermissions()) {
        gps = it[ACCESS_FINE_LOCATION] == true
        if (!gps) vm.notice = "Precise location needed for GPS. Map and manual entry still work."
    }
    val export = rememberLauncherForActivityResult(CreateDocument("application/geo+json")) {
        if (it != null) vm.export(it, vm.draft)
    }
    val picker = rememberLauncherForActivityResult(OpenDocument()) { it?.let(vm::preview) }
    val host = remember { SnackbarHostState() }
    val p = vm.draft
    val review = remember(p) { Survey.check(p) }
    val valid = review.totals != null
    val active = gps && mode == Mode.GPS && page == 0
    GpsSession(vm, active)
    LaunchedEffect(vm.notice) {
        vm.notice?.let { host.showSnackbar(it); vm.notice = null }
    }
    LaunchedEffect(vm.fix != null, active) {
        if (active && vm.fix != null && p.corners == 0) locate++
        if (!active) locate = 0
    }
    val markstones: MarkstoneViewModel = viewModel()

    // Preserve existing native destinations & ordering per v3.0 Section 0 / A12:
    // Field (page 0 owns map & GPS), Plots (1), Markstones (2), Review (3), Settings (4).
    val tabs = listOf(
        "Field" to Icons.Outlined.Explore,
        "Plots" to Icons.Outlined.FolderOpen,
        "Markstones" to Icons.Outlined.LocationOn,
        "Review" to Icons.Outlined.Straighten,
        "Settings" to Icons.Outlined.Tune,
    )

    val triggerOneShotLocate = {
        if (ctx.checkSelfPermission(ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
            if (!gps) {
                mode = Mode.GPS
                gps = true
            }
            locate++
        } else {
            permission.launch(arrayOf(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION))
        }
    }

    Scaffold(
        containerColor = c.canvas,
        snackbarHost = { SnackbarHost(host) },
        topBar = {
            // Material 3 Charcoal App Bar (Page 4: #191F24 in both light & dark modes)
            Surface(color = c.navigation, contentColor = c.onNavigation) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .height(58.dp)
                        .padding(horizontal = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box {
                        IconButton(onClick = { navMenuOpen = true }) {
                            Icon(Icons.Outlined.Menu, contentDescription = "Open menu", tint = c.onNavigation)
                        }
                        DropdownMenu(expanded = navMenuOpen, onDismissRequest = { navMenuOpen = false }) {
                            DropdownMenuItem(
                                text = { Text("New plot") },
                                leadingIcon = { Icon(Icons.AutoMirrored.Outlined.NoteAdd, null) },
                                onClick = { navMenuOpen = false; sheet = "New plot" },
                            )
                            DropdownMenuItem(
                                text = { Text("Import GeoJSON") },
                                leadingIcon = { Icon(Icons.Outlined.FileOpen, null) },
                                onClick = { navMenuOpen = false; picker.launch(arrayOf("*/*")) },
                            )
                            DropdownMenuItem(
                                text = { Text("Primary Markstones") },
                                leadingIcon = { Icon(Icons.Outlined.LocationOn, null) },
                                onClick = { navMenuOpen = false; page = 2 },
                            )
                            DropdownMenuItem(
                                text = { Text("Field preferences") },
                                leadingIcon = { Icon(Icons.Outlined.Tune, null) },
                                onClick = { navMenuOpen = false; page = 4 },
                            )
                        }
                    }
                    Spacer(Modifier.width(4.dp))
                    MarkstoneLogo(
                        layout = MarkstoneLogoLayout.COMPACT,
                        treatment = MarkstoneLogoTreatment.REVERSE,
                        height = 24.dp,
                        contentDescription = "Markstone",
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Spacer(Modifier.weight(1f))
                    IconButton(onClick = { page = 1 }) {
                        Icon(Icons.Outlined.Search, contentDescription = "Search plots", tint = c.onNavigation)
                    }
                    Box {
                        IconButton(onClick = { overflowMenuOpen = true }) {
                            Icon(Icons.Outlined.MoreVert, contentDescription = "More actions", tint = c.onNavigation)
                        }
                        DropdownMenu(expanded = overflowMenuOpen, onDismissRequest = { overflowMenuOpen = false }) {
                            DropdownMenuItem(
                                text = { Text("Save plot") },
                                enabled = valid && vm.failure == null,
                                leadingIcon = { Icon(Icons.Outlined.Save, null) },
                                onClick = { overflowMenuOpen = false; sheet = "Save plot" },
                            )
                            DropdownMenuItem(
                                text = { Text("Boundary tools") },
                                leadingIcon = { Icon(Icons.Outlined.Edit, null) },
                                onClick = { overflowMenuOpen = false; sheet = "Boundary tools" },
                            )
                            DropdownMenuItem(
                                text = { Text("Export GeoJSON") },
                                enabled = valid,
                                leadingIcon = { Icon(Icons.Outlined.IosShare, null) },
                                onClick = {
                                    overflowMenuOpen = false
                                    export.launch("${p.name.ifBlank { "Markstone" }}.geojson")
                                },
                            )
                            DropdownMenuItem(
                                text = { Text("Appearance: ${appearance.label}") },
                                leadingIcon = { Icon(Icons.Outlined.Contrast, null) },
                                onClick = {
                                    overflowMenuOpen = false
                                    val next = when (appearance) {
                                        AppearanceMode.SYSTEM -> AppearanceMode.DARK
                                        AppearanceMode.DARK -> AppearanceMode.LIGHT
                                        AppearanceMode.LIGHT -> AppearanceMode.SYSTEM
                                    }
                                    onAppearanceChange(next)
                                },
                            )
                        }
                    }
                }
            }
        },
        bottomBar = {
            Column {
                HorizontalDivider(thickness = 1.dp, color = c.divider)
                NavigationBar(containerColor = c.surface, tonalElevation = 0.dp) {
                    tabs.forEachIndexed { index, item ->
                        NavigationBarItem(
                            selected = index == page,
                            onClick = { page = index },
                            icon = { Icon(item.second, null) },
                            label = { Text(item.first, style = MaterialTheme.typography.labelMedium, fontWeight = if (index == page) FontWeight.Bold else FontWeight.Normal) },
                            colors = NavigationBarItemDefaults.colors(
                                indicatorColor = c.selected,
                                selectedIconColor = c.warning,
                                selectedTextColor = c.warning,
                                unselectedIconColor = c.secondary,
                                unselectedTextColor = c.secondary,
                            ),
                        )
                    }
                }
            }
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            vm.failure?.let {
                Surface(color = c.errorSubtle, modifier = Modifier.fillMaxWidth()) {
                    Text(it, Modifier.padding(12.dp), color = c.error, style = MaterialTheme.typography.bodySmall)
                }
            }
            if (!vm.loaded) {
                if (vm.failure == null) LinearProgressIndicator(Modifier.fillMaxWidth(), color = c.action)
                return@Column
            }
            when (page) {
                0 -> {
                    val bounds = LocalWindowInfo.current.containerSize
                    val density = LocalDensity.current
                    val landscape = with(density) {
                        bounds.width.toDp() >= 600.dp && bounds.height.toDp() < 520.dp
                    }
                    val largeFont = density.fontScale >= 1.35f

                    @Composable fun mapArea(mod: Modifier) {
                        Box(mod) {
                            FieldMap(
                                modifier = Modifier.fillMaxSize(),
                                parcel = p,
                                valid = valid,
                                fix = if (active) vm.fix else null,
                                base = layer,
                                focus = vm.focus,
                                locate = locate,
                                onFailure = {
                                    vm.notice = "Layer unavailable. Showing the offline field grid."
                                    layer = Base.FIELD
                                },
                            ) {
                                if (mode == Mode.MAP || editingBoundary) {
                                    mode = Mode.MAP
                                    vm.mark(Vertex(it, Method.MAP))
                                } else {
                                    vm.notice = "Tap Edit boundary to place or modify corners"
                                }
                            }
                            // Upper-left Satellite / Basemap selector (Page 4)
                            Surface(
                                modifier = Modifier.padding(12.dp).align(Alignment.TopStart),
                                shape = RoundedCornerShape(10.dp),
                                color = c.mapPlate,
                                contentColor = c.onMapPlate,
                                border = BorderStroke(1.dp, c.divider.copy(alpha = 0.6f)),
                                shadowElevation = 3.dp,
                                onClick = { sheet = "Map layers" },
                            ) {
                                Row(
                                    Modifier.padding(horizontal = 12.dp).heightIn(min = 44.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(Icons.Outlined.Layers, null, Modifier.size(18.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text(layer.label, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                    Spacer(Modifier.width(4.dp))
                                    Icon(Icons.Outlined.KeyboardArrowDown, null, Modifier.size(18.dp))
                                }
                            }
                            // Upper-right Locate & Ruler controls (Page 4)
                            Column(
                                Modifier.align(Alignment.TopEnd).padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                MapPlateButton(Icons.Outlined.MyLocation, "My location") { triggerOneShotLocate() }
                                MapPlateButton(Icons.Outlined.Straighten, "Measure and review") {
                                    page = 3
                                }
                                if (p.corners > 0) {
                                    MapPlateButton(Icons.Outlined.CropFree, "Fit boundary") { vm.focus++ }
                                }
                            }
                            // Undo / Redo pill when editing or undo history exists
                            if (editingBoundary || vm.undo.isNotEmpty() || vm.redo.isNotEmpty()) {
                                Surface(
                                    modifier = Modifier.align(Alignment.BottomEnd).padding(12.dp),
                                    shape = RoundedCornerShape(10.dp),
                                    color = c.mapPlate,
                                    contentColor = c.onMapPlate,
                                    border = BorderStroke(1.dp, c.divider.copy(alpha = 0.6f)),
                                    shadowElevation = 3.dp,
                                ) {
                                    Row {
                                        IconButton(onClick = { vm.back() }, enabled = vm.undo.isNotEmpty()) {
                                            Icon(Icons.AutoMirrored.Outlined.Undo, "Undo")
                                        }
                                        IconButton(onClick = { vm.forward() }, enabled = vm.redo.isNotEmpty()) {
                                            Icon(Icons.AutoMirrored.Outlined.Redo, "Redo")
                                        }
                                    }
                                }
                            }
                        }
                    }

                    @Composable fun detailsSheet(mod: Modifier) {
                        val isSaved = vm.saved.any { it.id == p.id }
                        val statusLabel = if (isSaved && vm.undo.isEmpty()) "Saved" else "Draft"
                        val shortCode = "MS-${p.id.take(4).uppercase(Locale.US)}"

                        Surface(
                            modifier = mod,
                            shape = if (landscape) RoundedCornerShape(0.dp) else RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
                            color = c.surface,
                            contentColor = c.ink,
                            tonalElevation = 0.dp,
                            shadowElevation = 6.dp,
                        ) {
                            Column(
                                Modifier
                                    .fillMaxWidth()
                                    .verticalScroll(rememberScrollState())
                                    .padding(horizontal = 18.dp, vertical = 10.dp),
                            ) {
                                // Accessible drag handle to cycle Collapsed / Summary / Expanded
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(8.dp))
                                        .clickable {
                                            sheetDetent = when (sheetDetent) {
                                                SheetDetent.COLLAPSED -> SheetDetent.SUMMARY
                                                SheetDetent.SUMMARY -> SheetDetent.EXPANDED
                                                SheetDetent.EXPANDED -> SheetDetent.COLLAPSED
                                            }
                                        }
                                        .semantics {
                                            contentDescription = "Toggle parcel sheet height, currently ${sheetDetent.name.lowercase()}"
                                        }
                                        .padding(vertical = 6.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Box(
                                        Modifier
                                            .width(40.dp)
                                            .height(4.dp)
                                            .background(c.divider, RoundedCornerShape(2.dp)),
                                    )
                                }

                                // Title row + Draft chip (Page 4)
                                Row(
                                    Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text(
                                            text = p.name.ifBlank { "New plot" },
                                            style = MaterialTheme.typography.titleLarge,
                                            color = c.ink,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = "$shortCode / Local WGS84",
                                            fontFamily = DmMonoFontFamily,
                                            fontSize = 12.5.sp,
                                            color = c.secondary,
                                        )
                                    }
                                    Spacer(Modifier.width(8.dp))
                                    Surface(
                                        color = c.subtle,
                                        shape = RoundedCornerShape(50),
                                    ) {
                                        Text(
                                            text = statusLabel,
                                            color = if (statusLabel == "Draft") c.warning else c.success,
                                            style = MaterialTheme.typography.labelMedium,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                                        )
                                    }
                                }

                                if (sheetDetent != SheetDetent.COLLAPSED) {
                                    HorizontalDivider(Modifier.padding(vertical = 12.dp), color = c.divider)

                                    // Aligned Area & Perimeter metrics (stacked on large font scale)
                                    val areaText = review.totals?.display(vm.unit) ?: "—"
                                    val perimText = review.totals?.let { "${it.outer.fmt(2)} m" } ?: "—"
                                    if (largeFont) {
                                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            MetricCell("Area", areaText)
                                            MetricCell("Perimeter", perimText)
                                        }
                                    } else {
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                                            MetricCell("Area", areaText, Modifier.weight(1f))
                                            MetricCell("Perimeter", perimText, Modifier.weight(1f))
                                        }
                                    }

                                    Spacer(Modifier.height(8.dp))
                                    Text(
                                        text = if (valid) {
                                            "${p.corners} corners · Field verification required"
                                        } else {
                                            "${p.corners} corners · ${review.error ?: "Add at least 3 corners"}"
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = if (valid) c.secondary else c.error,
                                    )

                                    Spacer(Modifier.height(14.dp))

                                    // Primary Pill Action + Independent Overflow (Page 4 + v3.0 active-capture promotion)
                                    val capturingActive = active || editingBoundary || p.corners == 0
                                    Row(
                                        Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        if (capturingActive) {
                                            MarkstoneActionButton(
                                                onClick = {
                                                    when (mode) {
                                                        Mode.MAP -> page = 3
                                                        Mode.MANUAL -> sheet = "Enter coordinates"
                                                        Mode.GPS -> if (!gps) {
                                                            if (ctx.checkSelfPermission(ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) gps = true
                                                            else permission.launch(arrayOf(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION))
                                                        } else vm.quality.vertex?.let { vm.mark(it) }
                                                    }
                                                },
                                                enabled = !active || vm.quality.vertex != null,
                                                modifier = Modifier.weight(1f),
                                            ) {
                                                Icon(
                                                    when (mode) {
                                                        Mode.GPS -> Icons.Outlined.GpsFixed
                                                        Mode.MAP -> Icons.Outlined.TouchApp
                                                        Mode.MANUAL -> Icons.Outlined.Keyboard
                                                    },
                                                    contentDescription = null,
                                                    modifier = Modifier.size(18.dp),
                                                )
                                                Spacer(Modifier.width(8.dp))
                                                Text(
                                                    when (mode) {
                                                        Mode.MAP -> "Tap map · Review"
                                                        Mode.MANUAL -> "Enter corner ${p.corners + 1}"
                                                        Mode.GPS -> if (gps) "Mark corner ${p.corners + 1}" else "Start GPS capture"
                                                    },
                                                    fontWeight = FontWeight.Bold,
                                                )
                                            }
                                        } else {
                                            MarkstoneActionButton(
                                                onClick = {
                                                    editingBoundary = true
                                                    sheetDetent = SheetDetent.EXPANDED
                                                },
                                                modifier = Modifier.weight(1f),
                                            ) {
                                                Icon(
                                                    Icons.Outlined.Edit,
                                                    contentDescription = null,
                                                    modifier = Modifier.size(18.dp),
                                                )
                                                Spacer(Modifier.width(8.dp))
                                                Text("Edit boundary", fontWeight = FontWeight.Bold)
                                            }
                                        }
                                        Surface(
                                            shape = CircleShape,
                                            color = c.subtle,
                                            contentColor = c.ink,
                                            border = BorderStroke(1.dp, c.divider),
                                        ) {
                                            IconButton(
                                                onClick = { sheet = "Boundary tools" },
                                                modifier = Modifier.size(48.dp),
                                            ) {
                                                Icon(Icons.Outlined.MoreHoriz, contentDescription = "More parcel actions")
                                            }
                                        }
                                    }

                                    // Expanded / Editing Capture Controls
                                    if (capturingActive || sheetDetent == SheetDetent.EXPANDED) {
                                        HorizontalDivider(Modifier.padding(vertical = 12.dp), color = c.divider)
                                        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                                            listOf(Mode.GPS to "GPS", Mode.MAP to "Draw", Mode.MANUAL to "Enter").forEach { (m, title) ->
                                                SegmentedButton(
                                                    selected = mode == m,
                                                    onClick = { mode = m },
                                                    shape = SegmentedButtonDefaults.itemShape(m.ordinal, 3),
                                                    label = { Text(title) },
                                                    icon = {
                                                        Icon(
                                                            when (m) {
                                                                Mode.GPS -> Icons.Outlined.GpsFixed
                                                                Mode.MAP -> Icons.Outlined.TouchApp
                                                                Mode.MANUAL -> Icons.Outlined.Keyboard
                                                            },
                                                            null,
                                                            Modifier.size(18.dp),
                                                        )
                                                    },
                                                )
                                            }
                                        }
                                        Spacer(Modifier.height(8.dp))
                                        if (active && vm.fix != null) {
                                            vm.fix?.let { fix ->
                                                Text(
                                                    "${fix.p.lat.fmt(6)}, ${fix.p.lon.fmt(6)}" +
                                                        (vm.quality.spread?.let { " · spread ${it.fmt()} m" } ?: ""),
                                                    fontFamily = DmMonoFontFamily,
                                                    fontSize = 12.sp,
                                                    color = c.secondary,
                                                )
                                            }
                                        }
                                        if (active) {
                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                Text(
                                                    vm.quality.message + (vm.fix?.let { " · ±${it.radius.fmt()} m" } ?: ""),
                                                    Modifier.weight(1f),
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = c.secondary,
                                                )
                                                TextButton(onClick = { gps = false }) { Text("Stop") }
                                            }
                                        }
                                        Row(
                                            Modifier.fillMaxWidth().padding(top = 6.dp),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            if (editingBoundary && p.corners > 0) {
                                                OutlinedButton(
                                                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                                                    onClick = { editingBoundary = false },
                                                ) {
                                                    Text("Summary view", fontWeight = FontWeight.Bold)
                                                }
                                            }
                                            OutlinedButton(
                                                modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                                                enabled = valid && vm.failure == null,
                                                onClick = { sheet = "Save plot" },
                                            ) {
                                                Text("Save plot", fontWeight = FontWeight.Bold)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (landscape) {
                        Row(Modifier.fillMaxSize()) {
                            mapArea(Modifier.weight(1.2f).fillMaxHeight())
                            detailsSheet(Modifier.weight(0.9f).fillMaxHeight())
                        }
                    } else {
                        Column(Modifier.fillMaxSize()) {
                            mapArea(Modifier.weight(1f).fillMaxWidth())
                            detailsSheet(
                                Modifier
                                    .fillMaxWidth()
                                    .heightIn(
                                        max = when (sheetDetent) {
                                            SheetDetent.COLLAPSED -> 92.dp
                                            SheetDetent.SUMMARY -> 280.dp
                                            SheetDetent.EXPANDED -> 440.dp
                                        },
                                    ),
                            )
                        }
                    }
                }
                1 -> Portfolio(vm, { picker.launch(arrayOf("*/*")) }) {
                    if (it == null) sheet = "New plot" else { vm.open(it); page = 0 }
                }
                2 -> MarkstonesScreen(markstones)
                3 -> ReviewPanel(vm, review) { export.launch("${p.name.ifBlank { "Markstone" }}.geojson") }
                4 -> Preferences(
                    vm = vm,
                    appearance = appearance,
                    onAppearanceChange = onAppearanceChange,
                    onImport = { picker.launch(arrayOf("*/*")) },
                    onExport = { export.launch("${p.name.ifBlank { "Markstone" }}.geojson") },
                    canExport = valid,
                )
            }
        }
    }

    vm.imported?.let { plot ->
        val area = remember(plot, vm.unit) { Survey.check(plot).totals?.display(vm.unit) }
        AlertDialog(
            onDismissRequest = { vm.imported = null },
            title = { Text(plot.name) },
            text = { Text("$area · ${plot.corners} corners\n\nOpen as a new draft? Unsaved changes will be replaced. Imported corners do not carry GPS evidence.") },
            confirmButton = {
                TextButton(
                    onClick = { vm.open(plot); vm.imported = null; page = 0 },
                    enabled = vm.failure == null,
                ) { Text("Open draft") }
            },
            dismissButton = { TextButton(onClick = { vm.imported = null }) { Text("Cancel") } },
        )
    }
    if (sheet.isNotEmpty()) {
        FieldSheet(sheet, vm, valid, layer, { layer = it }, { sheet = it }, { page = 0 })
    }
}

@Composable
private fun MetricCell(label: String, value: String, modifier: Modifier = Modifier) {
    val c = MarkstoneTheme.colors
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = c.secondary)
        Spacer(Modifier.height(2.dp))
        Text(
            value,
            fontFamily = DmMonoFontFamily,
            fontSize = 19.sp,
            fontWeight = FontWeight.Medium,
            color = c.ink,
        )
    }
}

@Composable
private fun MapPlateButton(icon: ImageVector, title: String, run: () -> Unit) {
    val c = MarkstoneTheme.colors
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = c.mapPlate,
        contentColor = c.onMapPlate,
        border = BorderStroke(1.dp, c.divider.copy(alpha = 0.6f)),
        shadowElevation = 3.dp,
    ) {
        IconButton(onClick = run, modifier = Modifier.size(46.dp)) {
            Icon(icon, contentDescription = title, modifier = Modifier.size(22.dp))
        }
    }
}
