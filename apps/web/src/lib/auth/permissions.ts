import type { InfrastructureProviderRecord, TenantStatus, UserRole } from '@inmo3d/shared';

export interface RouteAccessResult {
  allowed: boolean;
  reason?: 'unauthenticated' | 'forbidden_role' | 'tenant_suspended' | 'missing_tenant';
}

export function canAccessAdminRoute(role: UserRole | null | undefined): boolean {
  return role === 'super_admin';
}

export function canAccessDashboardRoute(
  role: UserRole | null | undefined,
  tenantStatus: TenantStatus | null | undefined
): RouteAccessResult {
  if (!role) {
    return { allowed: false, reason: 'unauthenticated' };
  }
  if (role === 'super_admin') {
    return { allowed: true };
  }
  if (role !== 'tenant_admin' && role !== 'agent') {
    return { allowed: false, reason: 'forbidden_role' };
  }
  if (!tenantStatus) {
    return { allowed: false, reason: 'missing_tenant' };
  }
  if (tenantStatus === 'suspended') {
    return { allowed: false, reason: 'tenant_suspended' };
  }
  return { allowed: true };
}

export function canArchiveProperty(role: UserRole | null | undefined): boolean {
  return role === 'tenant_admin' || role === 'super_admin';
}

export function canEditTenantBranding(role: UserRole | null | undefined): boolean {
  return role === 'tenant_admin' || role === 'super_admin';
}

export function canRotateApiKey(role: UserRole | null | undefined): boolean {
  return role === 'tenant_admin' || role === 'super_admin';
}

export function canPromoteOrAssignProvider(
  provider: Pick<InfrastructureProviderRecord, 'is_verified'> | null | undefined
): boolean {
  return Boolean(provider && provider.is_verified === true);
}

const SAFE_INTERNAL_NEXT_REGEX = /^\/(admin|dashboard)(\/[a-zA-Z0-9/_-]*)?$/;

/**
 * Prevents open-redirect attacks on `/login?next=...` by permitting only
 * strict internal `/admin` and `/dashboard` relative paths.
 */
export function sanitizeInternalNextPath(next: string | null | undefined): string | null {
  if (!next || typeof next !== 'string') return null;
  if (next.includes('//') || next.includes('\\') || next.includes('..')) return null;
  return SAFE_INTERNAL_NEXT_REGEX.test(next) ? next : null;
}
