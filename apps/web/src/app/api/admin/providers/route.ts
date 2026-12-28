import { NextResponse } from 'next/server';
import {
  computeProviderQuotaMetrics,
  createProviderSchema,
  type InfrastructureProviderRecord,
} from '@inmo3d/shared';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/lib/supabase/auth';
import { ApiError, handleApiError, parseJsonBody } from '@/lib/supabase/errors';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const admin = getSupabaseAdminClient();

    const { data, error } = await admin
      .from('infrastructure_providers')
      .select('*')
      .order('type', { ascending: true })
      .order('is_global_default', { ascending: false })
      .order('created_at', { ascending: true });

    if (error) {
      throw new ApiError(500, 'PROVIDERS_FETCH_FAILED', error.message);
    }

    const providers = (data ?? []).map((raw) => {
      const p = raw as InfrastructureProviderRecord;
      return {
        ...p,
        has_secret: Boolean(p.vault_secret_id),
        vault_secret_id: null, // Never expose Vault secret reference UUID in UI list
        quota_metrics: computeProviderQuotaMetrics(p),
      };
    });

    return NextResponse.json({ providers });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const payload = createProviderSchema.parse(await parseJsonBody(request));
    const admin = getSupabaseAdminClient();

    // Store encrypted secret exclusively in Supabase Vault
    const secretName = `provider_${payload.type}_${payload.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`;

    const { data: vaultSecretId, error: vaultError } = await admin.rpc('store_provider_secret', {
      p_name: secretName,
      p_secret: JSON.stringify(payload.secrets),
      p_description: `Credentials for ${payload.type} provider "${payload.name}"`,
    });

    if (vaultError || !vaultSecretId) {
      throw new ApiError(
        500,
        'VAULT_STORE_FAILED',
        vaultError?.message ?? 'Failed to store provider secret in Supabase Vault'
      );
    }

    const { data: created, error: insertError } = await admin
      .from('infrastructure_providers')
      .insert({
        name: payload.name,
        type: payload.type,
        is_global_default: false,
        is_verified: false, // Must pass isolated sandbox test first
        config_json: payload.config_json,
        vault_secret_id: vaultSecretId,
      })
      .select('*')
      .single();

    if (insertError || !created) {
      throw new ApiError(
        500,
        'PROVIDER_CREATE_FAILED',
        insertError?.message ?? 'Failed to create infrastructure provider'
      );
    }

    const provider = created as InfrastructureProviderRecord;
    return NextResponse.json(
      {
        provider: {
          ...provider,
          has_secret: Boolean(provider.vault_secret_id),
          vault_secret_id: null,
          quota_metrics: computeProviderQuotaMetrics(provider),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
