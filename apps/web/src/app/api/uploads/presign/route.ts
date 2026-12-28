import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  buildPropertyBasePath,
  joinRelativeStorageKey,
  presignUploadRequestSchema,
  type PropertyRecord,
  type TenantRecord,
} from '@inmo3d/shared';
import { resolveTenantStorageAdapters } from '@/lib/providers/provider-resolver';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth } from '@/lib/supabase/auth';
import { ApiError, handleApiError, parseJsonBody } from '@/lib/supabase/errors';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { profile } = await requireAuth(request);
    const body = presignUploadRequestSchema.parse(await parseJsonBody(request));

    if (profile.role !== 'super_admin' && !profile.tenant_id) {
      throw new ApiError(403, 'TENANT_REQUIRED', 'User profile is not assigned to a tenant');
    }

    const admin = getSupabaseAdminClient();
    let property: PropertyRecord | null = null;
    let tenantId: string;

    if (body.property_id) {
      const { data: existingProp, error: propError } = await admin
        .from('properties')
        .select('*')
        .eq('id', body.property_id)
        .single();

      if (propError || !existingProp) {
        throw new ApiError(404, 'PROPERTY_NOT_FOUND', `Property ${body.property_id} not found`);
      }

      property = existingProp as PropertyRecord;
      if (profile.role !== 'super_admin' && property.tenant_id !== profile.tenant_id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot upload assets to another tenant property');
      }
      if (profile.role === 'agent' && property.created_by && property.created_by !== profile.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Agents can only upload assets to their own properties');
      }
      tenantId = property.tenant_id;
    } else {
      if (!profile.tenant_id) {
        throw new ApiError(
          400,
          'PROPERTY_ID_REQUIRED',
          'Super-Admin must provide an existing property_id when creating presigned URLs'
        );
      }
      tenantId = profile.tenant_id;
    }

    const { data: tenantData, error: tenantError } = await admin
      .from('tenants')
      .select('*')
      .eq('id', tenantId)
      .single();

    if (tenantError || !tenantData) {
      throw new ApiError(404, 'TENANT_NOT_FOUND', `Tenant ${tenantId} not found`);
    }

    const tenant = tenantData as TenantRecord;
    if (tenant.status !== 'active') {
      throw new ApiError(403, 'TENANT_SUSPENDED', 'Tenant account is suspended');
    }

    // Create property record if uploading a brand-new property (check quota first)
    if (!property) {
      const { data: activeCount, error: countError } = await admin.rpc('count_active_properties', {
        p_tenant_id: tenant.id,
      });

      if (countError) {
        throw new ApiError(500, 'QUOTA_CHECK_FAILED', countError.message);
      }

      if (typeof activeCount === 'number' && activeCount >= tenant.max_active_properties) {
        throw new ApiError(
          403,
          'QUOTA_EXCEEDED',
          `Tenant reached max_active_properties limit (${tenant.max_active_properties})`
        );
      }

      const newPropertyId = randomUUID();
      const baseRelativePath = buildPropertyBasePath(tenant.id, newPropertyId);

      const { data: createdProp, error: createError } = await admin
        .from('properties')
        .insert({
          id: newPropertyId,
          tenant_id: tenant.id,
          created_by: profile.id,
          title: body.title!,
          slug: body.slug!,
          status: 'uploading',
          base_relative_path: baseRelativePath,
        })
        .select('*')
        .single();

      if (createError || !createdProp) {
        const status = createError?.code === '23505' ? 409 : 500;
        throw new ApiError(
          status,
          status === 409 ? 'SLUG_ALREADY_EXISTS' : 'PROPERTY_CREATE_FAILED',
          createError?.message ?? 'Could not create property record'
        );
      }

      property = createdProp as PropertyRecord;
    }

    const { active, target } = await resolveTenantStorageAdapters(tenant);

    const signFilesForAdapter = async (adapter: typeof active) => {
      const files = await Promise.all(
        body.files.map(async (file) => {
          const storageKey = joinRelativeStorageKey(
            property!.base_relative_path,
            file.relative_subpath
          );
          const uploadUrl = await adapter.getPresignedUploadUrl(
            storageKey,
            file.content_type,
            adapter.presignTtlSeconds
          );
          return {
            relative_subpath: file.relative_subpath,
            storage_key: storageKey,
            upload_url: uploadUrl,
            content_type: file.content_type,
            expires_in_seconds: adapter.presignTtlSeconds,
          };
        })
      );

      return {
        provider_id: adapter.providerId,
        provider_name: adapter.providerName,
        bucket: adapter.bucket,
        files,
      };
    };

    const [primary, mirror] = await Promise.all([
      signFilesForAdapter(active),
      target ? signFilesForAdapter(target) : Promise.resolve(null),
    ]);

    return NextResponse.json({
      property_id: property.id,
      base_relative_path: property.base_relative_path,
      dual_write: Boolean(mirror),
      migration_status: tenant.migration_status,
      primary,
      mirror,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
