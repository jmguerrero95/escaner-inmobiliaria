package com.inmo3d.capture.domain.ultrasound

import com.inmo3d.capture.domain.capture.UltrasoundSelfTest
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.sin

/**
 * Pure Kotlin ultrasonic acoustic DSP helpers (Goertzel band power & SNR in dB).
 * Aligned with `apps/worker-python/src/worker/stages/depth_fusion.py` (`MIN_ULTRASOUND_SNR_DB = 10.0`).
 */
object UltrasoundSignalProcessor {
    const val DEFAULT_SAMPLE_RATE_HZ = 48_000
    const val DEFAULT_DURATION_MS = 1_000
    const val CHIRP_START_HZ = 19_000.0
    const val CHIRP_END_HZ = 20_000.0
    const val MIN_ULTRASOUND_SNR_DB = 10.0

    fun generateChirpPcm16(
        sampleRateHz: Int = DEFAULT_SAMPLE_RATE_HZ,
        durationMs: Int = DEFAULT_DURATION_MS,
        fStartHz: Double = CHIRP_START_HZ,
        fEndHz: Double = CHIRP_END_HZ,
        amplitude: Double = 0.6
    ): ShortArray {
        val totalSamples = (sampleRateHz * durationMs) / 1000
        val out = ShortArray(totalSamples)
        val durationSec = durationMs / 1000.0
        val k = (fEndHz - fStartHz) / durationSec

        for (i in 0 until totalSamples) {
            val t = i.toDouble() / sampleRateHz
            val phase = 2.0 * PI * (fStartHz * t + 0.5 * k * t * t)
            // Hann window prevents audible clicks at start/end of chirp
            val hann = 0.5 * (1.0 - cos(2.0 * PI * i / (totalSamples - 1).coerceAtLeast(1)))
            val sample = (sin(phase) * hann * amplitude * Short.MAX_VALUE)
                .coerceIn(Short.MIN_VALUE.toDouble(), Short.MAX_VALUE.toDouble())
            out[i] = sample.toInt().toShort()
        }
        return out
    }

    /**
     * Goertzel single-frequency power estimator (fast, zero external FFT deps).
     */
    fun computeGoertzelPower(
        samples: ShortArray,
        sampleRateHz: Int,
        targetFreqHz: Double
    ): Double {
        if (samples.isEmpty()) return 0.0
        val omega = 2.0 * PI * targetFreqHz / sampleRateHz
        val coeff = 2.0 * cos(omega)
        var sPrev = 0.0
        var sPrev2 = 0.0

        for (raw in samples) {
            val x = raw.toDouble() / Short.MAX_VALUE
            val s = x + coeff * sPrev - sPrev2
            sPrev2 = sPrev
            sPrev = s
        }

        val power = sPrev2 * sPrev2 + sPrev * sPrev - coeff * sPrev * sPrev2
        return (power / (samples.size * samples.size).coerceAtLeast(1)).coerceAtLeast(1e-18)
    }

    fun evaluateUltrasoundSnrDb(
        recordedSamples: ShortArray,
        sampleRateHz: Int = DEFAULT_SAMPLE_RATE_HZ
    ): UltrasoundSelfTest {
        if (recordedSamples.size < sampleRateHz / 4) {
            return UltrasoundSelfTest(
                supported = true,
                passed = false,
                enabledForCapture = false,
                snrDb = null,
                diagnosticCode = "INSUFFICIENT_SAMPLES"
            )
        }

        val signalFreqs = listOf(19_100.0, 19_300.0, 19_500.0, 19_700.0, 19_900.0)
        val noiseFreqs = listOf(15_200.0, 15_800.0, 16_500.0, 21_500.0, 22_000.0)

        val signalPower = signalFreqs.maxOf { computeGoertzelPower(recordedSamples, sampleRateHz, it) }
        val noisePower = noiseFreqs
            .map { computeGoertzelPower(recordedSamples, sampleRateHz, it) }
            .average()
            .coerceAtLeast(1e-18)

        val snrDb = 10.0 * log10(signalPower / noisePower)
        val roundedSnr = kotlin.math.round(snrDb * 100.0) / 100.0
        val passed = roundedSnr >= MIN_ULTRASOUND_SNR_DB

        return UltrasoundSelfTest(
            supported = true,
            passed = passed,
            enabledForCapture = passed,
            snrDb = roundedSnr,
            diagnosticCode = if (passed) "OK" else "LOW_ECHO_SNR"
        )
    }
}
