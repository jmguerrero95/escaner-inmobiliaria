import { z } from 'zod';
import { isValidRelativePath } from '../utils/paths';

export const relativePathSchema = z
  .string()
  .min(1)
  .max(512)
  .refine(isValidRelativePath, {
    message: 'Path must be strictly relative (no protocol, leading slash, backslash, or ..)',
  });

export const uploadFileRequestItemSchema = z.object({
  relative_subpath: relativePathSchema,
  content_type: z.string().min(1).max(128),
  size_bytes: z.number().int().positive().max(5 * 1024 * 1024 * 1024),
});

export const presignUploadRequestSchema = z
  .object({
    property_id: z.string().uuid().optional(),
    title: z.string().min(2).max(180).optional(),
    slug: z
      .string()
      .min(2)
      .max(120)
      .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens')
      .optional(),
    files: z.array(uploadFileRequestItemSchema).min(1).max(100),
  })
  .refine((data) => Boolean(data.property_id || (data.title && data.slug)), {
    message: 'Provide either an existing property_id or both title and slug for a new property',
  });

export const presignedTargetFileSchema = z.object({
  relative_subpath: z.string(),
  storage_key: z.string(),
  upload_url: z.string().url(),
  content_type: z.string(),
  expires_in_seconds: z.number().int().positive(),
});

export const presignProviderBundleSchema = z.object({
  provider_id: z.string().uuid(),
  provider_name: z.string(),
  bucket: z.string(),
  files: z.array(presignedTargetFileSchema),
});

export const presignUploadResponseSchema = z.object({
  property_id: z.string().uuid(),
  base_relative_path: z.string(),
  dual_write: z.boolean(),
  migration_status: z.enum(['idle', 'dual_write', 'syncing', 'shadow_ready', 'grace_period']),
  primary: presignProviderBundleSchema,
  mirror: presignProviderBundleSchema.nullable(),
});

export type PresignUploadRequest = z.infer<typeof presignUploadRequestSchema>;
export type PresignUploadResponse = z.infer<typeof presignUploadResponseSchema>;
