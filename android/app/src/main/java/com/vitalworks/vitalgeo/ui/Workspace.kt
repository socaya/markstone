package com.vitalworks.vitalgeo.ui

import android.Manifest.permission.*
import android.content.pm.PackageManager
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.NoteAdd
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.lifecycle.*
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.vitalworks.vitalgeo.FieldModel
import com.vitalworks.vitalgeo.field.*
import kotlinx.coroutines.*
import java.util.Locale

private enum class Mode { GPS, MAP, MANUAL }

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
fun Workspace(vm: FieldModel) {
    var page by rememberSaveable { mutableIntStateOf(0) }
    var sheet by rememberSaveable { mutableStateOf("") }
    var mode by rememberSaveable { mutableStateOf(Mode.GPS) }
    var gps by rememberSaveable { mutableStateOf(false) }
    var layer by rememberSaveable { mutableStateOf(Base.FIELD) }
    var locate by remember { mutableIntStateOf(0) }
    val ctx = LocalContext.current
    val permission = rememberLauncherForActivityResult(RequestMultiplePermissions()) {
        gps = it[ACCESS_FINE_LOCATION] == true
        if (!gps) vm.notice = "Precise location needed for GPS. Map and entry still work."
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
    val tabs = listOf("Field" to Icons.Outlined.Explore, "Plots" to Icons.Outlined.FolderOpen,
        "Review" to Icons.Outlined.Straighten, "Settings" to Icons.Outlined.Tune)
    Scaffold(snackbarHost = { SnackbarHost(host) }, bottomBar = {
        NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
            tabs.forEachIndexed { index, item ->
                NavigationBarItem(selected = index == page, onClick = { page = index },
                    icon = { Icon(item.second, null) }, label = { Text(item.first) },
                    colors = NavigationBarItemDefaults.colors(indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                        selectedIconColor = MaterialTheme.colorScheme.onPrimaryContainer))
            }
        }
    }) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp).heightIn(min = 62.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Image(painterResource(com.vitalworks.vitalgeo.R.drawable.parcel), null, Modifier.size(34.dp))
                Spacer(Modifier.width(10.dp))
                Text(stringResource(com.vitalworks.vitalgeo.R.string.brand_short),
                    modifier = Modifier.weight(1f).padding(end = 6.dp),
                    fontSize = 18.sp, lineHeight = 21.sp, fontWeight = FontWeight.Bold,
                    letterSpacing = (-0.4).sp)
                if (page == 0) {
                    IconButton(onClick = { sheet = "New plot" }) { Icon(Icons.AutoMirrored.Outlined.NoteAdd,"New plot") }
                    FilledTonalButton(onClick = { sheet = "Save plot" }, enabled = valid && vm.failure == null) { Text("Save") }
                } else Text(tabs[page].first, fontWeight = FontWeight.SemiBold)
            }
            vm.failure?.let { Text(it, Modifier.padding(12.dp), color = MaterialTheme.colorScheme.error) }
            if (!vm.loaded) {
                if (vm.failure == null) LinearProgressIndicator(Modifier.fillMaxWidth())
                return@Column
            }
            when (page) {
                0 -> {
                    val bounds = LocalWindowInfo.current.containerSize
                    val landscape = with(LocalDensity.current) {
                        bounds.width.toDp() >= 600.dp && bounds.height.toDp() < 520.dp
                    }
                    @Composable fun map(mod: Modifier) {
                        Box(mod.clip(RoundedCornerShape(22.dp))) {
                            FieldMap(Modifier.fillMaxSize(), p, valid, if (active) vm.fix else null, layer,
                                vm.focus, locate, {
                                    vm.notice = "Layer unavailable. Showing the offline grid."
                                    layer = Base.FIELD
                                }) {
                                if (mode == Mode.MAP) vm.mark(Vertex(it, Method.MAP))
                                else vm.notice = "Select Draw to place corners on the map"
                            }
                            Surface(modifier = Modifier.padding(12.dp).align(Alignment.TopStart),
                                shape = RoundedCornerShape(28.dp), shadowElevation = 2.dp, onClick = { sheet = "Map layers" }) {
                                Row(Modifier.padding(horizontal = 14.dp).heightIn(min = 48.dp),
                                    verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Outlined.Layers, null, Modifier.size(20.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text(layer.label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                            Column(Modifier.align(Alignment.TopEnd).padding(12.dp)) {
                                MapButton(Icons.Outlined.CropFree,"Fit boundary") { vm.focus++ }
                                if (active && vm.fix != null) MapButton(Icons.Outlined.MyLocation,"Centre GPS") { locate++ }
                            }
                            Row(Modifier.align(Alignment.BottomEnd).padding(end = 12.dp, bottom = 42.dp)) {
                                Surface(shape = RoundedCornerShape(26.dp), shadowElevation = 2.dp) {
                                    Row {
                                        IconButton({ vm.back() }, enabled = vm.undo.isNotEmpty()) { Icon(Icons.AutoMirrored.Outlined.Undo,"Undo") }
                                        IconButton({ vm.forward() }, enabled = vm.redo.isNotEmpty()) { Icon(Icons.AutoMirrored.Outlined.Redo,"Redo") }
                                    }
                                }
                            }
                        }
                    }
                    @Composable fun controls(mod: Modifier) {
                        Column(mod.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 6.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(p.name.ifEmpty { "New plot" }, Modifier.weight(1f), maxLines = 1,
                                    overflow = TextOverflow.Ellipsis, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                                Text("${p.corners} corners", style = MaterialTheme.typography.labelLarge)
                                IconButton({ sheet = "Boundary tools" }) { Icon(Icons.Outlined.MoreHoriz,"Boundary tools") }
                            }
                            Text(review.totals?.let { "${it.display(vm.unit)}   ·   ${it.outer.fmt()} m outer" }
                                ?: review.error.orEmpty(), color = MaterialTheme.colorScheme.primary,
                                fontSize = 15.sp, fontWeight = FontWeight.Medium)
                            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                                listOf(Mode.GPS to "GPS", Mode.MAP to "Draw", Mode.MANUAL to "Enter").forEach { (m, title) ->
                                    SegmentedButton(mode == m, { mode = m }, SegmentedButtonDefaults.itemShape(m.ordinal, 3), label = { Text(title) }, icon = {
                                        Icon(when(m) {
                                            Mode.GPS -> Icons.Outlined.GpsFixed
                                            Mode.MAP -> Icons.Outlined.TouchApp
                                            Mode.MANUAL -> Icons.Outlined.Keyboard
                                        }, null, Modifier.size(18.dp))
                                    })
                                }
                            }
                            if (active && vm.fix != null) {
                                vm.fix?.let { fix ->
                                    Text("${fix.p.lat.fmt(6)}, ${fix.p.lon.fmt(6)}" +
                                        (vm.quality.spread?.let { " · spread ${it.fmt()} m" } ?: ""),
                                        style = MaterialTheme.typography.labelMedium)
                                }
                            }
                            if (active) Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(vm.quality.message + (vm.fix?.let { " · ±${it.radius.fmt()} m" } ?: ""),
                                    Modifier.weight(1f), fontSize = 13.sp)
                                TextButton({ gps = false }) { Text("Stop") }
                            }
                            Button(modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                                shape = RoundedCornerShape(16.dp), enabled = !active || vm.quality.vertex != null,
                                onClick = {
                                    when (mode) {
                                        Mode.MAP -> page = 2
                                        Mode.MANUAL -> sheet = "Enter coordinates"
                                        Mode.GPS -> if (!gps) {
                                            if (ctx.checkSelfPermission(ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) gps = true
                                            else permission.launch(arrayOf(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION))
                                        } else vm.quality.vertex?.let { vm.mark(it) }
                                    }
                                }) {
                                Text(when(mode) {
                                    Mode.MAP -> "Tap map to draw  ·  Review corners"
                                    Mode.MANUAL -> "Enter corner ${p.corners+1}"
                                    Mode.GPS -> if (gps) "Mark corner ${p.corners+1}" else "Start GPS capture"
                                }, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                    if (landscape) Row(Modifier.fillMaxSize()) {
                        map(Modifier.weight(1f).fillMaxHeight().padding(8.dp))
                        controls(Modifier.weight(1f))
                    } else {
                        map(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp))
                        controls(Modifier.heightIn(max = 285.dp))
                    }
                }
                1 -> Portfolio(vm, { picker.launch(arrayOf("*/*")) }) { if (it == null) sheet = "New plot" else { vm.open(it); page = 0 } }
                2 -> ReviewPanel(vm, review) { export.launch("${p.name.ifBlank { "Markstone" }}.geojson") }
                3 -> Preferences(vm)
            }
        }
    }
    vm.imported?.let { plot ->
        val area = remember(plot, vm.unit) { Survey.check(plot).totals?.display(vm.unit) }
        AlertDialog(onDismissRequest = { vm.imported = null }, title = { Text(plot.name) },
            text = { Text("$area · ${plot.corners} corners\n\nOpen as a new draft? Unsaved changes will be replaced. Imported corners do not carry GPS evidence.") },
            confirmButton = { TextButton({ vm.open(plot); vm.imported = null; page = 0 }, enabled = vm.failure == null) { Text("Open draft") } },
            dismissButton = { TextButton({ vm.imported = null }) { Text("Cancel") } })
    }
    if (sheet.isNotEmpty()) FieldSheet(sheet, vm, valid, layer, { layer = it }, { sheet = it }, { page = 0 })
}

@Composable
private fun MapButton(icon: ImageVector, title: String, run: () -> Unit) {
    Surface(shape = RoundedCornerShape(24.dp), shadowElevation = 2.dp) {
        IconButton(onClick = run) { Icon(icon, title) }
    }
    Spacer(Modifier.height(8.dp))
}
