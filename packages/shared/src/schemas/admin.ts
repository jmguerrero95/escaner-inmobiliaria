import { z } from 'zod';
import {
  aiLlmConfigSchema,
  computeGpuConfigSchema,
  providerTypeSchema,
  safeHttpUrlSchema,
  storageS3ConfigSchema,
  storageS3SecretSchema,
  tokenSecretSchema,
} from './providers';

export const tenantPlanSchema = z.enum(['agent', 'pro', 'agency']);
export const tenantStatusSchema = z.enum(['active', 'suspended']);

export const tenantBrandingSchema = z.object({
  logo_url: safeHttpUrlSchema.nullable().optional().or(z.literal('')),
  primary_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code')
    .nullable()
    .optional(),
  secondary_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code')
    .nullable()
    .optional(),
  whatsapp_number: z.string().max(32).nullable().optional(),
});

export const createProviderSchema = z.discriminatedUnion('type', [
  z.object({
    name: z.string().min(2).max(120),
    type: z.literal('storage_s3'),
    config_json: storageS3ConfigSchema,
    secrets: storageS3SecretSchema,
  }),
  z.object({
    name: z.string().min(2).max(120),
    type: z.literal('compute_gpu'),
    config_json: computeGpuConfigSchema,
    secrets: tokenSecretSchema,
  }),
  z.object({
    name: z.string().min(2).max(120),
    type: z.literal('ai_llm'),
    config_json: aiLlmConfigSchema,
    secrets: tokenSecretSchema,
  }),
]);

export const updateProviderSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  type: providerTypeSchema.optional(),
  config_json: z.record(z.unknown()).optional(),
  secrets: z.union([storageS3SecretSchema, tokenSecretSchema]).optional(),
  is_global_default: z.boolean().optional(),
});

export const DEFAULT_PLAN_QUOTAS = {
  agent: 5,
  pro: 25,
  agency: 100,
} as const;

export const createTenantSchema = z.object({
  name: z.string().min(2).max(140),
  slug: z
    .string()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens'),
  plan: tenantPlanSchema.default('agent'),
  max_active_properties: z.number().int().min(0).max(10000).optional(),
  allowed_domains: z.array(z.string().min(1).max(255)).optional().default([]),
  branding_json: tenantBrandingSchema.optional().default({}),
});

export const updateTenantAdminSchema = z.object({
  name: z.string().min(2).max(140).optional(),
  plan: tenantPlanSchema.optional(),
  max_active_properties: z.number().int().min(0).max(10000).optional(),
  status: tenantStatusSchema.optional(),
  storage_provider_override_id: z.string().uuid().nullable().optional(),
  compute_provider_override_id: z.string().uuid().nullable().optional(),
  ai_provider_override_id: z.string().uuid().nullable().optional(),
  allowed_domains: z.array(z.string().min(1).max(255)).optional(),
  branding_json: tenantBrandingSchema.optional(),
});

export type CreateProviderInput = z.infer<typeof createProviderSchema>;
export type UpdateProviderInput = z.infer<typeof updateProviderSchema>;
export type CreateTenantInput = z.infer<typeof createTenantSchema>;
export type UpdateTenantAdminInput = z.infer<typeof updateTenantAdminSchema>;
