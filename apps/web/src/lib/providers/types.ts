export interface StorageObjectSummary {
  key: string;
  size: number;
  etag: string | null;
  lastModified?: Date;
}

export interface StorageObjectHead {
  key: string;
  size: number;
  etag: string | null;
  contentType: string | null;
}

export interface StorageObjectData extends StorageObjectHead {
  body: Uint8Array;
}

export interface IStorageAdapter {
  readonly providerId: string;
  readonly providerName: string;
  readonly bucket: string;
  readonly presignTtlSeconds: number;

  listObjects(prefix: string): Promise<StorageObjectSummary[]>;
  headObject(key: string): Promise<StorageObjectHead | null>;
  getObjectBytes(key: string): Promise<StorageObjectData>;
  putObject(key: string, body: Uint8Array, contentType: string): Promise<{ etag: string | null }>;
  deleteObject(key: string): Promise<void>;
  deleteObjects(keys: string[]): Promise<number>;
  getPresignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds?: number
  ): Promise<string>;
  getPresignedDownloadUrl(key: string, expiresInSeconds?: number): Promise<string>;
  resolveAssetUrl(key: string, expiresInSeconds?: number): Promise<string>;
}

export interface RenderJobDispatchPayload {
  job_id: string;
  tenant_id: string;
  property_id: string;
  base_relative_path: string;
  callback_url: string;
  cleanup_raw_on_complete: boolean;
  feature_flags?: Record<string, boolean>;
  input_download_urls?: Record<string, string>;
  output_upload_urls: {
    splat_url: string;
    mesh_url: string;
    fallback_360_url: string;
  };
}

export interface IComputeAdapter {
  readonly providerId: string;
  readonly providerName: string;
  ping(): Promise<{ ok: boolean; status: number; body: unknown; latencyMs: number }>;
  submitTestJob(): Promise<{ ok: boolean; status: number; body: unknown; latencyMs: number }>;
  submitRenderJob(
    payload: RenderJobDispatchPayload
  ): Promise<{ ok: boolean; status: number; body: unknown; latencyMs: number }>;
}

export interface IAiAdapter {
  readonly providerId: string;
  readonly providerName: string;
  verifyJsonCompletion(): Promise<{
    ok: boolean;
    status: number;
    parsedJson: Record<string, unknown> | null;
    latencyMs: number;
  }>;
}
