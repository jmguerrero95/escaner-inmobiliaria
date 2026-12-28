import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { ApiError } from '@/lib/supabase/errors';

/**
 * Reads an encrypted JSON secret from Supabase Vault via the service_role-only
 * `public.get_provider_secret` RPC. Never exposes decrypted values to clients.
 */
export async function readProviderSecretJson<T>(
  vaultSecretId: string | null,
  providerName: string
): Promise<T> {
  if (!vaultSecretId) {
    throw new ApiError(
      422,
      'PROVIDER_SECRET_MISSING',
      `Provider "${providerName}" does not have a vault_secret_id configured`
    );
  }

  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.rpc('get_provider_secret', {
    p_secret_id: vaultSecretId,
  });

  if (error) {
    throw new ApiError(
      500,
      'VAULT_READ_FAILED',
      `Failed to read Vault secret for provider "${providerName}": ${error.message}`
    );
  }

  if (!data || typeof data !== 'string') {
    throw new ApiError(
      422,
      'PROVIDER_SECRET_EMPTY',
      `Vault secret for provider "${providerName}" was not found or is empty`
    );
  }

  try {
    return JSON.parse(data) as T;
  } catch {
    throw new ApiError(
      422,
      'PROVIDER_SECRET_INVALID_JSON',
      `Vault secret for provider "${providerName}" is not valid JSON`
    );
  }
}
