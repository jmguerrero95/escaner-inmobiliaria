package com.inmo3d.capture.data.upload

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
data class UploadQueueEntry(
    val id: String,
    val title: String,
    val slug: String,
    val packageDirPath: String,
    val status: String, // queued | uploading | completed | failed
    val progress: Float = 0f,
    val dualWrite: Boolean = false,
    val currentFile: String = "",
    val jobId: String? = null,
    val errorMessage: String? = null,
    val createdAtMs: Long = System.currentTimeMillis()
)

class UploadQueueStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val _items = MutableStateFlow(load())
    val items: StateFlow<List<UploadQueueEntry>> = _items.asStateFlow()

    @Synchronized
    fun upsert(entry: UploadQueueEntry) {
        val current = _items.value.toMutableList()
        val idx = current.indexOfFirst { it.id == entry.id }
        if (idx >= 0) current[idx] = entry else current.add(0, entry)
        save(current)
        _items.value = current
    }

    @Synchronized
    fun update(id: String, transform: (UploadQueueEntry) -> UploadQueueEntry) {
        val current = _items.value.toMutableList()
        val idx = current.indexOfFirst { it.id == id }
        if (idx < 0) return
        current[idx] = transform(current[idx])
        save(current)
        _items.value = current
    }

    private fun load(): List<UploadQueueEntry> {
        val raw = prefs.getString(KEY_ITEMS, null) ?: return emptyList()
        return runCatching { json.decodeFromString<List<UploadQueueEntry>>(raw) }
            .getOrDefault(emptyList())
    }

    private fun save(list: List<UploadQueueEntry>) {
        prefs.edit().putString(KEY_ITEMS, json.encodeToString(list)).apply()
    }

    companion object {
        private const val PREFS_NAME = "inmo3d_upload_queue"
        private const val KEY_ITEMS = "entries"
    }
}
