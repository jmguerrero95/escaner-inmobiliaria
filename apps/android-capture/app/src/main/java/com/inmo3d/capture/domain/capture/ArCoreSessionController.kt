package com.inmo3d.capture.domain.capture

import android.content.Context
import android.graphics.ImageFormat
import android.graphics.Rect
import android.graphics.YuvImage
import android.media.Image
import android.os.Build
import com.google.ar.core.Config
import com.google.ar.core.Frame
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import com.inmo3d.capture.domain.capabilities.CaptureCapability
import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Manages ARCore session lifecycle, RGB frame JPEG extraction, Level-1 16-bit PNG depth capture,
 * and high-res HD hotspot snapshot persistence.
 */
class ArCoreSessionController(
    private val context: Context,
    private val capability: CaptureCapability
) : Closeable {
    private var session: Session? = null

    fun resume(): Boolean {
        if (capability == CaptureCapability.UNSUPPORTED) return false
        return try {
            val active = session ?: Session(context).also { created ->
                val cfg = Config(created).apply {
                    focusMode = Config.FocusMode.AUTO
                    updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
                    depthMode = if (capability == CaptureCapability.LEVEL_1_DEPTH &&
                        created.isDepthModeSupported(Config.DepthMode.AUTOMATIC)
                    ) {
                        Config.DepthMode.AUTOMATIC
                    } else {
                        Config.DepthMode.DISABLED
                    }
                }
                created.configure(cfg)
            }
            active.resume()
            session = active
            true
        } catch (_: Exception) {
            false
        }
    }

    fun pause() {
        runCatching { session?.pause() }
    }

    override fun close() {
        runCatching { session?.close() }
        session = null
    }

    fun updateFrame(): Frame? = runCatching { session?.update() }.getOrNull()

    fun extractPose6Dof(frame: Frame): Pose6Dof {
        val pose = frame.camera.pose
        val t = pose.translation
        val q = pose.rotationQuaternion
        val matrix = FloatArray(16)
        pose.toMatrix(matrix, 0)
        return Pose6Dof(
            position = Vector3(t[0].toDouble(), t[1].toDouble(), t[2].toDouble()),
            orientationQuaternion = Quaternion(
                x = q[0].toDouble(),
                y = q[1].toDouble(),
                z = q[2].toDouble(),
                w = q[3].toDouble()
            ),
            transformMatrix4x4 = matrix.map { it.toDouble() }
        )
    }

    fun extractCameraIntrinsics(frame: Frame): CameraIntrinsics {
        val intr = frame.camera.imageIntrinsics
        val dims = intr.imageDimensions
        val focal = intr.focalLength
        val principal = intr.principalPoint
        return CameraIntrinsics(
            width = dims[0].coerceAtLeast(1),
            height = dims[1].coerceAtLeast(1),
            fx = focal[0].toDouble().coerceAtLeast(1.0),
            fy = focal[1].toDouble().coerceAtLeast(1.0),
            cx = principal[0].toDouble().coerceAtLeast(0.0),
            cy = principal[1].toDouble().coerceAtLeast(0.0),
            distortionModel = "none",
            distortionCoeffs = emptyList()
        )
    }

    fun mapTrackingState(frame: Frame): String = when (frame.camera.trackingState) {
        TrackingState.TRACKING -> "TRACKING"
        TrackingState.PAUSED -> "PAUSED"
        else -> "STOPPED"
    }

    fun saveKeyframeJpeg(frame: Frame, destFile: File, quality: Int = 88): Boolean {
        destFile.parentFile?.mkdirs()
        var image: Image? = null
        return try {
            image = frame.acquireCameraImage()
            val jpegBytes = yuv420ToJpeg(image, quality)
            FileOutputStream(destFile).use { it.write(jpegBytes) }
            true
        } catch (_: Exception) {
            false
        } finally {
            runCatching { image?.close() }
        }
    }

    fun saveDepthRaw16(frame: Frame, destFile: File): Boolean {
        if (capability != CaptureCapability.LEVEL_1_DEPTH) return false
        destFile.parentFile?.mkdirs()
        var depthImage: Image? = null
        return try {
            depthImage = frame.acquireDepthImage16Bits()
            val plane = depthImage.planes[0]
            val buffer: ByteBuffer = plane.buffer.order(ByteOrder.LITTLE_ENDIAN)
            val bytes = ByteArray(buffer.remaining())
            buffer.get(bytes)
            FileOutputStream(destFile).use { it.write(bytes) }
            true
        } catch (_: Exception) {
            false
        } finally {
            runCatching { depthImage?.close() }
        }
    }

    fun deviceModel(): String = "${Build.MANUFACTURER} ${Build.MODEL}".trim().ifEmpty { "Android" }

    private fun yuv420ToJpeg(image: Image, quality: Int): ByteArray {
        val yPlane = image.planes[0]
        val uPlane = image.planes[1]
        val vPlane = image.planes[2]

        val ySize = yPlane.buffer.remaining()
        val uSize = uPlane.buffer.remaining()
        val vSize = vPlane.buffer.remaining()

        val nv21 = ByteArray(ySize + uSize + vSize)
        yPlane.buffer.get(nv21, 0, ySize)
        vPlane.buffer.get(nv21, ySize, vSize)
        uPlane.buffer.get(nv21, ySize + vSize, uSize)

        val yuvImage = YuvImage(nv21, ImageFormat.NV21, image.width, image.height, null)
        val out = ByteArrayOutputStream()
        yuvImage.compressToJpeg(Rect(0, 0, image.width, image.height), quality, out)
        return out.toByteArray()
    }
}
