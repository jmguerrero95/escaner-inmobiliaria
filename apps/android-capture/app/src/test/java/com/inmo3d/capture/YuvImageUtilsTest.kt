package com.inmo3d.capture.domain.capture

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class YuvImageUtilsTest {
    @Test
    fun `converts tightly packed planar YUV420 to NV21`() {
        val y = byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16)
        val u = byteArrayOf(20, 21, 22, 23)
        val v = byteArrayOf(30, 31, 32, 33)

        val nv21 = YuvImageUtils.yuv420888ToNv21(
            yBytes = y,
            uBytes = u,
            vBytes = v,
            width = 4,
            height = 4,
            yRowStride = 4,
            uvRowStride = 2,
            uvPixelStride = 1
        )

        assertEquals(24, nv21.size)
        assertArrayEquals(
            byteArrayOf(30, 20, 31, 21, 32, 22, 33, 23),
            nv21.copyOfRange(16, 24)
        )
    }

    @Test
    fun `handles padded rowStride and semi-planar pixelStride 2`() {
        // 4x2 Y plane with rowStride=6 (2 padding bytes per row)
        val y = byteArrayOf(
            1, 2, 3, 4, 99, 99,
            5, 6, 7, 8, 88, 88
        )
        // 2x1 chroma with pixelStride=2 (interleaved dummy byte)
        val u = byteArrayOf(40, 0, 41)
        val v = byteArrayOf(50, 0, 51)

        val nv21 = YuvImageUtils.yuv420888ToNv21(
            yBytes = y,
            uBytes = u,
            vBytes = v,
            width = 4,
            height = 2,
            yRowStride = 6,
            uvRowStride = 4,
            uvPixelStride = 2
        )

        assertEquals(12, nv21.size)
        assertArrayEquals(byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8, 50, 40, 51, 41), nv21)
    }
}
