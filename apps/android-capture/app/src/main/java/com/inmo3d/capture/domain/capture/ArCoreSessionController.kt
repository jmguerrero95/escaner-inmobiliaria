package com.inmo3d.capture.domain.capture

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.YuvImage
import android.media.Image
import android.os.Build
import android.view.Surface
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
 * Manages ARCore session lifecycle, OpenGL camera binding, stride-safe RGB JPEG encoding,
 * Level-1 16-bit depth capture, feature point counting, and real HD hotspot JPEG snapshots.
 */
class ArCoreSessionController(
    private val context: Context,
    private val capability: CaptureCapability
) : Closeable {
    private var session: Session? = null
    private var pendingTextureId: Int? = null
    private var pendingRotation: Int = Surface.ROTATION_0
    private var pendingWidth: Int = 0
    private var pendingHeight: Int = 0

    var lastError: String? = null
        private set

    fun resume(): Boolean {
        if (capability == CaptureCapability.UNSUPPORTED) {
            lastError = "Este dispositivo no es compatible con ARCore."
            return false
        }
        return try {
            val active = session ?: Session(context).also { created ->
                val cfg = Config(created).apply {
                    focusMode = Config.FocusMode.AUTO
                    updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
                    planeFindingMode = Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL
                    lightEstimationMode = Config.LightEstimationMode.AMBIENT_INTENSITY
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
            pendingTextureId?.let { active.setCameraTextureName(it) }
            if (pendingWidth > 0 && pendingHeight > 0) {
                active.setDisplayGeometry(pendingRotation, pendingWidth, pendingHeight)
            }
            active.resume()
            session = active
            lastError = null
            true
        } catch (e: Exception) {
            lastError = when (e.javaClass.simpleName) {
                "CameraNotAvailableException" -> "La cámara está siendo usada por otra aplicación."
                "UnavailableArcoreNotInstalledException" -> "Instala 'Servicios de Google Play para RA' (ARCore)."
                "UnavailableApkTooOldException" -> "Actualiza 'Servicios de Google Play para RA' (ARCore)."
                "UnavailableSdkTooOldException" -> "Actualiza la app para compatibilidad con ARCore."
                "SecurityException" -> "Falta el permiso de cámara para iniciar el escáner 3D."
                else -> e.message ?: "No se pudo iniciar la sesión de cámara ARCore."
            }
            false
        }
    }

    fun setCameraTextureName(textureId: Int) {
        pendingTextureId = textureId
        session?.setCameraTextureName(textureId)
    }

    fun setDisplayGeometry(rotation: Int, width: Int, height: Int) {
        pendingRotation = rotation
        pendingWidth = width
        pendingHeight = height
        if (width > 0 && height > 0) {
            session?.setDisplayGeometry(rotation, width, height)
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

    fun acquireFeaturePointCount(frame: Frame): Int = runCatching {
        val cloud = frame.acquirePointCloud()
        try {
            cloud.points.remaining() / 4
        } finally {
            cloud.release()
        }
    }.getOrDefault(0)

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

    fun saveKeyframeJpeg(frame: Frame, destFile: File, quality: Int = 88): Boolean =
        saveFrameJpeg(frame, destFile, quality, rotateForPortrait = false)

    fun saveHdPhotoJpeg(frame: Frame, destFile: File, quality: Int = 94): Boolean =
        saveFrameJpeg(frame, destFile, quality, rotateForPortrait = true)

    private fun saveFrameJpeg(
        frame: Frame,
        destFile: File,
        quality: Int,
        rotateForPortrait: Boolean
    ): Boolean {
        destFile.parentFile?.mkdirs()
        var image: Image? = null
        return try {
            image = frame.acquireCameraImage()
            val rawJpeg = yuv420ToJpegStrideSafe(image, quality)
            val finalBytes = if (rotateForPortrait && pendingRotation == Surface.ROTATION_0) {
                rotateJpeg90(rawJpeg, quality)
            } else {
                rawJpeg
            }
            FileOutputStream(destFile).use { it.write(finalBytes) }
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

    private fun yuv420ToJpegStrideSafe(image: Image, quality: Int): ByteArray {
        val yPlane = image.planes[0]
        val uPlane = image.planes[1]
        val vPlane = image.planes[2]

        val yBuf = yPlane.buffer.duplicate().apply { rewind() }
        val uBuf = uPlane.buffer.duplicate().apply { rewind() }
        val vBuf = vPlane.buffer.duplicate().apply { rewind() }

        val yBytes = ByteArray(yBuf.remaining()).also { yBuf.get(it) }
        val uBytes = ByteArray(uBuf.remaining()).also { uBuf.get(it) }
        val vBytes = ByteArray(vBuf.remaining()).also { vBuf.get(it) }

        val nv21 = YuvImageUtils.yuv420888ToNv21(
            yBytes = yBytes,
            uBytes = uBytes,
            vBytes = vBytes,
            width = image.width,
            height = image.height,
            yRowStride = yPlane.rowStride,
            uvRowStride = uPlane.rowStride,
            uvPixelStride = uPlane.pixelStride
        )

        val yuvImage = YuvImage(nv21, ImageFormat.NV21, image.width, image.height, null)
        val out = ByteArrayOutputStream()
        yuvImage.compressToJpeg(Rect(0, 0, image.width, image.height), quality, out)
        return out.toByteArray()
    }

    private fun rotateJpeg90(jpegBytes: ByteArray, quality: Int): ByteArray {
        val src = BitmapFactory.decodeByteArray(jpegBytes, 0, jpegBytes.size) ?: return jpegBytes
        val matrix = Matrix().apply { postRotate(90f) }
        val rotated = Bitmap.createBitmap(src, 0, 0, src.width, src.height, matrix, true)
        val out = ByteArrayOutputStream()
        rotated.compress(Bitmap.CompressFormat.JPEG, quality, out)
        if (rotated !== src) rotated.recycle()
        src.recycle()
        return out.toByteArray()
    }
}
