import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { canRotateApiKey } from '@/lib/auth/permissions';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth } from '@/lib/supabase/auth';
import { ApiError, handleApiError } from '@/lib/supabase/errors';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { profile } = await requireAuth(request);
    if (!canRotateApiKey(profile.role)) {
      throw new ApiError(403, 'FORBIDDEN', 'Solo tenant_admin puede rotar la API Key.');
    }
    if (!profile.tenant_id) {
      throw new ApiError(403, 'TENANT_REQUIRED', 'Usuario sin tenant asignado.');
    }

    const admin = getSupabaseAdminClient();
    const { data: tenant } = await admin
      .from('tenants')
      .select('status')
      .eq('id', profile.tenant_id)
      .single();

    if (tenant?.status === 'suspended' && profile.role !== 'super_admin') {
      throw new ApiError(403, 'TENANT_SUSPENDED', 'Tu cuenta está suspendida.');
    }

    const rawApiKey = `inmo3d_live_${randomBytes(16).toString('hex')}`;
    const apiKeyHash = createHash('sha256').update(rawApiKey).digest('hex');

    const { error } = await admin
      .from('tenants')
      .update({ api_key_hash: apiKeyHash })
      .eq('id', profile.tenant_id);

    if (error) {
      throw new ApiError(500, 'API_KEY_ROTATE_FAILED', error.message);
    }

    // Returned once in plaintext; only SHA-256 hash is persisted in PostgreSQL
    return NextResponse.json({
      api_key: rawApiKey,
      rotated_at: new Date().toISOString(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
