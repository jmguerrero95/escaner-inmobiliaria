-- ============================================================================
-- INMO3D SaaS Platform - Migration 001: Initial Schema
-- Multi-Tenant 3D Digital Twins with Interchangeable Infrastructure Providers
-- ============================================================================

-- Required extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS supabase_vault;

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
CREATE TYPE public.tenant_plan AS ENUM ('agent', 'pro', 'agency');
CREATE TYPE public.tenant_status AS ENUM ('active', 'suspended');
CREATE TYPE public.migration_status AS ENUM (
  'idle',
  'dual_write',
  'syncing',
  'shadow_ready',
  'grace_period'
);
CREATE TYPE public.user_role AS ENUM ('super_admin', 'tenant_admin', 'agent');
CREATE TYPE public.provider_type AS ENUM ('storage_s3', 'compute_gpu', 'ai_llm');
CREATE TYPE public.property_status AS ENUM (
  'uploading',
  'queued',
  'processing',
  'ready',
  'archived',
  'failed'
);
CREATE TYPE public.render_job_status AS ENUM (
  'pending',
  'processing',
  'completed',
  'failed'
);

-- ----------------------------------------------------------------------------
-- Utility functions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_safe_relative_path(p text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    p IS NOT NULL
    AND length(btrim(p)) > 0
    AND p = btrim(p)
    AND p !~* '^[a-z][a-z0-9+.-]*://'
    AND left(p, 1) NOT IN ('/', E'\\')
    AND left(p, 2) <> '//'
    AND p NOT LIKE '%..%'
    AND p NOT LIKE '%' || E'\\' || '%'
    AND p !~ '[[:cntrl:]]';
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. infrastructure_providers
-- Interchangeable S3 storage, GPU compute workers, and AI LLM endpoints.
-- Credentials live strictly in Supabase Vault via vault_secret_id.
-- ----------------------------------------------------------------------------
CREATE TABLE public.infrastructure_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  type public.provider_type NOT NULL,
  is_global_default boolean NOT NULL DEFAULT false,
  is_verified boolean NOT NULL DEFAULT false,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  vault_secret_id uuid NULL REFERENCES vault.secrets(id) ON DELETE SET NULL,
  current_usage_mb numeric(14, 2) NOT NULL DEFAULT 0 CHECK (current_usage_mb >= 0),
  current_monthly_jobs integer NOT NULL DEFAULT 0 CHECK (current_monthly_jobs >= 0),
  current_monthly_egress_mb numeric(14, 2) NOT NULL DEFAULT 0 CHECK (current_monthly_egress_mb >= 0),
  last_verified_at timestamptz NULL,
  last_test_result_json jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- At most one global default provider per type
CREATE UNIQUE INDEX idx_providers_one_global_default_per_type
  ON public.infrastructure_providers (type)
  WHERE is_global_default = true;

CREATE INDEX idx_providers_type_verified
  ON public.infrastructure_providers (type, is_verified);

-- ----------------------------------------------------------------------------
-- 2. tenants (Real estate agencies / clients)
-- ----------------------------------------------------------------------------
CREATE TABLE public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  plan public.tenant_plan NOT NULL DEFAULT 'agent',
  max_active_properties integer NOT NULL DEFAULT 5 CHECK (max_active_properties >= 0),
  status public.tenant_status NOT NULL DEFAULT 'active',
  branding_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  allowed_domains text[] NOT NULL DEFAULT ARRAY[]::text[],
  api_key_hash text NULL,

  -- Provider routing overrides (NULL = Global Default)
  storage_provider_override_id uuid NULL REFERENCES public.infrastructure_providers(id) ON DELETE SET NULL,
  compute_provider_override_id uuid NULL REFERENCES public.infrastructure_providers(id) ON DELETE SET NULL,
  ai_provider_override_id uuid NULL REFERENCES public.infrastructure_providers(id) ON DELETE SET NULL,

  -- Mirror migration state machine
  migration_status public.migration_status NOT NULL DEFAULT 'idle',
  target_storage_provider_id uuid NULL REFERENCES public.infrastructure_providers(id) ON DELETE SET NULL,
  previous_storage_provider_id uuid NULL REFERENCES public.infrastructure_providers(id) ON DELETE SET NULL,
  migration_grace_until timestamptz NULL,
  migration_metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_tenants_status ON public.tenants (status);
CREATE INDEX idx_tenants_migration_status ON public.tenants (migration_status);

-- ----------------------------------------------------------------------------
-- 3. profiles (Users & RBAC bound to auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  role public.user_role NOT NULL DEFAULT 'agent',
  full_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_profiles_tenant_required_for_non_super_admin
    CHECK (role = 'super_admin' OR tenant_id IS NOT NULL)
);

CREATE INDEX idx_profiles_tenant_role ON public.profiles (tenant_id, role);

-- ----------------------------------------------------------------------------
-- 4. properties (Real estate digital twins - RELATIVE PATHS ONLY)
-- ----------------------------------------------------------------------------
CREATE TABLE public.properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  title text NOT NULL,
  status public.property_status NOT NULL DEFAULT 'uploading',

  -- CRITICAL RULE: Strictly relative storage paths (never absolute URLs)
  base_relative_path text NOT NULL CHECK (public.is_safe_relative_path(base_relative_path)),
  splat_file text NULL DEFAULT 'model.spz'
    CHECK (splat_file IS NULL OR public.is_safe_relative_path(splat_file)),
  mesh_file text NULL DEFAULT 'mesh.glb'
    CHECK (mesh_file IS NULL OR public.is_safe_relative_path(mesh_file)),
  fallback_360_path text NULL
    CHECK (fallback_360_path IS NULL OR public.is_safe_relative_path(fallback_360_path)),

  floorplan_json jsonb NULL,
  telemetry_json jsonb NULL,
  hd_hotspots_json jsonb NOT NULL DEFAULT '[]'::jsonb,

  total_size_mb numeric(12, 2) NOT NULL DEFAULT 0 CHECK (total_size_mb >= 0),
  views_count bigint NOT NULL DEFAULT 0 CHECK (views_count >= 0),
  layers_config_json jsonb NOT NULL DEFAULT jsonb_build_object(
    'signal_heatmap_4g5g', true,
    'wifi_heatmap', false,
    'solar_simulator', true,
    'measurements', true,
    'hd_hotspots', true
  ),

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_properties_tenant_status ON public.properties (tenant_id, status);
CREATE INDEX idx_properties_created_by ON public.properties (created_by);

-- ----------------------------------------------------------------------------
-- 5. render_jobs (Processing queue)
-- ----------------------------------------------------------------------------
CREATE TABLE public.render_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  compute_provider_id uuid NULL REFERENCES public.infrastructure_providers(id) ON DELETE SET NULL,
  status public.render_job_status NOT NULL DEFAULT 'pending',
  feature_flags_used jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_log text NULL,
  duration_seconds integer NULL CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  started_at timestamptz NULL,
  completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_render_jobs_tenant_status ON public.render_jobs (tenant_id, status);
CREATE INDEX idx_render_jobs_property ON public.render_jobs (property_id);

-- ----------------------------------------------------------------------------
-- Updated-at triggers
-- ----------------------------------------------------------------------------
CREATE TRIGGER trg_providers_updated_at
  BEFORE UPDATE ON public.infrastructure_providers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_properties_updated_at
  BEFORE UPDATE ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_render_jobs_updated_at
  BEFORE UPDATE ON public.render_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
