import { NextResponse } from 'next/server';
import {
  updateTenantAdminSchema,
  type InfrastructureProviderRecord,
  type ProviderType,
  type TenantRecord,
} from '@inmo3d/shared';
import { canPromoteOrAssignProvider } from '@/lib/auth/permissions';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/lib/supabase/auth';
import { ApiError, assertUuid, handleApiError, parseJsonBody } from '@/lib/supabase/errors';

async function assertVerifiedProviderOverride(
  providerId: string | null | undefined,
  expectedType: ProviderType
): Promise<void> {
  if (!providerId) return;
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from('infrastructure_providers')
    .select('id, name, type, is_verified')
    .eq('id', providerId)
    .single();

  if (error || !data) {
    throw new ApiError(404, 'PROVIDER_NOT_FOUND', `Provider ${providerId} not found`);
  }

  const provider = data as Pick<InfrastructureProviderRecord, 'id' | 'name' | 'type' | 'is_verified'>;
  if (provider.type !== expectedType) {
    throw new ApiError(
      400,
      'PROVIDER_TYPE_MISMATCH',
      `Provider "${provider.name}" is "${provider.type}", expected "${expectedType}"`
    );
  }
  if (!canPromoteOrAssignProvider(provider)) {
    throw new ApiError(
      409,
      'PROVIDER_NOT_VERIFIED',
      `El proveedor "${provider.name}" debe aprobar la prueba aislada antes de asignarse a una inmobiliaria`
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const { id } = await context.params;
    assertUuid(id, 'tenant_id');
    const payload = updateTenantAdminSchema.parse(await parseJsonBody(request));

    await Promise.all([
      assertVerifiedProviderOverride(payload.storage_provider_override_id, 'storage_s3'),
      assertVerifiedProviderOverride(payload.compute_provider_override_id, 'compute_gpu'),
      assertVerifiedProviderOverride(payload.ai_provider_override_id, 'ai_llm'),
    ]);

    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from('tenants')
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      const status = error?.code === 'PGRST116' ? 404 : 500;
      throw new ApiError(
        status,
        status === 404 ? 'TENANT_NOT_FOUND' : 'TENANT_UPDATE_FAILED',
        error?.message ?? 'Failed to update tenant'
      );
    }

    const tenant = data as TenantRecord;
    return NextResponse.json({
      tenant: {
        ...tenant,
        api_key_hash: null,
        has_api_key: Boolean(tenant.api_key_hash),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
