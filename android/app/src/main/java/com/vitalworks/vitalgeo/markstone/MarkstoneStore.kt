package com.vitalworks.vitalgeo.markstone

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.vitalworks.vitalgeo.field.Position

/**
 * Local persistence for Primary Markstones. Separate SQLite database from
 * `field.db` so schema changes here don't require a parcel-store migration.
 *
 * Single table, single version — enough for the field app's offline needs.
 * Future network sync will layer on top of this (versionNumber, deletedAtUtc).
 */
class MarkstoneStore(context: Context) :
    SQLiteOpenHelper(context, "markstones.db", null, 1) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE markstones (
                id              TEXT PRIMARY KEY,
                code            TEXT NOT NULL,
                name            TEXT NOT NULL,
                authority       TEXT NOT NULL DEFAULT '',
                latitude        REAL NOT NULL,
                longitude       REAL NOT NULL,
                elevation       REAL,
                status          TEXT NOT NULL,
                notes           TEXT NOT NULL DEFAULT '',
                created_at_utc  INTEGER NOT NULL,
                updated_at_utc  INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX idx_markstones_code ON markstones (code)")
        db.execSQL("CREATE INDEX idx_markstones_updated ON markstones (updated_at_utc)")
    }

    override fun onUpgrade(db: SQLiteDatabase, old: Int, new: Int) {
        // Keep in sync with FieldStore semantics — crash loudly on missing migrations
        // instead of dropping user data silently.
        error("Missing Markstone migration $old to $new")
    }

    fun list(): List<Markstone> = readableDatabase.rawQuery(
        "SELECT id, code, name, authority, latitude, longitude, elevation, status, notes, created_at_utc, updated_at_utc" +
            " FROM markstones ORDER BY updated_at_utc DESC",
        null
    ).use { c ->
        buildList {
            while (c.moveToNext()) {
                add(
                    Markstone(
                        id = c.getString(0),
                        code = c.getString(1),
                        name = c.getString(2),
                        authority = c.getString(3),
                        position = Position(lat = c.getDouble(4), lon = c.getDouble(5)),
                        elevationMetres = if (c.isNull(6)) null else c.getDouble(6),
                        status = MarkstoneStatus.fromLabelOrDefault(c.getString(7)),
                        notes = c.getString(8),
                        createdAtUtcMillis = c.getLong(9),
                        updatedAtUtcMillis = c.getLong(10),
                    )
                )
            }
        }
    }

    fun upsert(m: Markstone) {
        val values = ContentValues().apply {
            put("id", m.id)
            put("code", m.code)
            put("name", m.name)
            put("authority", m.authority)
            put("latitude", m.position.lat)
            put("longitude", m.position.lon)
            if (m.elevationMetres != null) put("elevation", m.elevationMetres) else putNull("elevation")
            put("status", m.status.name)
            put("notes", m.notes)
            put("created_at_utc", m.createdAtUtcMillis)
            put("updated_at_utc", m.updatedAtUtcMillis)
        }
        check(
            writableDatabase.insertWithOnConflict(
                "markstones", null, values, SQLiteDatabase.CONFLICT_REPLACE
            ) != -1L
        )
    }

    fun delete(id: String) {
        writableDatabase.delete("markstones", "id = ?", arrayOf(id))
    }
}
