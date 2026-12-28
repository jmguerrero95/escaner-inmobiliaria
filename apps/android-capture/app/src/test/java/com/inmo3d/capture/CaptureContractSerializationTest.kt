package com.inmo3d.capture

import com.fasterxml.jackson.databind.ObjectMapper
import com.inmo3d.capture.data.upload.CapturePackageBuilder
import com.inmo3d.capture.domain.capture.CameraIntrinsics
import com.inmo3d.capture.domain.capture.CellularReading
import com.inmo3d.capture.domain.capture.CompassNorthAlignment
import com.inmo3d.capture.domain.capture.MagnetometerReading
import com.inmo3d.capture.domain.capture.Pose6Dof
import com.inmo3d.capture.domain.capture.PoseFrame
import com.inmo3d.capture.domain.capture.PosesDocument
import com.inmo3d.capture.domain.capture.Quaternion
import com.inmo3d.capture.domain.capture.SensorSample
import com.inmo3d.capture.domain.capture.SensorsDocument
import com.inmo3d.capture.domain.capture.UltrasoundSelfTest
import com.inmo3d.capture.domain.capture.Vector3
import com.inmo3d.capture.domain.capture.WifiReading
import com.networknt.schema.JsonSchemaFactory
import com.networknt.schema.SpecVersion
import kotlinx.serialization.encodeToString
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

class CaptureContractSerializationTest {
    private val mapper = ObjectMapper()

    private fun loadSchema() = JsonSchemaFactory
        .getInstance(SpecVersion.VersionFlag.V202012)
        .getSchema(File("../capture-contract.schema.json").toURI())

    @Test
    fun `poses json matches capture-contract schema`() {
        val poses = PosesDocument(
            sessionId = "33333333-3333-4333-8333-333333333301",
            propertyId = "44444444-4444-4444-8444-444444444401",
            deviceModel = "Test Android Device",
            arcoreCaptureLevel = 1,
            cameraIntrinsics = CameraIntrinsics(
                width = 1920,
                height = 1080,
                fx = 1465.0,
                fy = 1464.0,
                cx = 960.0,
                cy = 540.0,
                distortionModel = "none",
                distortionCoeffs = emptyList()
            ),
            frames = listOf(
                PoseFrame(
                    frameIndex = 0,
                    timestampNs = 1_700_000_000_000_000L,
                    imageFile = "frames/frame_000000.jpg",
                    depthFile = "depth/depth_000000.png",
                    trackingState = "TRACKING",
                    pose6Dof = Pose6Dof(
                        position = Vector3(0.0, 1.55, 0.0),
                        orientationQuaternion = Quaternion(0.0, 0.0, 0.0, 1.0)
                    )
                )
            )
        )

        val jsonText = CapturePackageBuilder.contractJson.encodeToString(poses)
        val errors = loadSchema().validate(mapper.readTree(jsonText))
        assertTrue(errors.isEmpty(), "Schema validation errors: $errors")
    }

    @Test
    fun `sensors json matches capture-contract schema`() {
        val sensors = SensorsDocument(
            sessionId = "33333333-3333-4333-8333-333333333301",
            ultrasoundSelfTest = UltrasoundSelfTest(
                supported = true,
                passed = true,
                enabledForCapture = true,
                snrDb = 16.4,
                diagnosticCode = "OK"
            ),
            compassNorthAlignment = CompassNorthAlignment(
                trueNorthOffsetDeg = 22.5,
                magneticDeclinationDeg = 0.0,
                accuracyDeg = 3.0,
                calibrated = true
            ),
            samples = listOf(
                SensorSample(
                    timestampNs = 1_700_000_000_000_000L,
                    position = Vector3(0.0, 1.55, 0.0),
                    magnetometer = MagnetometerReading(21.0, -12.0, -37.0, 325.0, "high"),
                    cellular = CellularReading(
                        networkType = "5G_SA",
                        carrier = "DemoTel",
                        rsrpDbm = -82.0,
                        rsrqDb = -9.0,
                        sinrDb = 18.0
                    ),
                    wifi = WifiReading(
                        ssidHash = "sha256:abcdef01",
                        bssidHash = "sha256:12345678",
                        rssiDbm = -50.0,
                        frequencyMhz = 5180,
                        linkSpeedMbps = 866.0
                    )
                )
            )
        )

        val jsonText = CapturePackageBuilder.contractJson.encodeToString(sensors)
        val errors = loadSchema().validate(mapper.readTree(jsonText))
        assertTrue(errors.isEmpty(), "Schema validation errors: $errors")
    }
}
