package com.inmo3d.capture.data.auth

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.inmo3d.capture.domain.capture.UltrasoundSelfTest
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

interface TokenStore {
    fun saveSession(accessToken: String, refreshToken: String, email: String)
    fun getAccessToken(): String?
    fun getRefreshToken(): String?
    fun getUserEmail(): String?
    fun clearSession()

    fun saveUltrasoundResult(result: UltrasoundSelfTest)
    fun getUltrasoundResult(): UltrasoundSelfTest?
}

class EncryptedTokenStore(context: Context) : TokenStore {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    private val prefs: SharedPreferences by lazy {
        val masterKey = MasterKey.Builder(context.applicationContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context.applicationContext,
            PREFS_NAME,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    override fun saveSession(accessToken: String, refreshToken: String, email: String) {
        prefs.edit()
            .putString(KEY_ACCESS_TOKEN, accessToken)
            .putString(KEY_REFRESH_TOKEN, refreshToken)
            .putString(KEY_USER_EMAIL, email)
            .apply()
    }

    override fun getAccessToken(): String? = prefs.getString(KEY_ACCESS_TOKEN, null)

    override fun getRefreshToken(): String? = prefs.getString(KEY_REFRESH_TOKEN, null)

    override fun getUserEmail(): String? = prefs.getString(KEY_USER_EMAIL, null)

    override fun clearSession() {
        prefs.edit()
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_USER_EMAIL)
            .apply()
    }

    override fun saveUltrasoundResult(result: UltrasoundSelfTest) {
        prefs.edit()
            .putString(KEY_ULTRASOUND_RESULT, json.encodeToString(result))
            .apply()
    }

    override fun getUltrasoundResult(): UltrasoundSelfTest? {
        val raw = prefs.getString(KEY_ULTRASOUND_RESULT, null) ?: return null
        return runCatching { json.decodeFromString<UltrasoundSelfTest>(raw) }.getOrNull()
    }

    companion object {
        private const val PREFS_NAME = "inmo3d_secure_store"
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_REFRESH_TOKEN = "refresh_token"
        private const val KEY_USER_EMAIL = "user_email"
        private const val KEY_ULTRASOUND_RESULT = "ultrasound_self_test"
    }
}
