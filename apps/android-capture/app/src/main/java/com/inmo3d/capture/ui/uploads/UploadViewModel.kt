package com.inmo3d.capture.ui.uploads

import android.content.Context
import androidx.lifecycle.ViewModel
import com.inmo3d.capture.data.upload.CaptureUploadWorker
import com.inmo3d.capture.data.upload.UploadQueueEntry
import com.inmo3d.capture.data.upload.UploadQueueStore
import kotlinx.coroutines.flow.StateFlow

class UploadViewModel(
    private val queueStore: UploadQueueStore
) : ViewModel() {
    val entries: StateFlow<List<UploadQueueEntry>> = queueStore.items

    fun retry(context: Context, entry: UploadQueueEntry, ultrasoundEnabled: Boolean) {
        queueStore.update(entry.id) {
            it.copy(status = "queued", errorMessage = null, progress = 0f)
        }
        CaptureUploadWorker.enqueue(context, entry, ultrasoundEnabled)
    }
}
