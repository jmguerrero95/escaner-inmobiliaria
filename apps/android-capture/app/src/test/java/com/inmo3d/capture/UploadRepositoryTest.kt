package com.inmo3d.capture

import com.inmo3d.capture.data.api.Inmo3dApiClient
import com.inmo3d.capture.data.upload.UploadRepository
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File
import java.nio.file.Files

class UploadRepositoryTest {

    private fun createTempPackage(): File {
        val dir = Files.createTempDirectory("inmo3d_pkg_").toFile()
        File(dir, "poses.json").writeText("{}")
        File(dir, "sensors.json").writeText("{}")
        return dir
    }

    @Test
    fun `normal upload completes and deletes local folder without leaking JWT to S3`() = runTest {
        val server = MockWebServer()
        server.start()
        try {
            val base = server.url("/").toString().trimEnd('/')
            server.enqueue(
                MockResponse().setResponseCode(200).setBody(
                    """
                    {
                      "property_id": "prop-1",
                      "base_relative_path": "tenants/t1/props/prop-1",
                      "dual_write": false,
                      "migration_status": "idle",
                      "primary": {
                        "provider_id": "prov-1",
                        "provider_name": "Primary",
                        "bucket": "b1",
                        "files": [
                          {"relative_subpath":"poses.json","storage_key":"k1","upload_url":"$base/s3/p1","content_type":"application/json","expires_in_seconds":900},
                          {"relative_subpath":"sensors.json","storage_key":"k2","upload_url":"$base/s3/p2","content_type":"application/json","expires_in_seconds":900}
                        ]
                      },
                      "mirror": null
                    }
                    """.trimIndent()
                )
            )
            server.enqueue(MockResponse().setResponseCode(200))
            server.enqueue(MockResponse().setResponseCode(200))
            server.enqueue(
                MockResponse().setResponseCode(202).setBody(
                    """{"job_id":"job-1","property_id":"prop-1","status":"processing","dispatched":true,"verified_files":2}"""
                )
            )

            val pkgDir = createTempPackage()
            val repo = UploadRepository(Inmo3dApiClient(base, { "jwt-secret" }))
            val res = repo.uploadPackageAndComplete(pkgDir, "Piso Demo", "piso-demo")

            assertFalse(res.dualWrite)
            assertEquals("job-1", res.jobId)
            assertTrue(res.localDeleted)
            assertFalse(pkgDir.exists())

            // Verify Authorization header is sent to API but NEVER to S3 presigned PUTs
            val reqPresign = server.takeRequest()
            assertEquals("Bearer jwt-secret", reqPresign.getHeader("Authorization"))
            val reqPut1 = server.takeRequest()
            assertNull(reqPut1.getHeader("Authorization"))
            val reqPut2 = server.takeRequest()
            assertNull(reqPut2.getHeader("Authorization"))
            val reqComplete = server.takeRequest()
            assertEquals("Bearer jwt-secret", reqComplete.getHeader("Authorization"))
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun `dual_write uploads to both primary and mirror and preserves folder on complete failure`() = runTest {
        val server = MockWebServer()
        server.start()
        try {
            val base = server.url("/").toString().trimEnd('/')
            server.enqueue(
                MockResponse().setResponseCode(200).setBody(
                    """
                    {
                      "property_id": "prop-2",
                      "base_relative_path": "tenants/t1/props/prop-2",
                      "dual_write": true,
                      "migration_status": "dual_write",
                      "primary": {
                        "provider_id": "prov-1",
                        "provider_name": "Primary",
                        "bucket": "b1",
                        "files": [
                          {"relative_subpath":"poses.json","storage_key":"k1","upload_url":"$base/s3/primary/p1","content_type":"application/json","expires_in_seconds":900},
                          {"relative_subpath":"sensors.json","storage_key":"k2","upload_url":"$base/s3/primary/p2","content_type":"application/json","expires_in_seconds":900}
                        ]
                      },
                      "mirror": {
                        "provider_id": "prov-2",
                        "provider_name": "Mirror",
                        "bucket": "b2",
                        "files": [
                          {"relative_subpath":"poses.json","storage_key":"k1","upload_url":"$base/s3/mirror/p1","content_type":"application/json","expires_in_seconds":900},
                          {"relative_subpath":"sensors.json","storage_key":"k2","upload_url":"$base/s3/mirror/p2","content_type":"application/json","expires_in_seconds":900}
                        ]
                      }
                    }
                    """.trimIndent()
                )
            )
            // 2 primary PUTs + 2 mirror PUTs
            repeat(4) { server.enqueue(MockResponse().setResponseCode(200)) }
            // Simulate /complete failure -> local folder MUST NOT be deleted
            server.enqueue(MockResponse().setResponseCode(500).setBody("""{"error":"boom"}"""))

            val pkgDir = createTempPackage()
            val repo = UploadRepository(Inmo3dApiClient(base, { "jwt-secret" }))
            var failed = false
            try {
                repo.uploadPackageAndComplete(pkgDir, "Dual Demo", "dual-demo")
            } catch (_: IllegalStateException) {
                failed = true
            }

            assertTrue(failed)
            assertTrue(pkgDir.exists(), "Local package MUST stay intact when /complete fails")
            assertEquals(6, server.requestCount) // 1 presign + 4 PUTs + 1 complete
            pkgDir.deleteRecursively()
        } finally {
            server.shutdown()
        }
    }
}
