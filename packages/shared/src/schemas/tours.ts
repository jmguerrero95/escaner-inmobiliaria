import { z } from 'zod';

export const tourManifestSchema = z.object({
  schema_version: z.literal('1.0.0'),
  generated_at: z.string().datetime(),
  provider_mode: z.enum(['active', 'preview_target']),
  provider_id: z.string().uuid(),
  provider_name: z.string(),
  tenant: z.object({
    id: z.string().uuid(),
    name: z.string(),
    slug: z.string(),
    branding: z.object({
      logo_url: z.string().nullable().optional(),
      primary_color: z.string().nullable().optional(),
      secondary_color: z.string().nullable().optional(),
      whatsapp_number: z.string().nullable().optional(),
    }),
  }),
  property: z.object({
    id: z.string().uuid(),
    slug: z.string(),
    title: z.string(),
    status: z.enum(['uploading', 'queued', 'processing', 'ready', 'archived', 'failed']),
    base_relative_path: z.string(),
    total_size_mb: z.number(),
    views_count: z.number().int(),
  }),
  assets: z.object({
    splat_url: z.string().url().nullable(),
    mesh_url: z.string().url().nullable(),
    fallback_360_url: z.string().url().nullable(),
    hd_hotspots: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        relative_path: z.string(),
        url: z.string().url(),
        position: z.object({ x: z.number(), y: z.number(), z: z.number() }),
        description: z.string().optional(),
      })
    ),
  }),
  floorplan: z.record(z.unknown()).nullable(),
  telemetry: z.record(z.unknown()).nullable(),
  layers_config: z.object({
    signal_heatmap_4g5g: z.boolean(),
    wifi_heatmap: z.boolean(),
    solar_simulator: z.boolean(),
    measurements: z.boolean(),
    floorplan_2d: z.boolean().optional().default(true),
    hd_hotspots: z.boolean(),
  }),
});

export type TourManifest = z.infer<typeof tourManifestSchema>;
