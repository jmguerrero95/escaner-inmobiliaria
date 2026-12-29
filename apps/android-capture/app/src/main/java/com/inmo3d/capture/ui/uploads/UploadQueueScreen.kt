package com.inmo3d.capture.ui.uploads

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.inmo3d.capture.ui.theme.Inmo3dColors

@Composable
fun UploadQueueScreen(
    viewModel: UploadViewModel,
    ultrasoundEnabled: Boolean,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val entries by viewModel.entries.collectAsState()

    Scaffold(
        containerColor = Inmo3dColors.ObsidianBg,
        topBar = {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Inmo3dColors.ObsidianBg)
                    .statusBarsPadding()
                    .padding(horizontal = 12.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                IconButton(onClick = onBack) {
                    Icon(
                        Icons.AutoMirrored.Rounded.ArrowBack,
                        contentDescription = "Volver",
                        tint = Inmo3dColors.TextPrimary
                    )
                }
                Column {
                    Text(
                        text = "Cola de subidas",
                        style = MaterialTheme.typography.headlineSmall,
                        color = Inmo3dColors.TextPrimary
                    )
                    Text(
                        text = "${entries.size} captura(s) registradas",
                        style = MaterialTheme.typography.bodySmall,
                        color = Inmo3dColors.TextSecondary
                    )
                }
            }
        }
    ) { innerPadding ->
        if (entries.isEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .navigationBarsPadding()
                    .padding(32.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Box(
                    modifier = Modifier
                        .size(72.dp)
                        .background(Inmo3dColors.SurfaceCard, RoundedCornerShape(22.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Rounded.CloudDone,
                        contentDescription = null,
                        tint = Inmo3dColors.Champagne,
                        modifier = Modifier.size(34.dp)
                    )
                }
                Spacer(modifier = Modifier.height(16.dp))
                Text(
                    text = "Sin transferencias pendientes",
                    style = MaterialTheme.typography.titleMedium,
                    color = Inmo3dColors.TextPrimary
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Cuando finalices un escaneo 3D, aparecerá aquí con su progreso de subida en segundo plano.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Inmo3dColors.TextSecondary
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .navigationBarsPadding(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(entries, key = { it.id }) { item ->
                    val statusColor = when (item.status) {
                        "completed" -> Inmo3dColors.TrackingGreen
                        "failed" -> Inmo3dColors.RecordRed
                        else -> Inmo3dColors.Champagne
                    }
                    Surface(
                        color = Inmo3dColors.SurfaceCard,
                        shape = RoundedCornerShape(18.dp),
                        border = BorderStroke(1.dp, Inmo3dColors.HairlineBorder),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(18.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        imageVector = if (item.status == "completed") Icons.Rounded.CloudDone else Icons.Rounded.CloudUpload,
                                        contentDescription = null,
                                        tint = statusColor,
                                        modifier = Modifier.size(20.dp)
                                    )
                                    Text(
                                        text = item.title,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = Inmo3dColors.TextPrimary
                                    )
                                }
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    if (item.dualWrite) {
                                        Text(
                                            text = "ESPEJO",
                                            color = Inmo3dColors.WarningAmber,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier
                                                .background(Inmo3dColors.WarningAmberSoft, RoundedCornerShape(6.dp))
                                                .padding(horizontal = 6.dp, vertical = 2.dp)
                                        )
                                    }
                                    Text(
                                        text = item.status.uppercase(),
                                        color = statusColor,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier
                                            .background(statusColor.copy(alpha = 0.14f), RoundedCornerShape(6.dp))
                                            .padding(horizontal = 8.dp, vertical = 3.dp)
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.height(12.dp))
                            LinearProgressIndicator(
                                progress = { item.progress.coerceIn(0f, 1f) },
                                color = statusColor,
                                trackColor = Inmo3dColors.SurfaceElevated,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(6.dp)
                                    .clip(RoundedCornerShape(99.dp))
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = item.errorMessage ?: item.currentFile.ifBlank { "Preparando paquete..." },
                                    color = if (item.errorMessage != null) Inmo3dColors.RecordRed else Inmo3dColors.TextSecondary,
                                    fontSize = 12.sp,
                                    modifier = Modifier.weight(1f)
                                )
                                Text(
                                    text = "${(item.progress * 100).toInt()}%",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Inmo3dColors.TextSecondary
                                )
                            }

                            if (item.status == "failed") {
                                Spacer(modifier = Modifier.height(12.dp))
                                Button(
                                    onClick = { viewModel.retry(context, item, ultrasoundEnabled) },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = Inmo3dColors.SurfaceElevated,
                                        contentColor = Inmo3dColors.ChampagneSoft
                                    ),
                                    shape = RoundedCornerShape(12.dp)
                                ) {
                                    Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.size(6.dp))
                                    Text("Reintentar subida", fontSize = 13.sp)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
