import { z } from 'zod';
import { tenantBrandingSchema } from './admin';

export const propertyLayersConfigSchema = z.object({
  signal_heatmap_4g5g: z.boolean().optional(),
  wifi_heatmap: z.boolean().optional(),
  solar_simulator: z.boolean().optional(),
  measurements: z.boolean().optional(),
  floorplan_2d: z.boolean().optional(),
  hd_hotspots: z.boolean().optional(),
});

export const updateTenantBrandingSchema = z
  .object({
    name: z.string().min(2).max(140).optional(),
    branding_json: tenantBrandingSchema.optional(),
    allowed_domains: z.array(z.string().min(1).max(255)).optional(),
  })
  .refine(
    (d) =>
      d.name !== undefined || d.branding_json !== undefined || d.allowed_domains !== undefined,
    { message: 'Provide at least one field to update (name, branding_json, or allowed_domains)' }
  );

export const updatePropertyDashboardSchema = z
  .object({
    title: z.string().min(2).max(180).optional(),
    status: z.enum(['archived', 'ready']).optional(),
    layers_config_json: propertyLayersConfigSchema.optional(),
  })
  .refine(
    (d) =>
      d.title !== undefined || d.status !== undefined || d.layers_config_json !== undefined,
    { message: 'Provide at least one field to update (title, status, or layers_config_json)' }
  );

export type UpdateTenantBrandingInput = z.infer<typeof updateTenantBrandingSchema>;
export type UpdatePropertyDashboardInput = z.infer<typeof updatePropertyDashboardSchema>;
