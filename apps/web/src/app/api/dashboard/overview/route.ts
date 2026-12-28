import { NextResponse } from 'next/server';
import type { TenantRecord } from '@inmo3d/shared';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth } from '@/lib/supabase/auth';
import { ApiError, handleApiError } from '@/lib/supabase/errors';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const { profile } = await requireAuth(request);
    if (!profile.tenant_id) {
      throw new ApiError(
        403,
        'TENANT_REQUIRED',
        'Este usuario no está vinculado a una inmobiliaria.'
      );
    }

    const admin = getSupabaseAdminClient();
    const { data: tenantRaw, error: tenantError } = await admin
      .from('tenants')
      .select('*')
      .eq('id', profile.tenant_id)
      .single();

    if (tenantError || !tenantRaw) {
      throw new ApiError(404, 'TENANT_NOT_FOUND', 'Inmobiliaria no encontrada.');
    }

    const tenant = tenantRaw as TenantRecord;
    if (tenant.status === 'suspended' && profile.role !== 'super_admin') {
      throw new ApiError(403, 'TENANT_SUSPENDED', 'Tu cuenta inmobiliaria está suspendida.');
    }

    const [{ data: activeCount }, { data: properties }, { data: team }] = await Promise.all([
      admin.rpc('count_active_properties', { p_tenant_id: tenant.id }),
      admin
        .from('properties')
        .select(
          'id, slug, title, status, created_by, total_size_mb, views_count, layers_config_json, created_at'
        )
        .eq('tenant_id', tenant.id)
        .order('created_at', { ascending: false }),
      admin
        .from('profiles')
        .select('id, full_name, role, created_at')
        .eq('tenant_id', tenant.id)
        .order('created_at', { ascending: true }),
    ]);

    return NextResponse.json({
      profile,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        plan: tenant.plan,
        status: tenant.status,
        max_active_properties: tenant.max_active_properties,
        branding_json: tenant.branding_json ?? {},
        allowed_domains: tenant.allowed_domains ?? [],
        has_api_key: Boolean(tenant.api_key_hash),
      },
      active_properties_count: typeof activeCount === 'number' ? activeCount : 0,
      properties: properties ?? [],
      team: team ?? [],
    });
  } catch (error) {
    return handleApiError(error);
  }
}
