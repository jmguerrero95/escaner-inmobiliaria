import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth } from '@/lib/supabase/auth';
import { handleApiError } from '@/lib/supabase/errors';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const { user, profile } = await requireAuth(request);
    let tenant: Record<string, unknown> | null = null;
    let activePropertiesCount = 0;

    if (profile.tenant_id) {
      const admin = getSupabaseAdminClient();
      const [{ data: tenantData }, { data: countData }] = await Promise.all([
        admin
          .from('tenants')
          .select('id, name, slug, plan, status, max_active_properties, branding_json, allowed_domains')
          .eq('id', profile.tenant_id)
          .single(),
        admin.rpc('count_active_properties', { p_tenant_id: profile.tenant_id }),
      ]);
      tenant = tenantData ?? null;
      activePropertiesCount = typeof countData === 'number' ? countData : 0;
    }

    return NextResponse.json({
      user: { id: user.id, email: user.email },
      profile,
      tenant,
      active_properties_count: activePropertiesCount,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
