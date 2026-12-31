package com.vitalworks.vitalgeo.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vitalworks.vitalgeo.R

enum class AppearanceMode(val label: String) {
    SYSTEM("Follow system"),
    LIGHT("Light"),
    DARK("Dark"),
}

/**
 * Markstone Brand v2.1 primitives — synced directly with brand/Markstone/Theme/colours.json
 * and roles.json (30 roles, 94 WCAG AA contrast pairs verified).
 */
object MarkstoneTokens {
    val Ink = Color(0xFF191F24)
    val Orange = Color(0xFFFF6500)
    val OrangeHover = Color(0xFFFF812F)
    val OrangePressed = Color(0xFFF15E00)
    val Graphite = Color(0xFF393F44)
    val Slate = Color(0xFF44484E)
    val Stone = Color(0xFF898E94)
    val Silver = Color(0xFFD2D5D8)
    val Paper = Color(0xFFF4F5F6)
    val White = Color(0xFFFFFFFF)
    val Ember = Color(0xFFB44200)
    val Blue = Color(0xFF2354AC)
    val Error = Color(0xFFAD2637)
    val Success = Color(0xFF35662C)

    // Supporting semantic tones from Theme/roles.json
    val SubtleLight = Color(0xFFECEFF1)
    val SubtleDark = Color(0xFF282F35)
    val DividerDark = Color(0xFF646C75)
    val SelectedLight = Color(0xFFFFF0E6)
    val SelectedDark = Color(0xFF37312E)
    val DisabledLight = Color(0xFFE4E7E9)
    val DisabledDark = Color(0xFF30363B)
    val ErrorDark = Color(0xFFFFB6BC)
    val SuccessDark = Color(0xFFB9E5A8)
    val WarningDark = Color(0xFFFFCBA2)
    val InfoDark = Color(0xFFBBD3FF)
}

@Immutable
data class MarkstoneSemanticColors(
    val canvas: Color,
    val surface: Color,
    val subtle: Color,
    val ink: Color,
    val secondary: Color,
    val muted: Color,
    val outline: Color,
    val divider: Color,
    val border: Color,
    val navigation: Color,
    val onNavigation: Color,
    val action: Color,
    val onAction: Color,
    val actionEdge: Color,
    val hover: Color,
    val pressed: Color,
    val link: Color,
    val focus: Color,
    val selected: Color,
    val disabled: Color,
    val onDisabled: Color,
    val danger: Color,
    val onDanger: Color,
    val error: Color,
    val errorSubtle: Color,
    val success: Color,
    val successSubtle: Color,
    val warning: Color,
    val warningSubtle: Color,
    val info: Color,
    val infoSubtle: Color,
    val mapPlate: Color,
    val onMapPlate: Color,
    val boundary: Color,
    val casing: Color,
    val halo: Color,
    // Compatibility aliases mapped to Brand v2.1 roles
    val brand: Color,
    val brandSubtle: Color,
    val surfaceSecondary: Color,
    val primaryMarkstone: Color,
    val boundaryStroke: Color,
    val controlPoint: Color,
)

val LightSemantic = MarkstoneSemanticColors(
    canvas = MarkstoneTokens.Paper,
    surface = MarkstoneTokens.White,
    subtle = MarkstoneTokens.SubtleLight,
    ink = MarkstoneTokens.Ink,
    secondary = MarkstoneTokens.Slate,
    muted = MarkstoneTokens.Slate,
    outline = MarkstoneTokens.Slate,
    divider = MarkstoneTokens.Silver,
    border = MarkstoneTokens.Silver,
    navigation = MarkstoneTokens.Ink,
    onNavigation = MarkstoneTokens.White,
    action = MarkstoneTokens.Orange,
    onAction = MarkstoneTokens.Ink,
    actionEdge = MarkstoneTokens.Ink,
    hover = MarkstoneTokens.OrangeHover,
    pressed = MarkstoneTokens.OrangePressed,
    link = MarkstoneTokens.Ember,
    focus = MarkstoneTokens.Blue,
    selected = MarkstoneTokens.SelectedLight,
    disabled = MarkstoneTokens.DisabledLight,
    onDisabled = MarkstoneTokens.Slate,
    danger = MarkstoneTokens.Error,
    onDanger = MarkstoneTokens.White,
    error = MarkstoneTokens.Error,
    errorSubtle = Color(0xFFFBEAEA),
    success = MarkstoneTokens.Success,
    successSubtle = Color(0xFFEBF4E9),
    warning = MarkstoneTokens.Ember,
    warningSubtle = MarkstoneTokens.SelectedLight,
    info = MarkstoneTokens.Blue,
    infoSubtle = Color(0xFFEAF0FA),
    mapPlate = MarkstoneTokens.White,
    onMapPlate = MarkstoneTokens.Ink,
    boundary = MarkstoneTokens.Orange,
    casing = MarkstoneTokens.Ink,
    halo = MarkstoneTokens.White,
    brand = MarkstoneTokens.Ember,
    brandSubtle = MarkstoneTokens.SelectedLight,
    surfaceSecondary = MarkstoneTokens.SubtleLight,
    primaryMarkstone = MarkstoneTokens.Blue,
    boundaryStroke = MarkstoneTokens.Orange,
    controlPoint = MarkstoneTokens.Error,
)

val DarkSemantic = MarkstoneSemanticColors(
    canvas = MarkstoneTokens.Ink,
    surface = MarkstoneTokens.Graphite,
    subtle = MarkstoneTokens.SubtleDark,
    ink = MarkstoneTokens.White,
    secondary = MarkstoneTokens.Silver,
    muted = MarkstoneTokens.Silver,
    outline = MarkstoneTokens.Silver,
    divider = MarkstoneTokens.DividerDark,
    border = MarkstoneTokens.DividerDark,
    navigation = MarkstoneTokens.Ink,
    onNavigation = MarkstoneTokens.White,
    action = MarkstoneTokens.Orange,
    onAction = MarkstoneTokens.Ink,
    actionEdge = MarkstoneTokens.White,
    hover = MarkstoneTokens.OrangeHover,
    pressed = MarkstoneTokens.OrangePressed,
    link = MarkstoneTokens.White,
    focus = MarkstoneTokens.White,
    selected = MarkstoneTokens.SelectedDark,
    disabled = MarkstoneTokens.DisabledDark,
    onDisabled = MarkstoneTokens.Silver,
    danger = MarkstoneTokens.Error,
    onDanger = MarkstoneTokens.White,
    error = MarkstoneTokens.ErrorDark,
    errorSubtle = Color(0xFF3E2226),
    success = MarkstoneTokens.SuccessDark,
    successSubtle = Color(0xFF21331F),
    warning = MarkstoneTokens.WarningDark,
    warningSubtle = MarkstoneTokens.SelectedDark,
    info = MarkstoneTokens.InfoDark,
    infoSubtle = Color(0xFF222E44),
    mapPlate = MarkstoneTokens.Ink,
    onMapPlate = MarkstoneTokens.White,
    boundary = MarkstoneTokens.Orange,
    casing = MarkstoneTokens.Ink,
    halo = MarkstoneTokens.White,
    brand = MarkstoneTokens.OrangeHover,
    brandSubtle = MarkstoneTokens.SelectedDark,
    surfaceSecondary = MarkstoneTokens.SubtleDark,
    primaryMarkstone = MarkstoneTokens.InfoDark,
    boundaryStroke = MarkstoneTokens.Orange,
    controlPoint = MarkstoneTokens.ErrorDark,
)

val LocalMarkstoneColors = staticCompositionLocalOf { LightSemantic }

val ManropeFontFamily = FontFamily(
    Font(R.font.manrope_bold, FontWeight.Bold),
    Font(R.font.manrope_bold, FontWeight.SemiBold),
)

val InterFontFamily = FontFamily(
    Font(R.font.inter_regular, FontWeight.Normal),
    Font(R.font.inter_regular, FontWeight.Medium),
    Font(R.font.inter_bold, FontWeight.SemiBold),
    Font(R.font.inter_bold, FontWeight.Bold),
)

val DmMonoFontFamily = FontFamily(
    Font(R.font.dm_mono_regular, FontWeight.Normal),
    Font(R.font.dm_mono_regular, FontWeight.Medium),
)

val MarkstoneTypography = Typography(
    displayLarge = TextStyle(fontFamily = ManropeFontFamily, fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp),
    headlineLarge = TextStyle(fontFamily = ManropeFontFamily, fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.3).sp),
    headlineMedium = TextStyle(fontFamily = ManropeFontFamily, fontSize = 21.sp, lineHeight = 27.sp, fontWeight = FontWeight.Bold),
    titleLarge = TextStyle(fontFamily = ManropeFontFamily, fontSize = 19.sp, lineHeight = 24.sp, fontWeight = FontWeight.Bold),
    titleMedium = TextStyle(fontFamily = InterFontFamily, fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.Bold),
    titleSmall = TextStyle(fontFamily = InterFontFamily, fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Bold),
    bodyLarge = TextStyle(fontFamily = InterFontFamily, fontSize = 16.sp, lineHeight = 24.sp, fontWeight = FontWeight.Normal),
    bodyMedium = TextStyle(fontFamily = InterFontFamily, fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Normal),
    bodySmall = TextStyle(fontFamily = InterFontFamily, fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.Normal),
    labelLarge = TextStyle(fontFamily = InterFontFamily, fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Bold),
    labelMedium = TextStyle(fontFamily = InterFontFamily, fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Normal),
    labelSmall = TextStyle(fontFamily = InterFontFamily, fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.2.sp),
)

private val MarkstoneShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(22.dp),
)

@Composable
fun MarkstoneTheme(
    appearance: AppearanceMode = AppearanceMode.SYSTEM,
    darkTheme: Boolean = when (appearance) {
        AppearanceMode.SYSTEM -> isSystemInDarkTheme()
        AppearanceMode.LIGHT -> false
        AppearanceMode.DARK -> true
    },
    content: @Composable () -> Unit,
) {
    val semantic = if (darkTheme) DarkSemantic else LightSemantic
    val colorScheme = if (darkTheme) {
        darkColorScheme(
            primary = semantic.warning,
            onPrimary = semantic.ink,
            primaryContainer = semantic.selected,
            onPrimaryContainer = semantic.warning,
            secondary = semantic.secondary,
            onSecondary = semantic.canvas,
            tertiary = semantic.info,
            background = semantic.canvas,
            onBackground = semantic.ink,
            surface = semantic.surface,
            onSurface = semantic.ink,
            surfaceVariant = semantic.subtle,
            onSurfaceVariant = semantic.secondary,
            outline = semantic.outline,
            outlineVariant = semantic.divider,
            error = semantic.error,
            onError = semantic.canvas,
        )
    } else {
        lightColorScheme(
            primary = semantic.link,
            onPrimary = MarkstoneTokens.White,
            primaryContainer = semantic.selected,
            onPrimaryContainer = semantic.link,
            secondary = semantic.secondary,
            onSecondary = MarkstoneTokens.White,
            tertiary = semantic.info,
            background = semantic.canvas,
            onBackground = semantic.ink,
            surface = semantic.surface,
            onSurface = semantic.ink,
            surfaceVariant = semantic.subtle,
            onSurfaceVariant = semantic.secondary,
            outline = semantic.outline,
            outlineVariant = semantic.divider,
            error = semantic.error,
            onError = MarkstoneTokens.White,
        )
    }
    CompositionLocalProvider(LocalMarkstoneColors provides semantic) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = MarkstoneTypography,
            shapes = MarkstoneShapes,
            content = content,
        )
    }
}

object MarkstoneTheme {
    val colors: MarkstoneSemanticColors
        @Composable get() = LocalMarkstoneColors.current
}

/**
 * Primary Markstone filled action button: Safety orange (#FF6500) container,
 * Charcoal ink (#191F24) content (5.63:1 WCAG AA), and crisp actionEdge outline.
 */
@Composable
fun MarkstoneActionButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = RoundedCornerShape(50),
    contentPadding: PaddingValues = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
    content: @Composable RowScope.() -> Unit,
) {
    val c = MarkstoneTheme.colors
    Button(
        onClick = onClick,
        modifier = modifier.heightIn(min = 48.dp),
        enabled = enabled,
        shape = shape,
        colors = ButtonDefaults.buttonColors(
            containerColor = c.action,
            contentColor = c.onAction,
            disabledContainerColor = c.disabled,
            disabledContentColor = c.onDisabled,
        ),
        border = BorderStroke(1.dp, if (enabled) c.actionEdge else c.divider),
        contentPadding = contentPadding,
        content = content,
    )
}

enum class MarkstoneLogoLayout { PRIMARY, COMPACT, SYMBOL }
enum class MarkstoneLogoTreatment { COLOUR, REVERSE }

/**
 * Adaptive Markstone outlined vector logo using supplied artwork masters.
 * Never tints multicolour artwork or synthesizes text.
 */
@Composable
fun MarkstoneLogo(
    layout: MarkstoneLogoLayout = MarkstoneLogoLayout.COMPACT,
    treatment: MarkstoneLogoTreatment = MarkstoneLogoTreatment.REVERSE,
    height: Dp = 26.dp,
    clearSpace: Dp = 0.dp,
    contentDescription: String? = null,
    modifier: Modifier = Modifier,
) {
    val resId = when (layout) {
        MarkstoneLogoLayout.PRIMARY ->
            if (treatment == MarkstoneLogoTreatment.REVERSE) R.drawable.ms_logo_primary_reverse
            else R.drawable.ms_logo_primary_colour
        MarkstoneLogoLayout.COMPACT ->
            if (treatment == MarkstoneLogoTreatment.REVERSE) R.drawable.ms_logo_compact_reverse
            else R.drawable.ms_logo_compact_colour
        MarkstoneLogoLayout.SYMBOL ->
            if (treatment == MarkstoneLogoTreatment.REVERSE) R.drawable.ms_logo_symbol_reverse
            else R.drawable.ms_logo_symbol_colour
    }
    Image(
        painter = painterResource(resId),
        contentDescription = contentDescription,
        contentScale = ContentScale.Fit,
        modifier = modifier
            .padding(clearSpace)
            .height(height),
    )
}
