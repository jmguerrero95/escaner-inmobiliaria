package com.inmo3d.capture.domain.capture

import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.sqrt

data class KeyframeDecision(
    val shouldCapture: Boolean,
    val isMovingTooFast: Boolean,
    val linearSpeedMps: Double,
    val angularSpeedDegPerSec: Double,
    val distanceSinceLastMeters: Double,
    val rotationSinceLastDeg: Double
)

/**
 * Prevents redundant frames and motion blur by enforcing:
 * - Minimum displacement (0.18 m) or rotation (15°) between keyframes.
 * - Speed guardrails (1.2 m/s linear or 75 deg/s angular).
 */
class KeyframeMotionFilter(
    private val minDisplacementMeters: Double = 0.18,
    private val minRotationDeg: Double = 15.0,
    private val maxLinearSpeedMps: Double = 1.2,
    private val maxAngularSpeedDegPerSec: Double = 75.0
) {
    private var lastCapturedPose: Pose6Dof? = null
    private var prevPose: Pose6Dof? = null
    private var prevTimestampNs: Long? = null

    fun evaluate(pose: Pose6Dof, timestampNs: Long): KeyframeDecision {
        val lastPrev = prevPose
        val lastTs = prevTimestampNs

        var linearSpeed = 0.0
        var angularSpeed = 0.0
        if (lastPrev != null && lastTs != null && timestampNs > lastTs) {
            val dtSec = (timestampNs - lastTs) / 1_000_000_000.0
            linearSpeed = distanceMeters(lastPrev.position, pose.position) / dtSec
            angularSpeed = rotationAngleDeg(lastPrev.orientationQuaternion, pose.orientationQuaternion) / dtSec
        }

        prevPose = pose
        prevTimestampNs = timestampNs

        val tooFast = linearSpeed > maxLinearSpeedMps || angularSpeed > maxAngularSpeedDegPerSec

        val anchor = lastCapturedPose
        if (anchor == null) {
            if (!tooFast) {
                lastCapturedPose = pose
            }
            return KeyframeDecision(
                shouldCapture = !tooFast,
                isMovingTooFast = tooFast,
                linearSpeedMps = linearSpeed,
                angularSpeedDegPerSec = angularSpeed,
                distanceSinceLastMeters = 0.0,
                rotationSinceLastDeg = 0.0
            )
        }

        val dist = distanceMeters(anchor.position, pose.position)
        val rot = rotationAngleDeg(anchor.orientationQuaternion, pose.orientationQuaternion)
        val crossedThreshold = dist >= minDisplacementMeters || rot >= minRotationDeg
        val shouldCapture = crossedThreshold && !tooFast

        if (shouldCapture) {
            lastCapturedPose = pose
        }

        return KeyframeDecision(
            shouldCapture = shouldCapture,
            isMovingTooFast = tooFast,
            linearSpeedMps = linearSpeed,
            angularSpeedDegPerSec = angularSpeed,
            distanceSinceLastMeters = dist,
            rotationSinceLastDeg = rot
        )
    }

    fun forceAnchor(pose: Pose6Dof, timestampNs: Long) {
        lastCapturedPose = pose
        prevPose = pose
        prevTimestampNs = timestampNs
    }

    fun reset() {
        lastCapturedPose = null
        prevPose = null
        prevTimestampNs = null
    }

    companion object {
        fun distanceMeters(a: Vector3, b: Vector3): Double {
            val dx = a.x - b.x
            val dy = a.y - b.y
            val dz = a.z - b.z
            return sqrt(dx * dx + dy * dy + dz * dz)
        }

        fun rotationAngleDeg(q1: Quaternion, q2: Quaternion): Double {
            val dot = abs(q1.x * q2.x + q1.y * q2.y + q1.z * q2.z + q1.w * q2.w)
                .coerceIn(0.0, 1.0)
            val rad = 2.0 * acos(dot)
            return Math.toDegrees(rad)
        }
    }
}
