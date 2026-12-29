package com.inmo3d.capture.ui.home

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SignalCellularAlt
import androidx.compose.material.icons.rounded.ViewInAr
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.inmo3d.capture.domain.capabilities.CaptureCapability
import com.inmo3d.capture.ui.permissions.PermissionHelper
import com.inmo3d.capture.ui.theme.Inmo3dColors

@Composable
fun HomeScreen(
    viewModel: HomeViewModel,
    pendingUploadsCount: Int,
    onStartCapture: (title: String, slug: String) -> Unit,
    onOpenQueue: () -> Unit,
    onSignOut: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val state by viewModel.state.collectAsState()
    var title by remember { mutableStateOf("") }
    var launchCaptureAfterGrant by remember { mutableStateOf(false) }

    val permissionsLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) {
        viewModel.syncHardwareState(context, forceUltrasound = false)
        if (launchCaptureAfterGrant && PermissionHelper.checkSnapshot(context).camera) {
            launchCaptureAfterGrant = false
            val cleanTitle = title.ifBlank { "Nueva Propiedad 3D" }.trim()
            val slug = buildSlug(cleanTitle)
            onStartCapture(cleanTitle, slug)
        } else {
            launchCaptureAfterGrant = false
        }
    }

    val audioPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        viewModel.syncHardwareState(context, forceUltrasound = granted)
    }

    // Sync permission snapshot on first entry and whenever returning from Android Settings
    LaunchedEffect(Unit) {
        viewModel.syncHardwareState(context, forceUltrasound = false)
    }
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                viewModel.syncHardwareState(context, forceUltrasound = false)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val cleanPreviewSlug = buildSlug(title.ifBlank { "propiedad-3d" }, withSuffix = false)
    val isUnsupported = state.capability == CaptureCapability.UNSUPPORTED

    Scaffold(
        containerColor = Inmo3dColors.ObsidianBg,
        topBar = {
            Surface(
                color = Inmo3dColors.ObsidianBg,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .background(Inmo3dColors.ChampagneMuted, RoundedCornerShape(12.dp))
                                .border(1.dp, Inmo3dColors.Champagne.copy(alpha = 0.4f), RoundedCornerShape(12.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Rounded.ViewInAr,
                                contentDescription = null,
                                tint = Inmo3dColors.ChampagneSoft,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                        Column {
                            Text(
                                text = state.session?.tenant?.name ?: "INMO3D Capture",
                                style = MaterialTheme.typography.titleMedium,
                                color = Inmo3dColors.TextPrimary
                            )
                            Text(
                                text = state.session?.user?.email.orEmpty(),
                                style = MaterialTheme.typography.bodySmall,
                                color = Inmo3dColors.TextSecondary
                            )
                        }
                    }

                    IconButton(onClick = onSignOut) {
                        Icon(
                            Icons.AutoMirrored.Rounded.Logout,
                            contentDescription = "Cerrar sesión",
                            tint = Inmo3dColors.TextSecondary
                        )
                    }
                }
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // 1. Hardware & Permissions Readiness Card
            Surface(
                color = Inmo3dColors.SurfaceCard,
                shape = RoundedCornerShape(20.dp),
                border = BorderStroke(
                    1.dp,
                    if (isUnsupported) Inmo3dColors.WarningAmber.copy(alpha = 0.5f)
                    else Inmo3dColors.HairlineBorder
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "DISPOSITIVO Y PERMISOS",
                                style = MaterialTheme.typography.labelSmall,
                                color = Inmo3dColors.ChampagneSoft
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = state.capability.label,
                                style = MaterialTheme.typography.titleMedium,
                                color = if (isUnsupported) Inmo3dColors.WarningAmber else Inmo3dColors.TextPrimary
                            )
                        }
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .background(
                                    color = when {
                                        isUnsupported -> Inmo3dColors.WarningAmber
                                        state.permissions.allCoreGranted -> Inmo3dColors.TrackingGreen
                                        else -> Inmo3dColors.WarningAmber
                                    },
                                    shape = CircleShape
                                )
                        )
                    }

                    Text(
                        text = state.capability.description,
                        style = MaterialTheme.typography.bodySmall,
                        color = Inmo3dColors.TextSecondary
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        PermissionPill("Cámara", Icons.Rounded.CameraAlt, state.permissions.camera, Modifier.weight(1f))
                        PermissionPill("Audio", Icons.Rounded.Mic, state.permissions.audio, Modifier.weight(1f))
                        PermissionPill("GPS", Icons.Rounded.LocationOn, state.permissions.location, Modifier.weight(1f))
                        PermissionPill("4G/5G", Icons.Rounded.SignalCellularAlt, state.permissions.phoneState, Modifier.weight(1f))
                    }

                    if (!state.permissions.allCoreGranted) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Button(
                                onClick = {
                                    permissionsLauncher.launch(PermissionHelper.requiredPermissions())
                                },
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Inmo3dColors.ChampagneMuted,
                                    contentColor = Inmo3dColors.ChampagneSoft
                                ),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text(
                                    text = "Autorizar permisos (${state.permissions.missingCount})",
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 13.sp
                                )
                            }
                            IconButton(onClick = { PermissionHelper.openAppSettings(context) }) {
                                Icon(
                                    Icons.Rounded.Settings,
                                    contentDescription = "Ajustes de la app",
                                    tint = Inmo3dColors.TextSecondary
                                )
                            }
                        }
                    }
                }
            }

            // 2. Ultrasound Acoustic Diagnostic Card
            Surface(
                color = Inmo3dColors.SurfaceCard,
                shape = RoundedCornerShape(20.dp),
                border = BorderStroke(1.dp, Inmo3dColors.HairlineBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(18.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.weight(1f)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .background(Inmo3dColors.SurfaceElevated, RoundedCornerShape(12.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            if (state.testingUltrasound) {
                                CircularProgressIndicator(
                                    color = Inmo3dColors.Champagne,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(18.dp)
                                )
                            } else {
                                Icon(
                                    Icons.Rounded.GraphicEq,
                                    contentDescription = null,
                                    tint = if (state.ultrasound?.passed == true) Inmo3dColors.TrackingGreen else Inmo3dColors.TextSecondary,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                        Column {
                            Text(
                                text = "Calibración ultrasónica",
                                style = MaterialTheme.typography.titleMedium,
                                color = Inmo3dColors.TextPrimary
                            )
                            val us = state.ultrasound
                            val subtitle = when {
                                state.testingUltrasound -> "Midiendo eco inaudible (19–20 kHz)..."
                                !state.permissions.audio -> "Autoriza el micrófono para calibrar"
                                us == null -> "Pendiente de verificación"
                                us.diagnosticCode == "VOLUMEN_SILENCIADO" -> "Sube el volumen multimedia para probar"
                                us.passed -> "Activo · SNR ${String.format("%.1f", us.snrDb ?: 0.0)} dB"
                                else -> "No disponible (${us.diagnosticCode}) · Depth IA activo"
                            }
                            Text(
                                text = subtitle,
                                style = MaterialTheme.typography.bodySmall,
                                color = when {
                                    us?.passed == true -> Inmo3dColors.TrackingGreen
                                    us?.diagnosticCode == "VOLUMEN_SILENCIADO" -> Inmo3dColors.WarningAmber
                                    else -> Inmo3dColors.TextSecondary
                                }
                            )
                        }
                    }

                    TextButton(
                        onClick = {
                            if (!state.permissions.audio) {
                                audioPermissionLauncher.launch(android.Manifest.permission.RECORD_AUDIO)
                            } else {
                                viewModel.runUltrasoundCheck(force = true)
                            }
                        },
                        enabled = !state.testingUltrasound
                    ) {
                        Text(
                            text = if (!state.permissions.audio) "Permitir" else "Probar",
                            color = Inmo3dColors.ChampagneSoft,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp
                        )
                    }
                }
            }

            // 3. Tenant Quota Card
            state.session?.tenant?.let { tenant ->
                val used = state.session?.activePropertiesCount ?: 0
                val max = tenant.maxActiveProperties.coerceAtLeast(1)
                val ratio = (used.toFloat() / max.toFloat()).coerceIn(0f, 1f)
                Surface(
                    color = Inmo3dColors.SurfaceCard,
                    shape = RoundedCornerShape(20.dp),
                    border = BorderStroke(1.dp, Inmo3dColors.HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "CAPACIDAD DEL PLAN · ${tenant.plan.uppercase()}",
                                style = MaterialTheme.typography.labelSmall,
                                color = Inmo3dColors.TextSecondary
                            )
                            Text(
                                text = if (tenant.status == "active") "ACTIVA" else "SUSPENDIDA",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (tenant.status == "active") Inmo3dColors.TrackingGreen else Inmo3dColors.RecordRed
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.Bottom
                        ) {
                            Text(
                                text = "$used / $max",
                                fontSize = 26.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Inmo3dColors.TextPrimary
                            )
                            Text(
                                text = "propiedades activas",
                                style = MaterialTheme.typography.bodySmall,
                                color = Inmo3dColors.TextSecondary
                            )
                        }
                        LinearProgressIndicator(
                            progress = { ratio },
                            color = if (ratio > 0.85f) Inmo3dColors.RecordRed else Inmo3dColors.Champagne,
                            trackColor = Inmo3dColors.SurfaceElevated,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(99.dp))
                        )
                    }
                }
            }

            // 4. New 3D Scan Card
            if (!isUnsupported) {
                Surface(
                    color = Inmo3dColors.SurfaceCard,
                    shape = RoundedCornerShape(20.dp),
                    border = BorderStroke(1.dp, Inmo3dColors.HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text(
                            text = "Nuevo escaneo 3D",
                            style = MaterialTheme.typography.titleMedium,
                            color = Inmo3dColors.TextPrimary
                        )
                        OutlinedTextField(
                            value = title,
                            onValueChange = { title = it },
                            label = { Text("Nombre de la propiedad") },
                            placeholder = { Text("Ej. Apartamento Vista Mar") },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = Inmo3dColors.Champagne,
                                unfocusedBorderColor = Inmo3dColors.BorderStrong,
                                focusedLabelColor = Inmo3dColors.ChampagneSoft,
                                cursorColor = Inmo3dColors.Champagne,
                                focusedContainerColor = Inmo3dColors.ObsidianBg,
                                unfocusedContainerColor = Inmo3dColors.ObsidianBg
                            ),
                            modifier = Modifier.fillMaxWidth()
                        )
                        Text(
                            text = "URL del visor: /viewer/$cleanPreviewSlug",
                            style = MaterialTheme.typography.labelSmall,
                            color = Inmo3dColors.TextTertiary
                        )
                        Button(
                            onClick = {
                                if (!state.permissions.camera) {
                                    launchCaptureAfterGrant = true
                                    permissionsLauncher.launch(PermissionHelper.requiredPermissions())
                                } else {
                                    val cleanTitle = title.ifBlank { "Nueva Propiedad 3D" }.trim()
                                    onStartCapture(cleanTitle, buildSlug(cleanTitle))
                                }
                            },
                            enabled = state.canStartCapture,
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Inmo3dColors.Champagne,
                                contentColor = Inmo3dColors.ObsidianBg,
                                disabledContainerColor = Inmo3dColors.SurfaceElevated,
                                disabledContentColor = Inmo3dColors.TextTertiary
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(54.dp)
                        ) {
                            Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = when {
                                    !state.canStartCapture -> "Cupo agotado o cuenta suspendida"
                                    !state.permissions.camera -> "Autorizar cámara y escanear"
                                    else -> "Abrir cámara 3D"
                                },
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 15.sp
                            )
                        }
                    }
                }
            }

            // 5. Upload Queue CTA
            OutlinedButton(
                onClick = onOpenQueue,
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, Inmo3dColors.BorderStrong),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Icon(
                    Icons.Rounded.CloudUpload,
                    contentDescription = null,
                    tint = Inmo3dColors.ChampagneSoft,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = if (pendingUploadsCount > 0) "Cola de subidas ($pendingUploadsCount)" else "Cola de subidas",
                    color = Inmo3dColors.TextPrimary,
                    fontWeight = FontWeight.Medium
                )
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@Composable
private fun PermissionPill(
    label: String,
    icon: ImageVector,
    granted: Boolean,
    modifier: Modifier = Modifier
) {
    val bg = if (granted) Inmo3dColors.TrackingGreenSoft else Inmo3dColors.SurfaceElevated
    val fg = if (granted) Inmo3dColors.TrackingGreen else Inmo3dColors.TextTertiary
    Column(
        modifier = modifier
            .background(bg, RoundedCornerShape(12.dp))
            .border(
                1.dp,
                if (granted) Inmo3dColors.TrackingGreen.copy(alpha = 0.35f) else Inmo3dColors.HairlineBorder,
                RoundedCornerShape(12.dp)
            )
            .padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Icon(
            imageVector = if (granted) Icons.Rounded.CheckCircle else Icons.Rounded.WarningAmber,
            contentDescription = null,
            tint = fg,
            modifier = Modifier.size(14.dp)
        )
        Text(
            text = label,
            fontSize = 10.sp,
            fontWeight = FontWeight.Medium,
            color = if (granted) Inmo3dColors.TextPrimary else Inmo3dColors.TextSecondary
        )
    }
}

private fun buildSlug(title: String, withSuffix: Boolean = true): String {
    val base = title.lowercase()
        .replace(Regex("[áàäâ]"), "a")
        .replace(Regex("[éèëê]"), "e")
        .replace(Regex("[íìïî]"), "i")
        .replace(Regex("[óòöô]"), "o")
        .replace(Regex("[úùüû]"), "u")
        .replace("ñ", "n")
        .replace(Regex("[^a-z0-9]+"), "-")
        .trim('-')
        .ifEmpty { "propiedad-3d" }
    return if (withSuffix) "$base-${System.currentTimeMillis() % 10000}" else base
}
