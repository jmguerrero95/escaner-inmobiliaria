import { describe, expect, it } from 'vitest';
import { isSafeHttpUrl } from '@inmo3d/shared';
import { sanitizeInternalNextPath } from '@/lib/auth/permissions';
import { assertUuid } from '@/lib/supabase/errors';
import { runWithConcurrency } from '@/lib/utils/concurrency';

describe('security hardening helpers', () => {
  it('blocks SSRF metadata hosts and non-http protocols in isSafeHttpUrl', () => {
    expect(isSafeHttpUrl('https://r2.cloudflarestorage.com/bucket')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:8000/health')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeHttpUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isSafeHttpUrl('http://metadata.google.internal/computeMetadata/v1/')).toBe(false);
    expect(isSafeHttpUrl('http://0.0.0.0:8000')).toBe(false);
  });

  it('prevents open redirects on login next parameter', () => {
    expect(sanitizeInternalNextPath('/admin')).toBe('/admin');
    expect(sanitizeInternalNextPath('/dashboard/props')).toBe('/dashboard/props');
    expect(sanitizeInternalNextPath('//evil.com')).toBeNull();
    expect(sanitizeInternalNextPath('https://evil.com/admin')).toBeNull();
    expect(sanitizeInternalNextPath('/admin\\evil')).toBeNull();
    expect(sanitizeInternalNextPath('/admin/../login')).toBeNull();
  });

  it('validates UUID path parameters strictly', () => {
    expect(assertUuid('11111111-1111-4111-8111-111111111101')).toBe(
      '11111111-1111-4111-8111-111111111101'
    );
    expect(() => assertUuid('not-a-uuid')).toThrow(/Invalid UUID/i);
    expect(() => assertUuid("1' OR '1'='1")).toThrow(/Invalid UUID/i);
  });

  it('runs async tasks with bounded concurrency preserving order', async () => {
    let active = 0;
    let maxActive = 0;
    const out = await runWithConcurrency([10, 20, 30, 40, 50], 2, async (n) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 10));
      active -= 1;
      return n * 2;
    });

    expect(maxActive).toBeLessThanOrEqual(2);
    expect(out).toEqual([20, 40, 60, 80, 100]);
  });
});
