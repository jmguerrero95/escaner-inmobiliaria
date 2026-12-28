package com.inmo3d.capture.domain.capture

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Vector3(
    val x: Double,
    val y: Double,
    val z: Double
)

@Serializable
data class Quaternion(
    val x: Double,
    val y: Double,
    val z: Double,
    val w: Double
)

@Serializable
data class CameraIntrinsics(
    val width: Int,
    val height: Int,
    val fx: Double,
    val fy: Double,
    val cx: Double,
    val cy: Double,
    @SerialName("distortion_model") val distortionModel: String = "none",
    @SerialName("distortion_coeffs") val distortionCoeffs: List<Double> = emptyList()
)

@Serializable
data class Pose6Dof(
    val position: Vector3,
    @SerialName("orientation_quaternion") val orientationQuaternion: Quaternion,
    @SerialName("transform_matrix_4x4") val transformMatrix4x4: List<Double>? = null
)

@Serializable
data class PoseFrame(
    @SerialName("frame_index") val frameIndex: Int,
    @SerialName("timestamp_ns") val timestampNs: Long,
    @SerialName("image_file") val imageFile: String,
    @SerialName("depth_file") val depthFile: String? = null,
    @SerialName("tracking_state") val trackingState: String,
    @SerialName("exposure_time_ns") val exposureTimeNs: Long? = null,
    @SerialName("pose_6dof") val pose6Dof: Pose6Dof
)

/**
 * Strictly mirrors `$defs/posesDocument` in `capture-contract.schema.json`
 * (`additionalProperties: false` — do NOT add extra serialized fields).
 */
@Serializable
data class PosesDocument(
    @SerialName("schema_version") val schemaVersion: String = "1.0.0",
    @SerialName("document_type") val documentType: String = "poses",
    @SerialName("session_id") val sessionId: String,
    @SerialName("property_id") val propertyId: String,
    @SerialName("device_model") val deviceModel: String,
    @SerialName("arcore_capture_level") val arcoreCaptureLevel: Int,
    @SerialName("coordinate_system") val coordinateSystem: String = "right_handed_y_up_meters",
    @SerialName("camera_intrinsics") val cameraIntrinsics: CameraIntrinsics,
    val frames: List<PoseFrame>
)

@Serializable
data class UltrasoundSelfTest(
    val supported: Boolean,
    val passed: Boolean,
    @SerialName("enabled_for_capture") val enabledForCapture: Boolean,
    @SerialName("snr_db") val snrDb: Double? = null,
    @SerialName("diagnostic_code") val diagnosticCode: String
)

@Serializable
data class CompassNorthAlignment(
    @SerialName("true_north_offset_deg") val trueNorthOffsetDeg: Double,
    @SerialName("magnetic_declination_deg") val magneticDeclinationDeg: Double,
    @SerialName("accuracy_deg") val accuracyDeg: Double,
    val calibrated: Boolean
)

@Serializable
data class MagnetometerReading(
    @SerialName("x_ut") val xUt: Double,
    @SerialName("y_ut") val yUt: Double,
    @SerialName("z_ut") val zUt: Double,
    @SerialName("heading_deg") val headingDeg: Double,
    val accuracy: String
)

@Serializable
data class CellularReading(
    @SerialName("network_type") val networkType: String,
    val carrier: String? = null,
    @SerialName("rsrp_dbm") val rsrpDbm: Double,
    @SerialName("rsrq_db") val rsrqDb: Double? = null,
    @SerialName("sinr_db") val sinrDb: Double? = null,
    @SerialName("cell_id") val cellId: String? = null
)

@Serializable
data class WifiReading(
    @SerialName("ssid_hash") val ssidHash: String? = null,
    @SerialName("bssid_hash") val bssidHash: String? = null,
    @SerialName("rssi_dbm") val rssiDbm: Double,
    @SerialName("frequency_mhz") val frequencyMhz: Int? = null,
    @SerialName("link_speed_mbps") val linkSpeedMbps: Double? = null
)

@Serializable
data class SensorSample(
    @SerialName("timestamp_ns") val timestampNs: Long,
    val position: Vector3,
    val magnetometer: MagnetometerReading,
    val cellular: CellularReading? = null,
    val wifi: WifiReading? = null
)

/**
 * Strictly mirrors `$defs/sensorsDocument` in `capture-contract.schema.json`
 * (`additionalProperties: false`).
 */
@Serializable
data class SensorsDocument(
    @SerialName("schema_version") val schemaVersion: String = "1.0.0",
    @SerialName("document_type") val documentType: String = "sensors",
    @SerialName("session_id") val sessionId: String,
    @SerialName("ultrasound_self_test") val ultrasoundSelfTest: UltrasoundSelfTest,
    @SerialName("compass_north_alignment") val compassNorthAlignment: CompassNorthAlignment,
    val samples: List<SensorSample>
)
