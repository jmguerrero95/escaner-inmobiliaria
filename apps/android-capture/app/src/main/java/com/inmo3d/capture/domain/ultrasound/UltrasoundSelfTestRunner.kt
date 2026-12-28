package com.inmo3d.capture.domain.ultrasound

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import androidx.core.content.ContextCompat
import com.inmo3d.capture.data.auth.TokenStore
import com.inmo3d.capture.domain.capture.UltrasoundSelfTest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Runs a silent 1-second 19-20 kHz acoustic chirp self-test using AudioTrack + AudioRecord at 48 kHz.
 * Fails silently and disables ultrasound when SNR < 10 dB or permission is unavailable.
 */
class UltrasoundSelfTestRunner(
    private val context: Context,
    private val tokenStore: TokenStore
) {
    @SuppressLint("MissingPermission")
    suspend fun runSelfTest(forceRerun: Boolean = false): UltrasoundSelfTest =
        withContext(Dispatchers.Default) {
            if (!forceRerun) {
                tokenStore.getUltrasoundResult()?.let { return@withContext it }
            }

            val hasAudioPerm = ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED

            if (!hasAudioPerm) {
                val res = UltrasoundSelfTest(
                    supported = false,
                    passed = false,
                    enabledForCapture = false,
                    snrDb = null,
                    diagnosticCode = "RECORD_AUDIO_PERMISSION_DENIED"
                )
                tokenStore.saveUltrasoundResult(res)
                return@withContext res
            }

            val sampleRate = UltrasoundSignalProcessor.DEFAULT_SAMPLE_RATE_HZ
            val chirp = UltrasoundSignalProcessor.generateChirpPcm16(sampleRateHz = sampleRate)
            val recorded = ShortArray(chirp.size)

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
                audioRecord = AudioRecord(
                    MediaRecorder.AudioSource.UNPROCESSED,
                    sampleRate,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    maxOf(minRecordBuf * 2, chirp.size * 2)
                )
                if (audioRecord.state != AudioRecord.STATE_INITIALIZED) {
                    audioRecord.release()
                    audioRecord = AudioRecord(
                        MediaRecorder.AudioSource.MIC,
                        sampleRate,
                        AudioFormat.CHANNEL_IN_MONO,
                        AudioFormat.ENCODING_PCM_16BIT,
                        maxOf(minRecordBuf * 2, chirp.size * 2)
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

            tokenStore.saveUltrasoundResult(result)
            result
        }
}
