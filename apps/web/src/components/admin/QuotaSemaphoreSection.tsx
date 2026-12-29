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
    bar: 'bg-emerald-400',
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    label: 'Óptimo',
    dot: 'bg-emerald-400',
  },
  yellow: {
    bar: 'bg-amber-400',
    badge: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    label: 'Atención',
    dot: 'bg-amber-400',
  },
  red: {
    bar: 'bg-rose-500',
    badge: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    label: 'Crítico',
    dot: 'bg-rose-400',
  },
  unknown: {
    bar: 'bg-[#353C4E]',
    badge: 'border-white/10 bg-white/[0.04] text-[#9BA3B4]',
    label: 'Ilimitado',
    dot: 'bg-[#6B7280]',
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
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#8891A5]">{label}</span>
        <span className="font-mono text-[#E5E7EB] tabular-nums">
          {usedText} / {maxText} {percentage !== null ? `(${percentage}%)` : ''}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className={`h-full rounded-full transition-all duration-500 ${style.bar}`}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </div>
  );
}

export function QuotaSemaphoreSection({ providers }: { providers: AdminProviderItem[] }) {
  if (providers.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.07] bg-[#111319] p-6 text-sm text-[#8891A5]">
        No hay proveedores registrados aún. Añade un proveedor S3, GPU o IA en la siguiente sección.
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-white">Semáforo de Cuotas</h2>
        <div className="flex items-center gap-4 text-[11px] text-[#8891A5]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> &lt;70%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> 70–85%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-400" /> &gt;85%
          </span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {providers.map((p) => {
          const style = LEVEL_STYLES[p.quota_metrics.overall_level];
          const storage = p.quota_metrics.storage_gb;
          const jobs = p.quota_metrics.monthly_jobs;
          const egressGb = p.quota_metrics.egress_gb.used;

          return (
            <article
              key={p.id}
              className="rounded-2xl border border-white/[0.07] bg-[#111319] p-5 transition hover:border-white/[0.14]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Server className="h-3.5 w-3.5 text-[#D4AF7A]" />
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8891A5]">
                      {p.type}
                    </span>
                    {p.is_global_default && (
                      <span className="rounded-md bg-[#D4AF7A]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#E5C591]">
                        DEFAULT
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 truncate text-sm font-semibold text-white">{p.name}</h3>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${style.badge}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                  {style.label}
                </span>
              </div>

              <div className="mt-5 space-y-3.5">
                <div className="flex items-start gap-2.5">
                  <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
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

                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-2.5 text-[#8891A5]">
                    <Network className="h-3.5 w-3.5 text-[#6B7280]" />
                    Tráfico mensual
                  </span>
                  <span className="font-mono text-[#E5E7EB] tabular-nums">
                    {egressGb.toFixed(2)} GB
                  </span>
                </div>

                <div className="flex items-start gap-2.5">
                  <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                  <div className="w-full">
                    <QuotaBar
                      label="Jobs mensuales"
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
