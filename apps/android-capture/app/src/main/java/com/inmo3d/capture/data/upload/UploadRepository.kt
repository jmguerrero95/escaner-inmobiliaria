package com.inmo3d.capture.data.upload

import com.inmo3d.capture.data.api.CompleteUploadRequest
import com.inmo3d.capture.data.api.CompleteUploadResponse
import com.inmo3d.capture.data.api.Inmo3dApiClient
import com.inmo3d.capture.data.api.PresignUploadRequest
import com.inmo3d.capture.data.api.UploadFileItemRequest
import java.io.File

data class UploadProgress(
    val uploadedUnits: Int,
    val totalUnits: Int,
    val dualWrite: Boolean,
    val currentFile: String
) {
    val fraction: Float
        get() = if (totalUnits <= 0) 0f else (uploadedUnits.toFloat() / totalUnits.toFloat()).coerceIn(0f, 1f)
}

data class UploadExecutionResult(
    val propertyId: String,
    val jobId: String,
    val dualWrite: Boolean,
    val localDeleted: Boolean,
    val completeResponse: CompleteUploadResponse
)

class UploadRepository(
    private val apiClient: Inmo3dApiClient,
    private val batchSize: Int = 80
) {
    /**
     * Uploads every asset in [packageDir] in bounded batches:
     * 1. Requests presigned PUT URLs (creates property in batch 1, reuses propertyId afterwards).
     * 2. Uploads to `primary` AND, when `dual_write == true`, also to `mirror`.
     * 3. Calls `POST /api/uploads/complete`.
     * 4. Deletes [packageDir] ONLY after confirmed 200/202 from `/api/uploads/complete`.
     */
    suspend fun uploadPackageAndComplete(
        packageDir: File,
        title: String,
        slug: String,
        existingPropertyId: String? = null,
        featureFlags: Map<String, Boolean>? = null,
        onProgress: (UploadProgress) -> Unit = {}
    ): UploadExecutionResult {
        val assets = CapturePackageBuilder.collectUploadAssets(packageDir)
        require(assets.isNotEmpty()) { "El paquete de captura está vacío" }

        val assetByPath = assets.associateBy { it.relativePath }
        val batches = assets.chunked(batchSize.coerceIn(1, 100))

        var resolvedPropertyId = existingPropertyId
        var anyDualWrite = false
        var completedUnits = 0
        var estimatedTotalUnits = assets.size

        for ((idx, batch) in batches.withIndex()) {
            val presignReq = PresignUploadRequest(
                propertyId = resolvedPropertyId,
                title = if (resolvedPropertyId == null) title else null,
                slug = if (resolvedPropertyId == null) slug else null,
                files = batch.map {
                    UploadFileItemRequest(
                        relativeSubpath = it.relativePath,
                        contentType = it.contentType,
                        sizeBytes = it.file.length().coerceAtLeast(1L)
                    )
                }
            )
            val presignResp = apiClient.presignUploads(presignReq)
            resolvedPropertyId = presignResp.propertyId

            val isBatchDualWrite = presignResp.dualWrite && presignResp.mirror != null
            if (isBatchDualWrite) {
                anyDualWrite = true
                if (idx == 0) {
                    estimatedTotalUnits = assets.size * 2
                }
            }

            // Upload to primary bucket
            for (target in presignResp.primary.files) {
                val localAsset = assetByPath[target.relativeSubpath]
                    ?: throw IllegalStateException("Archivo local no encontrado: ${target.relativeSubpath}")
                apiClient.uploadFileToPresignedUrl(
                    presignedUrl = target.uploadUrl,
                    file = localAsset.file,
                    contentType = target.contentType
                )
                completedUnits += 1
                onProgress(
                    UploadProgress(
                        uploadedUnits = completedUnits,
                        totalUnits = estimatedTotalUnits,
                        dualWrite = anyDualWrite,
                        currentFile = target.relativeSubpath
                    )
                )
            }

            // Upload to mirror bucket when tenant is in dual_write migration mode
            val mirrorBundle = presignResp.mirror
            if (isBatchDualWrite && mirrorBundle != null) {
                for (target in mirrorBundle.files) {
                    val localAsset = assetByPath[target.relativeSubpath]
                        ?: throw IllegalStateException("Archivo local no encontrado: ${target.relativeSubpath}")
                    apiClient.uploadFileToPresignedUrl(
                        presignedUrl = target.uploadUrl,
                        file = localAsset.file,
                        contentType = target.contentType
                    )
                    completedUnits += 1
                    onProgress(
                        UploadProgress(
                            uploadedUnits = completedUnits,
                            totalUnits = estimatedTotalUnits,
                            dualWrite = true,
                            currentFile = "${target.relativeSubpath} (espejo)"
                        )
                    )
                }
            }
        }

        val finalPropertyId = resolvedPropertyId
            ?: throw IllegalStateException("No se obtuvo property_id del backend")

        val completeResp = apiClient.completeUpload(
            CompleteUploadRequest(
                propertyId = finalPropertyId,
                expectedFiles = assets.map { it.relativePath },
                cleanupRawOnComplete = true,
                featureFlags = featureFlags
            )
        )

        // CRITICAL RULE: Only delete local temporary capture after confirmed 200/202 from /complete
        val deleted = packageDir.deleteRecursively()

        return UploadExecutionResult(
            propertyId = finalPropertyId,
            jobId = completeResp.jobId,
            dualWrite = anyDualWrite,
            localDeleted = deleted,
            completeResponse = completeResp
        )
    }
}
