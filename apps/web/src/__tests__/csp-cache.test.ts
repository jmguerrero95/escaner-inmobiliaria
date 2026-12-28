import { describe, expect, it } from 'vitest';
import { CspDomainCache, DEFAULT_CSP_CACHE_TTL_MS } from '@/lib/cache/csp-cache';

describe('CspDomainCache (Edge 5-min TTL + LRU)', () => {
  it('returns cached CSP within TTL and expires after 5 minutes', () => {
    const cache = new CspDomainCache(DEFAULT_CSP_CACHE_TTL_MS, 10);
    const t0 = 1_000_000;

    cache.set('atico-demo', "frame-ancestors 'self' https://inmo.es", undefined, t0);
    expect(cache.get('atico-demo', t0 + 60_000)).toBe("frame-ancestors 'self' https://inmo.es");
    expect(cache.get('atico-demo', t0 + DEFAULT_CSP_CACHE_TTL_MS)).toBeNull();
  });

  it('evicts least-recently-used entries when maxEntries is exceeded', () => {
    const cache = new CspDomainCache(60_000, 2);
    cache.set('a', "frame-ancestors 'self' https://a.com", undefined, 0);
    cache.set('b', "frame-ancestors 'self' https://b.com", undefined, 1);
    // Access 'a' so 'b' becomes LRU
    expect(cache.get('a', 2)).toBe("frame-ancestors 'self' https://a.com");

    cache.set('c', "frame-ancestors 'self' https://c.com", undefined, 3);
    expect(cache.size()).toBe(2);
    expect(cache.get('b', 4)).toBeNull();
    expect(cache.get('a', 4)).toBe("frame-ancestors 'self' https://a.com");
    expect(cache.get('c', 4)).toBe("frame-ancestors 'self' https://c.com");
  });
});
