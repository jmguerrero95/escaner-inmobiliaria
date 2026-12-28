-- ============================================================================
-- INMO3D SaaS Platform - Migration 002: Strict Row Level Security (RLS)
-- Enabled on ALL tables from day 1.
-- ============================================================================

-- Helper functions (SECURITY DEFINER to avoid recursive RLS lookups)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tenant_id FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT role = 'super_admin' FROM public.profiles WHERE id = auth.uid()), false);
$$;

-- Restrict helper execution to authenticated roles
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_user_tenant_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_tenant_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Enable RLS on ALL tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.infrastructure_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.render_jobs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Column-level guard triggers (prevent privilege escalation)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_tenant_update_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Bypass for service_role (backend admin actions / migrations) and super_admin
  IF auth.role() = 'service_role' OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  -- Non-super-admins (tenant_admin) cannot alter billing, limits, status,
  -- API keys, provider overrides, or mirror migration fields.
  IF NEW.slug IS DISTINCT FROM OLD.slug
     OR NEW.plan IS DISTINCT FROM OLD.plan
     OR NEW.max_active_properties IS DISTINCT FROM OLD.max_active_properties
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.api_key_hash IS DISTINCT FROM OLD.api_key_hash
     OR NEW.storage_provider_override_id IS DISTINCT FROM OLD.storage_provider_override_id
     OR NEW.compute_provider_override_id IS DISTINCT FROM OLD.compute_provider_override_id
     OR NEW.ai_provider_override_id IS DISTINCT FROM OLD.ai_provider_override_id
     OR NEW.migration_status IS DISTINCT FROM OLD.migration_status
     OR NEW.target_storage_provider_id IS DISTINCT FROM OLD.target_storage_provider_id
     OR NEW.previous_storage_provider_id IS DISTINCT FROM OLD.previous_storage_provider_id
     OR NEW.migration_grace_until IS DISTINCT FROM OLD.migration_grace_until
     OR NEW.migration_metadata_json IS DISTINCT FROM OLD.migration_metadata_json THEN
    RAISE EXCEPTION 'Forbidden: tenant_admin can only update name, branding_json, and allowed_domains'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_enforce_tenant_update_permissions
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.enforce_tenant_update_permissions();

CREATE OR REPLACE FUNCTION public.enforce_profile_update_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role public.user_role;
BEGIN
  IF auth.role() = 'service_role' OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  v_role := public.current_user_role();

  IF v_role = 'agent' THEN
    IF NEW.id <> auth.uid()
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      RAISE EXCEPTION 'Forbidden: agent can only update their own full_name'
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_role = 'tenant_admin' THEN
    IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
       OR NEW.role = 'super_admin'
       OR OLD.role = 'super_admin' THEN
      RAISE EXCEPTION 'Forbidden: tenant_admin cannot modify tenant ownership or super_admin roles'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_enforce_profile_update_permissions
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_update_permissions();

-- ----------------------------------------------------------------------------
-- 1. infrastructure_providers policies (super_admin ONLY)
-- ----------------------------------------------------------------------------
CREATE POLICY providers_super_admin_all
  ON public.infrastructure_providers
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 2. tenants policies
-- ----------------------------------------------------------------------------
CREATE POLICY tenants_super_admin_all
  ON public.tenants
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE POLICY tenants_member_select
  ON public.tenants
  FOR SELECT
  TO authenticated
  USING (id = public.current_user_tenant_id());

CREATE POLICY tenants_admin_update_own
  ON public.tenants
  FOR UPDATE
  TO authenticated
  USING (
    id = public.current_user_tenant_id()
    AND public.current_user_role() = 'tenant_admin'
  )
  WITH CHECK (
    id = public.current_user_tenant_id()
    AND public.current_user_role() = 'tenant_admin'
  );

-- ----------------------------------------------------------------------------
-- 3. profiles policies
-- ----------------------------------------------------------------------------
CREATE POLICY profiles_super_admin_all
  ON public.profiles
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE POLICY profiles_tenant_select
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.current_user_tenant_id());

CREATE POLICY profiles_tenant_admin_insert
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'tenant_admin'
    AND tenant_id = public.current_user_tenant_id()
    AND role IN ('tenant_admin', 'agent')
  );

CREATE POLICY profiles_tenant_admin_update
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'tenant_admin'
    AND tenant_id = public.current_user_tenant_id()
    AND role <> 'super_admin'
  )
  WITH CHECK (
    public.current_user_role() = 'tenant_admin'
    AND tenant_id = public.current_user_tenant_id()
    AND role IN ('tenant_admin', 'agent')
  );

CREATE POLICY profiles_tenant_admin_delete
  ON public.profiles
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'tenant_admin'
    AND tenant_id = public.current_user_tenant_id()
    AND role = 'agent'
  );

CREATE POLICY profiles_agent_update_self
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'agent'
    AND id = auth.uid()
  )
  WITH CHECK (
    public.current_user_role() = 'agent'
    AND id = auth.uid()
  );

-- ----------------------------------------------------------------------------
-- 4. properties policies
-- agent: SELECT tenant props, INSERT own props, UPDATE own props, NO DELETE.
-- ----------------------------------------------------------------------------
CREATE POLICY properties_super_admin_all
  ON public.properties
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE POLICY properties_tenant_select
  ON public.properties
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.current_user_tenant_id());

CREATE POLICY properties_tenant_admin_insert
  ON public.properties
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'tenant_admin'
    AND tenant_id = public.current_user_tenant_id()
  );

CREATE POLICY properties_agent_insert
  ON public.properties
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'agent'
    AND tenant_id = public.current_user_tenant_id()
    AND created_by = auth.uid()
  );

CREATE POLICY properties_tenant_admin_update
  ON public.properties
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'tenant_admin'
    AND tenant_id = public.current_user_tenant_id()
  )
  WITH CHECK (
    public.current_user_role() = 'tenant_admin'
    AND tenant_id = public.current_user_tenant_id()
  );

CREATE POLICY properties_agent_update_own
  ON public.properties
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'agent'
    AND tenant_id = public.current_user_tenant_id()
    AND created_by = auth.uid()
  )
  WITH CHECK (
    public.current_user_role() = 'agent'
    AND tenant_id = public.current_user_tenant_id()
    AND created_by = auth.uid()
  );

CREATE POLICY properties_tenant_admin_delete
  ON public.properties
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'tenant_admin'
    AND tenant_id = public.current_user_tenant_id()
  );

-- ----------------------------------------------------------------------------
-- 5. render_jobs policies
-- ----------------------------------------------------------------------------
CREATE POLICY render_jobs_super_admin_all
  ON public.render_jobs
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE POLICY render_jobs_tenant_select
  ON public.render_jobs
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.current_user_tenant_id());

CREATE POLICY render_jobs_tenant_insert
  ON public.render_jobs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id = public.current_user_tenant_id()
    AND EXISTS (
      SELECT 1
      FROM public.properties p
      WHERE p.id = property_id
        AND p.tenant_id = public.current_user_tenant_id()
    )
  );
