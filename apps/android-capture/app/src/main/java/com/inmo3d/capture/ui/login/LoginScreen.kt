package com.inmo3d.capture.ui.login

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.MailOutline
import androidx.compose.material.icons.rounded.ViewInAr
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.inmo3d.capture.data.api.AuthMeResponse
import com.inmo3d.capture.ui.theme.Inmo3dColors

@Composable
fun LoginScreen(
    viewModel: LoginViewModel,
    onLoginSuccess: (AuthMeResponse) -> Unit
) {
    val state by viewModel.state.collectAsState()
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }

    LaunchedEffect(state.authenticatedSession) {
        state.authenticatedSession?.let(onLoginSuccess)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        Inmo3dColors.ObsidianBg,
                        Inmo3dColors.SurfaceCard.copy(alpha = 0.65f),
                        Inmo3dColors.ObsidianBg
                    )
                )
            )
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 32.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Architectural Monogram Emblem
            Box(
                modifier = Modifier
                    .size(64.dp)
                    .background(Inmo3dColors.ChampagneMuted, RoundedCornerShape(20.dp))
                    .border(1.dp, Inmo3dColors.Champagne.copy(alpha = 0.45f), RoundedCornerShape(20.dp)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Rounded.ViewInAr,
                    contentDescription = null,
                    tint = Inmo3dColors.ChampagneSoft,
                    modifier = Modifier.size(32.dp)
                )
            }

            Spacer(modifier = Modifier.height(20.dp))

            Text(
                text = "INMO3D Capture",
                style = MaterialTheme.typography.displaySmall,
                color = Inmo3dColors.TextPrimary
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Captura fotogramétrica y gemelos digitales 3D",
                style = MaterialTheme.typography.bodyMedium,
                color = Inmo3dColors.TextSecondary
            )

            Spacer(modifier = Modifier.height(32.dp))

            Surface(
                color = Inmo3dColors.SurfaceCard,
                shape = RoundedCornerShape(22.dp),
                border = BorderStroke(1.dp, Inmo3dColors.HairlineBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(22.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Text(
                        text = "Acceso de agentes",
                        style = MaterialTheme.typography.titleMedium,
                        color = Inmo3dColors.TextPrimary
                    )

                    OutlinedTextField(
                        value = email,
                        onValueChange = { email = it },
                        label = { Text("Correo electrónico") },
                        placeholder = { Text("agente@inmobiliaria.com") },
                        leadingIcon = {
                            Icon(Icons.Rounded.MailOutline, contentDescription = null)
                        },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Email,
                            imeAction = ImeAction.Next
                        ),
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Inmo3dColors.Champagne,
                            unfocusedBorderColor = Inmo3dColors.BorderStrong,
                            focusedLabelColor = Inmo3dColors.ChampagneSoft,
                            focusedLeadingIconColor = Inmo3dColors.Champagne,
                            unfocusedLeadingIconColor = Inmo3dColors.TextTertiary,
                            cursorColor = Inmo3dColors.Champagne,
                            focusedContainerColor = Inmo3dColors.ObsidianBg,
                            unfocusedContainerColor = Inmo3dColors.ObsidianBg
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )

                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("Contraseña") },
                        leadingIcon = {
                            Icon(Icons.Rounded.Lock, contentDescription = null)
                        },
                        trailingIcon = {
                            IconButton(onClick = { passwordVisible = !passwordVisible }) {
                                Icon(
                                    imageVector = if (passwordVisible) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                    contentDescription = if (passwordVisible) "Ocultar" else "Mostrar",
                                    tint = Inmo3dColors.TextSecondary
                                )
                            }
                        },
                        singleLine = true,
                        visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Done
                        ),
                        keyboardActions = KeyboardActions(
                            onDone = {
                                if (!state.loading && email.isNotBlank() && password.isNotBlank()) {
                                    viewModel.signIn(email.trim(), password)
                                }
                            }
                        ),
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Inmo3dColors.Champagne,
                            unfocusedBorderColor = Inmo3dColors.BorderStrong,
                            focusedLabelColor = Inmo3dColors.ChampagneSoft,
                            focusedLeadingIconColor = Inmo3dColors.Champagne,
                            unfocusedLeadingIconColor = Inmo3dColors.TextTertiary,
                            cursorColor = Inmo3dColors.Champagne,
                            focusedContainerColor = Inmo3dColors.ObsidianBg,
                            unfocusedContainerColor = Inmo3dColors.ObsidianBg
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )

                    if (state.error != null) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Inmo3dColors.RecordRedSoft, RoundedCornerShape(12.dp))
                                .border(1.dp, Inmo3dColors.RecordRed.copy(alpha = 0.4f), RoundedCornerShape(12.dp))
                                .padding(12.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                Icons.Rounded.WarningAmber,
                                contentDescription = null,
                                tint = Inmo3dColors.RecordRed,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = state.error.orEmpty(),
                                color = Inmo3dColors.TextPrimary,
                                fontSize = 12.sp,
                                lineHeight = 16.sp
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(4.dp))

                    Button(
                        onClick = { viewModel.signIn(email.trim(), password) },
                        enabled = !state.loading && email.isNotBlank() && password.isNotBlank(),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Inmo3dColors.Champagne,
                            contentColor = Inmo3dColors.ObsidianBg,
                            disabledContainerColor = Inmo3dColors.SurfaceElevated,
                            disabledContentColor = Inmo3dColors.TextTertiary
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                    ) {
                        if (state.loading) {
                            CircularProgressIndicator(
                                color = Inmo3dColors.ObsidianBg,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(20.dp)
                            )
                        } else {
                            Text(
                                text = "Iniciar sesión",
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 15.sp
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(24.dp))
            Text(
                text = "Sesión cifrada con EncryptedSharedPreferences · ARCore",
                style = MaterialTheme.typography.bodySmall,
                color = Inmo3dColors.TextTertiary
            )
        }
    }
}
