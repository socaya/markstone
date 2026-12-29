package com.vitalworks.vitalgeo.ui

import android.content.Context
import android.graphics.*
import android.view.View
import android.widget.FrameLayout
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.*
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.vitalworks.vitalgeo.BuildConfig
import com.vitalworks.vitalgeo.field.*
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.*
import kotlin.math.*

enum class Base(val label: String, val style: String) {
    FIELD("Field grid", ""), STREET("Streets", "streets-v2"),
    SATELLITE("Satellite", "satellite"), HYBRID("Hybrid", "hybrid"), TOPO("Outdoor", "outdoor-v2")
}
private fun Position.coord() = LatLng(lat, lon)

@Composable
fun FieldMap(modifier: Modifier, parcel: Parcel, valid: Boolean, fix: Sample?, base: Base,
             focus: Int, locate: Int, onFailure: () -> Unit, onTap: (Position) -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val view = remember(context) { MapView(context).apply { onCreate(null) } }
    val overlay = remember(view) { Boundaries(context) }
    var map by remember(view) { mutableStateOf<MapLibreMap?>(null) }
    val tap by rememberUpdatedState(onTap)
    val failed by rememberUpdatedState(onFailure)
    DisposableEffect(view, lifecycle) {
        val observer = object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) = view.onStart()
            override fun onResume(owner: LifecycleOwner) = view.onResume()
            override fun onPause(owner: LifecycleOwner) = view.onPause()
            override fun onStop(owner: LifecycleOwner) = view.onStop()
        }
        lifecycle.addObserver(observer)
        view.addOnDidFailLoadingMapListener { if (!view.isDestroyed) failed() }
        view.getMapAsync { m ->
            m.uiSettings.isTiltGesturesEnabled = false
            m.uiSettings.isRotateGesturesEnabled = false
            m.addOnMapClickListener { tap(Position(it.latitude, it.longitude.coerceIn(-180.0, 180.0))); true }
            m.addOnCameraMoveListener { overlay.invalidate() }
            m.addOnCameraIdleListener { overlay.invalidate() }
            overlay.map = m
            map = m
        }
        onDispose {
            lifecycle.removeObserver(observer)
            if (lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) view.onPause()
            if (lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) view.onStop()
            overlay.map = null
            view.onDestroy()
        }
    }
    LaunchedEffect(map, base) {
        val m = map ?: return@LaunchedEffect
        val style = if (base == Base.FIELD) Style.Builder().fromUri("asset://region.json")
            else Style.Builder().fromUri("https://api.maptiler.com/maps/${base.style}/style.json?key=${BuildConfig.MAP_KEY}")
        m.setStyle(style) { overlay.invalidate() }
    }
    LaunchedEffect(map, focus) {
        val m = map ?: return@LaunchedEffect
        val pts = parcel.rings.flatMap { it.points }.map { it.p.coord() }.distinct()
        val camera = when (pts.size) {
            0 -> CameraUpdateFactory.newLatLngZoom(LatLng(1.32, 32.4), 5.5)
            1 -> CameraUpdateFactory.newLatLngZoom(pts.first(), 18.0)
            else -> CameraUpdateFactory.newLatLngBounds(LatLngBounds.Builder().includes(pts).build(),
                (44 * context.resources.displayMetrics.density).toInt())
        }
        view.post { if (!view.isDestroyed && view.height > 0 && view.width > 0) m.moveCamera(camera) }
    }
    LaunchedEffect(map, locate) {
        if (locate > 0 && fix != null) map?.animateCamera(CameraUpdateFactory.newLatLngZoom(fix.p.coord(), 18.0))
    }
    AndroidView(modifier = modifier, factory = { ctx ->
        FrameLayout(ctx).apply { addView(view); addView(overlay) }
    }, update = {
        overlay.parcel = parcel
        overlay.valid = valid
        overlay.fix = fix
        overlay.grid = base == Base.FIELD
        overlay.invalidate()
    })
}

/** Reproject every vertex on camera changes. The field grid stays aligned to the map. */
private class Boundaries(context: Context) : View(context) {
    var map: MapLibreMap? = null
    var parcel = Parcel()
    var valid = false
    var fix: Sample? = null
    var grid = true
    private val d = resources.displayMetrics.density
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeJoin = Paint.Join.ROUND }
    private fun ink(color: Int, widthDp: Float = 0f): Paint = pen.apply {
        this.color = color
        style = if (widthDp > 0) Paint.Style.STROKE else Paint.Style.FILL
        strokeWidth = widthDp * d
    }
    override fun onDraw(c: Canvas) {
        val m = map ?: return
        val proj = m.projection
        val center = m.cameraPosition.target ?: return
        val metres = proj.getMetersPerPixelAtLatitude(center.latitude)
        if (metres <= 0 || !metres.isFinite()) return
        if (grid && m.cameraPosition.zoom >= 9) {
            val step = 10.0.pow(ceil(log10(55 * d * metres / 111320.0)))
            val a = proj.fromScreenLocation(PointF(0f, 0f))
            val b = proj.fromScreenLocation(PointF(width.toFloat(), height.toFloat()))
            val brush = ink(0x2462836D, 1f)
            for (i in 0..60) {
                val x = (floor(a.longitude / step) + i) * step
                val y = (floor(b.latitude / step) + i) * step
                if (x <= b.longitude) {
                    val px = proj.toScreenLocation(LatLng(center.latitude, x)).x
                    c.drawLine(px, 0f, px, height.toFloat(), brush)
                }
                if (y <= a.latitude && y in -85.0..85.0) {
                    val py = proj.toScreenLocation(LatLng(y, center.longitude)).y
                    c.drawLine(0f, py, width.toFloat(), py, brush)
                }
            }
        }
        val path = Path().apply { fillType = Path.FillType.EVEN_ODD }
        val dots = mutableListOf<PointF>()
        for (ring in parcel.rings) {
            ring.points.forEachIndexed { i, vertex ->
                val pos = proj.toScreenLocation(vertex.p.coord())
                dots.add(pos)
                if (i == 0) path.moveTo(pos.x, pos.y) else path.lineTo(pos.x, pos.y)
            }
            if (ring.points.size >= 3) path.close()
        }
        if (valid) c.drawPath(path, ink(0x4900BF88))
        c.drawPath(path, ink(Color.WHITE, 5f))
        c.drawPath(path, ink(0xFF006650.toInt(), 3f))
        dots.forEachIndexed { i, p ->
            c.drawCircle(p.x, p.y, 10*d, ink(Color.WHITE))
            c.drawCircle(p.x, p.y, 8*d, ink(0xFF004837.toInt()))
            c.drawText((i+1).toString(), p.x, p.y + 3.5f*d, ink(Color.WHITE).apply {
                textSize = 10*d; textAlign = Paint.Align.CENTER
            })
        }
        fix?.let {
            val p = proj.toScreenLocation(it.p.coord())
            val radius = (it.radius/metres).toFloat()
            if (radius.isFinite() && radius > 0) c.drawCircle(p.x,p.y,radius,ink(0x342269EF))
            c.drawCircle(p.x,p.y,8*d,ink(Color.WHITE))
            c.drawCircle(p.x,p.y,6*d,ink(0xFF2269EF.toInt()))
        }
        val n = 10.0.pow(floor(log10(100*d*metres)))
        val len = listOf(5,2,1).first { n*it <= 100*d*metres } * n
        val x = 18*d
        val y = height - 52*d
        c.drawLine(x,y,x+(len/metres).toFloat(),y,ink(Color.WHITE, 5f))
        c.drawLine(x,y,x+(len/metres).toFloat(),y,ink(Color.BLACK, 2f))
        val label = if (len >= 1000) "${(len/1000).toInt()} km" else "${len.toFloat()} m"
        pen.textSize = 12*d
        pen.textAlign = Paint.Align.LEFT
        c.drawText(label,x,y-6*d,ink(Color.WHITE,3f))
        c.drawText(label,x,y-6*d,ink(Color.BLACK))
    }
}
