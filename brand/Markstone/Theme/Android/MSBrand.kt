package com.vitalworks.vitalgeo.ui.theme

import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.colorResource
import com.vitalworks.vitalgeo.R

object MSBrand {
    @Composable fun canvas() = colorResource(R.color.msb_canvas)
    @Composable fun surface() = colorResource(R.color.msb_surface)
    @Composable fun subtle() = colorResource(R.color.msb_subtle)
    @Composable fun text() = colorResource(R.color.msb_text)
    @Composable fun secondary() = colorResource(R.color.msb_secondary)
    @Composable fun outline() = colorResource(R.color.msb_outline)
    @Composable fun divider() = colorResource(R.color.msb_divider)
    @Composable fun navigation() = colorResource(R.color.msb_navigation)
    @Composable fun onNavigation() = colorResource(R.color.msb_on_navigation)
    @Composable fun action() = colorResource(R.color.msb_action)
    @Composable fun onAction() = colorResource(R.color.msb_on_action)
    @Composable fun actionEdge() = colorResource(R.color.msb_action_edge)
    @Composable fun hover() = colorResource(R.color.msb_hover)
    @Composable fun pressed() = colorResource(R.color.msb_pressed)
    @Composable fun link() = colorResource(R.color.msb_link)
    @Composable fun focus() = colorResource(R.color.msb_focus)
    @Composable fun selected() = colorResource(R.color.msb_selected)
    @Composable fun disabled() = colorResource(R.color.msb_disabled)
    @Composable fun onDisabled() = colorResource(R.color.msb_on_disabled)
    @Composable fun danger() = colorResource(R.color.msb_danger)
    @Composable fun onDanger() = colorResource(R.color.msb_on_danger)
    @Composable fun error() = colorResource(R.color.msb_error)
    @Composable fun success() = colorResource(R.color.msb_success)
    @Composable fun warning() = colorResource(R.color.msb_warning)
    @Composable fun info() = colorResource(R.color.msb_info)
    @Composable fun mapPlate() = colorResource(R.color.msb_map_plate)
    @Composable fun onMapPlate() = colorResource(R.color.msb_on_map_plate)
    @Composable fun boundary() = colorResource(R.color.msb_boundary)
    @Composable fun casing() = colorResource(R.color.msb_casing)
    @Composable fun halo() = colorResource(R.color.msb_halo)
}
