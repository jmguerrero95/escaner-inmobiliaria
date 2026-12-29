package com.inmo3d.capture.domain.capture

/**
 * Pure Kotlin stride-safe converter from Android Camera2/ARCore YUV_420_888 planes to NV21.
 * Handles arbitrary row padding (`rowStride > width`) and interleaved chroma (`pixelStride = 1 or 2`).
 */
object YuvImageUtils {
    fun yuv420888ToNv21(
        yBytes: ByteArray,
        uBytes: ByteArray,
        vBytes: ByteArray,
        width: Int,
        height: Int,
        yRowStride: Int,
        uvRowStride: Int,
        uvPixelStride: Int
    ): ByteArray {
        val ySize = width * height
        val nv21 = ByteArray(ySize + ySize / 2)

        // Copy Y plane honoring yRowStride
        var dstPos = 0
        for (row in 0 until height) {
            val srcPos = row * yRowStride
            val copyLen = minOf(width, yBytes.size - srcPos).coerceAtLeast(0)
            if (copyLen > 0) {
                System.arraycopy(yBytes, srcPos, nv21, dstPos, copyLen)
            }
            dstPos += width
        }

        // Interleave V then U (NV21) honoring uvRowStride and uvPixelStride
        val chromaHeight = height / 2
        val chromaWidth = width / 2
        var uvOut = ySize
        for (row in 0 until chromaHeight) {
            val rowOffset = row * uvRowStride
            for (col in 0 until chromaWidth) {
                val sampleIdx = rowOffset + col * uvPixelStride
                val vVal = if (sampleIdx in vBytes.indices) vBytes[sampleIdx] else 128.toByte()
                val uVal = if (sampleIdx in uBytes.indices) uBytes[sampleIdx] else 128.toByte()
                nv21[uvOut++] = vVal
                nv21[uvOut++] = uVal
            }
        }

        return nv21
    }
}
