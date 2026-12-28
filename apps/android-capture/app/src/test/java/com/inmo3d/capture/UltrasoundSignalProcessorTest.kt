package com.inmo3d.capture

import com.inmo3d.capture.domain.ultrasound.UltrasoundSignalProcessor
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.random.Random

class UltrasoundSignalProcessorTest {

    @Test
    fun `chirp 19-20kHz passes self test with SNR above 10 dB`() {
        val chirp = UltrasoundSignalProcessor.generateChirpPcm16(
            sampleRateHz = 48_000,
            durationMs = 1_000,
            fStartHz = 19_000.0,
            fEndHz = 20_000.0,
            amplitude = 0.6
        )
        val result = UltrasoundSignalProcessor.evaluateUltrasoundSnrDb(chirp, 48_000)
        assertTrue(result.passed, "Expected chirp to pass, got SNR=${result.snrDb}")
        assertTrue(result.enabledForCapture)
        assertTrue((result.snrDb ?: 0.0) >= UltrasoundSignalProcessor.MIN_ULTRASOUND_SNR_DB)
    }

    @Test
    fun `pure random noise fails self test below 10 dB`() {
        val rng = Random(42)
        val noise = ShortArray(48_000) { rng.nextInt(-2500, 2500).toShort() }
        val result = UltrasoundSignalProcessor.evaluateUltrasoundSnrDb(noise, 48_000)
        assertFalse(result.passed, "Expected random noise to fail, got SNR=${result.snrDb}")
        assertFalse(result.enabledForCapture)
    }
}
