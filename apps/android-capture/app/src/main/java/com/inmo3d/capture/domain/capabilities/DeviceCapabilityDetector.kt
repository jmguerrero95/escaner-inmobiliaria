package com.inmo3d.capture.domain.capabilities

import android.content.Context
import com.google.ar.core.ArCoreApk
import com.google.ar.core.Config
import com.google.ar.core.Session

enum class CaptureCapability(
    val arcoreCaptureLevel: Int?,
    val label: String,
    val description: String
) {
    LEVEL_1_DEPTH(
        arcoreCaptureLevel = 1,
        label = "Nivel 1 · ARCore + Depth API",
        description = "Captura frames 1080p, poses 6DoF y mapas de profundidad nativos."
    ),
    LEVEL_2_RGB_ONLY(
        arcoreCaptureLevel = 2,
        label = "Nivel 2 · ARCore Básico + Depth IA",
        description = "Captura frames 1080p y poses 6DoF; el servidor completa profundidad con IA."
    ),
    UNSUPPORTED(
        arcoreCaptureLevel = null,
        label = "ARCore no compatible",
        description = "Este dispositivo no soporta ARCore para reconstrucción espacial 3D."
    )
}

/**
 * Capability-driven detector (brand/model agnostic).
 * Never hardcodes device models.
 */
object DeviceCapabilityDetector {
    fun detect(context: Context): CaptureCapability {
        return try {
            val availability = ArCoreApk.getInstance().checkAvailability(context)
            if (availability.isTransient) {
                return CaptureCapability.LEVEL_2_RGB_ONLY
            }
            if (!availability.isSupported) {
                return CaptureCapability.UNSUPPORTED
            }

            var session: Session? = null
            try {
                session = Session(context)
                if (session.isDepthModeSupported(Config.DepthMode.AUTOMATIC)) {
                    CaptureCapability.LEVEL_1_DEPTH
                } else {
                    CaptureCapability.LEVEL_2_RGB_ONLY
                }
            } catch (_: Exception) {
                // ARCore supported but session temporarily unavailable (e.g. camera permission not yet granted)
                CaptureCapability.LEVEL_2_RGB_ONLY
            } finally {
                session?.close()
            }
        } catch (_: Exception) {
            CaptureCapability.UNSUPPORTED
        }
    }
}
