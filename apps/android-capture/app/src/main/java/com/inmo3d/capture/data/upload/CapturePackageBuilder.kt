package com.inmo3d.capture.data.upload

import com.inmo3d.capture.domain.capture.PosesDocument
import com.inmo3d.capture.domain.capture.SensorsDocument
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File

data class LocalUploadAsset(
    val relativePath: String,
    val file: File,
    val contentType: String
)

object CapturePackageBuilder {
    @OptIn(ExperimentalSerializationApi::class)
    val contractJson: Json = Json {
        encodeDefaults = true
        // Omit null optional fields so strict JSON Schema properties (e.g. exposure_time_ns,
        // transform_matrix_4x4, carrier, frequency_mhz) never fail type validation with null.
        explicitNulls = false
        prettyPrint = false
    }

    fun isSafeRelativePath(path: String): Boolean {
        if (path.isBlank() || path != path.trim()) return false
        if (path.contains("://") || path.startsWith("/") || path.startsWith("\\")) return false
        if (path.contains("\\") || path.contains("..")) return false
        if (path.any { it.code < 32 || it.code == 127 }) return false
        return path.split("/").all { it.isNotEmpty() && it != "." && it != ".." }
    }

    fun writeContractFiles(
        packageDir: File,
        posesDoc: PosesDocument,
        sensorsDoc: SensorsDocument
    ) {
        if (!packageDir.exists()) packageDir.mkdirs()
        File(packageDir, "poses.json").writeText(
            contractJson.encodeToString(posesDoc),
            Charsets.UTF_8
        )
        File(packageDir, "sensors.json").writeText(
            contractJson.encodeToString(sensorsDoc),
            Charsets.UTF_8
        )
    }

    fun collectUploadAssets(packageDir: File): List<LocalUploadAsset> {
        val root = packageDir.canonicalFile
        return root.walkTopDown()
            .filter { it.isFile }
            .map { file ->
                val rel = file.canonicalFile.relativeTo(root).invariantSeparatorsPath
                require(isSafeRelativePath(rel)) { "Ruta relativa insegura: $rel" }
                LocalUploadAsset(
                    relativePath = rel,
                    file = file,
                    contentType = detectContentType(rel)
                )
            }
            .sortedBy { it.relativePath }
            .toList()
    }

    fun detectContentType(relativePath: String): String = when {
        relativePath.endsWith(".json", ignoreCase = true) -> "application/json"
        relativePath.endsWith(".jpg", ignoreCase = true) ||
            relativePath.endsWith(".jpeg", ignoreCase = true) -> "image/jpeg"
        relativePath.endsWith(".png", ignoreCase = true) -> "image/png"
        else -> "application/octet-stream"
    }
}
