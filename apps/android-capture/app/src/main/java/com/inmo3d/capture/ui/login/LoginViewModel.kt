package com.inmo3d.capture.ui.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.inmo3d.capture.data.api.AuthMeResponse
import com.inmo3d.capture.data.api.Inmo3dApiClient
import com.inmo3d.capture.data.auth.SupabaseAuthClient
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class LoginUiState(
    val loading: Boolean = false,
    val error: String? = null,
    val authenticatedSession: AuthMeResponse? = null
)

class LoginViewModel(
    private val authClient: SupabaseAuthClient,
    private val apiClient: Inmo3dApiClient
) : ViewModel() {
    private val _state = MutableStateFlow(LoginUiState())
    val state: StateFlow<LoginUiState> = _state.asStateFlow()

    fun signIn(email: String, password: String) {
        if (email.isBlank() || password.isBlank()) {
            _state.value = LoginUiState(error = "Introduce tu correo y contraseña.")
            return
        }
        viewModelScope.launch {
            _state.value = LoginUiState(loading = true)
            val loginResult = authClient.signInWithEmail(email, password)
            if (loginResult.isFailure) {
                _state.value = LoginUiState(
                    error = loginResult.exceptionOrNull()?.message ?: "Error iniciando sesión"
                )
                return@launch
            }
            try {
                val me = apiClient.getAuthMe()
                if (me.profile.role != "super_admin" && me.tenant?.status == "suspended") {
                    authClient.signOut()
                    _state.value = LoginUiState(
                        error = "Tu cuenta inmobiliaria está suspendida. Contacta al administrador."
                    )
                    return@launch
                }
                _state.value = LoginUiState(authenticatedSession = me)
            } catch (err: Exception) {
                authClient.signOut()
                _state.value = LoginUiState(
                    error = err.message ?: "No se pudo validar tu perfil."
                )
            }
        }
    }
}
