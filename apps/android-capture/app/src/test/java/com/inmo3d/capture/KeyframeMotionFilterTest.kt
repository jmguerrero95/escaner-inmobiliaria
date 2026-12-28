package com.inmo3d.capture

import com.inmo3d.capture.domain.capture.KeyframeMotionFilter
import com.inmo3d.capture.domain.capture.Pose6Dof
import com.inmo3d.capture.domain.capture.Quaternion
import com.inmo3d.capture.domain.capture.Vector3
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class KeyframeMotionFilterTest {
    private val identityQ = Quaternion(0.0, 0.0, 0.0, 1.0)

    @Test
    fun `captures initial keyframe and triggers again after 20cm displacement`() {
        val filter = KeyframeMotionFilter()
        val p0 = Pose6Dof(Vector3(0.0, 1.5, 0.0), identityQ)
        assertTrue(filter.evaluate(p0, 0L).shouldCapture)

        // Small movement (5 cm in 0.5 s = 0.1 m/s) -> skip
        val p1 = Pose6Dof(Vector3(0.05, 1.5, 0.0), identityQ)
        val d1 = filter.evaluate(p1, 500_000_000L)
        assertFalse(d1.shouldCapture)
        assertFalse(d1.isMovingTooFast)

        // Cumulative 22 cm displacement slowly -> capture
        val p2 = Pose6Dof(Vector3(0.22, 1.5, 0.0), identityQ)
        val d2 = filter.evaluate(p2, 1_000_000_000L)
        assertTrue(d2.shouldCapture)
        assertFalse(d2.isMovingTooFast)
    }

    @Test
    fun `blocks keyframe and raises speed warning when moving too fast`() {
        val filter = KeyframeMotionFilter(maxLinearSpeedMps = 1.2)
        val p0 = Pose6Dof(Vector3(0.0, 1.5, 0.0), identityQ)
        assertTrue(filter.evaluate(p0, 0L).shouldCapture)

        // 0.8 m in 0.2 s = 4.0 m/s -> too fast!
        val fast = Pose6Dof(Vector3(0.8, 1.5, 0.0), identityQ)
        val decision = filter.evaluate(fast, 200_000_000L)
        assertTrue(decision.isMovingTooFast)
        assertFalse(decision.shouldCapture)
    }
}
