-- ============================================================================
-- INMO3D SaaS Platform - Migration 003: Vault Helpers & Atomic Migration RPCs
-- Strictly restricted to service_role (never callable by anon/authenticated).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Supabase Vault wrappers (store / read / update provider credentials)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.store_provider_secret(
  p_name text,
  p_secret text,
  p_description text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  v_secret_id uuid;
BEGIN
  SELECT vault.create_secret(p_secret, p_name, p_description)
    INTO v_secret_id;
  RETURN v_secret_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_provider_secret(
  p_secret_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  v_decrypted text;
BEGIN
  SELECT decrypted_secret
    INTO v_decrypted
  FROM vault.decrypted_secrets
  WHERE id = p_secret_id;

  RETURN v_decrypted;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_provider_secret(
  p_secret_id uuid,
  p_secret text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
BEGIN
  PERFORM vault.update_secret(p_secret_id, p_secret);
END;
$$;

-- ----------------------------------------------------------------------------
-- Active property quota counter
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.count_active_properties(
  p_tenant_id uuid
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::integer
  FROM public.properties
  WHERE tenant_id = p_tenant_id
    AND status IN ('uploading', 'queued', 'processing', 'ready');
$$;

-- ----------------------------------------------------------------------------
-- Atomic Mirror Migration: Cutover (shadow_ready -> grace_period)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.execute_tenant_storage_cutover(
  p_tenant_id uuid,
  p_grace_days integer DEFAULT 7
)
RETURNS public.tenants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant public.tenants;
  v_grace_until timestamptz;
BEGIN
  IF p_grace_days < 1 OR p_grace_days > 30 THEN
    RAISE EXCEPTION 'p_grace_days must be between 1 and 30'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_tenant
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant % not found', p_tenant_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_tenant.migration_status <> 'shadow_ready' THEN
    RAISE EXCEPTION 'Cannot cutover from migration_status=% (expected shadow_ready)', v_tenant.migration_status
      USING ERRCODE = '40900';
  END IF;

  IF v_tenant.target_storage_provider_id IS NULL THEN
    RAISE EXCEPTION 'target_storage_provider_id is NULL; cannot cutover'
      USING ERRCODE = '40900';
  END IF;

  v_grace_until := now() + make_interval(days => p_grace_days);

  UPDATE public.tenants
  SET
    previous_storage_provider_id = v_tenant.storage_provider_override_id,
    storage_provider_override_id = v_tenant.target_storage_provider_id,
    migration_status = 'grace_period',
    migration_grace_until = v_grace_until,
    migration_metadata_json = COALESCE(v_tenant.migration_metadata_json, '{}'::jsonb)
      || jsonb_build_object(
        'last_cutover_at', now(),
        'previous_override_id', v_tenant.storage_provider_override_id
      )
  WHERE id = p_tenant_id
  RETURNING * INTO v_tenant;

  RETURN v_tenant;
END;
$$;

-- ----------------------------------------------------------------------------
-- Atomic Mirror Migration: 1-Click Rollback during grace period
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.execute_tenant_storage_rollback(
  p_tenant_id uuid,
  p_next_status public.migration_status DEFAULT 'shadow_ready'
)
RETURNS public.tenants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant public.tenants;
BEGIN
  IF p_next_status NOT IN ('shadow_ready', 'idle') THEN
    RAISE EXCEPTION 'Invalid rollback target status: %', p_next_status
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_tenant
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant % not found', p_tenant_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_tenant.migration_status <> 'grace_period' THEN
    RAISE EXCEPTION 'Cannot rollback from migration_status=% (expected grace_period)', v_tenant.migration_status
      USING ERRCODE = '40900';
  END IF;

  IF v_tenant.migration_grace_until IS NULL OR v_tenant.migration_grace_until <= now() THEN
    RAISE EXCEPTION 'Grace period has expired; rollback is no longer available'
      USING ERRCODE = '40900';
  END IF;

  UPDATE public.tenants
  SET
    storage_provider_override_id = v_tenant.previous_storage_provider_id,
    migration_status = p_next_status,
    migration_grace_until = NULL,
    target_storage_provider_id = CASE
      WHEN p_next_status = 'idle' THEN NULL
      ELSE v_tenant.target_storage_provider_id
    END,
    migration_metadata_json = COALESCE(v_tenant.migration_metadata_json, '{}'::jsonb)
      || jsonb_build_object('last_rollback_at', now())
  WHERE id = p_tenant_id
  RETURNING * INTO v_tenant;

  RETURN v_tenant;
END;
$$;

-- ----------------------------------------------------------------------------
-- Lockdown privileges: ONLY service_role can execute Vault & Migration RPCs
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.store_provider_secret(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_provider_secret(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_provider_secret(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.count_active_properties(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.execute_tenant_storage_cutover(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.execute_tenant_storage_rollback(uuid, public.migration_status) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.store_provider_secret(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_provider_secret(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_provider_secret(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.count_active_properties(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.execute_tenant_storage_cutover(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.execute_tenant_storage_rollback(uuid, public.migration_status) TO service_role;
