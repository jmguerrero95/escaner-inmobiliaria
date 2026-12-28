import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth } from '@/lib/supabase/auth';
import { handleApiError } from '@/lib/supabase/errors';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const { user, profile } = await requireAuth(request);
    let tenant: Record<string, unknown> | null = null;

    if (profile.tenant_id) {
      const admin = getSupabaseAdminClient();
      const { data } = await admin
        .from('tenants')
        .select('id, name, slug, plan, status, max_active_properties, branding_json, allowed_domains')
        .eq('id', profile.tenant_id)
        .single();
      tenant = data ?? null;
    }

    return NextResponse.json({
      user: { id: user.id, email: user.email },
      profile,
      tenant,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
