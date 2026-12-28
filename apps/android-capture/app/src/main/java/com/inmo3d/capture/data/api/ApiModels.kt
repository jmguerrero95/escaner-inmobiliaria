package com.inmo3d.capture.data.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class AuthUserDto(
    val id: String,
    val email: String? = null
)

@Serializable
data class AuthProfileDto(
    val id: String,
    @SerialName("tenant_id") val tenantId: String? = null,
    val role: String,
    @SerialName("full_name") val fullName: String? = null
)

@Serializable
data class AuthTenantDto(
    val id: String,
    val name: String,
    val slug: String,
    val plan: String,
    val status: String,
    @SerialName("max_active_properties") val maxActiveProperties: Int
)

@Serializable
data class AuthMeResponse(
    val user: AuthUserDto,
    val profile: AuthProfileDto,
    val tenant: AuthTenantDto? = null,
    @SerialName("active_properties_count") val activePropertiesCount: Int = 0
)

@Serializable
data class UploadFileItemRequest(
    @SerialName("relative_subpath") val relativeSubpath: String,
    @SerialName("content_type") val contentType: String,
    @SerialName("size_bytes") val sizeBytes: Long
)

@Serializable
data class PresignUploadRequest(
    @SerialName("property_id") val propertyId: String? = null,
    val title: String? = null,
    val slug: String? = null,
    val files: List<UploadFileItemRequest>
)

@Serializable
data class PresignedTargetFileDto(
    @SerialName("relative_subpath") val relativeSubpath: String,
    @SerialName("storage_key") val storageKey: String,
    @SerialName("upload_url") val uploadUrl: String,
    @SerialName("content_type") val contentType: String,
    @SerialName("expires_in_seconds") val expiresInSeconds: Int
)

@Serializable
data class PresignProviderBundleDto(
    @SerialName("provider_id") val providerId: String,
    @SerialName("provider_name") val providerName: String,
    val bucket: String,
    val files: List<PresignedTargetFileDto>
)

@Serializable
data class PresignUploadResponse(
    @SerialName("property_id") val propertyId: String,
    @SerialName("base_relative_path") val baseRelativePath: String,
    @SerialName("dual_write") val dualWrite: Boolean,
    @SerialName("migration_status") val migrationStatus: String,
    val primary: PresignProviderBundleDto,
    val mirror: PresignProviderBundleDto? = null
)

@Serializable
data class CompleteUploadRequest(
    @SerialName("property_id") val propertyId: String,
    @SerialName("expected_files") val expectedFiles: List<String>,
    @SerialName("cleanup_raw_on_complete") val cleanupRawOnComplete: Boolean = true,
    @SerialName("feature_flags") val featureFlags: Map<String, Boolean>? = null
)

@Serializable
data class CompleteUploadResponse(
    @SerialName("job_id") val jobId: String,
    @SerialName("property_id") val propertyId: String,
    val status: String,
    val dispatched: Boolean = false,
    @SerialName("verified_files") val verifiedFiles: Int = 0
)
