import { NextResponse } from 'next/server';
import {
  aiLlmConfigSchema,
  computeGpuConfigSchema,
  computeProviderQuotaMetrics,
  storageS3ConfigSchema,
  storageS3SecretSchema,
  tokenSecretSchema,
  updateProviderSchema,
  type InfrastructureProviderRecord,
} from '@inmo3d/shared';
import { canPromoteOrAssignProvider } from '@/lib/auth/permissions';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/lib/supabase/auth';
import { ApiError, assertUuid, handleApiError, parseJsonBody } from '@/lib/supabase/errors';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const { id } = await context.params;
    assertUuid(id, 'provider_id');
    const payload = updateProviderSchema.parse(await parseJsonBody(request));
    const admin = getSupabaseAdminClient();

    const { data: existingRaw, error: fetchError } = await admin
      .from('infrastructure_providers')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError || !existingRaw) {
      throw new ApiError(404, 'PROVIDER_NOT_FOUND', `Provider ${id} not found`);
    }

    const existing = existingRaw as InfrastructureProviderRecord;
    const updates: Record<string, unknown> = {};
    let credentialsOrConfigChanged = false;

    if (payload.name !== undefined) {
      updates.name = payload.name;
    }

    if (payload.config_json !== undefined) {
      const schema =
        existing.type === 'storage_s3'
          ? storageS3ConfigSchema
          : existing.type === 'compute_gpu'
            ? computeGpuConfigSchema
            : aiLlmConfigSchema;
      updates.config_json = schema.parse(payload.config_json);
      credentialsOrConfigChanged = true;
    }

    if (payload.secrets !== undefined) {
      const secretSchema =
        existing.type === 'storage_s3' ? storageS3SecretSchema : tokenSecretSchema;
      const validatedSecret = secretSchema.parse(payload.secrets);
      const serialized = JSON.stringify(validatedSecret);

      if (existing.vault_secret_id) {
        const { error: vaultError } = await admin.rpc('update_provider_secret', {
          p_secret_id: existing.vault_secret_id,
          p_secret: serialized,
        });
        if (vaultError) {
          throw new ApiError(500, 'VAULT_UPDATE_FAILED', vaultError.message);
        }
      } else {
        const secretName = `provider_${existing.type}_${existing.id}_${Date.now()}`;
        const { data: newSecretId, error: vaultError } = await admin.rpc('store_provider_secret', {
          p_name: secretName,
          p_secret: serialized,
          p_description: `Credentials for ${existing.type} provider "${existing.name}"`,
        });
        if (vaultError || !newSecretId) {
          throw new ApiError(500, 'VAULT_STORE_FAILED', vaultError?.message ?? 'Vault error');
        }
        updates.vault_secret_id = newSecretId;
      }

      credentialsOrConfigChanged = true;
    }

    if (credentialsOrConfigChanged) {
      updates.is_verified = false;
      updates.is_global_default = false;
    }

    if (payload.is_global_default === true) {
      if (credentialsOrConfigChanged || !canPromoteOrAssignProvider(existing)) {
        throw new ApiError(
          409,
          'PROVIDER_NOT_VERIFIED',
          'Debes ejecutar y aprobar la prueba aislada (Sandbox) antes de marcar este proveedor como Global Default'
        );
      }

      // Demote previous default for this provider type
      await admin
        .from('infrastructure_providers')
        .update({ is_global_default: false })
        .eq('type', existing.type)
        .eq('is_global_default', true);

      updates.is_global_default = true;
    } else if (payload.is_global_default === false) {
      updates.is_global_default = false;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({
        provider: {
          ...existing,
          has_secret: Boolean(existing.vault_secret_id),
          vault_secret_id: null,
          quota_metrics: computeProviderQuotaMetrics(existing),
        },
      });
    }

    const { data: updatedRaw, error: updateError } = await admin
      .from('infrastructure_providers')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (updateError || !updatedRaw) {
      throw new ApiError(
        500,
        'PROVIDER_UPDATE_FAILED',
        updateError?.message ?? 'Failed to update provider'
      );
    }

    const updated = updatedRaw as InfrastructureProviderRecord;
    return NextResponse.json({
      provider: {
        ...updated,
        has_secret: Boolean(updated.vault_secret_id),
        vault_secret_id: null,
        quota_metrics: computeProviderQuotaMetrics(updated),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const { id } = await context.params;
    assertUuid(id, 'provider_id');
    const admin = getSupabaseAdminClient();

    const { data: existing, error: fetchError } = await admin
      .from('infrastructure_providers')
      .select('id, is_global_default, vault_secret_id')
      .eq('id', id)
      .single();

    if (fetchError || !existing) {
      throw new ApiError(404, 'PROVIDER_NOT_FOUND', `Provider ${id} not found`);
    }

    if (existing.is_global_default) {
      throw new ApiError(
        409,
        'CANNOT_DELETE_DEFAULT_PROVIDER',
        'No puedes eliminar el proveedor Global Default activo. Asigna otro primero.'
      );
    }

    // Prevent deleting a provider actively referenced by any tenant or migration
    const { count: refCount, error: refError } = await admin
      .from('tenants')
      .select('id', { count: 'exact', head: true })
      .or(
        `storage_provider_override_id.eq.${id},compute_provider_override_id.eq.${id},ai_provider_override_id.eq.${id},target_storage_provider_id.eq.${id},previous_storage_provider_id.eq.${id}`
      );

    if (refError) {
      throw new ApiError(500, 'PROVIDER_REF_CHECK_FAILED', refError.message);
    }
    if ((refCount ?? 0) > 0) {
      throw new ApiError(
        409,
        'PROVIDER_IN_USE',
        `No puedes eliminar este proveedor porque está referenciado por ${refCount} inmobiliaria(s) o migración activa.`
      );
    }

    const { error: deleteError } = await admin
      .from('infrastructure_providers')
      .delete()
      .eq('id', id);

    if (deleteError) {
      throw new ApiError(500, 'PROVIDER_DELETE_FAILED', deleteError.message);
    }

    // Clean up orphaned Vault secret
    if (existing.vault_secret_id) {
      const { error: vaultDelErr } = await admin.rpc('delete_provider_secret', {
        p_secret_id: existing.vault_secret_id,
      });
      if (vaultDelErr) {
        console.error('[PROVIDER_DELETE] Vault secret cleanup failed:', vaultDelErr.message);
      }
    }

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
