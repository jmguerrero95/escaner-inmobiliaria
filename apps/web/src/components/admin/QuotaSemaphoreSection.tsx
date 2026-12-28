'use client';

import type { ProviderQuotaMetrics, QuotaSemaphoreLevel } from '@inmo3d/shared';
import { Activity, HardDrive, Network, Server } from 'lucide-react';

export interface AdminProviderItem {
  id: string;
  name: string;
  type: 'storage_s3' | 'compute_gpu' | 'ai_llm';
  is_global_default: boolean;
  is_verified: boolean;
  has_secret: boolean;
  config_json: Record<string, unknown>;
  current_usage_mb: number;
  current_monthly_jobs: number;
  current_monthly_egress_mb: number;
  last_verified_at: string | null;
  last_test_result_json: Record<string, unknown> | null;
  quota_metrics: ProviderQuotaMetrics;
}

const LEVEL_STYLES: Record<
  QuotaSemaphoreLevel,
  { bar: string; badge: string; label: string; dot: string }
> = {
  green: {
    bar: 'bg-emerald-500',
    badge: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    label: 'Óptimo (<70%)',
    dot: 'bg-emerald-400',
  },
  yellow: {
    bar: 'bg-amber-400',
    badge: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    label: 'Atención (70–85%)',
    dot: 'bg-amber-400',
  },
  red: {
    bar: 'bg-rose-500',
    badge: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
    label: 'Crítico (>85%)',
    dot: 'bg-rose-400',
  },
  unknown: {
    bar: 'bg-slate-600',
    badge: 'border-slate-700 bg-slate-800 text-slate-300',
    label: 'Sin límite',
    dot: 'bg-slate-400',
  },
};

function QuotaBar({
  label,
  usedText,
  maxText,
  percentage,
  level,
}: {
  label: string;
  usedText: string;
  maxText: string;
  percentage: number | null;
  level: QuotaSemaphoreLevel;
}) {
  const style = LEVEL_STYLES[level];
  const widthPct = percentage === null ? 0 : Math.min(100, Math.max(2, percentage));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono text-slate-200">
          {usedText} / {maxText} {percentage !== null ? `(${percentage}%)` : ''}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-all ${style.bar}`}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </div>
  );
}

export function QuotaSemaphoreSection({ providers }: { providers: AdminProviderItem[] }) {
  if (providers.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-sm text-slate-400">
        No hay proveedores registrados aún. Añade un proveedor S3, GPU o IA en la siguiente sección.
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">Semáforo de Cuotas e Infraestructura</h2>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Verde &lt;70%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Amarillo 70–85%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400" /> Rojo &gt;85%
          </span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {providers.map((p) => {
          const style = LEVEL_STYLES[p.quota_metrics.overall_level];
          const storage = p.quota_metrics.storage_gb;
          const jobs = p.quota_metrics.monthly_jobs;
          const egressGb = p.quota_metrics.egress_gb.used;

          return (
            <article
              key={p.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <Server className="h-3.5 w-3.5 text-sky-400" />
                    <span className="uppercase tracking-wider">{p.type}</span>
                    {p.is_global_default && (
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                        Global Default
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 truncate text-sm font-semibold text-white">{p.name}</h3>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${style.badge}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                  {style.label}
                </span>
              </div>

              <div className="mt-4 space-y-3">
                <div className="flex items-start gap-2">
                  <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <div className="w-full">
                    <QuotaBar
                      label="Almacenamiento"
                      usedText={`${storage.used.toFixed(2)} GB`}
                      maxText={storage.max !== null ? `${storage.max} GB` : '∞'}
                      percentage={storage.percentage}
                      level={storage.level}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-2">
                    <Network className="h-3.5 w-3.5 text-slate-500" />
                    Tráfico mensual (egress)
                  </span>
                  <span className="font-mono text-slate-200">
                    {egressGb.toFixed(2)} GB ({Math.round(p.current_monthly_egress_mb)} MB)
                  </span>
                </div>

                <div className="flex items-start gap-2">
                  <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <div className="w-full">
                    <QuotaBar
                      label="Jobs GPU / IA (mes)"
                      usedText={`${jobs.used}`}
                      maxText={jobs.max !== null ? `${jobs.max}` : '∞'}
                      percentage={jobs.percentage}
                      level={jobs.level}
                    />
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
