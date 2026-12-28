import { z } from 'zod';

export const migrationStatusEnumSchema = z.enum([
  'idle',
  'dual_write',
  'syncing',
  'shadow_ready',
  'grace_period',
]);

export const migrateTenantRequestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('start_dual_write'),
    target_storage_provider_id: z.string().uuid(),
    auto_sync: z.boolean().optional().default(true),
  }),
  z.object({
    action: z.literal('sync'),
    max_concurrency: z.number().int().min(1).max(16).optional().default(4),
  }),
  z.object({
    action: z.literal('cutover'),
    grace_days: z.number().int().min(1).max(30).optional().default(7),
  }),
  z.object({
    action: z.literal('rollback'),
    target_status: z.enum(['shadow_ready', 'idle']).optional().default('shadow_ready'),
  }),
  z.object({
    action: z.literal('finalize'),
  }),
  z.object({
    action: z.literal('abort'),
  }),
]);

export const migrationSyncSummarySchema = z.object({
  total_objects: z.number().int().nonnegative(),
  copied: z.number().int().nonnegative(),
  skipped_verified: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  bytes_transferred: z.number().int().nonnegative(),
  errors: z.array(z.object({ key: z.string(), reason: z.string() })),
});

export const migrationStatusResponseSchema = z.object({
  tenant_id: z.string().uuid(),
  migration_status: migrationStatusEnumSchema,
  storage_provider_override_id: z.string().uuid().nullable(),
  target_storage_provider_id: z.string().uuid().nullable(),
  previous_storage_provider_id: z.string().uuid().nullable(),
  migration_grace_until: z.string().datetime().nullable(),
  rollback_available: z.boolean(),
  sync_summary: migrationSyncSummarySchema.nullable().optional(),
  metadata: z.record(z.unknown()).optional(),
});

export type MigrateTenantRequest = z.infer<typeof migrateTenantRequestSchema>;
export type MigrationSyncSummary = z.infer<typeof migrationSyncSummarySchema>;
export type MigrationStatusResponse = z.infer<typeof migrationStatusResponseSchema>;
