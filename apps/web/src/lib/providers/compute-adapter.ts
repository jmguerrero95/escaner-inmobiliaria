import type { ComputeGpuConfig } from '@inmo3d/shared';
import type { IComputeAdapter, RenderJobDispatchPayload } from './types';

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

export class HttpComputeAdapter implements IComputeAdapter {
  public readonly providerId: string;
  public readonly providerName: string;

  private readonly config: ComputeGpuConfig;
  private readonly apiToken: string;

  constructor(
    providerId: string,
    providerName: string,
    config: ComputeGpuConfig,
    apiToken: string
  ) {
    this.providerId = providerId;
    this.providerName = providerName;
    this.config = config;
    this.apiToken = apiToken;
  }

  async ping(): Promise<{ ok: boolean; status: number; body: unknown; latencyMs: number }> {
    const url = joinUrl(this.config.worker_url, this.config.health_path ?? '/health');
    const startedAt = Date.now();
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
      },
      signal: AbortSignal.timeout(this.config.timeout_ms ?? 15000),
    });

    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // keep raw text
    }

    return {
      ok: res.ok,
      status: res.status,
      body,
      latencyMs: Date.now() - startedAt,
    };
  }

  async submitTestJob(): Promise<{ ok: boolean; status: number; body: unknown; latencyMs: number }> {
    const url = joinUrl(this.config.worker_url, this.config.test_job_path ?? '/jobs/test');
    const startedAt = Date.now();
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiToken}`,
      },
      body: JSON.stringify({
        sandbox_probe: true,
        requested_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(this.config.timeout_ms ?? 15000),
    });

    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // keep raw text
    }

    return {
      ok: res.ok,
      status: res.status,
      body,
      latencyMs: Date.now() - startedAt,
    };
  }

  async submitRenderJob(
    payload: RenderJobDispatchPayload
  ): Promise<{ ok: boolean; status: number; body: unknown; latencyMs: number }> {
    const url = joinUrl(this.config.worker_url, '/jobs/render');
    const startedAt = Date.now();
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiToken}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.config.timeout_ms ?? 15000),
    });

    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // keep raw text
    }

    return {
      ok: res.ok,
      status: res.status,
      body,
      latencyMs: Date.now() - startedAt,
    };
  }
}
