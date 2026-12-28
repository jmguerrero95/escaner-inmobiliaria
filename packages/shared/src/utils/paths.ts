const PROTOCOL_REGEX = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;
const ALLOWED_CSP_ORIGIN_REGEX =
  /^(https?:\/\/)?(\*\.)?[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*(:\d{1,5})?$/;
const LOCALHOST_CSP_REGEX = /^https?:\/\/localhost(:\d{1,5})?$/i;

/**
 * Validates that a storage key / asset path is strictly relative and safe.
 * Rejects absolute URLs (http://, https://, s3://, //), leading slashes,
 * backslashes, traversal segments (`..`), empty strings, and control chars.
 */
export function isValidRelativePath(input: string): boolean {
  if (typeof input !== 'string') return false;
  const trimmed = input.trim();
  if (!trimmed || trimmed !== input) return false;
  if (CONTROL_CHAR_REGEX.test(trimmed)) return false;
  if (PROTOCOL_REGEX.test(trimmed)) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('\\') || trimmed.startsWith('//')) {
    return false;
  }
  if (trimmed.includes('\\')) return false;

  const segments = trimmed.split('/');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') {
      return false;
    }
  }
  return true;
}

/**
 * Canonical tenant-isolated base relative path for a property.
 */
export function buildPropertyBasePath(tenantId: string, propertyId: string): string {
  const path = `tenants/${tenantId}/props/${propertyId}`;
  if (!isValidRelativePath(path)) {
    throw new Error('Invalid tenantId or propertyId for base_relative_path');
  }
  return path;
}

/**
 * Safely joins relative storage key segments without duplicate slashes or traversal.
 */
export function joinRelativeStorageKey(...segments: string[]): string {
  const cleaned = segments
    .map((s) => s.replace(/^\/+|\/+$/g, ''))
    .filter((s) => s.length > 0);
  const joined = cleaned.join('/');
  if (!isValidRelativePath(joined)) {
    throw new Error(`Unsafe relative storage key: "${joined}"`);
  }
  return joined;
}

/**
 * Builds a sanitized `Content-Security-Policy` `frame-ancestors` directive
 * from tenant `allowed_domains`.
 */
export function buildFrameAncestorsCsp(allowedDomains: string[] | null | undefined): string {
  const directives = new Set<string>(["'self'"]);

  if (Array.isArray(allowedDomains)) {
    for (const raw of allowedDomains) {
      if (typeof raw !== 'string') continue;
      const candidate = raw.trim().replace(/\/+$/, '');
      if (!candidate || candidate.includes(';') || /\s/.test(candidate)) continue;

      if (candidate === "'none'") {
        return "frame-ancestors 'none'";
      }

      if (LOCALHOST_CSP_REGEX.test(candidate)) {
        directives.add(candidate.toLowerCase());
        continue;
      }

      if (ALLOWED_CSP_ORIGIN_REGEX.test(candidate)) {
        if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
          directives.add(candidate.toLowerCase());
        } else {
          directives.add(`https://${candidate.toLowerCase()}`);
        }
      }
    }
  }

  return `frame-ancestors ${Array.from(directives).join(' ')}`;
}
