import {
  aiLlmConfigSchema,
  computeGpuConfigSchema,
  storageS3ConfigSchema,
  storageS3SecretSchema,
  tokenSecretSchema,
  type InfrastructureProviderRecord,
  type ProviderType,
  type TenantRecord,
} from '@inmo3d/shared';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { ApiError } from '@/lib/supabase/errors';
import { OpenAICompatibleAiAdapter } from './ai-adapter';
import { HttpComputeAdapter } from './compute-adapter';
import { S3StorageAdapter } from './storage-s3-adapter';
import type { IAiAdapter, IComputeAdapter, IStorageAdapter } from './types';
import { readProviderSecretJson } from './vault';

export interface ResolvedProvider {
  provider: InfrastructureProviderRecord;
  source: 'tenant_override' | 'global_default';
}

export async function getProviderById(providerId: string): Promise<InfrastructureProviderRecord> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from('infrastructure_providers')
    .select('*')
    .eq('id', providerId)
    .single();

  if (error || !data) {
    throw new ApiError(404, 'PROVIDER_NOT_FOUND', `Infrastructure provider ${providerId} not found`);
  }

  return data as InfrastructureProviderRecord;
}

/**
 * Resolves the effective provider for a tenant:
 * uses tenant override if non-null, otherwise falls back to the Global Default.
 * Accepts either a tenantId or an already-loaded TenantRecord to avoid redundant queries.
 */
export async function resolveProviderForTenant(
  tenantOrId: string | TenantRecord,
  type: ProviderType
): Promise<ResolvedProvider> {
  const admin = getSupabaseAdminClient();
  let tenant: Pick<
    TenantRecord,
    'id' | 'storage_provider_override_id' | 'compute_provider_override_id' | 'ai_provider_override_id'
  >;

  if (typeof tenantOrId === 'string') {
    const { data, error: tenantError } = await admin
      .from('tenants')
      .select(
        'id, storage_provider_override_id, compute_provider_override_id, ai_provider_override_id'
      )
      .eq('id', tenantOrId)
      .single();

    if (tenantError || !data) {
      throw new ApiError(404, 'TENANT_NOT_FOUND', `Tenant ${tenantOrId} not found`);
    }
    tenant = data;
  } else {
    tenant = tenantOrId;
  }

  const overrideId =
    type === 'storage_s3'
      ? tenant.storage_provider_override_id
      : type === 'compute_gpu'
        ? tenant.compute_provider_override_id
        : tenant.ai_provider_override_id;

  if (overrideId) {
    const provider = await getProviderById(overrideId);
    if (provider.type !== type) {
      throw new ApiError(
        409,
        'PROVIDER_TYPE_MISMATCH',
        `Tenant override provider ${provider.id} has type "${provider.type}", expected "${type}"`
      );
    }
    return { provider, source: 'tenant_override' };
  }

  const { data: defaultProvider, error: defaultError } = await admin
    .from('infrastructure_providers')
    .select('*')
    .eq('type', type)
    .eq('is_global_default', true)
    .single();

  if (defaultError || !defaultProvider) {
    throw new ApiError(
      503,
      'DEFAULT_PROVIDER_NOT_CONFIGURED',
      `No global default provider configured for type "${type}"`
    );
  }

  return {
    provider: defaultProvider as InfrastructureProviderRecord,
    source: 'global_default',
  };
}

export async function createStorageAdapter(
  provider: InfrastructureProviderRecord
): Promise<IStorageAdapter> {
  if (provider.type !== 'storage_s3') {
    throw new ApiError(
      400,
      'PROVIDER_TYPE_MISMATCH',
      `Provider "${provider.name}" is not of type storage_s3`
    );
  }

  const parsedConfig = storageS3ConfigSchema.parse(provider.config_json);
  const rawSecret = await readProviderSecretJson<unknown>(provider.vault_secret_id, provider.name);
  const parsedSecret = storageS3SecretSchema.parse(rawSecret);

  return new S3StorageAdapter(provider.id, provider.name, parsedConfig, parsedSecret);
}

export async function createComputeAdapter(
  provider: InfrastructureProviderRecord
): Promise<IComputeAdapter> {
  if (provider.type !== 'compute_gpu') {
    throw new ApiError(
      400,
      'PROVIDER_TYPE_MISMATCH',
      `Provider "${provider.name}" is not of type compute_gpu`
    );
  }

  const parsedConfig = computeGpuConfigSchema.parse(provider.config_json);
  const rawSecret = await readProviderSecretJson<unknown>(provider.vault_secret_id, provider.name);
  const parsedSecret = tokenSecretSchema.parse(rawSecret);

  return new HttpComputeAdapter(provider.id, provider.name, parsedConfig, parsedSecret.api_token);
}

export async function createAiAdapter(
  provider: InfrastructureProviderRecord
): Promise<IAiAdapter> {
  if (provider.type !== 'ai_llm') {
    throw new ApiError(
      400,
      'PROVIDER_TYPE_MISMATCH',
      `Provider "${provider.name}" is not of type ai_llm`
    );
  }

  const parsedConfig = aiLlmConfigSchema.parse(provider.config_json);
  const rawSecret = await readProviderSecretJson<unknown>(provider.vault_secret_id, provider.name);
  const parsedSecret = tokenSecretSchema.parse(rawSecret);

  return new OpenAICompatibleAiAdapter(
    provider.id,
    provider.name,
    parsedConfig,
    parsedSecret.api_token
  );
}

/**
 * Resolves the tenant's active storage adapter and (when in dual_write/syncing)
 * the mirror target storage adapter.
 */
export async function resolveTenantStorageAdapters(tenant: TenantRecord): Promise<{
  active: IStorageAdapter;
  target: IStorageAdapter | null;
  activeProvider: InfrastructureProviderRecord;
  targetProvider: InfrastructureProviderRecord | null;
}> {
  const { provider: activeProvider } = await resolveProviderForTenant(tenant, 'storage_s3');
  const active = await createStorageAdapter(activeProvider);

  const shouldDualWrite =
    (tenant.migration_status === 'dual_write' || tenant.migration_status === 'syncing') &&
    Boolean(tenant.target_storage_provider_id);

  if (!shouldDualWrite || !tenant.target_storage_provider_id) {
    return { active, target: null, activeProvider, targetProvider: null };
  }

  const targetProvider = await getProviderById(tenant.target_storage_provider_id);
  const target = await createStorageAdapter(targetProvider);
  return { active, target, activeProvider, targetProvider };
}
