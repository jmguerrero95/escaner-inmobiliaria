import { z } from 'zod';
import { relativePathSchema } from './uploads';

export const featureFlagsPartialSchema = z.object({
  usar_ultrasonido: z.boolean().optional(),
  usar_limpieza_sam2: z.boolean().optional(),
  usar_depth_ia: z.boolean().optional(),
});

export const completeUploadRequestSchema = z.object({
  property_id: z.string().uuid(),
  expected_files: z.array(relativePathSchema).max(200).optional(),
  cleanup_raw_on_complete: z.boolean().optional().default(true),
  feature_flags: featureFlagsPartialSchema.optional(),
});

export const workerHotspotSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(120),
  relative_path: relativePathSchema,
  position: z.object({
    x: z.number(),
    y: z.number(),
    z: z.number(),
  }),
  description: z.string().max(500).optional(),
});

export const workerCallbackSchema = z.object({
  job_id: z.string().uuid(),
  property_id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  status: z.enum(['processing', 'completed', 'failed']),
  progress_pct: z.number().min(0).max(100).optional(),
  feature_flags_used: featureFlagsPartialSchema.optional(),
  duration_seconds: z.number().int().nonnegative().optional(),
  error_log: z.string().max(8000).nullable().optional(),
  artifacts: z
    .object({
      splat_file: relativePathSchema.optional(),
      mesh_file: relativePathSchema.optional(),
      fallback_360_path: relativePathSchema.nullable().optional(),
      total_size_mb: z.number().nonnegative().optional(),
    })
    .optional(),
  floorplan_json: z.record(z.unknown()).optional(),
  telemetry_json: z.record(z.unknown()).optional(),
  hd_hotspots_json: z.array(workerHotspotSchema).optional(),
  cleanup_raw_frames: z.boolean().optional().default(false),
});

export type CompleteUploadRequest = z.infer<typeof completeUploadRequestSchema>;
export type WorkerCallbackPayload = z.infer<typeof workerCallbackSchema>;
