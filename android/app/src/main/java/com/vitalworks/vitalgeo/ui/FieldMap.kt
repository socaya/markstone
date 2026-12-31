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

/**
 * Reproject every vertex on camera changes.
 * Brand v2.1 geospatial styling: safety orange boundary (#FF6500) over charcoal casing (#191F24)
 * with white outer halo (#FFFFFF), monospace corner pills, and neutral field grid.
 */
private class Boundaries(context: Context) : View(context) {
    var map: MapLibreMap? = null
    var parcel = Parcel()
    var valid = false
    var fix: Sample? = null
    var grid = true
    private val d = resources.displayMetrics.density
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeJoin = Paint.Join.ROUND; strokeCap = Paint.Cap.ROUND }
    private val monoPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.MONOSPACE
        textSize = 11 * d
        textAlign = Paint.Align.CENTER
    }
    private val brandInk = 0xFF191F24.toInt()
    private val brandOrange = 0xFFFF6500.toInt()
    private val brandInfo = 0xFF2354AC.toInt()

    private fun ink(color: Int, widthDp: Float = 0f, dashed: Boolean = false): Paint = pen.apply {
        this.color = color
        style = if (widthDp > 0) Paint.Style.STROKE else Paint.Style.FILL
        strokeWidth = widthDp * d
        pathEffect = if (dashed) DashPathEffect(floatArrayOf(8 * d, 5 * d), 0f) else null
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
            val brush = ink(0x2244484E, 1f)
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
        if (dots.isNotEmpty()) {
            // Subtle translucent orange fill so underlying imagery remains visible
            if (valid) c.drawPath(path, ink(0x20FF6500))
            // Outer white halo (6dp) -> Charcoal casing (4dp) -> Safety orange boundary (2.2dp)
            c.drawPath(path, ink(Color.WHITE, 6f))
            c.drawPath(path, ink(brandInk, 4f))
            c.drawPath(path, ink(brandOrange, 2.2f, dashed = !valid))

            // Draw parcel label pill at centroid when valid
            if (valid && parcel.name.isNotBlank()) {
                val cx = dots.map { it.x }.average().toFloat()
                val cy = dots.map { it.y }.average().toFloat()
                val labelText = parcel.name.take(24)
                monoPaint.textSize = 11.5f * d
                val tw = monoPaint.measureText(labelText)
                val rect = RectF(cx - tw / 2f - 10 * d, cy - 12 * d, cx + tw / 2f + 10 * d, cy + 10 * d)
                c.drawRoundRect(rect, 5 * d, 5 * d, ink(0xE6191F24.toInt()))
                monoPaint.color = Color.WHITE
                c.drawText(labelText, cx, cy + 3.5f * d, monoPaint)
            }

            // Corner vertices: dark ring + white core + dark P01..PNN badge
            dots.forEachIndexed { i, p ->
                c.drawCircle(p.x, p.y, 5.5f * d, ink(brandInk))
                c.drawCircle(p.x, p.y, 3.2f * d, ink(Color.WHITE))
                val code = String.format("P%02d", i + 1)
                monoPaint.textSize = 9.5f * d
                val tw = monoPaint.measureText(code)
                val tagY = p.y - 12 * d
                val rect = RectF(p.x - tw / 2f - 5 * d, tagY - 10 * d, p.x + tw / 2f + 5 * d, tagY + 4 * d)
                c.drawRoundRect(rect, 4 * d, 4 * d, ink(0xEB191F24.toInt()))
                monoPaint.color = Color.WHITE
                c.drawText(code, p.x, tagY, monoPaint)
            }
        }
        fix?.let {
            val p = proj.toScreenLocation(it.p.coord())
            val radius = (it.radius / metres).toFloat()
            if (radius.isFinite() && radius > 0) c.drawCircle(p.x, p.y, radius, ink(0x302354AC))
            c.drawCircle(p.x, p.y, 8 * d, ink(Color.WHITE))
            c.drawCircle(p.x, p.y, 5.5f * d, ink(brandInfo))
        }
        // Dynamic scale bar inside dark charcoal plate at lower left
        val n = 10.0.pow(floor(log10(100 * d * metres)))
        val len = listOf(5, 2, 1).first { n * it <= 100 * d * metres } * n
        val barPx = (len / metres).toFloat()
        val label = if (len >= 1000) "${(len / 1000).toInt()} km" else "${len.toInt()} m"
        val x = 14 * d
        val y = height - 20 * d
        monoPaint.textSize = 11 * d
        monoPaint.textAlign = Paint.Align.LEFT
        val plateW = max(barPx + 20 * d, monoPaint.measureText(label) + 28 * d)
        val plate = RectF(x - 8 * d, y - 24 * d, x + plateW, y + 8 * d)
        c.drawRoundRect(plate, 5 * d, 5 * d, ink(0xE0191F24.toInt()))
        c.drawLine(x, y, x + barPx, y, ink(Color.WHITE, 2f))
        c.drawLine(x, y - 4 * d, x, y, ink(Color.WHITE, 2f))
        c.drawLine(x + barPx, y - 4 * d, x + barPx, y, ink(Color.WHITE, 2f))
        monoPaint.color = Color.WHITE
        c.drawText(label, x, y - 8 * d, monoPaint)
        monoPaint.textAlign = Paint.Align.CENTER
    }
}
