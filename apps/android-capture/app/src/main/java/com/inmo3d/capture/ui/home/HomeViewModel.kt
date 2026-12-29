package com.inmo3d.capture.ui.home

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.inmo3d.capture.data.api.AuthMeResponse
import com.inmo3d.capture.data.api.Inmo3dApiClient
import com.inmo3d.capture.domain.capabilities.CaptureCapability
import com.inmo3d.capture.domain.capabilities.DeviceCapabilityDetector
import com.inmo3d.capture.domain.capture.UltrasoundSelfTest
import com.inmo3d.capture.domain.ultrasound.UltrasoundSelfTestRunner
import com.inmo3d.capture.ui.permissions.PermissionHelper
import com.inmo3d.capture.ui.permissions.PermissionSnapshot
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class HomeUiState(
    val capability: CaptureCapability = CaptureCapability.LEVEL_2_RGB_ONLY,
    val session: AuthMeResponse? = null,
    val ultrasound: UltrasoundSelfTest? = null,
    val permissions: PermissionSnapshot = PermissionSnapshot(
        camera = false,
        audio = false,
        location = false,
        phoneState = false,
        notifications = true
    ),
    val testingUltrasound: Boolean = false,
    val loadingProfile: Boolean = false,
    val error: String? = null
) {
    val canStartCapture: Boolean
        get() {
            if (capability == CaptureCapability.UNSUPPORTED) return false
            val tenant = session?.tenant ?: return session?.profile?.role == "super_admin"
            if (tenant.status != "active") return false
            return (session?.activePropertiesCount ?: 0) < tenant.maxActiveProperties
        }
}

class HomeViewModel(
    private val apiClient: Inmo3dApiClient,
    private val ultrasoundRunner: UltrasoundSelfTestRunner,
    initialCapability: CaptureCapability,
    initialSession: AuthMeResponse?
) : ViewModel() {
    private val _state = MutableStateFlow(
        HomeUiState(capability = initialCapability, session = initialSession)
    )
    val state: StateFlow<HomeUiState> = _state.asStateFlow()

    init {
        refreshProfile()
    }

    fun syncHardwareState(context: Context, forceUltrasound: Boolean = false) {
        val prevAudio = _state.value.permissions.audio
        val snapshot = PermissionHelper.checkSnapshot(context)
        val refreshedCapability = if (snapshot.camera) {
            DeviceCapabilityDetector.detect(context)
        } else {
            _state.value.capability
        }
        _state.value = _state.value.copy(
            permissions = snapshot,
            capability = refreshedCapability
        )
        if (forceUltrasound || (snapshot.audio && !prevAudio) || _state.value.ultrasound == null) {
            runUltrasoundCheck(force = forceUltrasound || (snapshot.audio && !prevAudio))
        }
    }

    fun refreshProfile() {
        viewModelScope.launch {
            _state.value = _state.value.copy(loadingProfile = true, error = null)
            runCatching { apiClient.getAuthMe() }
                .onSuccess { me ->
                    _state.value = _state.value.copy(session = me, loadingProfile = false)
                }
                .onFailure { err ->
                    _state.value = _state.value.copy(
                        loadingProfile = false,
                        error = err.message ?: "Error actualizando cupos"
                    )
                }
        }
    }

    fun runUltrasoundCheck(force: Boolean) {
        if (_state.value.testingUltrasound) return
        viewModelScope.launch {
            _state.value = _state.value.copy(testingUltrasound = true)
            val result = ultrasoundRunner.runSelfTest(forceRerun = force)
            _state.value = _state.value.copy(
                ultrasound = result,
                testingUltrasound = false
            )
        }
    }
}
