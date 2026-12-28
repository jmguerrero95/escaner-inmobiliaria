import { NextResponse } from 'next/server';
import {
  updatePropertyDashboardSchema,
  type PropertyRecord,
  type TenantStatus,
} from '@inmo3d/shared';
import { canArchiveProperty } from '@/lib/auth/permissions';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth } from '@/lib/supabase/auth';
import { ApiError, assertUuid, handleApiError, parseJsonBody } from '@/lib/supabase/errors';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const { profile } = await requireAuth(request);
    const { id } = await context.params;
    assertUuid(id, 'property_id');
    const payload = updatePropertyDashboardSchema.parse(await parseJsonBody(request));
    const admin = getSupabaseAdminClient();

    const { data: propRaw, error: propError } = await admin
      .from('properties')
      .select('*')
      .eq('id', id)
      .single();

    if (propError || !propRaw) {
      throw new ApiError(404, 'PROPERTY_NOT_FOUND', 'Propiedad no encontrada.');
    }

    const prop = propRaw as PropertyRecord;

    if (profile.role !== 'super_admin' && prop.tenant_id !== profile.tenant_id) {
      throw new ApiError(403, 'FORBIDDEN', 'No tienes acceso a esta propiedad.');
    }

    let tenantMaxActive = 0;
    if (profile.role !== 'super_admin' || payload.status === 'ready') {
      const { data: tenant } = await admin
        .from('tenants')
        .select('status, max_active_properties')
        .eq('id', prop.tenant_id)
        .single();
      if (
        profile.role !== 'super_admin' &&
        (tenant?.status as TenantStatus | undefined) === 'suspended'
      ) {
        throw new ApiError(403, 'TENANT_SUSPENDED', 'Tu cuenta está suspendida.');
      }
      tenantMaxActive = Number(tenant?.max_active_properties ?? 0);
    }

    if (payload.status !== undefined && !canArchiveProperty(profile.role)) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Solo tenant_admin puede archivar o reactivar propiedades.'
      );
    }

    // Prevent skipping processing pipeline or exceeding active property quota on unarchive
    if (payload.status === 'ready') {
      if (prop.status !== 'archived') {
        throw new ApiError(
          409,
          'INVALID_STATUS_TRANSITION',
          'Solo puedes reactivar a "ready" una propiedad que esté archivada.'
        );
      }
      const { data: activeCount, error: countErr } = await admin.rpc('count_active_properties', {
        p_tenant_id: prop.tenant_id,
      });
      if (countErr) {
        throw new ApiError(500, 'QUOTA_CHECK_FAILED', countErr.message);
      }
      if (typeof activeCount === 'number' && activeCount >= tenantMaxActive) {
        throw new ApiError(
          403,
          'QUOTA_EXCEEDED',
          `No hay cupo disponible para reactivar esta propiedad (límite: ${tenantMaxActive}).`
        );
      }
    }

    if (profile.role === 'agent' && prop.created_by !== profile.id) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Un agente solo puede editar sus propias propiedades.'
      );
    }

    const updates: Record<string, unknown> = {};
    if (payload.title !== undefined) updates.title = payload.title;
    if (payload.status !== undefined) updates.status = payload.status;
    if (payload.layers_config_json !== undefined) {
      updates.layers_config_json = {
        ...(prop.layers_config_json ?? {}),
        ...payload.layers_config_json,
      };
    }

    const { data: updated, error: updateError } = await admin
      .from('properties')
      .update(updates)
      .eq('id', id)
      .select(
        'id, slug, title, status, created_by, total_size_mb, views_count, layers_config_json, created_at'
      )
      .single();

    if (updateError || !updated) {
      throw new ApiError(
        500,
        'PROPERTY_UPDATE_FAILED',
        updateError?.message ?? 'No se pudo actualizar la propiedad.'
      );
    }

    return NextResponse.json({ property: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
