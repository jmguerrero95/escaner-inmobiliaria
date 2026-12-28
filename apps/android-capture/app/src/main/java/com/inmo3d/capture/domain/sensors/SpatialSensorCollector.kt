package com.inmo3d.capture.domain.sensors

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.net.wifi.WifiManager
import android.os.Build
import android.telephony.CellInfoLte
import android.telephony.CellInfoNr
import android.telephony.CellSignalStrengthNr
import android.telephony.TelephonyManager
import androidx.core.content.ContextCompat
import com.inmo3d.capture.domain.capture.CellularReading
import com.inmo3d.capture.domain.capture.CompassNorthAlignment
import com.inmo3d.capture.domain.capture.MagnetometerReading
import com.inmo3d.capture.domain.capture.SensorSample
import com.inmo3d.capture.domain.capture.Vector3
import com.inmo3d.capture.domain.capture.WifiReading
import java.io.Closeable
import java.security.MessageDigest
import kotlin.math.atan2

/**
 * Collects magnetometer/true-north heading, 4G/5G RSRP/RSRQ/SINR (dBm),
 * and optional Wi-Fi RSSI tagged with the exact ARCore (X, Y, Z) coordinate.
 */
class SpatialSensorCollector(private val context: Context) : SensorEventListener, Closeable {
    private val sensorManager =
        context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val telephonyManager =
        context.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
    private val wifiManager =
        context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager

    @Volatile private var magX = 0.0
    @Volatile private var magY = 0.0
    @Volatile private var magZ = 0.0
    @Volatile private var magAccuracy = "medium"
    @Volatile private var headingDeg = 0.0

    fun start() {
        val magSensor = sensorManager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)
        if (magSensor != null) {
            sensorManager.registerListener(this, magSensor, SensorManager.SENSOR_DELAY_UI)
        }
    }

    override fun close() {
        sensorManager.unregisterListener(this)
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (event.sensor.type == Sensor.TYPE_MAGNETIC_FIELD) {
            magX = event.values[0].toDouble()
            magY = event.values[1].toDouble()
            magZ = event.values[2].toDouble()
            val rawHeading = Math.toDegrees(atan2(magY, magX))
            headingDeg = ((rawHeading % 360.0) + 360.0) % 360.0
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {
        magAccuracy = when (accuracy) {
            SensorManager.SENSOR_STATUS_ACCURACY_HIGH -> "high"
            SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM -> "medium"
            SensorManager.SENSOR_STATUS_ACCURACY_LOW -> "low"
            else -> "unreliable"
        }
    }

    fun buildCompassAlignment(): CompassNorthAlignment {
        val offset = if (headingDeg > 180.0) headingDeg - 360.0 else headingDeg
        return CompassNorthAlignment(
            trueNorthOffsetDeg = offset.coerceIn(-180.0, 180.0),
            magneticDeclinationDeg = 0.0,
            accuracyDeg = when (magAccuracy) {
                "high" -> 3.0
                "medium" -> 8.0
                "low" -> 15.0
                else -> 30.0
            },
            calibrated = magAccuracy == "high" || magAccuracy == "medium"
        )
    }

    fun captureSample(position: Vector3, timestampNs: Long): SensorSample {
        return SensorSample(
            timestampNs = timestampNs.coerceAtLeast(0L),
            position = position,
            magnetometer = MagnetometerReading(
                xUt = magX,
                yUt = magY,
                zUt = magZ,
                headingDeg = headingDeg.coerceIn(0.0, 360.0),
                accuracy = magAccuracy
            ),
            cellular = readCellularSignal(),
            wifi = readWifiSignal()
        )
    }

    @SuppressLint("MissingPermission")
    private fun readCellularSignal(): CellularReading? {
        val hasPerm = ContextCompat.checkSelfPermission(
            context,
            android.Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasPerm) return null

        return try {
            val cells = telephonyManager.allCellInfo ?: return null
            val registered = cells.firstOrNull { it.isRegistered } ?: cells.firstOrNull() ?: return null
            when {
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && registered is CellInfoNr -> {
                    val ss = registered.cellSignalStrength as CellSignalStrengthNr
                    val rsrp = ss.ssRsrp.takeIf { it != Int.MAX_VALUE }?.toDouble() ?: -95.0
                    val rsrq = ss.ssRsrq.takeIf { it != Int.MAX_VALUE }?.toDouble()
                    val sinr = ss.ssSinr.takeIf { it != Int.MAX_VALUE }?.toDouble()
                    CellularReading(
                        networkType = "5G_SA",
                        carrier = telephonyManager.networkOperatorName.takeIf { it.isNotBlank() },
                        rsrpDbm = rsrp.coerceIn(-160.0, -20.0),
                        rsrqDb = rsrq?.coerceIn(-40.0, 5.0),
                        sinrDb = sinr?.coerceIn(-30.0, 60.0)
                    )
                }
                registered is CellInfoLte -> {
                    val ss = registered.cellSignalStrength
                    val rsrp = ss.rsrp.takeIf { it != Int.MAX_VALUE }?.toDouble() ?: -95.0
                    val rsrq = ss.rsrq.takeIf { it != Int.MAX_VALUE }?.toDouble()
                    val sinr = ss.rssnr.takeIf { it != Int.MAX_VALUE }?.toDouble()
                    CellularReading(
                        networkType = "4G_LTE",
                        carrier = telephonyManager.networkOperatorName.takeIf { it.isNotBlank() },
                        rsrpDbm = rsrp.coerceIn(-160.0, -20.0),
                        rsrqDb = rsrq?.coerceIn(-40.0, 5.0),
                        sinrDb = sinr?.coerceIn(-30.0, 60.0)
                    )
                }
                else -> null
            }
        } catch (_: Exception) {
            null
        }
    }

    @Suppress("DEPRECATION")
    private fun readWifiSignal(): WifiReading? {
        val hasWifiPerm = ContextCompat.checkSelfPermission(
            context,
            android.Manifest.permission.ACCESS_WIFI_STATE
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasWifiPerm) return null

        return try {
            val info = wifiManager.connectionInfo ?: return null
            if (info.rssi <= -127) return null
            WifiReading(
                ssidHash = info.ssid?.let { "sha256:${sha256Short(it)}" },
                bssidHash = info.bssid?.let { "sha256:${sha256Short(it)}" },
                rssiDbm = info.rssi.toDouble().coerceIn(-120.0, 0.0),
                frequencyMhz = info.frequency.takeIf { it in 2400..7200 },
                linkSpeedMbps = info.linkSpeed.takeIf { it > 0 }?.toDouble()
            )
        } catch (_: Exception) {
            null
        }
    }

    private fun sha256Short(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return digest.take(8).joinToString("") { "%02x".format(it) }
    }
}
