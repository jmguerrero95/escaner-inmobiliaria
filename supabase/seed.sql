-- ============================================================================
-- INMO3D SaaS Platform - Local Development Seed Data
-- Providers start with is_verified = false and NO hardcoded secrets.
-- Register real credentials via Vault (public.store_provider_secret).
-- ============================================================================

INSERT INTO public.infrastructure_providers (
  id, name, type, is_global_default, is_verified, config_json
)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'Default S3 Compatible (Cloudflare R2 / Tigris / B2 / MinIO)',
    'storage_s3',
    true,
    false,
    jsonb_build_object(
      'endpoint', 'https://s3.example.com',
      'bucket', 'inmo3d-assets-dev',
      'region', 'auto',
      'force_path_style', true,
      'presign_ttl_seconds', 900,
      'max_quota_gb', 500
    )
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'Default Python GPU Worker',
    'compute_gpu',
    true,
    false,
    jsonb_build_object(
      'worker_url', 'http://localhost:8000',
      'health_path', '/health',
      'test_job_path', '/jobs/test',
      'max_quota_monthly_jobs', 1000,
      'timeout_ms', 15000
    )
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'Default AI LLM Provider',
    'ai_llm',
    true,
    false,
    jsonb_build_object(
      'endpoint', 'https://api.openai.com/v1/chat/completions',
      'model_name', 'gpt-4o-mini',
      'max_quota_monthly_jobs', 5000,
      'timeout_ms', 15000
    )
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tenants (
  id, name, slug, plan, max_active_properties, status, branding_json, allowed_domains
)
VALUES (
  '22222222-2222-4222-8222-222222222201',
  'Inmobiliaria Demo Horizonte',
  'demo-horizonte',
  'pro',
  25,
  'active',
  jsonb_build_object(
    'primary_color', '#0f172a',
    'secondary_color', '#0ea5e9',
    'whatsapp_number', '+34600000000'
  ),
  ARRAY['http://localhost:3000', 'https://demo-horizonte.example.com']
)
ON CONFLICT (id) DO NOTHING;
