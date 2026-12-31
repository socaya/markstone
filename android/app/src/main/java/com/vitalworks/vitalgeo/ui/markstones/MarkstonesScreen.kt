package com.vitalworks.vitalgeo.ui.markstones

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vitalworks.vitalgeo.markstone.Markstone
import com.vitalworks.vitalgeo.markstone.MarkstoneStatus
import com.vitalworks.vitalgeo.markstone.MarkstoneViewModel
import com.vitalworks.vitalgeo.ui.theme.DmMonoFontFamily
import com.vitalworks.vitalgeo.ui.theme.MarkstoneTheme
import java.util.Locale

/**
 * Primary Markstones list + add/edit screen. Pairs the Android field app with
 * the web `SurveyPointsWorkspace` so a surveyor can register, verify and tie
 * official reference stations on-device.
 */
@Composable
fun MarkstonesScreen(vm: MarkstoneViewModel) {
    val snackbar = remember { SnackbarHostState() }
    LaunchedEffect(vm.feedback) {
        vm.feedback?.let {
            snackbar.showSnackbar(it)
            vm.feedback = null
        }
    }

    var query by rememberSaveable { mutableStateOf("") }
    var statusFilter by rememberSaveable { mutableStateOf<MarkstoneStatus?>(null) }
    var editing by remember { mutableStateOf<Markstone?>(null) }
    var creating by rememberSaveable { mutableStateOf(false) }
    var pendingDelete by remember { mutableStateOf<Markstone?>(null) }

    val filtered = vm.filtered(query, statusFilter)
    val tokens = MarkstoneTheme.colors

    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { creating = true },
                containerColor = tokens.action,
                contentColor = tokens.onAction,
                icon = { Icon(Icons.Outlined.Add, contentDescription = null) },
                text = { Text("Add station", fontWeight = FontWeight.Bold) },
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                Text(
                    "Primary Markstones",
                    style = MaterialTheme.typography.headlineMedium,
                    color = tokens.ink,
                )
                Text(
                    "${vm.items.size} station${if (vm.items.size == 1) "" else "s"} on device",
                    style = MaterialTheme.typography.bodySmall,
                    color = tokens.muted,
                )
            }

            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                label = { Text("Filter by code, name, authority") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            )
            Row(
                Modifier
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                FilterChip(
                    selected = statusFilter == null,
                    onClick = { statusFilter = null },
                    label = { Text("All") },
                )
                MarkstoneStatus.entries.forEach { s ->
                    FilterChip(
                        selected = statusFilter == s,
                        onClick = { statusFilter = if (statusFilter == s) null else s },
                        label = { Text(s.label) },
                    )
                }
            }

            if (!vm.loaded) {
                LinearProgressIndicator(Modifier.fillMaxWidth())
            } else if (filtered.isEmpty()) {
                EmptyState(
                    title = if (vm.items.isEmpty()) "No stations yet" else "No stations match",
                    body = if (vm.items.isEmpty())
                        "Register official Uganda Primary Markstone reference points here. Each station carries a code, authority and WGS84 coordinates, and can be reused as a boundary tie."
                    else "Try a different code or clear the status filter.",
                )
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 96.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    items(filtered, key = { it.id }) { m ->
                        MarkstoneRow(
                            m = m,
                            onEdit = { editing = m; creating = true },
                            onDelete = { pendingDelete = m },
                            onCycleStatus = { vm.updateStatus(m, nextStatus(m.status)) },
                        )
                    }
                }
            }
        }
    }

    if (creating) {
        MarkstoneEditDialog(
            initial = editing,
            onDismiss = { editing = null; creating = false },
            onSave = { code, name, authority, lat, lon, elev, status, notes ->
                vm.save(editing, code, name, authority, lat, lon, elev, status, notes)
                editing = null
                creating = false
            },
        )
    }

    pendingDelete?.let { target ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("Delete ${target.code}?") },
            text = {
                Text(
                    "This removes the station from the device. Attached parcels keep their coordinates but lose the tie reference."
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    vm.delete(target)
                    pendingDelete = null
                }) { Text("Delete") }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) { Text("Cancel") }
            },
        )
    }
}

private fun nextStatus(current: MarkstoneStatus) = when (current) {
    MarkstoneStatus.OBSERVED -> MarkstoneStatus.VERIFIED
    MarkstoneStatus.VERIFIED -> MarkstoneStatus.STAKED
    MarkstoneStatus.STAKED -> MarkstoneStatus.DAMAGED
    MarkstoneStatus.DAMAGED -> MarkstoneStatus.OBSERVED
}

@Composable
private fun EmptyState(title: String, body: String) {
    val tokens = MarkstoneTheme.colors
    Column(
        Modifier.fillMaxWidth().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(
            Icons.Outlined.LocationOn,
            contentDescription = null,
            tint = tokens.muted,
            modifier = Modifier.size(32.dp),
        )
        Spacer(Modifier.height(8.dp))
        Text(title, style = MaterialTheme.typography.titleMedium, color = tokens.ink)
        Spacer(Modifier.height(4.dp))
        Text(
            body,
            style = MaterialTheme.typography.bodyMedium,
            color = tokens.secondary,
            modifier = Modifier.padding(horizontal = 8.dp),
        )
    }
}

@Composable
private fun MarkstoneRow(
    m: Markstone,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onCycleStatus: () -> Unit,
) {
    val tokens = MarkstoneTheme.colors
    OutlinedCard(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.outlinedCardColors(containerColor = tokens.surface),
    ) {
        Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.Outlined.LocationOn,
                    contentDescription = null,
                    tint = tokens.primaryMarkstone,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    m.code,
                    style = MaterialTheme.typography.titleMedium,
                    color = tokens.primaryMarkstone,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                AssistChip(
                    onClick = onCycleStatus,
                    label = { Text(m.status.label, fontSize = 11.sp) },
                    leadingIcon = {
                        if (m.status == MarkstoneStatus.VERIFIED) {
                            Icon(
                                Icons.Outlined.Verified,
                                contentDescription = null,
                                modifier = Modifier.size(14.dp),
                            )
                        }
                    },
                    modifier = Modifier.semantics {
                        contentDescription = "Cycle status for ${m.code}, currently ${m.status.label}"
                    },
                )
            }
            Text(
                m.name,
                style = MaterialTheme.typography.bodyMedium,
                color = tokens.ink,
            )
            if (m.authority.isNotBlank()) {
                Text(
                    m.authority,
                    style = MaterialTheme.typography.labelMedium,
                    color = tokens.muted,
                )
            }
            Spacer(Modifier.height(4.dp))
            Text(
                String.format(
                    Locale.US,
                    "%.6f, %.6f",
                    m.position.lat,
                    m.position.lon,
                ),
                fontFamily = DmMonoFontFamily,
                style = MaterialTheme.typography.bodySmall,
                color = tokens.secondary,
            )
            m.elevationMetres?.let { z ->
                Text(
                    String.format(Locale.US, "Z: %.2f m", z),
                    style = MaterialTheme.typography.labelMedium,
                    color = tokens.muted,
                )
            }
            if (m.notes.isNotBlank()) {
                Spacer(Modifier.height(4.dp))
                Text(
                    m.notes,
                    style = MaterialTheme.typography.bodySmall,
                    color = tokens.secondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Row(
                Modifier.fillMaxWidth().padding(top = 4.dp),
                horizontalArrangement = Arrangement.End,
            ) {
                TextButton(onClick = onEdit) {
                    Icon(Icons.Outlined.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Edit")
                }
                TextButton(onClick = onDelete) {
                    Icon(Icons.Outlined.Delete, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Delete")
                }
            }
        }
    }
}

@Composable
private fun MarkstoneEditDialog(
    initial: Markstone?,
    onDismiss: () -> Unit,
    onSave: (
        code: String,
        name: String,
        authority: String,
        latitude: Double,
        longitude: Double,
        elevationMetres: Double?,
        status: MarkstoneStatus,
        notes: String,
    ) -> Unit,
) {
    var code by rememberSaveable { mutableStateOf(initial?.code.orEmpty()) }
    var name by rememberSaveable { mutableStateOf(initial?.name.orEmpty()) }
    var authority by rememberSaveable { mutableStateOf(initial?.authority.orEmpty()) }
    var latText by rememberSaveable {
        mutableStateOf(initial?.position?.lat?.let { String.format(Locale.US, "%.6f", it) }.orEmpty())
    }
    var lonText by rememberSaveable {
        mutableStateOf(initial?.position?.lon?.let { String.format(Locale.US, "%.6f", it) }.orEmpty())
    }
    var elevText by rememberSaveable {
        mutableStateOf(initial?.elevationMetres?.let { String.format(Locale.US, "%.2f", it) }.orEmpty())
    }
    var status by rememberSaveable { mutableStateOf(initial?.status ?: MarkstoneStatus.OBSERVED) }
    var notes by rememberSaveable { mutableStateOf(initial?.notes.orEmpty()) }

    val lat = latText.trim().toDoubleOrNull()
    val lon = lonText.trim().toDoubleOrNull()
    val canSave = code.isNotBlank() && name.isNotBlank() && lat != null && lon != null &&
        lat in -90.0..90.0 && lon in -180.0..180.0

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) "New Markstone" else "Edit ${initial.code}") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                OutlinedTextField(
                    code, { code = it.take(24) },
                    label = { Text("Code (e.g. KMP01)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    name, { name = it.take(120) },
                    label = { Text("Name / description") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    authority, { authority = it.take(120) },
                    label = { Text("Authority") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                Row {
                    OutlinedTextField(
                        latText, { latText = it },
                        label = { Text("Latitude (WGS84)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f).padding(end = 4.dp),
                    )
                    OutlinedTextField(
                        lonText, { lonText = it },
                        label = { Text("Longitude (WGS84)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f).padding(start = 4.dp),
                    )
                }
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    elevText, { elevText = it },
                    label = { Text("Elevation (m, optional)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    "Status",
                    style = MaterialTheme.typography.labelMedium,
                    color = MarkstoneTheme.colors.muted,
                )
                Row(
                    Modifier.horizontalScroll(rememberScrollState()).padding(top = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    MarkstoneStatus.entries.forEach { s ->
                        FilterChip(
                            selected = status == s,
                            onClick = { status = s },
                            label = { Text(s.label) },
                        )
                    }
                }
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    notes, { notes = it.take(500) },
                    label = { Text("Notes (optional)") },
                    minLines = 2,
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (latText.isNotBlank() && lonText.isNotBlank() && (lat == null || lon == null)) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Enter decimal degrees (e.g. 0.3136, 32.5825). Latitude ±90°, longitude ±180°.",
                        style = MaterialTheme.typography.labelSmall,
                        color = MarkstoneTheme.colors.error,
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = canSave,
                onClick = {
                    onSave(
                        code,
                        name,
                        authority,
                        lat!!,
                        lon!!,
                        elevText.trim().toDoubleOrNull(),
                        status,
                        notes,
                    )
                },
            ) { Text("Save") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}
