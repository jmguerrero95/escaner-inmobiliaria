export type TenantPlan = 'agent' | 'pro' | 'agency';
export type TenantStatus = 'active' | 'suspended';
export type MigrationStatus =
  | 'idle'
  | 'dual_write'
  | 'syncing'
  | 'shadow_ready'
  | 'grace_period';
export type UserRole = 'super_admin' | 'tenant_admin' | 'agent';
export type ProviderType = 'storage_s3' | 'compute_gpu' | 'ai_llm';
export type PropertyStatus =
  | 'uploading'
  | 'queued'
  | 'processing'
  | 'ready'
  | 'archived'
  | 'failed';
export type RenderJobStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface TenantBranding {
  logo_url?: string | null;
  primary_color?: string | null;
  secondary_color?: string | null;
  whatsapp_number?: string | null;
}

export interface MigrationMetadata {
  started_at?: string | null;
  last_sync_at?: string | null;
  last_cutover_at?: string | null;
  last_rollback_at?: string | null;
  finalized_at?: string | null;
  source_provider_id?: string | null;
  previous_override_id?: string | null;
  sync_summary?: {
    total_objects: number;
    copied: number;
    skipped_verified: number;
    failed: number;
    bytes_transferred: number;
    errors: Array<{ key: string; reason: string }>;
  } | null;
}

export interface TenantRecord {
  id: string;
  name: string;
  slug: string;
  plan: TenantPlan;
  max_active_properties: number;
  status: TenantStatus;
  branding_json: TenantBranding;
  allowed_domains: string[];
  api_key_hash: string | null;
  storage_provider_override_id: string | null;
  compute_provider_override_id: string | null;
  ai_provider_override_id: string | null;
  migration_status: MigrationStatus;
  target_storage_provider_id: string | null;
  previous_storage_provider_id: string | null;
  migration_grace_until: string | null;
  migration_metadata_json: MigrationMetadata;
  created_at: string;
  updated_at: string;
}

export interface ProfileRecord {
  id: string;
  tenant_id: string | null;
  role: UserRole;
  full_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface StorageS3Config {
  endpoint: string;
  bucket: string;
  region: string;
  public_base_url?: string | null;
  force_path_style?: boolean;
  presign_ttl_seconds?: number;
  max_quota_gb?: number;
}

export interface ComputeGpuConfig {
  worker_url: string;
  health_path?: string;
  test_job_path?: string;
  max_quota_monthly_jobs?: number;
  timeout_ms?: number;
}

export interface AiLlmConfig {
  endpoint: string;
  model_name: string;
  max_quota_monthly_jobs?: number;
  timeout_ms?: number;
}

export type ProviderConfig = StorageS3Config | ComputeGpuConfig | AiLlmConfig;

export interface InfrastructureProviderRecord<TConfig = Record<string, unknown>> {
  id: string;
  name: string;
  type: ProviderType;
  is_global_default: boolean;
  is_verified: boolean;
  config_json: TConfig;
  vault_secret_id: string | null;
  current_usage_mb: number;
  current_monthly_jobs: number;
  current_monthly_egress_mb: number;
  last_verified_at: string | null;
  last_test_result_json: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface PropertyLayersConfig {
  signal_heatmap_4g5g: boolean;
  wifi_heatmap: boolean;
  solar_simulator: boolean;
  measurements: boolean;
  floorplan_2d?: boolean;
  hd_hotspots: boolean;
}

export interface HdHotspotItem {
  id: string;
  label: string;
  relative_path: string;
  position: { x: number; y: number; z: number };
  description?: string;
}

export interface PropertyRecord {
  id: string;
  tenant_id: string;
  created_by: string | null;
  slug: string;
  title: string;
  status: PropertyStatus;
  base_relative_path: string;
  splat_file: string | null;
  mesh_file: string | null;
  fallback_360_path: string | null;
  floorplan_json: Record<string, unknown> | null;
  telemetry_json: Record<string, unknown> | null;
  hd_hotspots_json: HdHotspotItem[];
  total_size_mb: number;
  views_count: number;
  layers_config_json: PropertyLayersConfig;
  created_at: string;
  updated_at: string;
}

export interface FeatureFlagsConfig {
  usar_ultrasonido: boolean;
  usar_limpieza_sam2: boolean;
  usar_depth_ia: boolean;
}

export interface RenderJobRecord {
  id: string;
  property_id: string;
  tenant_id: string;
  compute_provider_id: string | null;
  status: RenderJobStatus;
  feature_flags_used: FeatureFlagsConfig;
  error_log: string | null;
  duration_seconds: number | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}
