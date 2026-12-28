import { NextResponse } from 'next/server';
import {
  completeUploadRequestSchema,
  joinRelativeStorageKey,
  type PropertyRecord,
  type TenantRecord,
} from '@inmo3d/shared';
import {
  createComputeAdapter,
  resolveProviderForTenant,
  resolveTenantStorageAdapters,
} from '@/lib/providers/provider-resolver';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth } from '@/lib/supabase/auth';
import { ApiError, handleApiError, parseJsonBody } from '@/lib/supabase/errors';
import { runWithConcurrency } from '@/lib/utils/concurrency';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { profile } = await requireAuth(request);
    const body = completeUploadRequestSchema.parse(await parseJsonBody(request));
    const admin = getSupabaseAdminClient();

    const { data: propRaw, error: propError } = await admin
      .from('properties')
      .select('*')
      .eq('id', body.property_id)
      .single();

    if (propError || !propRaw) {
      throw new ApiError(404, 'PROPERTY_NOT_FOUND', `Property ${body.property_id} not found`);
    }

    const property = propRaw as PropertyRecord;
    if (profile.role !== 'super_admin' && property.tenant_id !== profile.tenant_id) {
      throw new ApiError(403, 'FORBIDDEN', 'Cannot complete upload for another tenant property');
    }
    if (profile.role === 'agent' && property.created_by && property.created_by !== profile.id) {
      throw new ApiError(403, 'FORBIDDEN', 'Agents can only complete their own properties');
    }

    const { data: tenantRaw, error: tenantError } = await admin
      .from('tenants')
      .select('*')
      .eq('id', property.tenant_id)
      .single();

    if (tenantError || !tenantRaw) {
      throw new ApiError(404, 'TENANT_NOT_FOUND', `Tenant ${property.tenant_id} not found`);
    }

    const tenant = tenantRaw as TenantRecord;
    if (tenant.status !== 'active') {
      throw new ApiError(403, 'TENANT_SUSPENDED', 'Tenant account is suspended');
    }

    // 1. Verify uploaded files exist in active S3 storage
    const { active: storageAdapter } = await resolveTenantStorageAdapters(tenant);
    let verifiedBytes = 0;
    let verifiedCount = 0;
    const verifiedRelativePaths: string[] = [];

    if (body.expected_files && body.expected_files.length > 0) {
      const checks = await runWithConcurrency(body.expected_files, 8, async (rel) => {
        const key = joinRelativeStorageKey(property.base_relative_path, rel);
        const head = await storageAdapter.headObject(key);
        return { rel, head };
      });
      const missing: string[] = [];
      for (const { rel, head } of checks) {
        if (!head) {
          missing.push(rel);
        } else {
          verifiedBytes += head.size;
          verifiedCount += 1;
          verifiedRelativePaths.push(rel);
        }
      }
      if (missing.length > 0) {
        throw new ApiError(
          422,
          'MISSING_UPLOADED_FILES',
          `Faltan ${missing.length} archivo(s) en el almacenamiento S3`,
          { missing_files: missing }
        );
      }
    } else {
      const listed = await storageAdapter.listObjects(`${property.base_relative_path}/`);
      if (listed.length === 0) {
        throw new ApiError(
          422,
          'NO_UPLOADED_FILES',
          'No se encontraron archivos subidos bajo la ruta relativa de la propiedad'
        );
      }
      verifiedCount = listed.length;
      verifiedBytes = listed.reduce((sum, item) => sum + item.size, 0);
      const prefixWithSlash = `${property.base_relative_path}/`;
      for (const item of listed) {
        if (item.key.startsWith(prefixWithSlash)) {
          verifiedRelativePaths.push(item.key.slice(prefixWithSlash.length));
        }
      }
    }

    const totalSizeMb = Math.round((verifiedBytes / (1024 * 1024)) * 100) / 100;

    // 2. Resolve compute provider (tenant override or global default)
    const { provider: computeProvider } = await resolveProviderForTenant(
      tenant,
      'compute_gpu'
    );

    // 3. Create render_job record and move property to `queued`
    const { data: jobRaw, error: jobError } = await admin
      .from('render_jobs')
      .insert({
        property_id: property.id,
        tenant_id: tenant.id,
        compute_provider_id: computeProvider.id,
        status: 'pending',
        feature_flags_used: body.feature_flags ?? {},
      })
      .select('*')
      .single();

    if (jobError || !jobRaw) {
      throw new ApiError(500, 'JOB_CREATE_FAILED', jobError?.message ?? 'Could not create job');
    }

    await admin
      .from('properties')
      .update({
        status: 'queued',
        total_size_mb: totalSizeMb,
      })
      .eq('id', property.id);

    // 4. Generate presigned PUT URLs so the Python Worker never needs master S3 keys
    const splatKey = joinRelativeStorageKey(property.base_relative_path, 'model.splat');
    const meshKey = joinRelativeStorageKey(property.base_relative_path, 'mesh.glb');
    const fallbackKey = joinRelativeStorageKey(property.base_relative_path, 'fallback_360.jpg');

    const [splatUrl, meshUrl, fallback360Url] = await Promise.all([
      storageAdapter.getPresignedUploadUrl(splatKey, 'application/octet-stream', 3600),
      storageAdapter.getPresignedUploadUrl(meshKey, 'model/gltf-binary', 3600),
      storageAdapter.getPresignedUploadUrl(fallbackKey, 'image/jpeg', 3600),
    ]);

    const inputEntries = await runWithConcurrency(verifiedRelativePaths, 8, async (rel) => {
      const key = joinRelativeStorageKey(property.base_relative_path, rel);
      const url = await storageAdapter.getPresignedDownloadUrl(key, 3600);
      return [rel, url] as const;
    });
    const inputDownloadUrls = Object.fromEntries(inputEntries);

    const appBaseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin
    ).replace(/\/+$/, '');
    const callbackUrl = `${appBaseUrl}/api/worker/callback`;

    // 5. Dispatch job to Python Worker (local RX 7600 or serverless GPU)
    let dispatched = false;
    let dispatchError: string | null = null;
    try {
      const computeAdapter = await createComputeAdapter(computeProvider);
      const res = await computeAdapter.submitRenderJob({
        job_id: jobRaw.id as string,
        tenant_id: tenant.id,
        property_id: property.id,
        base_relative_path: property.base_relative_path,
        callback_url: callbackUrl,
        cleanup_raw_on_complete: body.cleanup_raw_on_complete,
        feature_flags: body.feature_flags as Record<string, boolean> | undefined,
        input_download_urls: inputDownloadUrls,
        output_upload_urls: {
          splat_url: splatUrl,
          mesh_url: meshUrl,
          fallback_360_url: fallback360Url,
        },
      });

      if (res.ok) {
        dispatched = true;
        await Promise.all([
          admin
            .from('render_jobs')
            .update({ status: 'processing', started_at: new Date().toISOString() })
            .eq('id', jobRaw.id),
          admin.from('properties').update({ status: 'processing' }).eq('id', property.id),
        ]);
      } else {
        dispatchError = `Worker returned HTTP ${res.status}`;
      }
    } catch (err) {
      dispatchError = err instanceof Error ? err.message : 'Worker unreachable';
    }

    if (!dispatched && dispatchError) {
      await admin
        .from('render_jobs')
        .update({ error_log: `Dispatch pending retry: ${dispatchError}` })
        .eq('id', jobRaw.id);
    }

    return NextResponse.json(
      {
        job_id: jobRaw.id,
        property_id: property.id,
        status: dispatched ? 'processing' : 'pending',
        dispatched,
        verified_files: verifiedCount,
        total_size_mb: totalSizeMb,
        compute_provider_id: computeProvider.id,
        callback_url: callbackUrl,
        ...(dispatchError ? { dispatch_warning: dispatchError } : {}),
      },
      { status: dispatched ? 200 : 202 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
