package com.vitalworks.vitalgeo

import android.app.Application
import android.net.Uri
import com.vitalworks.vitalgeo.data.BoundaryImport
import android.os.SystemClock
import androidx.compose.runtime.*
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.vitalworks.vitalgeo.data.Codec
import com.vitalworks.vitalgeo.data.FieldStore
import com.vitalworks.vitalgeo.field.*
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel

class FieldModel(app: Application) : AndroidViewModel(app) {
    private val db = FieldStore(app)
    private val writes = Channel<Pair<Parcel, Parcel?>>(Channel.UNLIMITED)
    var draft by mutableStateOf(Parcel())
        private set
    var saved by mutableStateOf(listOf<Parcel>())
        private set
    var loaded by mutableStateOf(false)
    var failure by mutableStateOf<String?>(null)
    var notice by mutableStateOf<String?>(null)
    var quality by mutableStateOf(Quality("Waiting for GPS"))
    var fix by mutableStateOf<Sample?>(null)
    private val prefs = app.getSharedPreferences("field", 0)
    var unit by mutableStateOf(AreaUnit.entries.find { it.name == prefs.getString("unit", "") } ?: AreaUnit.METRES)
        private set
    var threshold by mutableIntStateOf(prefs.getInt("radius", 5))
        private set
    var imported by mutableStateOf<Parcel?>(null)
    fun useUnit(value: AreaUnit) {
        unit = value
        prefs.edit().putString("unit", value.name).apply()
    }
    fun useRadius(value: Int) {
        require(value in listOf(3, 5, 10))
        threshold = value
        prefs.edit().putInt("radius", value).apply()
    }
    fun preview(uri: Uri) {
        viewModelScope.launch {
            try {
                imported = withContext(Dispatchers.IO) {
                    requireNotNull(getApplication<Application>().contentResolver.openInputStream(uri))
                        .use(BoundaryImport::read)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                notice = "Cannot open this plot. Choose one valid WGS84 polygon file up to 1 MiB and 1,000 corners."
            }
        }
    }
    var focus by mutableIntStateOf(0)
    var sampling by mutableIntStateOf(0)
    var undo by mutableStateOf(listOf<Parcel>())
        private set
    var redo by mutableStateOf(listOf<Parcel>())
        private set

    init {
        viewModelScope.launch {
            try {
                val all = withContext(Dispatchers.IO) { db.read() }
                draft = all["draft"] ?: Parcel()
                saved = all.filterKeys { it != "draft" }.values.toList()
                loaded = true
                for ((p, snapshot) in writes) {
                    withContext(Dispatchers.IO) { db.write(p, snapshot) }
                    if (snapshot != null) {
                        saved = listOf(snapshot) + saved.filter { it.id != snapshot.id }
                        notice = "Saved on this device"
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                failure = "Storage unavailable. Changes may be unsaved. Export a valid draft before restarting."
            }
        }
    }
    private fun replace(p: Parcel, snapshot: Parcel? = null) {
        if (failure != null) return
        draft = p
        writes.trySend(p to snapshot)
    }
    fun edit(p: Parcel) {
        if (p == draft) return
        undo = (undo + draft).takeLast(60)
        redo = emptyList()
        replace(p)
    }
    fun back() {
        val prev = undo.lastOrNull() ?: return
        redo = redo + draft
        undo = undo.dropLast(1)
        replace(prev)
    }
    fun forward() {
        val next = redo.lastOrNull() ?: return
        undo = undo + draft
        redo = redo.dropLast(1)
        replace(next)
    }
    fun open(p: Parcel) {
        undo = emptyList()
        redo = emptyList()
        sampling++
        replace(p)
        focus++
    }
    fun mark(v: Vertex) {
        if (v.method == Method.GPS && SystemClock.elapsedRealtime() - v.samples.last().tick !in 0L..3000L) {
            notice = "Fix expired. Wait for new readings."
            return
        }
        if (draft.rings.last().points.any { it.p.distance(v.p) < 0.05 }) {
            notice = "Corner already exists. The ring closes automatically."
            return
        }
        edit(draft.append(v))
        if (v.method != Method.MAP) focus++
        if (v.method == Method.GPS) {
            quality = Quality("Move to the next corner")
            sampling++
        }
    }
    fun save(name: String) {
        if (name.isBlank() || Survey.check(draft).totals == null) return
        val p = draft.copy(name = name.trim())
        replace(p, p)
    }
    fun export(uri: Uri, p: Parcel) {
        viewModelScope.launch {
            notice = try {
                withContext(Dispatchers.IO) {
                    val bytes = Codec.geoJson(p).toByteArray()
                    requireNotNull(getApplication<Application>().contentResolver.openOutputStream(uri, "wt"))
                        .use { it.write(bytes) }
                }
                "GeoJSON exported"
            } catch (_: Exception) { "Could not write the file" }
        }
    }
}
