interface CacheEntry {
  csp: string;
  expiresAt: number;
}

export const DEFAULT_CSP_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const DEFAULT_CSP_CACHE_MAX_ENTRIES = 1000;

/**
 * Lightweight Edge-safe LRU cache with TTL for viewer `Content-Security-Policy`
 * `frame-ancestors` directives, preventing viral tours from hammering Supabase.
 */
export class CspDomainCache {
  private readonly store = new Map<string, CacheEntry>();
  private readonly defaultTtlMs: number;
  private readonly maxEntries: number;

  constructor(
    defaultTtlMs = DEFAULT_CSP_CACHE_TTL_MS,
    maxEntries = DEFAULT_CSP_CACHE_MAX_ENTRIES
  ) {
    this.defaultTtlMs = defaultTtlMs;
    this.maxEntries = maxEntries;
  }

  get(slug: string, nowMs = Date.now()): string | null {
    const entry = this.store.get(slug);
    if (!entry) return null;
    if (entry.expiresAt <= nowMs) {
      this.store.delete(slug);
      return null;
    }
    // Refresh recency (LRU)
    this.store.delete(slug);
    this.store.set(slug, entry);
    return entry.csp;
  }

  set(
    slug: string,
    csp: string,
    ttlMs = this.defaultTtlMs,
    nowMs = Date.now()
  ): void {
    if (this.store.has(slug)) {
      this.store.delete(slug);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(slug, {
      csp,
      expiresAt: nowMs + ttlMs,
    });
  }

  delete(slug: string): void {
    this.store.delete(slug);
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}

export const viewerCspCache = new CspDomainCache();
