import { describe, expect, it } from 'vitest';
import {
  buildFrameAncestorsCsp,
  buildPropertyBasePath,
  isValidRelativePath,
  joinRelativeStorageKey,
} from '@inmo3d/shared';

describe('paths and CSP helpers', () => {
  it('accepts safe relative paths', () => {
    expect(isValidRelativePath('tenants/t1/props/p1')).toBe(true);
    expect(isValidRelativePath('model.spz')).toBe(true);
    expect(isValidRelativePath('frames/frame_0001.jpg')).toBe(true);
  });

  it('rejects absolute URLs, leading slashes, backslashes, and traversal', () => {
    expect(isValidRelativePath('https://cdn.example.com/model.spz')).toBe(false);
    expect(isValidRelativePath('http://localhost/model.spz')).toBe(false);
    expect(isValidRelativePath('s3://bucket/model.spz')).toBe(false);
    expect(isValidRelativePath('//cdn.example.com/model.spz')).toBe(false);
    expect(isValidRelativePath('/tenants/t1/model.spz')).toBe(false);
    expect(isValidRelativePath('tenants/../secret')).toBe(false);
    expect(isValidRelativePath('tenants\\t1\\model.spz')).toBe(false);
    expect(isValidRelativePath('')).toBe(false);
  });

  it('builds canonical property base paths and joins keys safely', () => {
    const base = buildPropertyBasePath('tenant-123', 'prop-456');
    expect(base).toBe('tenants/tenant-123/props/prop-456');
    expect(joinRelativeStorageKey(base, 'model.spz')).toBe(
      'tenants/tenant-123/props/prop-456/model.spz'
    );
    expect(() => joinRelativeStorageKey(base, '../other/model.spz')).toThrow();
  });

  it('builds sanitized frame-ancestors CSP header', () => {
    expect(buildFrameAncestorsCsp([])).toBe("frame-ancestors 'self'");
    expect(
      buildFrameAncestorsCsp([
        'https://inmobiliaria.es/',
        '*.portal.com',
        'http://localhost:3000',
        'https://evil.com; script-src *',
      ])
    ).toBe(
      "frame-ancestors 'self' https://inmobiliaria.es https://*.portal.com http://localhost:3000"
    );
  });
});
