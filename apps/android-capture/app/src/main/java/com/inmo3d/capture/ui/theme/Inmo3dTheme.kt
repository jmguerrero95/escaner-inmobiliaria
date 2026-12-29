package com.inmo3d.capture.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object Inmo3dColors {
    val ObsidianBg = Color(0xFF090A0D)
    val SurfaceCard = Color(0xFF13151B)
    val SurfaceElevated = Color(0xFF1B1E27)
    val HairlineBorder = Color(0xFF262A35)
    val BorderStrong = Color(0xFF343948)

    val Champagne = Color(0xFFD4AF7A)
    val ChampagneSoft = Color(0xFFE7C896)
    val ChampagneMuted = Color(0x26D4AF7A)

    val TextPrimary = Color(0xFFF5F6F8)
    val TextSecondary = Color(0xFF9BA3B4)
    val TextTertiary = Color(0xFF6B7280)

    val TrackingGreen = Color(0xFF22C55E)
    val TrackingGreenSoft = Color(0x2422C55E)
    val WarningAmber = Color(0xFFF59E0B)
    val WarningAmberSoft = Color(0x26F59E0B)
    val RecordRed = Color(0xFFEF4444)
    val RecordRedSoft = Color(0x28EF4444)
}

private val ArchitecturalColorScheme = darkColorScheme(
    primary = Inmo3dColors.Champagne,
    onPrimary = Inmo3dColors.ObsidianBg,
    primaryContainer = Inmo3dColors.ChampagneMuted,
    onPrimaryContainer = Inmo3dColors.ChampagneSoft,
    secondary = Inmo3dColors.SurfaceElevated,
    onSecondary = Inmo3dColors.TextPrimary,
    background = Inmo3dColors.ObsidianBg,
    onBackground = Inmo3dColors.TextPrimary,
    surface = Inmo3dColors.SurfaceCard,
    onSurface = Inmo3dColors.TextPrimary,
    surfaceVariant = Inmo3dColors.SurfaceElevated,
    onSurfaceVariant = Inmo3dColors.TextSecondary,
    outline = Inmo3dColors.HairlineBorder,
    outlineVariant = Inmo3dColors.BorderStrong,
    error = Inmo3dColors.RecordRed,
    onError = Inmo3dColors.TextPrimary
)

private val ArchitecturalTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 30.sp,
        lineHeight = 36.sp,
        letterSpacing = (-0.8).sp
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.4).sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        letterSpacing = (-0.1).sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    bodySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 16.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.2.sp
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.3.sp
    )
)

@Composable
fun Inmo3dTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = ArchitecturalColorScheme,
        typography = ArchitecturalTypography,
        content = content
    )
}
