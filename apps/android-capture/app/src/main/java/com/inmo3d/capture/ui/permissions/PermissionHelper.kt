package com.inmo3d.capture.ui.permissions

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat

data class PermissionSnapshot(
    val camera: Boolean,
    val audio: Boolean,
    val location: Boolean,
    val phoneState: Boolean,
    val notifications: Boolean
) {
    val allCoreGranted: Boolean
        get() = camera && audio && location && phoneState

    val missingCount: Int
        get() = listOf(camera, audio, location, phoneState).count { !it }
}

object PermissionHelper {
    fun requiredPermissions(): Array<String> {
        val list = mutableListOf(
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.READ_PHONE_STATE
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            list.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        return list.toTypedArray()
    }

    fun checkSnapshot(context: Context): PermissionSnapshot {
        fun granted(perm: String): Boolean =
            ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED

        val notifGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            granted(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            true
        }

        return PermissionSnapshot(
            camera = granted(Manifest.permission.CAMERA),
            audio = granted(Manifest.permission.RECORD_AUDIO),
            location = granted(Manifest.permission.ACCESS_FINE_LOCATION),
            phoneState = granted(Manifest.permission.READ_PHONE_STATE),
            notifications = notifGranted
        )
    }

    fun openAppSettings(context: Context) {
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", context.packageName, null)
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }
}
