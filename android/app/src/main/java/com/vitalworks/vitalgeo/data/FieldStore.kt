package com.vitalworks.vitalgeo.data

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.content.ContentValues
import com.vitalworks.vitalgeo.field.Parcel

/** Store an editable draft separately from the last saved version. */
class FieldStore(context: Context) : SQLiteOpenHelper(context, "field.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE parcels (id TEXT PRIMARY KEY, body TEXT NOT NULL, modified INTEGER NOT NULL)")
    }
    override fun onUpgrade(db: SQLiteDatabase, old: Int, new: Int) = error("Missing migration $old to $new")
    fun read(): Map<String, Parcel> = readableDatabase.rawQuery(
        "SELECT id, body FROM parcels ORDER BY modified DESC", null
    ).use { c ->
        buildMap { while (c.moveToNext()) put(c.getString(0), Codec.decode(c.getString(1))) }
    }
    fun write(draft: Parcel, saved: Parcel? = null) {
        val db = writableDatabase
        fun put(id: String, value: Parcel) {
            val values = ContentValues().apply {
                put("id", id)
                put("body", Codec.encode(value))
                put("modified", System.currentTimeMillis())
            }
            check(db.insertWithOnConflict("parcels", null, values, SQLiteDatabase.CONFLICT_REPLACE) != -1L)
        }
        db.beginTransaction()
        try {
            if (saved != null) put(saved.id, saved)
            put("draft", draft)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }
}
