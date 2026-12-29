package com.vitalworks.vitalgeo

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.*
import androidx.compose.ui.graphics.Color
import com.vitalworks.vitalgeo.ui.Workspace
import org.maplibre.android.MapLibre

class MainActivity : ComponentActivity() {
    private val model by viewModels<FieldModel>()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        MapLibre.getInstance(this)
        enableEdgeToEdge()
        setContent {
            val colors = if (isSystemInDarkTheme()) darkColorScheme(
                primary = Color(0xFF85DFC1), onPrimary = Color(0xFF00382C),
                surface = Color(0xFF11221E), background = Color(0xFF0E1B18),
                primaryContainer = Color(0xFF154C3E), onPrimaryContainer = Color(0xFFBBF6DC),
                onSurfaceVariant = Color(0xFFB5C9C0)
            ) else lightColorScheme(
                primary = Color(0xFF00634F), onPrimary = Color.White,
                surface = Color(0xFFFAFCF9), background = Color(0xFFF1F5F0),
                onSurface = Color(0xFF122E26), onBackground = Color(0xFF122E26),
                primaryContainer = Color(0xFFD4F4E4), onPrimaryContainer = Color(0xFF074A39),
                onSurfaceVariant = Color(0xFF52675E), outlineVariant = Color(0xFFD6E1DB)
            )
            MaterialTheme(colorScheme = colors) { Workspace(model) }
        }
    }
}
