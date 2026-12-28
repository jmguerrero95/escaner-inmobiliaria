-- ============================================================================
-- INMO3D SaaS Platform - Migration 004: Audit Hardening & Atomic RPCs
-- Fixes defaults alignment, atomic counters, Vault cleanup & DB aggregation.
-- ============================================================================

-- 1. Align property defaults with hardened Phase 2/3 viewer contract
ALTER TABLE public.properties
  ALTER COLUMN splat_file SET DEFAULT 'model.splat';

ALTER TABLE public.properties
  ALTER COLUMN layers_config_json SET DEFAULT jsonb_build_object(
    'signal_heatmap_4g5g', true,
    'wifi_heatmap', false,
    'solar_simulator', true,
    'measurements', true,
    'floorplan_2d', true,
    'hd_hotspots', true
  );

-- 2. Atomic provider monthly jobs increment (prevents lost updates)
CREATE OR REPLACE FUNCTION public.increment_provider_monthly_jobs(
  p_provider_id uuid,
  p_delta integer DEFAULT 1
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.infrastructure_providers
  SET current_monthly_jobs = GREATEST(0, current_monthly_jobs + p_delta)
  WHERE id = p_provider_id;
$$;

-- 3. Atomic property views counter
CREATE OR REPLACE FUNCTION public.increment_property_views(
  p_property_id uuid
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.properties
  SET views_count = views_count + 1
  WHERE id = p_property_id;
$$;

-- 4. Vault secret cleanup helper (prevents orphan secrets on provider delete)
CREATE OR REPLACE FUNCTION public.delete_provider_secret(
  p_secret_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
BEGIN
  DELETE FROM vault.secrets WHERE id = p_secret_id;
END;
$$;

-- 5. Server-side tenant property stats aggregation (avoids loading all properties in Node)
CREATE OR REPLACE FUNCTION public.get_tenant_property_stats()
RETURNS TABLE(
  tenant_id uuid,
  active_count integer,
  sample_slugs text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH ranked AS (
    SELECT
      p.tenant_id,
      p.slug,
      p.status,
      ROW_NUMBER() OVER (PARTITION BY p.tenant_id ORDER BY p.created_at DESC) AS rn
    FROM public.properties p
  )
  SELECT
    r.tenant_id,
    COUNT(*) FILTER (
      WHERE r.status IN ('uploading', 'queued', 'processing', 'ready')
    )::integer AS active_count,
    COALESCE(
      ARRAY_AGG(r.slug ORDER BY r.rn) FILTER (WHERE r.rn <= 5),
      ARRAY[]::text[]
    ) AS sample_slugs
  FROM ranked r
  GROUP BY r.tenant_id;
$$;

-- Strict privilege lockdown: ONLY service_role
REVOKE ALL ON FUNCTION public.increment_provider_monthly_jobs(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.increment_property_views(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_provider_secret(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_tenant_property_stats() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.increment_provider_monthly_jobs(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_property_views(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_provider_secret(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_tenant_property_stats() TO service_role;
