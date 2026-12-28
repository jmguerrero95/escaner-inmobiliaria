import type { InfrastructureProviderRecord } from '../types/database';

export type QuotaSemaphoreLevel = 'green' | 'yellow' | 'red' | 'unknown';

export interface QuotaMetricResult {
  used: number;
  max: number | null;
  percentage: number | null;
  level: QuotaSemaphoreLevel;
}

export interface ProviderQuotaMetrics {
  provider_id: string;
  storage_gb: QuotaMetricResult;
  egress_gb: { used: number };
  monthly_jobs: QuotaMetricResult;
  overall_level: QuotaSemaphoreLevel;
}

/**
 * Evaluates a quota usage ratio against semaphore thresholds:
 * - Green: < 70%
 * - Yellow: 70% to 85% (inclusive)
 * - Red: > 85%
 */
export function evaluateQuotaSemaphore(
  used: number,
  max: number | null | undefined
): QuotaMetricResult {
  const safeUsed = Number.isFinite(used) && used >= 0 ? used : 0;
  if (max === null || max === undefined || !Number.isFinite(max) || max <= 0) {
    return { used: safeUsed, max: null, percentage: null, level: 'unknown' };
  }

  const rawPct = (safeUsed / max) * 100;
  const percentage = Math.round(rawPct * 10) / 10;

  let level: QuotaSemaphoreLevel;
  if (rawPct > 85) {
    level = 'red';
  } else if (rawPct >= 70) {
    level = 'yellow';
  } else {
    level = 'green';
  }

  return { used: safeUsed, max, percentage, level };
}

function worstLevel(levels: QuotaSemaphoreLevel[]): QuotaSemaphoreLevel {
  if (levels.includes('red')) return 'red';
  if (levels.includes('yellow')) return 'yellow';
  if (levels.includes('green')) return 'green';
  return 'unknown';
}

export function computeProviderQuotaMetrics(
  provider: Pick<
    InfrastructureProviderRecord,
    | 'id'
    | 'type'
    | 'config_json'
    | 'current_usage_mb'
    | 'current_monthly_jobs'
    | 'current_monthly_egress_mb'
  >
): ProviderQuotaMetrics {
  const config = (provider.config_json ?? {}) as Record<string, unknown>;
  const maxQuotaGb =
    typeof config.max_quota_gb === 'number' && config.max_quota_gb > 0
      ? config.max_quota_gb
      : null;
  const maxQuotaJobs =
    typeof config.max_quota_monthly_jobs === 'number' && config.max_quota_monthly_jobs > 0
      ? config.max_quota_monthly_jobs
      : null;

  const usedStorageGb = Math.round((Number(provider.current_usage_mb || 0) / 1024) * 100) / 100;
  const usedEgressGb =
    Math.round((Number(provider.current_monthly_egress_mb || 0) / 1024) * 100) / 100;
  const usedJobs = Number(provider.current_monthly_jobs || 0);

  const storage_gb = evaluateQuotaSemaphore(usedStorageGb, maxQuotaGb);
  const monthly_jobs = evaluateQuotaSemaphore(usedJobs, maxQuotaJobs);

  return {
    provider_id: provider.id,
    storage_gb,
    egress_gb: { used: usedEgressGb },
    monthly_jobs,
    overall_level: worstLevel([storage_gb.level, monthly_jobs.level]),
  };
}
