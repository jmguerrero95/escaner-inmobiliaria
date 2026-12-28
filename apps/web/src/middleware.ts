import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { buildFrameAncestorsCsp } from '@inmo3d/shared';
import {
  canAccessAdminRoute,
  canAccessDashboardRoute,
} from '@/lib/auth/permissions';
import { viewerCspCache } from '@/lib/cache/csp-cache';

const VALID_VIEWER_SLUG_REGEX = /^[a-z0-9-]{1,120}$/;
const NEGATIVE_CSP_CACHE_TTL_MS = 60_000;

async function resolveViewerCsp(slug: string): Promise<{ csp: string; cacheStatus: 'HIT' | 'MISS' | 'BYPASS' }> {
  if (!slug || slug === 'demo' || !VALID_VIEWER_SLUG_REGEX.test(slug)) {
    return { csp: "frame-ancestors 'self'", cacheStatus: 'BYPASS' };
  }

  const cached = viewerCspCache.get(slug);
  if (cached) {
    return { csp: cached, cacheStatus: 'HIT' };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return { csp: "frame-ancestors 'self'", cacheStatus: 'BYPASS' };
  }

  try {
    const url = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/properties?slug=eq.${encodeURIComponent(
      slug
    )}&select=tenants(allowed_domains)&limit=1`;
    const res = await fetch(url, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      return { csp: "frame-ancestors 'self'", cacheStatus: 'BYPASS' };
    }

    const rows = (await res.json()) as Array<{
      tenants?: { allowed_domains?: string[] } | Array<{ allowed_domains?: string[] }> | null;
    }>;
    if (!rows || rows.length === 0) {
      // Negative cache for 60s to prevent DB amplification on unknown slugs
      viewerCspCache.set(slug, "frame-ancestors 'self'", NEGATIVE_CSP_CACHE_TTL_MS);
      return { csp: "frame-ancestors 'self'", cacheStatus: 'MISS' };
    }

    const tenantField = rows[0]?.tenants;
    const allowedDomains = Array.isArray(tenantField)
      ? tenantField[0]?.allowed_domains
      : tenantField?.allowed_domains;

    const csp = buildFrameAncestorsCsp(allowedDomains ?? []);
    viewerCspCache.set(slug, csp);
    return { csp, cacheStatus: 'MISS' };
  } catch {
    return { csp: "frame-ancestors 'self'", cacheStatus: 'BYPASS' };
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Public viewer routes with dynamic CSP frame-ancestors (5-min Edge cache)
  if (pathname.startsWith('/viewer/')) {
    const slug = pathname.split('/')[2] ?? '';
    const { csp, cacheStatus } = await resolveViewerCsp(slug);
    const response = NextResponse.next();
    response.headers.set('Content-Security-Policy', csp);
    response.headers.set('X-INMO3D-CSP-Cache', cacheStatus);
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    return response;
  }

  // Only protect /admin/* and /dashboard/*
  const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/');
  const isDashboardPath = pathname === '/dashboard' || pathname.startsWith('/dashboard/');
  if (!isAdminPath && !isDashboardPath) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    loginUrl.searchParams.set('error', 'env_missing');
    return NextResponse.redirect(loginUrl);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Lookup profile & tenant status via REST (Edge-safe)
  let bearerForRest = serviceKey;
  if (!bearerForRest) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    bearerForRest = session?.access_token;
  }
  if (!bearerForRest) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('error', 'profile_lookup_failed');
    return NextResponse.redirect(loginUrl);
  }
  const restApiKey = serviceKey || supabaseAnonKey;
  const profileUrl = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/profiles?id=eq.${encodeURIComponent(
    user.id
  )}&select=role,tenant_id,tenants(status)&limit=1`;

  let role: 'super_admin' | 'tenant_admin' | 'agent' | null = null;
  let tenantStatus: 'active' | 'suspended' | null = null;

  try {
    const profileRes = await fetch(profileUrl, {
      headers: {
        apikey: restApiKey,
        Authorization: `Bearer ${bearerForRest}`,
      },
      cache: 'no-store',
    });

    if (profileRes.ok) {
      const rows = (await profileRes.json()) as Array<{
        role?: 'super_admin' | 'tenant_admin' | 'agent';
        tenants?: { status?: 'active' | 'suspended' } | Array<{ status?: 'active' | 'suspended' }> | null;
      }>;
      const row = rows[0];
      if (row?.role) {
        role = row.role;
      }
      const tenantField = row?.tenants;
      tenantStatus = Array.isArray(tenantField)
        ? (tenantField[0]?.status ?? null)
        : (tenantField?.status ?? null);
    }
  } catch {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('error', 'profile_lookup_failed');
    return NextResponse.redirect(loginUrl);
  }

  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  if (isAdminPath) {
    if (!canAccessAdminRoute(role)) {
      const fallback = role ? '/dashboard' : '/login?error=forbidden';
      return NextResponse.redirect(new URL(fallback, request.url));
    }
    return response;
  }

  if (isDashboardPath) {
    const access = canAccessDashboardRoute(role, tenantStatus);
    if (!access.allowed) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('error', access.reason ?? 'forbidden');
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  return response;
}

export const config = {
  matcher: ['/admin/:path*', '/dashboard/:path*', '/viewer/:path*', '/login'],
};
