package com.vitalworks.vitalgeo

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.vitalworks.vitalgeo.ui.Workspace
import com.vitalworks.vitalgeo.ui.theme.AppearanceMode
import com.vitalworks.vitalgeo.ui.theme.MarkstoneTheme
import org.maplibre.android.MapLibre

class MainActivity : ComponentActivity() {
    private val model by viewModels<FieldModel>()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        MapLibre.getInstance(this)
        // Charcoal #191F24 app bar uses light status bar icons in both light and dark modes
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        setContent {
            var appearance by rememberSaveable { mutableStateOf(AppearanceMode.SYSTEM) }
            MarkstoneTheme(appearance = appearance) {
                Workspace(
                    vm = model,
                    appearance = appearance,
                    onAppearanceChange = { appearance = it },
                )
            }
        }
    }
}
