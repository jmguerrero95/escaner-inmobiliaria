package com.inmo3d.capture.ui.capture

import android.content.Context
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.io.File

@Composable
fun CaptureScreen(
    propertyTitle: String,
    viewModel: CaptureViewModel,
    onTakeHdPhoto: (File) -> Unit,
    onFinishAndQueueUpload: (File) -> Unit,
    onCancel: () -> Unit
) {
    val context: Context = LocalContext.current
    val state by viewModel.state.collectAsState()
    val packageDir = File(context.cacheDir, "capture_${propertyTitle.hashCode()}")

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF020617))
    ) {
        // Top HUD + Speed alert banner
        Column(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(propertyTitle, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Text(
                        "${state.currentRoomLabel} · Frames: ${state.sharpFramesCount} · HD: ${state.hdPhotosCount}",
                        color = Color(0xFF94A3B8),
                        fontSize = 12.sp
                    )
                }
                OutlinedButton(onClick = onCancel) {
                    Text("Cancelar", fontSize = 12.sp)
                }
            }

            if (state.movingTooFast) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xFF7F1D1D), RoundedCornerShape(12.dp))
                        .padding(horizontal = 14.dp, vertical = 10.dp)
                ) {
                    Text(
                        text = "⚠ Vas demasiado rápido (${String.format("%.2f", state.linearSpeedMps)} m/s). Reduce el paso para evitar desenfoque.",
                        color = Color(0xFFFEE2E2),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }

        // Spatial 2D coverage minimap overlay
        Box(
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .padding(end = 16.dp)
                .size(120.dp)
                .background(Color(0xAA0F172A), RoundedCornerShape(12.dp))
                .padding(8.dp)
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val cellPx = 12f
                val centerX = size.width / 2f
                val centerY = size.height / 2f
                state.coveredCells.forEach { cell ->
                    drawRect(
                        color = Color(0xFF0EA5E9),
                        topLeft = Offset(centerX + cell.gx * cellPx, centerY + cell.gz * cellPx),
                        size = Size(cellPx - 1f, cellPx - 1f)
                    )
                }
            }
            Text(
                text = "Cobertura",
                color = Color(0xFFCBD5E1),
                fontSize = 9.sp,
                modifier = Modifier.align(Alignment.BottomCenter)
            )
        }

        // Bottom guided controls
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .background(Color(0xDD0F172A))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = state.statusMessage,
                color = Color(0xFF38BDF8),
                fontSize = 12.sp
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = { viewModel.markNewRoom() },
                    modifier = Modifier.weight(1f)
                ) {
                    Text("Nueva Habitación", fontSize = 12.sp)
                }
                OutlinedButton(
                    onClick = {
                        onTakeHdPhoto(packageDir)
                        viewModel.onHdPhotoCaptured()
                    },
                    modifier = Modifier.weight(1f)
                ) {
                    Text("Foto HD", fontSize = 12.sp)
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Button(
                    onClick = { viewModel.toggleRecording() },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (state.isRecording) Color(0xFFF59E0B) else Color(0xFF0EA5E9),
                        contentColor = Color(0xFF020617)
                    ),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                ) {
                    Text(
                        if (state.isRecording) "Pausar" else "Grabar",
                        fontWeight = FontWeight.Bold
                    )
                }

                Button(
                    onClick = {
                        if (viewModel.finalizePackage(packageDir)) {
                            onFinishAndQueueUpload(packageDir)
                        }
                    },
                    enabled = state.sharpFramesCount > 0,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF10B981),
                        contentColor = Color(0xFF020617)
                    ),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                ) {
                    Text("Finalizar y Subir", fontWeight = FontWeight.Bold)
                }
            }
            Spacer(modifier = Modifier.height(4.dp))
        }
    }
}
