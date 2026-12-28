import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { syncTenantStorageObjects } from '@/lib/migration/mirror-engine';
import type {
  IStorageAdapter,
  StorageObjectData,
  StorageObjectHead,
  StorageObjectSummary,
} from '@/lib/providers/types';

class InMemoryS3Adapter implements IStorageAdapter {
  public readonly objects = new Map<string, { body: Uint8Array; contentType: string; etag: string }>();
  public readonly forceCorruptOnPut: boolean;

  constructor(
    public readonly providerId: string,
    public readonly providerName: string,
    public readonly bucket: string,
    forceCorruptOnPut = false
  ) {
    this.forceCorruptOnPut = forceCorruptOnPut;
  }

  public readonly presignTtlSeconds = 900;

  private md5(bytes: Uint8Array): string {
    return createHash('md5').update(bytes).digest('hex');
  }

  seed(key: string, text: string, contentType = 'application/octet-stream'): void {
    const body = new TextEncoder().encode(text);
    this.objects.set(key, { body, contentType, etag: this.md5(body) });
  }

  async listObjects(prefix: string): Promise<StorageObjectSummary[]> {
    const result: StorageObjectSummary[] = [];
    for (const [key, value] of this.objects.entries()) {
      if (key.startsWith(prefix)) {
        result.push({ key, size: value.body.byteLength, etag: value.etag });
      }
    }
    return result;
  }

  async headObject(key: string): Promise<StorageObjectHead | null> {
    const item = this.objects.get(key);
    if (!item) return null;
    return { key, size: item.body.byteLength, etag: item.etag, contentType: item.contentType };
  }

  async getObjectBytes(key: string): Promise<StorageObjectData> {
    const item = this.objects.get(key);
    if (!item) throw new Error(`Missing key: ${key}`);
    return {
      key,
      body: item.body,
      size: item.body.byteLength,
      etag: item.etag,
      contentType: item.contentType,
    };
  }

  async putObject(
    key: string,
    body: Uint8Array,
    contentType: string
  ): Promise<{ etag: string | null }> {
    const stored = this.forceCorruptOnPut ? new TextEncoder().encode('corrupted') : body;
    const etag = this.md5(stored);
    this.objects.set(key, { body: stored, contentType, etag });
    return { etag };
  }

  async deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async deleteObjects(keys: string[]): Promise<number> {
    let deleted = 0;
    for (const key of keys) {
      if (this.objects.delete(key)) deleted += 1;
    }
    return deleted;
  }

  async getPresignedUploadUrl(key: string): Promise<string> {
    return `https://${this.bucket}.example.com/${key}?upload=1`;
  }

  async getPresignedDownloadUrl(key: string): Promise<string> {
    return `https://${this.bucket}.example.com/${key}?download=1`;
  }

  async resolveAssetUrl(key: string): Promise<string> {
    return `https://${this.bucket}.example.com/${key}`;
  }
}

describe('mirror migration sync engine', () => {
  it('copies missing objects, verifies ETag, and skips already synced objects idempotently', async () => {
    const source = new InMemoryS3Adapter('p1', 'Source', 'src-bucket');
    const target = new InMemoryS3Adapter('p2', 'Target', 'dst-bucket');

    source.seed('tenants/t1/props/a/model.spz', 'splat-data-v1');
    source.seed('tenants/t1/props/a/mesh.glb', 'mesh-data-v1');
    source.seed('tenants/t2/props/b/model.spz', 'other-tenant-data');

    const first = await syncTenantStorageObjects(source, target, 't1');
    expect(first.total_objects).toBe(2);
    expect(first.copied).toBe(2);
    expect(first.skipped_verified).toBe(0);
    expect(first.failed).toBe(0);
    expect(target.objects.has('tenants/t2/props/b/model.spz')).toBe(false);

    const second = await syncTenantStorageObjects(source, target, 't1');
    expect(second.total_objects).toBe(2);
    expect(second.copied).toBe(0);
    expect(second.skipped_verified).toBe(2);
    expect(second.failed).toBe(0);
  });

  it('reports failure on ETag mismatch during mirror copy', async () => {
    const source = new InMemoryS3Adapter('p1', 'Source', 'src-bucket');
    const target = new InMemoryS3Adapter('p2', 'Target', 'dst-bucket', true);

    source.seed('tenants/t1/props/a/model.spz', 'clean-payload');

    const res = await syncTenantStorageObjects(source, target, 't1');
    expect(res.copied).toBe(0);
    expect(res.failed).toBe(1);
    expect(res.errors[0]?.reason).toMatch(/ETag mismatch/i);
  });
});
