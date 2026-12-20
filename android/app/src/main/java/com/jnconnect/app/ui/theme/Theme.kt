package com.jnconnect.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val Emerald500 = Color(0xFF10B981)
val Emerald600 = Color(0xFF059669)
val Emerald700 = Color(0xFF047857)
val Emerald50 = Color(0xFFECFDF5)
val Emerald100 = Color(0xFFD1FAE5)
val SurfaceBg = Color(0xFFF7F8FA)
val CardWhite = Color(0xFFFFFFFF)
val Slate900 = Color(0xFF0F172A)
val Slate700 = Color(0xFF334155)
val Slate500 = Color(0xFF64748B)
val Slate200 = Color(0xFFE2E8F0)
val Slate100 = Color(0xFFF1F5F9)
val Rose600 = Color(0xFFE11D48)
val Rose50 = Color(0xFFFFF1F2)
val Amber500 = Color(0xFFF59E0B)
val ReelsDark = Color(0xFF09090B)

private val JnLightColors = lightColorScheme(
    primary = Emerald600,
    onPrimary = Color.White,
    primaryContainer = Emerald50,
    onPrimaryContainer = Emerald700,
    secondary = Slate900,
    onSecondary = Color.White,
    background = SurfaceBg,
    onBackground = Slate900,
    surface = CardWhite,
    onSurface = Slate900,
    surfaceVariant = Slate100,
    onSurfaceVariant = Slate700,
    outline = Slate200,
    error = Rose600,
    onError = Color.White
)

@Composable
fun JnConnectTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = JnLightColors,
        content = content
    )
}
