import { createHash } from 'node:crypto';
import type {
  MigrateTenantRequest,
  MigrationStatusResponse,
  MigrationSyncSummary,
  TenantRecord,
} from '@inmo3d/shared';
import {
  createStorageAdapter,
  getProviderById,
  resolveProviderForTenant,
} from '@/lib/providers/provider-resolver';
import { normalizeEtag } from '@/lib/providers/storage-s3-adapter';
import type { IStorageAdapter } from '@/lib/providers/types';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { ApiError } from '@/lib/supabase/errors';
import { runWithConcurrency } from '@/lib/utils/concurrency';

function isMultipartEtag(etag: string | null): boolean {
  return Boolean(etag && etag.includes('-'));
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Copies every historical object under `tenants/{tenantId}/` from source to target,
 * verifying integrity via normalized ETag (and SHA-256 fallback for multipart ETags).
 */
export async function syncTenantStorageObjects(
  sourceAdapter: IStorageAdapter,
  targetAdapter: IStorageAdapter,
  tenantId: string,
  options?: { maxConcurrency?: number }
): Promise<MigrationSyncSummary> {
  const prefix = `tenants/${tenantId}/`;
  const sourceObjects = await sourceAdapter.listObjects(prefix);
  const maxConcurrency = Math.max(1, Math.min(options?.maxConcurrency ?? 4, 16));

  const summary: MigrationSyncSummary = {
    total_objects: sourceObjects.length,
    copied: 0,
    skipped_verified: 0,
    failed: 0,
    bytes_transferred: 0,
    errors: [],
  };

  const processOne = async (index: number): Promise<void> => {
    const obj = sourceObjects[index];
    if (!obj) return;

    try {
      const sourceEtag = normalizeEtag(obj.etag);
      const targetHead = await targetAdapter.headObject(obj.key);

      if (
        targetHead &&
        targetHead.size === obj.size &&
        sourceEtag &&
        targetHead.etag &&
        !isMultipartEtag(sourceEtag) &&
        !isMultipartEtag(targetHead.etag) &&
        sourceEtag === normalizeEtag(targetHead.etag)
      ) {
        summary.skipped_verified += 1;
        return;
      }

      const sourceData = await sourceAdapter.getObjectBytes(obj.key);
      const putResult = await targetAdapter.putObject(
        obj.key,
        sourceData.body,
        sourceData.contentType ?? 'application/octet-stream'
      );

      const uploadedEtag = normalizeEtag(putResult.etag);
      const effectiveSourceEtag = normalizeEtag(sourceData.etag) ?? sourceEtag;

      if (
        effectiveSourceEtag &&
        uploadedEtag &&
        !isMultipartEtag(effectiveSourceEtag) &&
        !isMultipartEtag(uploadedEtag)
      ) {
        if (effectiveSourceEtag !== uploadedEtag) {
          throw new Error(
            `ETag mismatch after upload (source=${effectiveSourceEtag}, target=${uploadedEtag})`
          );
        }
      } else {
        // Fallback byte-level SHA-256 verification when either side uses multipart ETags
        const targetVerify = await targetAdapter.getObjectBytes(obj.key);
        const sourceHash = sha256Hex(sourceData.body);
        const targetHash = sha256Hex(targetVerify.body);
        if (sourceHash !== targetHash || targetVerify.size !== sourceData.size) {
          throw new Error('SHA-256 checksum or size mismatch after upload');
        }
      }

      summary.copied += 1;
      summary.bytes_transferred += sourceData.body.byteLength;
    } catch (error: unknown) {
      summary.failed += 1;
      summary.errors.push({
        key: obj.key,
        reason: error instanceof Error ? error.message : 'Unknown sync error',
      });
    }
  };

  await runWithConcurrency(sourceObjects, maxConcurrency, async (_, idx) => {
    await processOne(idx);
  });

  return summary;
}

export function buildMigrationStatusResponse(tenant: TenantRecord): MigrationStatusResponse {
  const rollbackAvailable =
    tenant.migration_status === 'grace_period' &&
    Boolean(tenant.migration_grace_until) &&
    new Date(tenant.migration_grace_until!).getTime() > Date.now();

  return {
    tenant_id: tenant.id,
    migration_status: tenant.migration_status,
    storage_provider_override_id: tenant.storage_provider_override_id,
    target_storage_provider_id: tenant.target_storage_provider_id,
    previous_storage_provider_id: tenant.previous_storage_provider_id,
    migration_grace_until: tenant.migration_grace_until,
    rollback_available: rollbackAvailable,
    sync_summary: tenant.migration_metadata_json?.sync_summary ?? null,
    metadata: (tenant.migration_metadata_json ?? {}) as Record<string, unknown>,
  };
}

async function fetchTenantOrThrow(tenantId: string): Promise<TenantRecord> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.from('tenants').select('*').eq('id', tenantId).single();
  if (error || !data) {
    throw new ApiError(404, 'TENANT_NOT_FOUND', `Tenant ${tenantId} not found`);
  }
  return data as TenantRecord;
}

async function runSyncPhase(
  tenant: TenantRecord,
  maxConcurrency: number
): Promise<TenantRecord> {
  const admin = getSupabaseAdminClient();
  if (!tenant.target_storage_provider_id) {
    throw new ApiError(409, 'MISSING_TARGET_PROVIDER', 'Tenant has no target_storage_provider_id');
  }

  const { provider: sourceProvider } = await resolveProviderForTenant(tenant, 'storage_s3');
  const targetProvider = await getProviderById(tenant.target_storage_provider_id);

  await admin
    .from('tenants')
    .update({ migration_status: 'syncing' })
    .eq('id', tenant.id);

  let summary: MigrationSyncSummary;
  try {
    const sourceAdapter = await createStorageAdapter(sourceProvider);
    const targetAdapter = await createStorageAdapter(targetProvider);
    summary = await syncTenantStorageObjects(sourceAdapter, targetAdapter, tenant.id, {
      maxConcurrency,
    });
  } catch (err) {
    // Recover from `syncing` so the tenant is never permanently stuck
    const reason = err instanceof Error ? err.message : 'Unexpected sync failure';
    await admin
      .from('tenants')
      .update({
        migration_status: 'dual_write',
        migration_metadata_json: {
          ...(tenant.migration_metadata_json ?? {}),
          source_provider_id: sourceProvider.id,
          last_sync_at: new Date().toISOString(),
          last_sync_error: reason,
        },
      })
      .eq('id', tenant.id);
    throw err;
  }

  const nextStatus = summary.failed === 0 ? 'shadow_ready' : 'dual_write';
  const nextMetadata = {
    ...(tenant.migration_metadata_json ?? {}),
    source_provider_id: sourceProvider.id,
    last_sync_at: new Date().toISOString(),
    sync_summary: summary,
  };

  const { data: updated, error } = await admin
    .from('tenants')
    .update({
      migration_status: nextStatus,
      migration_metadata_json: nextMetadata,
    })
    .eq('id', tenant.id)
    .select('*')
    .single();

  if (error || !updated) {
    throw new ApiError(500, 'MIGRATION_UPDATE_FAILED', error?.message ?? 'Failed to update tenant');
  }

  return updated as TenantRecord;
}

/**
 * Orchestrates the mirror migration state machine for a tenant:
 * idle -> dual_write -> syncing -> shadow_ready -> grace_period -> idle (finalize)
 *                                               \-> rollback (within grace window)
 */
export async function executeMigrationAction(
  tenantId: string,
  payload: MigrateTenantRequest
): Promise<MigrationStatusResponse> {
  const admin = getSupabaseAdminClient();
  const tenant = await fetchTenantOrThrow(tenantId);

  switch (payload.action) {
    case 'start_dual_write': {
      if (tenant.migration_status !== 'idle') {
        throw new ApiError(
          409,
          'INVALID_MIGRATION_TRANSITION',
          `Cannot start dual_write from status "${tenant.migration_status}"`
        );
      }

      const targetProvider = await getProviderById(payload.target_storage_provider_id);
      if (targetProvider.type !== 'storage_s3') {
        throw new ApiError(
          400,
          'INVALID_TARGET_PROVIDER',
          'Target provider must be of type storage_s3'
        );
      }
      if (!targetProvider.is_verified) {
        throw new ApiError(
          409,
          'TARGET_PROVIDER_NOT_VERIFIED',
          'Target storage provider must pass the isolated sandbox test before migration'
        );
      }

      const { provider: activeProvider } = await resolveProviderForTenant(tenant, 'storage_s3');
      if (activeProvider.id === targetProvider.id) {
        throw new ApiError(
          409,
          'SAME_SOURCE_AND_TARGET',
          'Target storage provider is already the active provider for this tenant'
        );
      }

      const { data: dualWriteTenant, error } = await admin
        .from('tenants')
        .update({
          migration_status: 'dual_write',
          target_storage_provider_id: targetProvider.id,
          migration_grace_until: null,
          migration_metadata_json: {
            ...(tenant.migration_metadata_json ?? {}),
            started_at: new Date().toISOString(),
            source_provider_id: activeProvider.id,
          },
        })
        .eq('id', tenant.id)
        .select('*')
        .single();

      if (error || !dualWriteTenant) {
        throw new ApiError(
          500,
          'MIGRATION_UPDATE_FAILED',
          error?.message ?? 'Failed to start dual_write'
        );
      }

      if (payload.auto_sync) {
        const synced = await runSyncPhase(dualWriteTenant as TenantRecord, 4);
        return buildMigrationStatusResponse(synced);
      }

      return buildMigrationStatusResponse(dualWriteTenant as TenantRecord);
    }

    case 'sync': {
      if (tenant.migration_status !== 'dual_write' && tenant.migration_status !== 'shadow_ready') {
        throw new ApiError(
          409,
          'INVALID_MIGRATION_TRANSITION',
          `Cannot sync from status "${tenant.migration_status}"`
        );
      }
      const synced = await runSyncPhase(tenant, payload.max_concurrency);
      return buildMigrationStatusResponse(synced);
    }

    case 'cutover': {
      if (tenant.migration_status !== 'shadow_ready') {
        throw new ApiError(
          409,
          'INVALID_MIGRATION_TRANSITION',
          `Cannot cutover from status "${tenant.migration_status}" (expected "shadow_ready")`
        );
      }
      const { data, error } = await admin.rpc('execute_tenant_storage_cutover', {
        p_tenant_id: tenant.id,
        p_grace_days: payload.grace_days,
      });

      if (error || !data) {
        throw new ApiError(409, 'CUTOVER_FAILED', error?.message ?? 'Atomic cutover RPC failed');
      }
      return buildMigrationStatusResponse(data as TenantRecord);
    }

    case 'rollback': {
      if (tenant.migration_status !== 'grace_period') {
        throw new ApiError(
          409,
          'INVALID_MIGRATION_TRANSITION',
          `Cannot rollback from status "${tenant.migration_status}" (expected "grace_period")`
        );
      }
      const { data, error } = await admin.rpc('execute_tenant_storage_rollback', {
        p_tenant_id: tenant.id,
        p_next_status: payload.target_status,
      });

      if (error || !data) {
        throw new ApiError(409, 'ROLLBACK_FAILED', error?.message ?? 'Atomic rollback RPC failed');
      }
      return buildMigrationStatusResponse(data as TenantRecord);
    }

    case 'finalize': {
      if (tenant.migration_status !== 'grace_period') {
        throw new ApiError(
          409,
          'INVALID_MIGRATION_TRANSITION',
          `Cannot finalize from status "${tenant.migration_status}" (expected "grace_period")`
        );
      }
      const { data, error } = await admin
        .from('tenants')
        .update({
          migration_status: 'idle',
          target_storage_provider_id: null,
          previous_storage_provider_id: null,
          migration_grace_until: null,
          migration_metadata_json: {
            ...(tenant.migration_metadata_json ?? {}),
            finalized_at: new Date().toISOString(),
          },
        })
        .eq('id', tenant.id)
        .select('*')
        .single();

      if (error || !data) {
        throw new ApiError(500, 'FINALIZE_FAILED', error?.message ?? 'Failed to finalize migration');
      }
      return buildMigrationStatusResponse(data as TenantRecord);
    }

    case 'abort': {
      if (
        tenant.migration_status === 'idle' ||
        tenant.migration_status === 'grace_period'
      ) {
        throw new ApiError(
          409,
          'INVALID_MIGRATION_TRANSITION',
          `Cannot abort from status "${tenant.migration_status}" (use rollback during grace_period)`
        );
      }
      const { data, error } = await admin
        .from('tenants')
        .update({
          migration_status: 'idle',
          target_storage_provider_id: null,
          migration_grace_until: null,
        })
        .eq('id', tenant.id)
        .select('*')
        .single();

      if (error || !data) {
        throw new ApiError(500, 'ABORT_FAILED', error?.message ?? 'Failed to abort migration');
      }
      return buildMigrationStatusResponse(data as TenantRecord);
    }
  }
}
