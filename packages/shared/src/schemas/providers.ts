import { z } from 'zod';

export const providerTypeSchema = z.enum(['storage_s3', 'compute_gpu', 'ai_llm']);

export const storageS3ConfigSchema = z.object({
  endpoint: z.string().url(),
  bucket: z.string().min(1).max(255),
  region: z.string().min(1).max(64).default('auto'),
  public_base_url: z.string().url().nullable().optional(),
  force_path_style: z.boolean().optional().default(true),
  presign_ttl_seconds: z.number().int().min(60).max(86400).optional().default(900),
  max_quota_gb: z.number().positive().optional(),
});

export const computeGpuConfigSchema = z.object({
  worker_url: z.string().url(),
  health_path: z.string().startsWith('/').optional().default('/health'),
  test_job_path: z.string().startsWith('/').optional().default('/jobs/test'),
  max_quota_monthly_jobs: z.number().int().positive().optional(),
  timeout_ms: z.number().int().min(1000).max(60000).optional().default(15000),
});

export const aiLlmConfigSchema = z.object({
  endpoint: z.string().url(),
  model_name: z.string().min(1).max(128),
  max_quota_monthly_jobs: z.number().int().positive().optional(),
  timeout_ms: z.number().int().min(1000).max(60000).optional().default(15000),
});

export const storageS3SecretSchema = z.object({
  access_key: z.string().min(1),
  secret_key: z.string().min(1),
});

export const tokenSecretSchema = z.object({
  api_token: z.string().min(1),
});

export const providerTestCheckSchema = z.object({
  name: z.string(),
  passed: z.boolean(),
  detail: z.string(),
  latency_ms: z.number().nonnegative().optional(),
});

export const providerTestResultSchema = z.object({
  provider_id: z.string().uuid(),
  provider_type: providerTypeSchema,
  verified: z.boolean(),
  tested_at: z.string().datetime(),
  checks: z.array(providerTestCheckSchema),
  error: z.string().nullable().optional(),
});

export type ProviderTestResult = z.infer<typeof providerTestResultSchema>;
