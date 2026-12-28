import { NextResponse } from 'next/server';
import { migrateTenantRequestSchema, type TenantRecord } from '@inmo3d/shared';
import {
  buildMigrationStatusResponse,
  executeMigrationAction,
} from '@/lib/migration/mirror-engine';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/lib/supabase/auth';
import { ApiError, assertUuid, handleApiError, parseJsonBody } from '@/lib/supabase/errors';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const { id } = await context.params;
    assertUuid(id, 'tenant_id');
    const admin = getSupabaseAdminClient();

    const { data, error } = await admin.from('tenants').select('*').eq('id', id).single();
    if (error || !data) {
      throw new ApiError(404, 'TENANT_NOT_FOUND', `Tenant ${id} not found`);
    }

    return NextResponse.json(buildMigrationStatusResponse(data as TenantRecord));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const { id } = await context.params;
    assertUuid(id, 'tenant_id');
    const payload = migrateTenantRequestSchema.parse(await parseJsonBody(request));

    const result = await executeMigrationAction(id, payload);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
