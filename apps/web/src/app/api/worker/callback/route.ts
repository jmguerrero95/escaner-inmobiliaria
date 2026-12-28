import { NextResponse } from 'next/server';
import {
  workerCallbackSchema,
  type PropertyRecord,
  type TenantRecord,
} from '@inmo3d/shared';
import { resolveTenantStorageAdapters } from '@/lib/providers/provider-resolver';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { ApiError, handleApiError } from '@/lib/supabase/errors';
import {
  WORKER_SIGNATURE_HEADER,
  WORKER_TIMESTAMP_HEADER,
  verifyWorkerSignature,
} from '@/lib/worker/webhook-auth';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get(WORKER_SIGNATURE_HEADER);
    const timestamp = request.headers.get(WORKER_TIMESTAMP_HEADER);
    const secret = process.env.WORKER_WEBHOOK_SECRET;

    const verification = verifyWorkerSignature({
      rawBody,
      signatureHeader: signature,
      timestampHeader: timestamp,
      secret,
    });

    if (!verification.valid) {
      const status = verification.reason === 'missing_secret' ? 500 : 401;
      throw new ApiError(
        status,
        'INVALID_WORKER_SIGNATURE',
        `Webhook signature rejected: ${verification.reason}`
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      throw new ApiError(400, 'INVALID_JSON', 'Callback body must be valid JSON');
    }

    const payload = workerCallbackSchema.parse(parsedJson);
    const admin = getSupabaseAdminClient();

    const { data: jobRaw, error: jobError } = await admin
      .from('render_jobs')
      .select('*')
      .eq('id', payload.job_id)
      .single();

    if (jobError || !jobRaw) {
      throw new ApiError(404, 'JOB_NOT_FOUND', `Render job ${payload.job_id} not found`);
    }

    if (
      jobRaw.property_id !== payload.property_id ||
      jobRaw.tenant_id !== payload.tenant_id
    ) {
      throw new ApiError(
        409,
        'JOB_CONTEXT_MISMATCH',
        'Callback property_id or tenant_id does not match render_job'
      );
    }

    // Idempotency guard against webhook retries
    if (jobRaw.status === 'completed' && payload.status === 'completed') {
      return NextResponse.json({
        ok: true,
        idempotent_replay: true,
        job_id: payload.job_id,
        status: 'completed',
        deleted_raw_objects: 0,
      });
    }

    const nowIso = new Date().toISOString();
    const jobUpdates: Record<string, unknown> = {
      status: payload.status,
      ...(payload.feature_flags_used ? { feature_flags_used: payload.feature_flags_used } : {}),
      ...(payload.duration_seconds !== undefined
        ? { duration_seconds: payload.duration_seconds }
        : {}),
      ...(payload.error_log !== undefined ? { error_log: payload.error_log } : {}),
    };

    if (payload.status === 'processing' && !jobRaw.started_at) {
      jobUpdates.started_at = nowIso;
    }
    if (payload.status === 'completed' || payload.status === 'failed') {
      jobUpdates.completed_at = nowIso;
    }

    await admin.from('render_jobs').update(jobUpdates).eq('id', payload.job_id);

    let deletedRawObjects = 0;

    if (payload.status === 'processing') {
      await admin
        .from('properties')
        .update({ status: 'processing' })
        .eq('id', payload.property_id);
    } else if (payload.status === 'failed') {
      await admin
        .from('properties')
        .update({ status: 'failed' })
        .eq('id', payload.property_id);
    } else if (payload.status === 'completed') {
      const propertyUpdates: Record<string, unknown> = {
        status: 'ready',
      };
      if (payload.artifacts?.splat_file) {
        propertyUpdates.splat_file = payload.artifacts.splat_file;
      }
      if (payload.artifacts?.mesh_file) {
        propertyUpdates.mesh_file = payload.artifacts.mesh_file;
      }
      if (payload.artifacts?.fallback_360_path !== undefined) {
        propertyUpdates.fallback_360_path = payload.artifacts.fallback_360_path;
      }
      if (payload.artifacts?.total_size_mb !== undefined) {
        propertyUpdates.total_size_mb = payload.artifacts.total_size_mb;
      }
      if (payload.floorplan_json !== undefined) {
        propertyUpdates.floorplan_json = payload.floorplan_json;
      }
      if (payload.telemetry_json !== undefined) {
        propertyUpdates.telemetry_json = payload.telemetry_json;
      }
      if (payload.hd_hotspots_json !== undefined) {
        propertyUpdates.hd_hotspots_json = payload.hd_hotspots_json;
      }

      const { data: propRaw } = await admin
        .from('properties')
        .update(propertyUpdates)
        .eq('id', payload.property_id)
        .select('*')
        .single();

      // Atomic monthly job counter increment (no read-modify-write race condition)
      if (jobRaw.compute_provider_id) {
        const { error: incErr } = await admin.rpc('increment_provider_monthly_jobs', {
          p_provider_id: jobRaw.compute_provider_id,
          p_delta: 1,
        });
        if (incErr) {
          console.error('[WORKER_CALLBACK] increment_provider_monthly_jobs failed:', incErr.message);
        }
      }

      // Optional batch cleanup of raw capture frames/depth on active (and mirror target if dual_write)
      if (payload.cleanup_raw_frames && propRaw) {
        const property = propRaw as PropertyRecord;
        const { data: tenantRaw } = await admin
          .from('tenants')
          .select('*')
          .eq('id', property.tenant_id)
          .single();

        if (tenantRaw) {
          const { active: activeStorage, target: targetStorage } =
            await resolveTenantStorageAdapters(tenantRaw as TenantRecord);
          const adapters = targetStorage ? [activeStorage, targetStorage] : [activeStorage];
          for (const adapter of adapters) {
            for (const folder of ['frames/', 'depth/']) {
              const objects = await adapter.listObjects(
                `${property.base_relative_path}/${folder}`
              );
              if (objects.length > 0) {
                deletedRawObjects += await adapter.deleteObjects(objects.map((o) => o.key));
              }
            }
          }
        }
      }
    }

    return NextResponse.json({
      ok: true,
      job_id: payload.job_id,
      status: payload.status,
      deleted_raw_objects: deletedRawObjects,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
