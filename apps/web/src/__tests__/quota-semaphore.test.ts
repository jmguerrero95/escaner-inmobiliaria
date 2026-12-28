import { describe, expect, it } from 'vitest';
import { computeProviderQuotaMetrics, evaluateQuotaSemaphore } from '@inmo3d/shared';

describe('quota semaphore logic', () => {
  it('classifies <70% as green, 70-85% as yellow, and >85% as red', () => {
    expect(evaluateQuotaSemaphore(0, 100)).toMatchObject({ percentage: 0, level: 'green' });
    expect(evaluateQuotaSemaphore(69.9, 100)).toMatchObject({ percentage: 69.9, level: 'green' });
    expect(evaluateQuotaSemaphore(70, 100)).toMatchObject({ percentage: 70, level: 'yellow' });
    expect(evaluateQuotaSemaphore(85, 100)).toMatchObject({ percentage: 85, level: 'yellow' });
    expect(evaluateQuotaSemaphore(85.1, 100)).toMatchObject({ percentage: 85.1, level: 'red' });
  });

  it('returns unknown when max quota is missing or non-positive', () => {
    expect(evaluateQuotaSemaphore(50, null)).toMatchObject({ percentage: null, level: 'unknown' });
    expect(evaluateQuotaSemaphore(50, 0)).toMatchObject({ percentage: null, level: 'unknown' });
  });

  it('computes provider metrics converting MB to GB and taking worst semaphore level', () => {
    const metrics = computeProviderQuotaMetrics({
      id: '11111111-1111-4111-8111-111111111101',
      type: 'storage_s3',
      config_json: {
        max_quota_gb: 100,
        max_quota_monthly_jobs: 1000,
      },
      current_usage_mb: 75 * 1024, // 75% -> yellow
      current_monthly_egress_mb: 12 * 1024, // 12 GB
      current_monthly_jobs: 900, // 90% -> red
    });

    expect(metrics.storage_gb.used).toBe(75);
    expect(metrics.storage_gb.level).toBe('yellow');
    expect(metrics.egress_gb.used).toBe(12);
    expect(metrics.monthly_jobs.level).toBe('red');
    expect(metrics.overall_level).toBe('red');
  });
});
