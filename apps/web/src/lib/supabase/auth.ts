import { createServerClient } from '@supabase/ssr';
import type { User } from '@supabase/supabase-js';
import type { ProfileRecord } from '@inmo3d/shared';
import { getSupabaseAdminClient } from './admin';
import { ApiError } from './errors';

export interface AuthContext {
  user: User;
  profile: ProfileRecord;
}

function parseBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization') ?? request.headers.get('Authorization');
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function parseCookieMap(cookieHeader: string | null): Array<{ name: string; value: string }> {
  if (!cookieHeader) return [];
  return cookieHeader
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf('=');
      if (idx === -1) return { name: part, value: '' };
      return {
        name: part.slice(0, idx).trim(),
        value: decodeURIComponent(part.slice(idx + 1).trim()),
      };
    });
}

/**
 * Resolves the authenticated Supabase user and profile from either:
 * 1. `Authorization: Bearer <jwt>` header
 * 2. Supabase SSR auth cookies
 */
export async function authenticateRequest(request: Request): Promise<AuthContext | null> {
  const admin = getSupabaseAdminClient();
  let user: User | null = null;

  const bearerToken = parseBearerToken(request);
  if (bearerToken) {
    const { data, error } = await admin.auth.getUser(bearerToken);
    if (error || !data.user) {
      return null;
    }
    user = data.user;
  } else {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseAnonKey) {
      return null;
    }

    const cookies = parseCookieMap(request.headers.get('cookie'));
    const ssrClient = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return cookies;
        },
        setAll() {
          // Read-only inside route helper
        },
      },
    });

    const { data, error } = await ssrClient.auth.getUser();
    if (error || !data.user) {
      return null;
    }
    user = data.user;
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) {
    return null;
  }

  return {
    user,
    profile: profile as ProfileRecord,
  };
}

export async function requireAuth(request: Request): Promise<AuthContext> {
  const ctx = await authenticateRequest(request);
  if (!ctx) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Valid authentication token or session is required');
  }
  return ctx;
}

export async function requireSuperAdmin(request: Request): Promise<AuthContext> {
  const ctx = await requireAuth(request);
  if (ctx.profile.role !== 'super_admin') {
    throw new ApiError(403, 'FORBIDDEN', 'Super-Admin role is required for this endpoint');
  }
  return ctx;
}
