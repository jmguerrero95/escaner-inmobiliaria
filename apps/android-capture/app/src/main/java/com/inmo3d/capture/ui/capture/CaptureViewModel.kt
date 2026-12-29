package com.inmo3d.capture.ui.capture

import androidx.lifecycle.ViewModel
import com.inmo3d.capture.data.upload.CapturePackageBuilder
import com.inmo3d.capture.domain.capabilities.CaptureCapability
import com.inmo3d.capture.domain.capture.CameraIntrinsics
import com.inmo3d.capture.domain.capture.GridCell
import com.inmo3d.capture.domain.capture.KeyframeMotionFilter
import com.inmo3d.capture.domain.capture.Pose6Dof
import com.inmo3d.capture.domain.capture.PoseFrame
import com.inmo3d.capture.domain.capture.PosesDocument
import com.inmo3d.capture.domain.capture.RoomAnchor
import com.inmo3d.capture.domain.capture.RoomCoverageTracker
import com.inmo3d.capture.domain.capture.SensorSample
import com.inmo3d.capture.domain.capture.SensorsDocument
import com.inmo3d.capture.domain.capture.UltrasoundSelfTest
import com.inmo3d.capture.domain.capture.Vector3
import com.inmo3d.capture.domain.sensors.SpatialSensorCollector
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import java.util.UUID

data class CaptureUiState(
    val isRecording: Boolean = false,
    val sharpFramesCount: Int = 0,
    val hdPhotosCount: Int = 0,
    val trackingState: String = "PAUSED",
    val featurePointCount: Int = 0,
    val currentRoomLabel: String = "Sala",
    val rooms: List<RoomAnchor> = emptyList(),
    val roomCount: Int = 1,
    val movingTooFast: Boolean = false,
    val linearSpeedMps: Double = 0.0,
    val coveredCells: Set<GridCell> = emptySet(),
    val cameraError: String? = null,
    val hdFlashNonce: Long = 0L,
    val statusMessage: String = "Apunta hacia el espacio para localizar el entorno"
)

class CaptureViewModel(
    private val capability: CaptureCapability,
    private val deviceModel: String,
    private val ultrasoundResult: UltrasoundSelfTest,
    private val sensorCollector: SpatialSensorCollector
) : ViewModel() {
    private val motionFilter = KeyframeMotionFilter()
    private val roomTracker = RoomCoverageTracker()

    private val sessionId = UUID.randomUUID().toString()
    private val propertyPlaceholderId = UUID.randomUUID().toString()
    private val capturedFrames = mutableListOf<PoseFrame>()
    private val sensorSamples = mutableListOf<SensorSample>()
    private var lastIntrinsics: CameraIntrinsics? = null
    private var lastPose: Pose6Dof? = null

    private val _state = MutableStateFlow(
        CaptureUiState(
            currentRoomLabel = roomTracker.currentRoom().label,
            rooms = roomTracker.allRooms()
        )
    )
    val state: StateFlow<CaptureUiState> = _state.asStateFlow()

    fun setCameraError(message: String?) {
        _state.value = _state.value.copy(cameraError = message)
    }

    fun toggleRecording() {
        val next = !_state.value.isRecording
        if (next) {
            motionFilter.reset()
        }
        _state.value = _state.value.copy(
            isRecording = next,
            statusMessage = if (next) {
                "Capturando ${roomTracker.currentRoom().label} · muévete con calma"
            } else {
                "Escaneo en pausa"
            }
        )
    }

    fun onArCorePose(
        pose: Pose6Dof,
        timestampNs: Long,
        trackingState: String,
        featurePointCount: Int,
        intrinsics: CameraIntrinsics,
        saveFrameFn: (frameIndex: Int, includeDepth: Boolean) -> Pair<String?, String?>
    ) {
        lastPose = pose
        lastIntrinsics = intrinsics

        if (!_state.value.isRecording || trackingState != "TRACKING") {
            // Still update live tracking health for the HUD so users know when ARCore is ready
            val status = when {
                trackingState != "TRACKING" -> "Mueve el teléfono suavemente para detectar superficies"
                _state.value.isRecording -> "Escaneando ${roomTracker.currentRoom().label}"
                else -> "Rastreo listo · Pulsa el botón para grabar"
            }
            if (_state.value.trackingState != trackingState ||
                kotlin.math.abs(_state.value.featurePointCount - featurePointCount) >= 5
            ) {
                _state.value = _state.value.copy(
                    trackingState = trackingState,
                    featurePointCount = featurePointCount,
                    statusMessage = status
                )
            }
            return
        }

        val decision = motionFilter.evaluate(pose, timestampNs)
        roomTracker.recordPosition(pose.position)

        if (decision.shouldCapture) {
            val idx = capturedFrames.size
            val wantDepth = capability == CaptureCapability.LEVEL_1_DEPTH
            val (imgRel, depthRel) = saveFrameFn(idx, wantDepth)
            if (imgRel != null) {
                synchronized(capturedFrames) {
                    capturedFrames.add(
                        PoseFrame(
                            frameIndex = idx,
                            timestampNs = timestampNs.coerceAtLeast(0L),
                            imageFile = imgRel,
                            depthFile = depthRel,
                            trackingState = trackingState,
                            pose6Dof = pose
                        )
                    )
                    sensorSamples.add(sensorCollector.captureSample(pose.position, timestampNs))
                }
            }
        }

        _state.value = _state.value.copy(
            trackingState = trackingState,
            featurePointCount = featurePointCount,
            sharpFramesCount = synchronized(capturedFrames) { capturedFrames.size },
            movingTooFast = decision.isMovingTooFast,
            linearSpeedMps = decision.linearSpeedMps,
            coveredCells = roomTracker.coveredCellsSnapshot(),
            statusMessage = if (decision.isMovingTooFast) {
                "Reduce la velocidad para evitar desenfoque"
            } else {
                "Escaneando ${roomTracker.currentRoom().label}"
            }
        )
    }

    fun markNewRoom(customLabel: String? = null) {
        val anchor = roomTracker.markNewRoom(lastPose, System.nanoTime(), customLabel)
        lastPose?.let { motionFilter.forceAnchor(it, System.nanoTime()) }
        _state.value = _state.value.copy(
            currentRoomLabel = anchor.label,
            rooms = roomTracker.allRooms(),
            roomCount = roomTracker.roomCount(),
            statusMessage = "Ancla creada en acceso a ${anchor.label}"
        )
    }

    fun renameCurrentRoom(label: String) {
        roomTracker.renameCurrentRoom(label)
        val current = roomTracker.currentRoom()
        _state.value = _state.value.copy(
            currentRoomLabel = current.label,
            rooms = roomTracker.allRooms(),
            statusMessage = "Zona actual: ${current.label}"
        )
    }

    fun onHdPhotoCaptured(saved: Boolean) {
        if (!saved) {
            _state.value = _state.value.copy(statusMessage = "No se pudo capturar la foto HD")
            return
        }
        val nextCount = _state.value.hdPhotosCount + 1
        _state.value = _state.value.copy(
            hdPhotosCount = nextCount,
            hdFlashNonce = System.nanoTime(),
            statusMessage = "Foto HD #$nextCount guardada y anclada en 3D"
        )
    }

    fun finalizePackage(packageDir: File): Boolean {
        val framesSnapshot = synchronized(capturedFrames) { capturedFrames.toList() }
        if (framesSnapshot.isEmpty()) return false
        val intrinsics = lastIntrinsics ?: return false
        val samplesSnapshot = synchronized(sensorSamples) {
            if (sensorSamples.isEmpty()) {
                listOf(
                    sensorCollector.captureSample(
                        lastPose?.position ?: Vector3(0.0, 1.5, 0.0),
                        System.nanoTime()
                    )
                )
            } else {
                sensorSamples.toList()
            }
        }

        val posesDoc = PosesDocument(
            sessionId = sessionId,
            propertyId = propertyPlaceholderId,
            deviceModel = deviceModel,
            arcoreCaptureLevel = capability.arcoreCaptureLevel ?: 2,
            cameraIntrinsics = intrinsics,
            frames = framesSnapshot
        )
        val sensorsDoc = SensorsDocument(
            sessionId = sessionId,
            ultrasoundSelfTest = ultrasoundResult,
            compassNorthAlignment = sensorCollector.buildCompassAlignment(),
            samples = samplesSnapshot
        )

        CapturePackageBuilder.writeContractFiles(packageDir, posesDoc, sensorsDoc)
        return true
    }
}
