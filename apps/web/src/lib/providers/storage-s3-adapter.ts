import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { isValidRelativePath, type StorageS3Config } from '@inmo3d/shared';
import type {
  IStorageAdapter,
  StorageObjectData,
  StorageObjectHead,
  StorageObjectSummary,
} from './types';

export interface S3Credentials {
  access_key: string;
  secret_key: string;
}

export function normalizeEtag(etag: string | null | undefined): string | null {
  if (!etag) return null;
  const cleaned = etag.replace(/^W\//i, '').replace(/^"+|"+$/g, '').trim();
  return cleaned.length > 0 ? cleaned.toLowerCase() : null;
}

function assertSafeKey(key: string): void {
  if (!isValidRelativePath(key)) {
    throw new Error(`Unsafe S3 object key rejected: "${key}"`);
  }
}

async function bodyToUint8Array(body: unknown): Promise<Uint8Array> {
  if (!body) return new Uint8Array();
  if (body instanceof Uint8Array) return body;
  if (typeof (body as { transformToByteArray?: () => Promise<Uint8Array> }).transformToByteArray === 'function') {
    return (body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray();
  }
  const chunks: Uint8Array[] = [];
  for await (const chunk of body as AsyncIterable<Uint8Array | Buffer | string>) {
    if (typeof chunk === 'string') {
      chunks.push(new TextEncoder().encode(chunk));
    } else {
      chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
    }
  }
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

/**
 * Standard S3-compatible adapter supporting Cloudflare R2, Tigris, Backblaze B2,
 * AWS S3, and MinIO without provider-specific SDK coupling.
 */
export class S3StorageAdapter implements IStorageAdapter {
  public readonly providerId: string;
  public readonly providerName: string;
  public readonly bucket: string;
  public readonly presignTtlSeconds: number;

  private readonly client: S3Client;
  private readonly publicBaseUrl: string | null;

  constructor(
    providerId: string,
    providerName: string,
    config: StorageS3Config,
    credentials: S3Credentials
  ) {
    this.providerId = providerId;
    this.providerName = providerName;
    this.bucket = config.bucket;
    this.presignTtlSeconds = config.presign_ttl_seconds ?? 900;
    this.publicBaseUrl = config.public_base_url ? config.public_base_url.replace(/\/+$/, '') : null;

    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region || 'auto',
      forcePathStyle: config.force_path_style ?? true,
      credentials: {
        accessKeyId: credentials.access_key,
        secretAccessKey: credentials.secret_key,
      },
    });
  }

  async listObjects(prefix: string): Promise<StorageObjectSummary[]> {
    const items: StorageObjectSummary[] = [];
    let continuationToken: string | undefined;

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        })
      );

      for (const obj of response.Contents ?? []) {
        if (!obj.Key) continue;
        items.push({
          key: obj.Key,
          size: obj.Size ?? 0,
          etag: normalizeEtag(obj.ETag),
          lastModified: obj.LastModified,
        });
      }

      continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
    } while (continuationToken);

    return items;
  }

  async headObject(key: string): Promise<StorageObjectHead | null> {
    assertSafeKey(key);
    try {
      const res = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      );
      return {
        key,
        size: res.ContentLength ?? 0,
        etag: normalizeEtag(res.ETag),
        contentType: res.ContentType ?? null,
      };
    } catch (error: unknown) {
      const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata
        ?.httpStatusCode;
      const name = (error as { name?: string })?.name;
      if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') {
        return null;
      }
      throw error;
    }
  }

  async getObjectBytes(key: string): Promise<StorageObjectData> {
    assertSafeKey(key);
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
    const body = await bodyToUint8Array(res.Body);
    return {
      key,
      body,
      size: res.ContentLength ?? body.byteLength,
      etag: normalizeEtag(res.ETag),
      contentType: res.ContentType ?? null,
    };
  }

  async putObject(
    key: string,
    body: Uint8Array,
    contentType: string
  ): Promise<{ etag: string | null }> {
    assertSafeKey(key);
    const res = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      })
    );
    return {
      etag: normalizeEtag(res.ETag),
    };
  }

  async deleteObject(key: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
  }

  async deleteObjects(keys: string[]): Promise<number> {
    if (keys.length === 0) return 0;
    let deleted = 0;
    const chunkSize = 1000;
    for (let i = 0; i < keys.length; i += chunkSize) {
      const chunk = keys.slice(i, i + chunkSize);
      for (const k of chunk) {
        assertSafeKey(k);
      }
      const res = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: {
            Objects: chunk.map((Key) => ({ Key })),
            Quiet: true,
          },
        })
      );
      const errorCount = res.Errors?.length ?? 0;
      deleted += Math.max(0, chunk.length - errorCount);
    }
    return deleted;
  }

  async getPresignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds = this.presignTtlSeconds
  ): Promise<string> {
    assertSafeKey(key);
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  async getPresignedDownloadUrl(
    key: string,
    expiresInSeconds = this.presignTtlSeconds
  ): Promise<string> {
    assertSafeKey(key);
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  async resolveAssetUrl(key: string, expiresInSeconds = this.presignTtlSeconds): Promise<string> {
    assertSafeKey(key);
    if (this.publicBaseUrl) {
      return `${this.publicBaseUrl}/${key}`;
    }
    return this.getPresignedDownloadUrl(key, expiresInSeconds);
  }
}
