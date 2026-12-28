package com.inmo3d.capture.data.api

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.util.concurrent.TimeUnit

class Inmo3dApiClient(
    private val baseApiUrl: String,
    private val tokenProvider: () -> String?,
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(120, TimeUnit.SECONDS)
        .build()
) {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = false
    }
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private fun apiUrl(path: String): String =
        "${baseApiUrl.trimEnd('/')}/${path.trimStart('/')}"

    private fun sanitizeError(message: String): String =
        message.replace(Regex("(https?://[^\\s?]+)\\?[^\\s\"']+"), "$1?[REDACTED]")

    private fun requireBearerToken(): String =
        tokenProvider()?.takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("No hay token de sesión activo")

    suspend fun getAuthMe(): AuthMeResponse = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url(apiUrl("/api/auth/me"))
            .addHeader("Authorization", "Bearer ${requireBearerToken()}")
            .get()
            .build()

        httpClient.newCall(request).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IllegalStateException("Error verificando perfil (HTTP ${resp.code})")
            }
            json.decodeFromString<AuthMeResponse>(raw)
        }
    }

    suspend fun presignUploads(payload: PresignUploadRequest): PresignUploadResponse =
        withContext(Dispatchers.IO) {
            val body = json.encodeToString(payload).toRequestBody(jsonMediaType)
            val request = Request.Builder()
                .url(apiUrl("/api/uploads/presign"))
                .addHeader("Authorization", "Bearer ${requireBearerToken()}")
                .post(body)
                .build()

            httpClient.newCall(request).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    throw IllegalStateException("Error solicitando URLs firmadas (HTTP ${resp.code}): ${sanitizeError(raw.take(240))}")
                }
                json.decodeFromString<PresignUploadResponse>(raw)
            }
        }

    /**
     * Uploads a local file directly to an S3-compatible presigned PUT URL.
     * SECURITY: Never attaches the Supabase JWT `Authorization` header to S3 URLs.
     */
    suspend fun uploadFileToPresignedUrl(
        presignedUrl: String,
        file: File,
        contentType: String
    ) = withContext(Dispatchers.IO) {
        require(presignedUrl.startsWith("https://") || presignedUrl.startsWith("http://")) {
            "URL firmada inválida"
        }
        val request = Request.Builder()
            .url(presignedUrl)
            .put(file.asRequestBody(contentType.toMediaType()))
            .addHeader("Content-Type", contentType)
            .build()

        httpClient.newCall(request).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IllegalStateException(
                    "Error subiendo ${file.name} (HTTP ${resp.code})"
                )
            }
        }
    }

    suspend fun completeUpload(payload: CompleteUploadRequest): CompleteUploadResponse =
        withContext(Dispatchers.IO) {
            val body = json.encodeToString(payload).toRequestBody(jsonMediaType)
            val request = Request.Builder()
                .url(apiUrl("/api/uploads/complete"))
                .addHeader("Authorization", "Bearer ${requireBearerToken()}")
                .post(body)
                .build()

            httpClient.newCall(request).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (resp.code != 200 && resp.code != 202) {
                    throw IllegalStateException(
                        "Error cerrando subida (HTTP ${resp.code}): ${sanitizeError(raw.take(240))}"
                    )
                }
                json.decodeFromString<CompleteUploadResponse>(raw)
            }
        }
}
