import { NextResponse } from 'next/server';
import {
  DEFAULT_PLAN_QUOTAS,
  createTenantSchema,
  type TenantRecord,
} from '@inmo3d/shared';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/lib/supabase/auth';
import { ApiError, handleApiError, parseJsonBody } from '@/lib/supabase/errors';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const admin = getSupabaseAdminClient();

    const [{ data: tenantsData, error: tenantsError }, statsResult] = await Promise.all([
      admin.from('tenants').select('*').order('created_at', { ascending: false }),
      admin.rpc('get_tenant_property_stats'),
    ]);

    if (tenantsError) {
      throw new ApiError(500, 'TENANTS_FETCH_FAILED', tenantsError.message);
    }

    const activeCountByTenant = new Map<string, number>();
    const sampleSlugsByTenant = new Map<string, string[]>();

    if (!statsResult.error && Array.isArray(statsResult.data)) {
      for (const row of statsResult.data as Array<{
        tenant_id: string;
        active_count: number;
        sample_slugs: string[];
      }>) {
        activeCountByTenant.set(row.tenant_id, Number(row.active_count ?? 0));
        sampleSlugsByTenant.set(row.tenant_id, Array.isArray(row.sample_slugs) ? row.sample_slugs : []);
      }
    } else {
      // Bounded fallback if migration 004 RPC is not yet applied
      const { data: propertiesData } = await admin
        .from('properties')
        .select('tenant_id, slug, status')
        .order('created_at', { ascending: false })
        .limit(5000);
      for (const prop of propertiesData ?? []) {
        const tid = prop.tenant_id as string;
        const status = prop.status as string;
        if (['uploading', 'queued', 'processing', 'ready'].includes(status)) {
          activeCountByTenant.set(tid, (activeCountByTenant.get(tid) ?? 0) + 1);
        }
        const list = sampleSlugsByTenant.get(tid) ?? [];
        if (list.length < 5) {
          list.push(prop.slug as string);
          sampleSlugsByTenant.set(tid, list);
        }
      }
    }

    const tenants = (tenantsData ?? []).map((raw) => {
      const t = raw as TenantRecord;
      return {
        ...t,
        api_key_hash: null,
        has_api_key: Boolean(t.api_key_hash),
        active_properties_count: activeCountByTenant.get(t.id) ?? 0,
        sample_property_slugs: sampleSlugsByTenant.get(t.id) ?? [],
      };
    });

    return NextResponse.json({ tenants });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const payload = createTenantSchema.parse(await parseJsonBody(request));
    const admin = getSupabaseAdminClient();

    const maxActive = payload.max_active_properties ?? DEFAULT_PLAN_QUOTAS[payload.plan];

    const { data, error } = await admin
      .from('tenants')
      .insert({
        name: payload.name,
        slug: payload.slug,
        plan: payload.plan,
        max_active_properties: maxActive,
        status: 'active',
        allowed_domains: payload.allowed_domains,
        branding_json: payload.branding_json,
      })
      .select('*')
      .single();

    if (error || !data) {
      const status = error?.code === '23505' ? 409 : 500;
      throw new ApiError(
        status,
        status === 409 ? 'TENANT_SLUG_EXISTS' : 'TENANT_CREATE_FAILED',
        error?.message ?? 'Failed to create tenant'
      );
    }

    const tenant = data as TenantRecord;
    return NextResponse.json(
      {
        tenant: {
          ...tenant,
          api_key_hash: null,
          has_api_key: false,
          active_properties_count: 0,
          sample_property_slugs: [],
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
