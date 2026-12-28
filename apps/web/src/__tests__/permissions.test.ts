import { describe, expect, it } from 'vitest';
import {
  updatePropertyDashboardSchema,
  updateTenantBrandingSchema,
} from '@inmo3d/shared';
import {
  canAccessAdminRoute,
  canAccessDashboardRoute,
  canArchiveProperty,
  canEditTenantBranding,
  canPromoteOrAssignProvider,
  canRotateApiKey,
} from '@/lib/auth/permissions';

describe('role and route permissions', () => {
  it('restricts /admin exclusively to super_admin', () => {
    expect(canAccessAdminRoute('super_admin')).toBe(true);
    expect(canAccessAdminRoute('tenant_admin')).toBe(false);
    expect(canAccessAdminRoute('agent')).toBe(false);
    expect(canAccessAdminRoute(null)).toBe(false);
  });

  it('blocks /dashboard when tenant is suspended or unauthenticated', () => {
    expect(canAccessDashboardRoute('tenant_admin', 'active')).toEqual({ allowed: true });
    expect(canAccessDashboardRoute('agent', 'active')).toEqual({ allowed: true });
    expect(canAccessDashboardRoute('tenant_admin', 'suspended')).toEqual({
      allowed: false,
      reason: 'tenant_suspended',
    });
    expect(canAccessDashboardRoute('agent', 'suspended')).toEqual({
      allowed: false,
      reason: 'tenant_suspended',
    });
    expect(canAccessDashboardRoute(null, 'active')).toEqual({
      allowed: false,
      reason: 'unauthenticated',
    });
  });

  it('restricts archive, branding edit, and API key rotation to tenant_admin / super_admin', () => {
    expect(canArchiveProperty('tenant_admin')).toBe(true);
    expect(canArchiveProperty('super_admin')).toBe(true);
    expect(canArchiveProperty('agent')).toBe(false);

    expect(canEditTenantBranding('tenant_admin')).toBe(true);
    expect(canEditTenantBranding('agent')).toBe(false);

    expect(canRotateApiKey('tenant_admin')).toBe(true);
    expect(canRotateApiKey('agent')).toBe(false);
  });

  it('blocks promoting or assigning unverified providers', () => {
    expect(canPromoteOrAssignProvider({ is_verified: false })).toBe(false);
    expect(canPromoteOrAssignProvider({ is_verified: true })).toBe(true);
    expect(canPromoteOrAssignProvider(null)).toBe(false);
  });

  it('rejects empty PATCH payloads on dashboard schemas', () => {
    expect(updatePropertyDashboardSchema.safeParse({}).success).toBe(false);
    expect(updatePropertyDashboardSchema.safeParse({ status: 'archived' }).success).toBe(true);
    expect(updateTenantBrandingSchema.safeParse({}).success).toBe(false);
    expect(updateTenantBrandingSchema.safeParse({ name: 'Inmo Demo' }).success).toBe(true);
  });
});
