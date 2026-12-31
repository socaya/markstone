package com.vitalworks.vitalgeo.markstone

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.vitalworks.vitalgeo.field.Position
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Lightweight ViewModel for Primary Markstones. Stays in the ViewModel layer
 * (mirrors the existing FieldModel pattern) instead of pulling in Hilt, so the
 * change lands without a dependency-tree rewrite.
 */
class MarkstoneViewModel(app: Application) : AndroidViewModel(app) {

    private val store = MarkstoneStore(app)

    var items by mutableStateOf<List<Markstone>>(emptyList())
        private set

    var loaded by mutableStateOf(false)
        private set

    var feedback by mutableStateOf<String?>(null)

    init {
        viewModelScope.launch {
            try {
                items = withContext(Dispatchers.IO) { store.list() }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                feedback = "Local Markstone storage unavailable. Changes won't persist."
            }
            loaded = true
        }
    }

    /** Return a filtered + sorted view for the list screen without copying twice. */
    fun filtered(query: String, status: MarkstoneStatus? = null): List<Markstone> {
        val q = query.trim().lowercase()
        if (q.isEmpty() && status == null) return items
        return items.filter { m ->
            (status == null || m.status == status) &&
                (q.isEmpty() ||
                    m.code.lowercase().contains(q) ||
                    m.name.lowercase().contains(q) ||
                    m.authority.lowercase().contains(q))
        }
    }

    fun save(
        existing: Markstone?,
        code: String,
        name: String,
        authority: String,
        latitude: Double,
        longitude: Double,
        elevationMetres: Double?,
        status: MarkstoneStatus,
        notes: String,
    ) {
        val trimmedCode = code.trim()
        val trimmedName = name.trim()
        if (trimmedCode.isBlank() || trimmedName.isBlank()) {
            feedback = "Code and name are required."
            return
        }
        if (latitude !in -90.0..90.0 || longitude !in -180.0..180.0) {
            feedback = "Latitude must be within ±90° and longitude within ±180°."
            return
        }
        val now = System.currentTimeMillis()
        val merged = (existing ?: Markstone(
            code = trimmedCode,
            name = trimmedName,
            position = Position(latitude, longitude),
        )).copy(
            code = trimmedCode,
            name = trimmedName,
            authority = authority.trim(),
            position = Position(latitude, longitude),
            elevationMetres = elevationMetres,
            status = status,
            notes = notes.trim(),
            updatedAtUtcMillis = now,
        )
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { store.upsert(merged) }
                items = listOf(merged) + items.filterNot { it.id == merged.id }
                feedback = if (existing == null) "Saved Markstone ${merged.code}." else "Updated ${merged.code}."
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                feedback = "Could not save ${merged.code}. Try again."
            }
        }
    }

    fun delete(m: Markstone) {
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { store.delete(m.id) }
                items = items.filterNot { it.id == m.id }
                feedback = "Deleted ${m.code}."
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                feedback = "Could not delete ${m.code}. Try again."
            }
        }
    }

    fun updateStatus(m: Markstone, next: MarkstoneStatus) {
        save(
            existing = m,
            code = m.code,
            name = m.name,
            authority = m.authority,
            latitude = m.position.lat,
            longitude = m.position.lon,
            elevationMetres = m.elevationMetres,
            status = next,
            notes = m.notes,
        )
    }
}
