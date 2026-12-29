package com.inmo3d.capture.domain.ultrasound

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import androidx.core.content.ContextCompat
import com.inmo3d.capture.data.auth.TokenStore
import com.inmo3d.capture.domain.capture.UltrasoundSelfTest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/**
 * Runs a silent 1-second 19-20 kHz acoustic chirp self-test using AudioTrack + AudioRecord at 48 kHz.
 * Never persists transient errors (missing permission or muted speaker) so the test re-runs cleanly
 * as soon as the user authorizes the microphone or raises media volume.
 */
class UltrasoundSelfTestRunner(
    private val context: Context,
    private val tokenStore: TokenStore
) {
    @SuppressLint("MissingPermission")
    suspend fun runSelfTest(forceRerun: Boolean = false): UltrasoundSelfTest =
        withContext(Dispatchers.Default) {
            if (!forceRerun) {
                tokenStore.getUltrasoundResult()?.let { cached ->
                    // Only reuse genuine hardware test outcomes, never transient permission/volume failures
                    if (cached.diagnosticCode !in NON_CACHEABLE_CODES) {
                        return@withContext cached
                    }
                }
            }

            val hasAudioPerm = ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED

            if (!hasAudioPerm) {
                return@withContext UltrasoundSelfTest(
                    supported = false,
                    passed = false,
                    enabledForCapture = false,
                    snrDb = null,
                    diagnosticCode = "RECORD_AUDIO_PERMISSION_DENIED"
                )
            }

            val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            val mediaVolume = audioManager?.getStreamVolume(AudioManager.STREAM_MUSIC) ?: 1
            if (mediaVolume <= 0) {
                return@withContext UltrasoundSelfTest(
                    supported = true,
                    passed = false,
                    enabledForCapture = false,
                    snrDb = null,
                    diagnosticCode = "VOLUMEN_SILENCIADO"
                )
            }

            val sampleRate = UltrasoundSignalProcessor.DEFAULT_SAMPLE_RATE_HZ
            val chirp = UltrasoundSignalProcessor.generateChirpPcm16(sampleRateHz = sampleRate)
            val recorded = ShortArray(chirp.size + (sampleRate / 10)) // +100ms tail for room echo

            val minRecordBuf = AudioRecord.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            )
            if (minRecordBuf <= 0) {
                val unsupported = UltrasoundSelfTest(
                    supported = false,
                    passed = false,
                    enabledForCapture = false,
                    snrDb = null,
                    diagnosticCode = "AUDIO_48KHZ_UNSUPPORTED"
                )
                tokenStore.saveUltrasoundResult(unsupported)
                return@withContext unsupported
            }

            var audioRecord: AudioRecord? = null
            var audioTrack: AudioTrack? = null

            val result = try {
                val recBufSize = maxOf(minRecordBuf * 2, recorded.size * 2)
                audioRecord = AudioRecord(
                    MediaRecorder.AudioSource.UNPROCESSED,
                    sampleRate,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    recBufSize
                )
                if (audioRecord.state != AudioRecord.STATE_INITIALIZED) {
                    audioRecord.release()
                    audioRecord = AudioRecord(
                        MediaRecorder.AudioSource.MIC,
                        sampleRate,
                        AudioFormat.CHANNEL_IN_MONO,
                        AudioFormat.ENCODING_PCM_16BIT,
                        recBufSize
                    )
                }

                if (audioRecord.state != AudioRecord.STATE_INITIALIZED) {
                    return@withContext UltrasoundSelfTest(
                        supported = false,
                        passed = false,
                        enabledForCapture = false,
                        snrDb = null,
                        diagnosticCode = "AUDIO_INIT_FAILED"
                    )
                }

                audioTrack = AudioTrack.Builder()
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    .setAudioFormat(
                        AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(sampleRate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build()
                    )
                    .setBufferSizeInBytes(chirp.size * 2)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()

                audioTrack.write(chirp, 0, chirp.size)
                audioRecord.startRecording()
                // 60ms warmup so AudioRecord ring buffer is active before chirp emission
                delay(60L)
                audioTrack.play()

                var offset = 0
                while (offset < recorded.size) {
                    val read = audioRecord.read(recorded, offset, recorded.size - offset)
                    if (read <= 0) break
                    offset += read
                }

                val slice = if (offset < recorded.size) recorded.copyOf(offset) else recorded
                UltrasoundSignalProcessor.evaluateUltrasoundSnrDb(slice, sampleRate)
            } catch (_: Exception) {
                UltrasoundSelfTest(
                    supported = false,
                    passed = false,
                    enabledForCapture = false,
                    snrDb = null,
                    diagnosticCode = "AUDIO_HARDWARE_ERROR"
                )
            } finally {
                runCatching { audioTrack?.stop() }
                runCatching { audioTrack?.release() }
                runCatching { audioRecord?.stop() }
                runCatching { audioRecord?.release() }
            }

            if (result.diagnosticCode !in NON_CACHEABLE_CODES) {
                tokenStore.saveUltrasoundResult(result)
            }
            result
        }

    companion object {
        private val NON_CACHEABLE_CODES = setOf(
            "RECORD_AUDIO_PERMISSION_DENIED",
            "VOLUMEN_SILENCIADO",
            "AUDIO_INIT_FAILED",
            "NOT_TESTED"
        )
    }
}
