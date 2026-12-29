package com.inmo3d.capture.ui.capture

import android.app.Activity
import android.content.Context
import android.opengl.GLSurfaceView
import android.view.Surface
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.MeetingRoom
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.inmo3d.capture.domain.capabilities.CaptureCapability
import com.inmo3d.capture.domain.capture.ArCoreCameraRenderer
import com.inmo3d.capture.domain.capture.ArCoreSessionController
import com.inmo3d.capture.ui.permissions.PermissionHelper
import com.inmo3d.capture.ui.theme.Inmo3dColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

private val ROOM_PRESETS = listOf(
    "Sala",
    "Cocina",
    "Comedor",
    "Alcoba Principal",
    "Alcoba",
    "Baño",
    "Balcón",
    "Estudio",
    "Pasillo",
    "Terraza"
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun CaptureScreen(
    propertyTitle: String,
    capability: CaptureCapability,
    viewModel: CaptureViewModel,
    onFinishAndQueueUpload: (File) -> Unit,
    onCancel: () -> Unit
) {
    val context: Context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val state by viewModel.state.collectAsState()

    val packageDir = remember(propertyTitle) {
        File(context.cacheDir, "capture_${propertyTitle.hashCode()}_${System.currentTimeMillis() / 1000}")
    }
    val pendingHdCapture = remember { AtomicBoolean(false) }

    var hasCameraPerm by remember { mutableStateOf(PermissionHelper.checkSnapshot(context).camera) }
    var showRoomSheet by remember { mutableStateOf(false) }
    var customRoomName by remember { mutableStateOf("") }
    var showMinimap by remember { mutableStateOf(true) }
    var showFinishDialog by remember { mutableStateOf(false) }
    var flashVisible by remember { mutableStateOf(false) }
    var glSurfaceViewRef by remember { mutableStateOf<GLSurfaceView?>(null) }

    val sessionController = remember { ArCoreSessionController(context, capability) }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasCameraPerm = granted
        if (granted) {
            val resumed = sessionController.resume()
            viewModel.setCameraError(if (resumed) null else sessionController.lastError)
            glSurfaceViewRef?.onResume()
        } else {
            viewModel.setCameraError("Se requiere el permiso de cámara para escanear el espacio en 3D.")
        }
    }

    LaunchedEffect(state.hdFlashNonce) {
        if (state.hdFlashNonce > 0L) {
            flashVisible = true
            delay(130L)
            flashVisible = false
        }
    }

    LaunchedEffect(hasCameraPerm) {
        if (!hasCameraPerm) {
            cameraPermissionLauncher.launch(android.Manifest.permission.CAMERA)
        }
    }

    // Keep screen awake during 3D scan & bind ARCore lifecycle cleanly
    DisposableEffect(lifecycleOwner, hasCameraPerm) {
        val window = (context as? Activity)?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> {
                    if (hasCameraPerm) {
                        val ok = sessionController.resume()
                        viewModel.setCameraError(if (ok) null else sessionController.lastError)
                        glSurfaceViewRef?.onResume()
                    }
                }
                Lifecycle.Event.ON_PAUSE -> {
                    glSurfaceViewRef?.onPause()
                    sessionController.pause()
                }
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)

        if (hasCameraPerm) {
            val ok = sessionController.resume()
            viewModel.setCameraError(if (ok) null else sessionController.lastError)
        }

        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            lifecycleOwner.lifecycle.removeObserver(observer)
            runCatching { glSurfaceViewRef?.onPause() }
            sessionController.pause()
            sessionController.close()
        }
    }

    val flashAlpha by animateFloatAsState(
        targetValue = if (flashVisible) 0.72f else 0f,
        animationSpec = tween(durationMillis = 120),
        label = "shutterFlash"
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Inmo3dColors.ObsidianBg)
    ) {
        // 1. Live Full-Bleed ARCore Camera Feed (60 FPS OpenGL ES 2.0)
        if (hasCameraPerm && state.cameraError == null) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    val displayRotationProvider = {
                        @Suppress("DEPRECATION")
                        (ctx as? Activity)?.windowManager?.defaultDisplay?.rotation ?: Surface.ROTATION_0
                    }
                    GLSurfaceView(ctx).apply {
                        preserveEGLContextOnPause = true
                        setEGLContextClientVersion(2)
                        setEGLConfigChooser(8, 8, 8, 8, 16, 0)
                        setRenderer(
                            ArCoreCameraRenderer(
                                sessionController = sessionController,
                                displayRotationProvider = displayRotationProvider,
                                onFrame = { frame ->
                                    // Handle on-demand HD photo capture with real high-quality JPEG
                                    if (pendingHdCapture.compareAndSet(true, false)) {
                                        val hdIdx = state.hdPhotosCount + 1
                                        val hdFile = File(packageDir, "hd_photos/hd_${hdIdx.toString().padStart(4, '0')}.jpg")
                                        val ok = sessionController.saveHdPhotoJpeg(frame, hdFile, quality = 94)
                                        scope.launch { viewModel.onHdPhotoCaptured(ok) }
                                    }

                                    val pose = sessionController.extractPose6Dof(frame)
                                    val intrinsics = sessionController.extractCameraIntrinsics(frame)
                                    val tracking = sessionController.mapTrackingState(frame)
                                    val points = sessionController.acquireFeaturePointCount(frame)

                                    viewModel.onArCorePose(
                                        pose = pose,
                                        timestampNs = frame.timestamp,
                                        trackingState = tracking,
                                        featurePointCount = points,
                                        intrinsics = intrinsics,
                                        saveFrameFn = { idx, includeDepth ->
                                            val imgRel = "frames/frame_${idx.toString().padStart(6, '0')}.jpg"
                                            val imgOk = sessionController.saveKeyframeJpeg(
                                                frame,
                                                File(packageDir, imgRel),
                                                quality = 88
                                            )
                                            val depthRel = if (imgOk && includeDepth) {
                                                val rel = "depth/depth_${idx.toString().padStart(6, '0')}.bin"
                                                if (sessionController.saveDepthRaw16(frame, File(packageDir, rel))) rel else null
                                            } else null
                                            if (imgOk) imgRel to depthRel else null to null
                                        }
                                    )
                                }
                            )
                        )
                        renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
                        glSurfaceViewRef = this
                    }
                }
            )
        } else {
            // Clean Permission / Hardware Fallback View
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Inmo3dColors.ObsidianBg)
                    .padding(32.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    Icons.Rounded.CameraAlt,
                    contentDescription = null,
                    tint = Inmo3dColors.Champagne,
                    modifier = Modifier.size(48.dp)
                )
                Spacer(modifier = Modifier.height(16.dp))
                Text(
                    text = state.cameraError ?: "Cámara requerida",
                    style = MaterialTheme.typography.titleMedium,
                    color = Inmo3dColors.TextPrimary
                )
                Spacer(modifier = Modifier.height(16.dp))
                Button(
                    onClick = {
                        if (!hasCameraPerm) {
                            cameraPermissionLauncher.launch(android.Manifest.permission.CAMERA)
                        } else {
                            PermissionHelper.openAppSettings(context)
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Inmo3dColors.Champagne,
                        contentColor = Inmo3dColors.ObsidianBg
                    ),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Text(if (!hasCameraPerm) "Permitir cámara" else "Abrir ajustes")
                }
            }
        }

        // Subtle architectural top & bottom legibility scrims over live camera
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .height(160.dp)
                .background(
                    Brush.verticalGradient(
                        listOf(Color(0xB8090A0D), Color.Transparent)
                    )
                )
        )
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(220.dp)
                .background(
                    Brush.verticalGradient(
                        listOf(Color.Transparent, Color(0xD8090A0D))
                    )
                )
        )

        // Subtle architectural viewfinder brackets when camera is active
        if (hasCameraPerm && state.cameraError == null) {
            Canvas(
                modifier = Modifier
                    .align(Alignment.Center)
                    .size(210.dp)
            ) {
                val len = 22.dp.toPx()
                val stroke = 1.6.dp.toPx()
                val color = if (state.trackingState == "TRACKING") {
                    Color(0x88D4AF7A)
                } else {
                    Color(0x66FFFFFF)
                }
                // Top-left
                drawLine(color, Offset(0f, 0f), Offset(len, 0f), stroke, StrokeCap.Round)
                drawLine(color, Offset(0f, 0f), Offset(0f, len), stroke, StrokeCap.Round)
                // Top-right
                drawLine(color, Offset(size.width, 0f), Offset(size.width - len, 0f), stroke, StrokeCap.Round)
                drawLine(color, Offset(size.width, 0f), Offset(size.width, len), stroke, StrokeCap.Round)
                // Bottom-left
                drawLine(color, Offset(0f, size.height), Offset(len, size.height), stroke, StrokeCap.Round)
                drawLine(color, Offset(0f, size.height), Offset(0f, size.height - len), stroke, StrokeCap.Round)
                // Bottom-right
                drawLine(color, Offset(size.width, size.height), Offset(size.width - len, size.height), stroke, StrokeCap.Round)
                drawLine(color, Offset(size.width, size.height), Offset(size.width, size.height - len), stroke, StrokeCap.Round)
            }
        }

        // White shutter flash overlay for HD photo feedback
        if (flashAlpha > 0f) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.White.copy(alpha = flashAlpha))
            )
        }

        // 2. Top Safe-Area Floating HUD
        Column(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(
                    onClick = onCancel,
                    modifier = Modifier
                        .size(40.dp)
                        .background(Color(0x9913151B), CircleShape)
                        .border(1.dp, Color(0x33FFFFFF), CircleShape)
                ) {
                    Icon(
                        Icons.Rounded.Close,
                        contentDescription = "Salir",
                        tint = Color.White,
                        modifier = Modifier.size(20.dp)
                    )
                }

                // Live Tracking Status Pill
                val trackingOk = state.trackingState == "TRACKING"
                Row(
                    modifier = Modifier
                        .background(Color(0xB813151B), RoundedCornerShape(99.dp))
                        .border(
                            1.dp,
                            if (trackingOk) Inmo3dColors.TrackingGreen.copy(alpha = 0.45f)
                            else Inmo3dColors.WarningAmber.copy(alpha = 0.45f),
                            RoundedCornerShape(99.dp)
                        )
                        .padding(horizontal = 14.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .background(
                                if (trackingOk) Inmo3dColors.TrackingGreen else Inmo3dColors.WarningAmber,
                                CircleShape
                            )
                    )
                    Text(
                        text = if (trackingOk) "RASTREO · ${state.featurePointCount} pts" else "LOCALIZANDO...",
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 0.4.sp
                    )
                }

                IconButton(
                    onClick = { showMinimap = !showMinimap },
                    modifier = Modifier
                        .size(40.dp)
                        .background(
                            if (showMinimap) Inmo3dColors.ChampagneMuted else Color(0x9913151B),
                            CircleShape
                        )
                        .border(1.dp, Color(0x33FFFFFF), CircleShape)
                ) {
                    Icon(
                        Icons.Rounded.GridView,
                        contentDescription = "Mapa de cobertura",
                        tint = if (showMinimap) Inmo3dColors.ChampagneSoft else Color.White,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }

            // Telemetry bar: Property title, sharp frames & speed
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = propertyTitle,
                    color = Color.White.copy(alpha = 0.9f),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "${state.sharpFramesCount} keyframes",
                        style = MaterialTheme.typography.labelSmall,
                        color = Inmo3dColors.ChampagneSoft,
                        modifier = Modifier
                            .background(Color(0x9913151B), RoundedCornerShape(8.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                    Text(
                        text = "${String.format("%.2f", state.linearSpeedMps)} m/s",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (state.movingTooFast) Inmo3dColors.RecordRed else Color.White,
                        modifier = Modifier
                            .background(Color(0x9913151B), RoundedCornerShape(8.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }

            // Dynamic speed warning banner
            AnimatedVisibility(
                visible = state.movingTooFast,
                enter = fadeIn(),
                exit = fadeOut()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xDD7F1D1D), RoundedCornerShape(12.dp))
                        .border(1.dp, Inmo3dColors.RecordRed.copy(alpha = 0.6f), RoundedCornerShape(12.dp))
                        .padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Rounded.Speed, contentDescription = null, tint = Color(0xFFFEE2E2), modifier = Modifier.size(16.dp))
                    Text(
                        text = "Muévete más despacio (${String.format("%.2f", state.linearSpeedMps)} m/s) para máxima nitidez 3D.",
                        color = Color(0xFFFEE2E2),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    )
                }
            }
        }

        // 3. Compact Coverage Radar Minimap
        AnimatedVisibility(
            visible = showMinimap,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .padding(end = 16.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(110.dp)
                    .background(Color(0xAA090A0D), RoundedCornerShape(16.dp))
                    .border(1.dp, Color(0x2FFFFFFF), RoundedCornerShape(16.dp))
                    .padding(10.dp)
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val cellPx = 10f
                    val centerX = size.width / 2f
                    val centerY = size.height / 2f
                    // Subtle crosshair
                    drawLine(Color(0x22FFFFFF), Offset(centerX, 0f), Offset(centerX, size.height), 1f)
                    drawLine(Color(0x22FFFFFF), Offset(0f, centerY), Offset(size.width, centerY), 1f)
                    state.coveredCells.forEach { cell ->
                        drawRect(
                            color = Inmo3dColors.Champagne,
                            topLeft = Offset(centerX + cell.gx * cellPx, centerY + cell.gz * cellPx),
                            size = Size(cellPx - 1.5f, cellPx - 1.5f)
                        )
                    }
                }
                Text(
                    text = "COBERTURA",
                    color = Color.White.copy(alpha = 0.6f),
                    fontSize = 8.sp,
                    letterSpacing = 0.8.sp,
                    modifier = Modifier.align(Alignment.BottomCenter)
                )
            }
        }

        // 4. Bottom Pro-Camera Control Deck (Safe Insets)
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = state.statusMessage,
                color = Color.White.copy(alpha = 0.88f),
                fontSize = 12.sp,
                modifier = Modifier
                    .background(Color(0x88090A0D), RoundedCornerShape(99.dp))
                    .padding(horizontal = 12.dp, vertical = 5.dp)
            )

            // Main shutter row: Room selector | Tactile Shutter | HD Photo
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                // Room Selector Chip
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .width(96.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(Color(0xAA13151B))
                        .border(1.dp, Color(0x2FFFFFFF), RoundedCornerShape(16.dp))
                        .clickable { showRoomSheet = true }
                        .padding(vertical = 10.dp, horizontal = 8.dp)
                ) {
                    Icon(
                        Icons.Rounded.MeetingRoom,
                        contentDescription = "Habitación",
                        tint = Inmo3dColors.ChampagneSoft,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.height(3.dp))
                    Text(
                        text = state.currentRoomLabel,
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1
                    )
                    Text(
                        text = "+ Zona (${state.roomCount})",
                        color = Color.White.copy(alpha = 0.6f),
                        fontSize = 9.sp
                    )
                }

                // Tactile Pro Shutter Button (Leica / iOS Pro style)
                Box(
                    modifier = Modifier
                        .size(78.dp)
                        .clip(CircleShape)
                        .border(3.5.dp, Color.White, CircleShape)
                        .clickable(enabled = hasCameraPerm && state.cameraError == null) {
                            viewModel.toggleRecording()
                        }
                        .padding(7.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Box(
                        modifier = Modifier
                            .size(if (state.isRecording) 30.dp else 60.dp)
                            .background(
                                color = if (state.isRecording) Inmo3dColors.RecordRed else Inmo3dColors.Champagne,
                                shape = if (state.isRecording) RoundedCornerShape(8.dp) else CircleShape
                            )
                    )
                }

                // Real HD Photo Trigger
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .width(96.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(Color(0xAA13151B))
                        .border(1.dp, Color(0x2FFFFFFF), RoundedCornerShape(16.dp))
                        .clickable(enabled = hasCameraPerm && state.cameraError == null) {
                            pendingHdCapture.set(true)
                        }
                        .padding(vertical = 10.dp, horizontal = 8.dp)
                ) {
                    Icon(
                        Icons.Rounded.CameraAlt,
                        contentDescription = "Foto HD",
                        tint = Color.White,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.height(3.dp))
                    Text(
                        text = "Foto HD",
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = "${state.hdPhotosCount} guardadas",
                        color = Inmo3dColors.ChampagneSoft,
                        fontSize = 9.sp
                    )
                }
            }

            // Finish & Upload Pill Button
            Button(
                onClick = { showFinishDialog = true },
                enabled = state.sharpFramesCount > 0,
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = Inmo3dColors.TrackingGreen,
                    contentColor = Inmo3dColors.ObsidianBg,
                    disabledContainerColor = Color(0x6613151B),
                    disabledContentColor = Color(0x88FFFFFF)
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = if (state.sharpFramesCount > 0) {
                        "Finalizar y procesar (${state.sharpFramesCount} frames)"
                    } else {
                        "Graba al menos 1 keyframe para finalizar"
                    },
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp
                )
            }
        }
    }

    // Room Selector Bottom Sheet
    if (showRoomSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showRoomSheet = false },
            sheetState = sheetState,
            containerColor = Inmo3dColors.SurfaceCard,
            contentColor = Inmo3dColors.TextPrimary
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Text(
                    text = "Seleccionar o agregar habitación",
                    style = MaterialTheme.typography.titleMedium,
                    color = Inmo3dColors.TextPrimary
                )
                Text(
                    text = "Cada cambio ancla la pose actual en el marco de puerta para reducir la deriva espacial.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Inmo3dColors.TextSecondary
                )

                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    ROOM_PRESETS.forEach { preset ->
                        val isCurrent = state.currentRoomLabel.equals(preset, ignoreCase = true)
                        Surface(
                            color = if (isCurrent) Inmo3dColors.ChampagneMuted else Inmo3dColors.SurfaceElevated,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(
                                1.dp,
                                if (isCurrent) Inmo3dColors.Champagne else Inmo3dColors.HairlineBorder
                            ),
                            modifier = Modifier.clickable {
                                viewModel.markNewRoom(preset)
                                showRoomSheet = false
                            }
                        ) {
                            Text(
                                text = preset,
                                color = if (isCurrent) Inmo3dColors.ChampagneSoft else Inmo3dColors.TextPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp)
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = customRoomName,
                        onValueChange = { customRoomName = it },
                        placeholder = { Text("Ej. Vestier, Garaje...") },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Inmo3dColors.Champagne,
                            unfocusedBorderColor = Inmo3dColors.BorderStrong,
                            focusedContainerColor = Inmo3dColors.ObsidianBg,
                            unfocusedContainerColor = Inmo3dColors.ObsidianBg
                        ),
                        modifier = Modifier.weight(1f)
                    )
                    Button(
                        onClick = {
                            if (customRoomName.isNotBlank()) {
                                viewModel.markNewRoom(customRoomName.trim())
                                customRoomName = ""
                                showRoomSheet = false
                            }
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Inmo3dColors.Champagne,
                            contentColor = Inmo3dColors.ObsidianBg
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.height(54.dp)
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null)
                    }
                }
                Spacer(modifier = Modifier.height(12.dp))
            }
        }
    }

    // Finish Confirmation Dialog
    if (showFinishDialog) {
        AlertDialog(
            onDismissRequest = { showFinishDialog = false },
            containerColor = Inmo3dColors.SurfaceCard,
            titleContentColor = Inmo3dColors.TextPrimary,
            textContentColor = Inmo3dColors.TextSecondary,
            title = { Text("¿Enviar escaneo a procesamiento 3D?") },
            text = {
                Text(
                    "Se empaquetarán ${state.sharpFramesCount} keyframes, ${state.hdPhotosCount} fotos HD y ${state.roomCount} zona(s) con telemetría espacial para subirlos en segundo plano."
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        showFinishDialog = false
                        if (viewModel.finalizePackage(packageDir)) {
                            onFinishAndQueueUpload(packageDir)
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Inmo3dColors.Champagne,
                        contentColor = Inmo3dColors.ObsidianBg
                    )
                ) {
                    Text("Empaquetar y subir", fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                OutlinedButton(onClick = { showFinishDialog = false }) {
                    Text("Seguir escaneando", color = Inmo3dColors.TextPrimary)
                }
            }
        )
    }
}
