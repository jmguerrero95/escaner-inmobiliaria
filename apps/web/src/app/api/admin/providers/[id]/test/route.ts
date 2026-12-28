import { randomBytes, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { ProviderTestResult } from '@inmo3d/shared';
import {
  createAiAdapter,
  createComputeAdapter,
  createStorageAdapter,
  getProviderById,
} from '@/lib/providers/provider-resolver';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/lib/supabase/auth';
import { assertUuid, handleApiError } from '@/lib/supabase/errors';

const SANDBOX_PAYLOAD_BYTES = 10 * 1024; // Exactly 10 KB

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    await requireSuperAdmin(request);
    const { id } = await context.params;
    assertUuid(id, 'provider_id');
    const provider = await getProviderById(id);

    const checks: ProviderTestResult['checks'] = [];
    let verified = false;
    let errorMessage: string | null = null;

    if (provider.type === 'storage_s3') {
      const adapter = await createStorageAdapter(provider);
      const testKey = `__sandbox_healthcheck__/${Date.now()}-${randomUUID()}.bin`;
      const payload = randomBytes(SANDBOX_PAYLOAD_BYTES);
      const testOrigin =
        process.env.SANDBOX_CORS_TEST_ORIGIN ??
        process.env.NEXT_PUBLIC_APP_URL ??
        'http://localhost:3000';

      try {
        // 1. Upload 10 KB test object
        const tUpload = Date.now();
        await adapter.putObject(testKey, payload, 'application/octet-stream');
        checks.push({
          name: 's3_upload_10kb',
          passed: true,
          detail: `Uploaded ${payload.byteLength} bytes to ${testKey}`,
          latency_ms: Date.now() - tUpload,
        });

        // 2. Read back via HTTP GET with Origin header to verify HTTP 200 & CORS
        const tRead = Date.now();
        const readUrl = await adapter.getPresignedDownloadUrl(testKey, 300);
        const httpRes = await fetch(readUrl, {
          method: 'GET',
          headers: { Origin: testOrigin },
          signal: AbortSignal.timeout(15000),
        });
        const downloaded = new Uint8Array(await httpRes.arrayBuffer());
        const readOk = httpRes.status === 200 && downloaded.byteLength === payload.byteLength;
        checks.push({
          name: 'http_get_200',
          passed: readOk,
          detail: `HTTP ${httpRes.status}, received ${downloaded.byteLength}/${payload.byteLength} bytes`,
          latency_ms: Date.now() - tRead,
        });

        const acao = httpRes.headers.get('access-control-allow-origin');
        const corsOk = Boolean(acao && (acao === '*' || acao === testOrigin));
        checks.push({
          name: 'cors_headers',
          passed: corsOk,
          detail: acao
            ? `Access-Control-Allow-Origin: ${acao}`
            : `Missing Access-Control-Allow-Origin for Origin "${testOrigin}"`,
        });

        verified = false;
      } catch (err) {
        errorMessage = err instanceof Error ? err.message : 'S3 sandbox test failed';
        checks.push({ name: 's3_exception', passed: false, detail: errorMessage });
      } finally {
        // 3. Always clean up the test object
        try {
          await adapter.deleteObject(testKey);
          checks.push({
            name: 's3_cleanup_delete',
            passed: true,
            detail: `Deleted ${testKey}`,
          });
        } catch (cleanupErr) {
          checks.push({
            name: 's3_cleanup_delete',
            passed: false,
            detail: cleanupErr instanceof Error ? cleanupErr.message : 'Failed to delete test file',
          });
        }
      }
      // Compute verified AFTER cleanup check so buckets missing DELETE perms cannot pass
      verified = checks.length > 0 && checks.every((c) => c.passed);
    } else if (provider.type === 'compute_gpu') {
      const adapter = await createComputeAdapter(provider);
      try {
        const ping = await adapter.ping();
        checks.push({
          name: 'compute_health_ping',
          passed: ping.ok,
          detail: `HTTP ${ping.status}`,
          latency_ms: ping.latencyMs,
        });

        const testJob = await adapter.submitTestJob();
        checks.push({
          name: 'compute_test_job',
          passed: testJob.ok,
          detail: `HTTP ${testJob.status}`,
          latency_ms: testJob.latencyMs,
        });

        verified = ping.ok && testJob.ok;
      } catch (err) {
        errorMessage = err instanceof Error ? err.message : 'Compute sandbox test failed';
        checks.push({ name: 'compute_exception', passed: false, detail: errorMessage });
      }
    } else if (provider.type === 'ai_llm') {
      const adapter = await createAiAdapter(provider);
      try {
        const result = await adapter.verifyJsonCompletion();
        checks.push({
          name: 'ai_json_verification',
          passed: result.ok,
          detail: result.ok
            ? `HTTP ${result.status}, valid JSON returned`
            : `HTTP ${result.status}, invalid or non-JSON response`,
          latency_ms: result.latencyMs,
        });
        verified = result.ok;
      } catch (err) {
        errorMessage = err instanceof Error ? err.message : 'AI LLM sandbox test failed';
        checks.push({ name: 'ai_exception', passed: false, detail: errorMessage });
      }
    }

    const testedAt = new Date().toISOString();
    const testResult: ProviderTestResult = {
      provider_id: provider.id,
      provider_type: provider.type,
      verified,
      tested_at: testedAt,
      checks,
      error: errorMessage,
    };

    const admin = getSupabaseAdminClient();
    await admin
      .from('infrastructure_providers')
      .update({
        is_verified: verified,
        last_verified_at: verified ? testedAt : provider.last_verified_at,
        last_test_result_json: testResult,
      })
      .eq('id', provider.id);

    return NextResponse.json(testResult, { status: verified ? 200 : 422 });
  } catch (error) {
    return handleApiError(error);
  }
}
