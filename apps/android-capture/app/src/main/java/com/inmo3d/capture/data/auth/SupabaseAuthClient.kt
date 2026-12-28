package com.inmo3d.capture.data.auth

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

@Serializable
data class SupabaseTokenResponse(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("expires_in") val expiresIn: Long = 3600
)

@Serializable
private data class PasswordGrantRequest(
    val email: String,
    val password: String
)

@Serializable
private data class RefreshGrantRequest(
    @SerialName("refresh_token") val refreshToken: String
)

class SupabaseAuthClient(
    private val supabaseUrl: String,
    private val anonKey: String,
    private val tokenStore: TokenStore,
    private val httpClient: OkHttpClient = OkHttpClient()
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    suspend fun signInWithEmail(email: String, password: String): Result<SupabaseTokenResponse> =
        withContext(Dispatchers.IO) {
            runCatching {
                val base = supabaseUrl.trimEnd('/')
                val body = json.encodeToString(PasswordGrantRequest(email.trim(), password))
                    .toRequestBody(jsonMediaType)
                val request = Request.Builder()
                    .url("$base/auth/v1/token?grant_type=password")
                    .addHeader("apikey", anonKey)
                    .post(body)
                    .build()

                httpClient.newCall(request).execute().use { resp ->
                    val raw = resp.body?.string().orEmpty()
                    if (!resp.isSuccessful) {
                        throw IllegalStateException("Credenciales inválidas (HTTP ${resp.code})")
                    }
                    val parsed = json.decodeFromString<SupabaseTokenResponse>(raw)
                    tokenStore.saveSession(parsed.accessToken, parsed.refreshToken, email.trim())
                    parsed
                }
            }
        }

    suspend fun refreshSession(): Result<SupabaseTokenResponse> = withContext(Dispatchers.IO) {
        runCatching {
            val refresh = tokenStore.getRefreshToken()
                ?: throw IllegalStateException("No hay sesión para renovar")
            val email = tokenStore.getUserEmail().orEmpty()
            val base = supabaseUrl.trimEnd('/')
            val body = json.encodeToString(RefreshGrantRequest(refresh))
                .toRequestBody(jsonMediaType)
            val request = Request.Builder()
                .url("$base/auth/v1/token?grant_type=refresh_token")
                .addHeader("apikey", anonKey)
                .post(body)
                .build()

            httpClient.newCall(request).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    tokenStore.clearSession()
                    throw IllegalStateException("Sesión expirada (HTTP ${resp.code})")
                }
                val parsed = json.decodeFromString<SupabaseTokenResponse>(raw)
                tokenStore.saveSession(parsed.accessToken, parsed.refreshToken, email)
                parsed
            }
        }
    }

    fun signOut() {
        tokenStore.clearSession()
    }
}
