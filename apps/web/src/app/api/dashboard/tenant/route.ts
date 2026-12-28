import { NextResponse } from 'next/server';
import { updateTenantBrandingSchema } from '@inmo3d/shared';
import { canEditTenantBranding } from '@/lib/auth/permissions';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth } from '@/lib/supabase/auth';
import { ApiError, handleApiError, parseJsonBody } from '@/lib/supabase/errors';

export async function PATCH(request: Request): Promise<NextResponse> {
  try {
    const { profile } = await requireAuth(request);
    if (!canEditTenantBranding(profile.role)) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Solo tenant_admin puede editar marca blanca y dominios autorizados.'
      );
    }
    if (!profile.tenant_id) {
      throw new ApiError(403, 'TENANT_REQUIRED', 'Usuario sin tenant asignado.');
    }

    const payload = updateTenantBrandingSchema.parse(await parseJsonBody(request));
    const admin = getSupabaseAdminClient();

    const { data: existing, error: fetchError } = await admin
      .from('tenants')
      .select('status, branding_json')
      .eq('id', profile.tenant_id)
      .single();

    if (fetchError || !existing) {
      throw new ApiError(404, 'TENANT_NOT_FOUND', 'Inmobiliaria no encontrada.');
    }
    if (existing.status === 'suspended' && profile.role !== 'super_admin') {
      throw new ApiError(403, 'TENANT_SUSPENDED', 'Tu cuenta está suspendida.');
    }

    const updates: Record<string, unknown> = {};
    if (payload.name !== undefined) updates.name = payload.name;
    if (payload.allowed_domains !== undefined) updates.allowed_domains = payload.allowed_domains;
    if (payload.branding_json !== undefined) {
      updates.branding_json = {
        ...((existing.branding_json as Record<string, unknown>) ?? {}),
        ...payload.branding_json,
      };
    }

    const { data: updated, error: updateError } = await admin
      .from('tenants')
      .update(updates)
      .eq('id', profile.tenant_id)
      .select('id, name, slug, branding_json, allowed_domains')
      .single();

    if (updateError || !updated) {
      throw new ApiError(
        500,
        'TENANT_UPDATE_FAILED',
        updateError?.message ?? 'Error guardando configuración.'
      );
    }

    return NextResponse.json({ tenant: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
