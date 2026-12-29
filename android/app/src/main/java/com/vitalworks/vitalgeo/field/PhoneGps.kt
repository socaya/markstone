package com.vitalworks.vitalgeo.field

import android.annotation.SuppressLint
import android.content.Context
import android.location.*
import android.os.*
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.callbackFlow

@SuppressLint("MissingPermission")
fun phoneFixes(context: Context) = callbackFlow<Sample> {
    val manager = context.getSystemService(LocationManager::class.java)
    require(manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) { "Turn on GPS in Settings" }
    val listener = object : LocationListener {
        @Suppress("DEPRECATION")
        override fun onLocationChanged(fix: Location) {
            val mock = if (Build.VERSION.SDK_INT >= 31) fix.isMock else fix.isFromMockProvider
            trySend(Sample(Position(fix.latitude, fix.longitude), fix.accuracy.toDouble(), fix.time,
                fix.elapsedRealtimeNanos / 1_000_000, fix.altitude.takeIf { fix.hasAltitude() && it.isFinite() }, mock))
        }
        override fun onProviderDisabled(provider: String) { close(IllegalStateException("GPS disabled")) }
        override fun onProviderEnabled(provider: String) = Unit
        @Deprecated("Legacy listener")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
    }
    manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, listener, Looper.getMainLooper())
    awaitClose { manager.removeUpdates(listener) }
}
