package com.inmo3d.capture.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.inmo3d.capture.domain.capabilities.CaptureCapability

@Composable
fun HomeScreen(
    viewModel: HomeViewModel,
    onStartCapture: (title: String, slug: String) -> Unit,
    onOpenQueue: () -> Unit,
    onSignOut: () -> Unit
) {
    val state by viewModel.state.collectAsState()
    var title by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF020617))
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column {
                Text(
                    text = state.session?.tenant?.name ?: "Panel de Captura",
                    color = Color.White,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = state.session?.user?.email.orEmpty(),
                    color = Color(0xFF94A3B8),
                    fontSize = 12.sp
                )
            }
            OutlinedButton(onClick = onSignOut) {
                Text("Salir", fontSize = 12.sp)
            }
        }

        // Device capability banner
        val isUnsupported = state.capability == CaptureCapability.UNSUPPORTED
        Card(
            colors = CardDefaults.cardColors(
                containerColor = if (isUnsupported) Color(0xFF451A03) else Color(0xFF0F172A)
            ),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = state.capability.label,
                    color = if (isUnsupported) Color(0xFFFCD34D) else Color(0xFF38BDF8),
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = state.capability.description,
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp
                )
            }
        }

        // Tenant quota card
        state.session?.tenant?.let { tenant ->
            val used = state.session?.activePropertiesCount ?: 0
            Card(
                colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "Cupo activo: $used / ${tenant.maxActiveProperties} (${tenant.plan})",
                        color = Color.White,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp
                    )
                    Text(
                        text = "Estado de cuenta: ${tenant.status}",
                        color = if (tenant.status == "active") Color(0xFF4ADE80) else Color(0xFFF87171),
                        fontSize = 12.sp
                    )
                }
            }
        }

        // Ultrasound self-test card
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Autodiagnóstico Ultrasonido", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    val us = state.ultrasound
                    val subtitle = when {
                        state.testingUltrasound -> "Ejecutando prueba silenciosa (19–20 kHz)..."
                        us == null -> "Pendiente"
                        us.passed -> "Habilitado · SNR ${us.snrDb} dB"
                        else -> "Desactivado automáticamente (${us.diagnosticCode})"
                    }
                    Text(subtitle, color = Color(0xFF94A3B8), fontSize = 12.sp)
                }
                OutlinedButton(
                    onClick = { viewModel.runUltrasoundCheck(force = true) },
                    enabled = !state.testingUltrasound
                ) {
                    Text("Probar", fontSize = 12.sp)
                }
            }
        }

        if (!isUnsupported) {
            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("Título de la propiedad") },
                placeholder = { Text("Ej. Ático Luminoso Centro") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            Button(
                onClick = {
                    val cleanTitle = title.ifBlank { "Nueva Propiedad 3D" }.trim()
                    val slug = cleanTitle.lowercase()
                        .replace(Regex("[^a-z0-9]+"), "-")
                        .trim('-')
                        .ifEmpty { "prop-${System.currentTimeMillis()}" } +
                        "-${(System.currentTimeMillis() % 10000)}"
                    onStartCapture(cleanTitle, slug)
                },
                enabled = state.canStartCapture,
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(0xFF0EA5E9),
                    contentColor = Color(0xFF020617)
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
            ) {
                Text(
                    if (state.canStartCapture) "Iniciar Escaneo 3D" else "Cupo agotado o cuenta suspendida",
                    fontWeight = FontWeight.Bold
                )
            }
        }

        Spacer(modifier = Modifier.weight(1f))
        OutlinedButton(
            onClick = onOpenQueue,
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Ver Cola de Subidas")
        }
    }
}
