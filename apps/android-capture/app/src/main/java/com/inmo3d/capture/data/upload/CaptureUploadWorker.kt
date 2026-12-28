package com.inmo3d.capture.data.upload

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.inmo3d.capture.BuildConfig
import com.inmo3d.capture.data.api.Inmo3dApiClient
import com.inmo3d.capture.data.auth.EncryptedTokenStore
import java.io.File
import java.util.concurrent.TimeUnit

class CaptureUploadWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val queueId = inputData.getString(KEY_QUEUE_ID) ?: return Result.failure()
        val packagePath = inputData.getString(KEY_PACKAGE_PATH) ?: return Result.failure()
        val title = inputData.getString(KEY_TITLE) ?: "Propiedad 3D"
        val slug = inputData.getString(KEY_SLUG) ?: "propiedad-${System.currentTimeMillis()}"
        val ultrasoundEnabled = inputData.getBoolean(KEY_USAR_ULTRASONIDO, false)

        val packageDir = File(packagePath)
        val queueStore = UploadQueueStore(applicationContext)
        if (!packageDir.exists()) {
            queueStore.update(queueId) {
                it.copy(status = "failed", errorMessage = "Directorio temporal no encontrado")
            }
            return Result.failure()
        }

        val tokenStore = EncryptedTokenStore(applicationContext)
        val apiClient = Inmo3dApiClient(
            baseApiUrl = BuildConfig.BASE_API_URL,
            tokenProvider = { tokenStore.getAccessToken() }
        )
        val repository = UploadRepository(apiClient)

        queueStore.update(queueId) {
            it.copy(status = "uploading", errorMessage = null)
        }

        return try {
            val result = repository.uploadPackageAndComplete(
                packageDir = packageDir,
                title = title,
                slug = slug,
                featureFlags = mapOf(
                    "usar_ultrasonido" to ultrasoundEnabled
                ),
                onProgress = { progress ->
                    queueStore.update(queueId) {
                        it.copy(
                            status = "uploading",
                            progress = progress.fraction,
                            dualWrite = progress.dualWrite,
                            currentFile = progress.currentFile
                        )
                    }
                    setProgressAsync(
                        workDataOf(
                            "progress" to progress.fraction,
                            "dual_write" to progress.dualWrite,
                            "current_file" to progress.currentFile
                        )
                    )
                }
            )

            queueStore.update(queueId) {
                it.copy(
                    status = "completed",
                    progress = 1f,
                    dualWrite = result.dualWrite,
                    jobId = result.jobId,
                    currentFile = "Completado y enviado a procesamiento",
                    errorMessage = null
                )
            }
            Result.success(workDataOf("job_id" to result.jobId))
        } catch (err: Exception) {
            val msg = err.message ?: "Error de red subiendo captura"
            queueStore.update(queueId) {
                it.copy(status = "failed", errorMessage = msg)
            }
            if (runAttemptCount < 3) Result.retry() else Result.failure(
                Data.Builder().putString("error", msg).build()
            )
        }
    }

    companion object {
        const val KEY_QUEUE_ID = "queue_id"
        const val KEY_PACKAGE_PATH = "package_path"
        const val KEY_TITLE = "title"
        const val KEY_SLUG = "slug"
        const val KEY_USAR_ULTRASONIDO = "usar_ultrasonido"

        fun enqueue(
            context: Context,
            entry: UploadQueueEntry,
            ultrasoundEnabled: Boolean
        ) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = OneTimeWorkRequestBuilder<CaptureUploadWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                .setInputData(
                    workDataOf(
                        KEY_QUEUE_ID to entry.id,
                        KEY_PACKAGE_PATH to entry.packageDirPath,
                        KEY_TITLE to entry.title,
                        KEY_SLUG to entry.slug,
                        KEY_USAR_ULTRASONIDO to ultrasoundEnabled
                    )
                )
                .build()

            WorkManager.getInstance(context).enqueueUniqueWork(
                "inmo3d_upload_${entry.id}",
                ExistingWorkPolicy.REPLACE,
                request
            )
        }
    }
}
