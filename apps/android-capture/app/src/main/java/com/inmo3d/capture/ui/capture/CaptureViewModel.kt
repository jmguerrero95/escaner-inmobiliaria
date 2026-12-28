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
import com.inmo3d.capture.domain.capture.RoomCoverageTracker
import com.inmo3d.capture.domain.capture.SensorSample
import com.inmo3d.capture.domain.capture.SensorsDocument
import com.inmo3d.capture.domain.capture.UltrasoundSelfTest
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
    val currentRoomLabel: String = "Habitación 1",
    val roomCount: Int = 1,
    val movingTooFast: Boolean = false,
    val linearSpeedMps: Double = 0.0,
    val coveredCells: Set<GridCell> = emptySet(),
    val statusMessage: String = "Listo para grabar en un toque"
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

    private val _state = MutableStateFlow(CaptureUiState())
    val state: StateFlow<CaptureUiState> = _state.asStateFlow()

    fun toggleRecording() {
        val next = !_state.value.isRecording
        if (next) {
            motionFilter.reset()
        }
        _state.value = _state.value.copy(
            isRecording = next,
            statusMessage = if (next) "Escaneando lentamente..." else "Grabación pausada"
        )
    }

    fun onArCorePose(
        pose: Pose6Dof,
        timestampNs: Long,
        trackingState: String,
        intrinsics: CameraIntrinsics,
        saveFrameFn: (frameIndex: Int, includeDepth: Boolean) -> Pair<String?, String?>
    ) {
        lastPose = pose
        lastIntrinsics = intrinsics

        if (!_state.value.isRecording || trackingState != "TRACKING") return

        val decision = motionFilter.evaluate(pose, timestampNs)
        roomTracker.recordPosition(pose.position)

        if (decision.shouldCapture) {
            val idx = capturedFrames.size
            val wantDepth = capability == CaptureCapability.LEVEL_1_DEPTH
            val (imgRel, depthRel) = saveFrameFn(idx, wantDepth)
            if (imgRel != null) {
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

        _state.value = _state.value.copy(
            sharpFramesCount = capturedFrames.size,
            movingTooFast = decision.isMovingTooFast,
            linearSpeedMps = decision.linearSpeedMps,
            coveredCells = roomTracker.coveredCellsSnapshot(),
            statusMessage = if (decision.isMovingTooFast) {
                "¡Demasiado rápido! Reduce la velocidad"
            } else {
                "Escaneando ${roomTracker.currentRoom().label}"
            }
        )
    }

    fun markNewRoom() {
        val anchor = roomTracker.markNewRoom(lastPose, System.nanoTime())
        lastPose?.let { motionFilter.forceAnchor(it, System.nanoTime()) }
        _state.value = _state.value.copy(
            currentRoomLabel = anchor.label,
            roomCount = roomTracker.roomCount(),
            statusMessage = "Ancla de puerta creada: ${anchor.label}"
        )
    }

    fun onHdPhotoCaptured() {
        val nextCount = _state.value.hdPhotosCount + 1
        _state.value = _state.value.copy(
            hdPhotosCount = nextCount,
            statusMessage = "Foto HD #$nextCount anclada a pose 6DoF"
        )
    }

    fun finalizePackage(packageDir: File): Boolean {
        if (capturedFrames.isEmpty()) return false
        val intrinsics = lastIntrinsics ?: return false
        if (sensorSamples.isEmpty()) {
            sensorSamples.add(
                sensorCollector.captureSample(
                    lastPose?.position ?: com.inmo3d.capture.domain.capture.Vector3(0.0, 1.5, 0.0),
                    System.nanoTime()
                )
            )
        }

        val posesDoc = PosesDocument(
            sessionId = sessionId,
            propertyId = propertyPlaceholderId,
            deviceModel = deviceModel,
            arcoreCaptureLevel = capability.arcoreCaptureLevel ?: 2,
            cameraIntrinsics = intrinsics,
            frames = capturedFrames.toList()
        )
        val sensorsDoc = SensorsDocument(
            sessionId = sessionId,
            ultrasoundSelfTest = ultrasoundResult,
            compassNorthAlignment = sensorCollector.buildCompassAlignment(),
            samples = sensorSamples.toList()
        )

        CapturePackageBuilder.writeContractFiles(packageDir, posesDoc, sensorsDoc)
        return true
    }
}
