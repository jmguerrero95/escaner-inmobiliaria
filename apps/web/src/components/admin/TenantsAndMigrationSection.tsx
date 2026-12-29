'use client';

import { useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldBan,
  Zap,
} from 'lucide-react';
import type { MigrationStatus, TenantPlan, TenantStatus } from '@inmo3d/shared';
import type { AdminProviderItem } from './QuotaSemaphoreSection';

export interface AdminTenantItem {
  id: string;
  name: string;
  slug: string;
  plan: TenantPlan;
  max_active_properties: number;
  status: TenantStatus;
  storage_provider_override_id: string | null;
  compute_provider_override_id: string | null;
  ai_provider_override_id: string | null;
  migration_status: MigrationStatus;
  target_storage_provider_id: string | null;
  previous_storage_provider_id: string | null;
  migration_grace_until: string | null;
  active_properties_count: number;
  sample_property_slugs: string[];
}

const MIGRATION_STEPS: MigrationStatus[] = [
  'idle',
  'dual_write',
  'syncing',
  'shadow_ready',
  'grace_period',
];

interface TenantsAndMigrationProps {
  tenants: AdminTenantItem[];
  providers: AdminProviderItem[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function TenantsAndMigrationSection({
  tenants,
  providers,
  onRefresh,
  onNotify,
}: TenantsAndMigrationProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newPlan, setNewPlan] = useState<TenantPlan>('pro');
  const [newMaxProps, setNewMaxProps] = useState('25');

  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(
    tenants[0]?.id ?? null
  );
  const [targetStorageId, setTargetStorageId] = useState('');
  const [migrationLoading, setMigrationLoading] = useState(false);
  const [liveMigrationInfo, setLiveMigrationInfo] = useState<Record<string, unknown> | null>(null);

  const storageProviders = providers.filter((p) => p.type === 'storage_s3');
  const computeProviders = providers.filter((p) => p.type === 'compute_gpu');
  const aiProviders = providers.filter((p) => p.type === 'ai_llm');

  const selectedTenant = tenants.find((t) => t.id === selectedTenantId) ?? tenants[0] ?? null;

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/tenants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          slug: newSlug,
          plan: newPlan,
          max_active_properties: Number(newMaxProps) || 25,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
      onNotify('success', `Inmobiliaria "${newName}" creada correctamente.`);
      setNewName('');
      setNewSlug('');
      setShowCreate(false);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error creando inmobiliaria');
    }
  }

  async function patchTenant(id: string, body: Record<string, unknown>, okMessage: string) {
    try {
      const res = await fetch(`/api/admin/tenants/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
      onNotify('success', okMessage);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error actualizando inmobiliaria');
    }
  }

  async function loadMigrationStatus(tenantId: string) {
    setSelectedTenantId(tenantId);
    setLiveMigrationInfo(null);
    setTargetStorageId('');
    try {
      const res = await fetch(`/api/admin/tenants/${tenantId}/migrate`, { cache: 'no-store' });
      const json = await res.json();
      if (res.ok) setLiveMigrationInfo(json);
    } catch {
      // ignore transient error
    }
  }

  async function runMigrationAction(tenantId: string, body: Record<string, unknown>, okMsg: string) {
    setMigrationLoading(true);
    try {
      const res = await fetch(`/api/admin/tenants/${tenantId}/migrate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
      setLiveMigrationInfo(json);
      onNotify('success', okMsg);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error en migración espejo');
    } finally {
      setMigrationLoading(false);
    }
  }

  const graceRemainingDays = selectedTenant?.migration_grace_until
    ? Math.max(
        0,
        Math.ceil(
          (new Date(selectedTenant.migration_grace_until).getTime() - Date.now()) /
            (1000 * 60 * 60 * 24)
        )
      )
    : 0;
  const rollbackAvailable = Boolean(
    selectedTenant?.migration_status === 'grace_period' &&
      selectedTenant?.migration_grace_until &&
      new Date(selectedTenant.migration_grace_until).getTime() > Date.now()
  );

  const previewSlug = selectedTenant?.sample_property_slugs?.[0] ?? 'demo';

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Inmobiliarias (Tenants) y Migración en Modo Espejo
          </h2>
          <p className="text-xs text-[#8891A5]">
            Solo puedes asignar proveedores con estado <code>is_verified === true</code>.
          </p>
        </div>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF7A] px-3.5 py-2 text-xs font-semibold text-[#090A0D] hover:bg-[#E5C591]"
        >
          <Plus className="h-4 w-4" />
          Nueva Inmobiliaria
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateTenant}
          className="grid gap-3 rounded-2xl border border-white/10 bg-[#111319] p-5 sm:grid-cols-5"
        >
          <input
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nombre comercial"
            className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
          />
          <input
            required
            value={newSlug}
            onChange={(e) => setNewSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
            placeholder="slug-inmobiliaria"
            className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
          />
          <select
            value={newPlan}
            onChange={(e) => setNewPlan(e.target.value as TenantPlan)}
            className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
          >
            <option value="agent">agent</option>
            <option value="pro">pro</option>
            <option value="agency">agency</option>
          </select>
          <input
            type="number"
            min={0}
            value={newMaxProps}
            onChange={(e) => setNewMaxProps(e.target.value)}
            placeholder="Max props"
            className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-[#090A0D] hover:bg-emerald-400"
          >
            Crear
          </button>
        </form>
      )}

      <div className="overflow-x-auto rounded-2xl border border-white/[0.07] bg-[#111319]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.07] bg-[#090A0D]/70 text-[#8891A5]">
            <tr>
              <th className="px-4 py-3">Inmobiliaria</th>
              <th className="px-4 py-3">Plan / Cupos</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3">Overrides (S3 / GPU / IA)</th>
              <th className="px-4 py-3 text-right">Migración / Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {tenants.map((t) => (
              <tr key={t.id} className="hover:bg-slate-800/30">
                <td className="px-4 py-3">
                  <div className="font-semibold text-white">{t.name}</div>
                  <div className="font-mono text-[11px] text-[#8891A5]">{t.slug}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <select
                      value={t.plan}
                      onChange={(e) =>
                        patchTenant(t.id, { plan: e.target.value }, 'Plan actualizado.')
                      }
                      className="rounded border border-white/10 bg-[#090A0D] px-2 py-1 text-white"
                    >
                      <option value="agent">agent</option>
                      <option value="pro">pro</option>
                      <option value="agency">agency</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      defaultValue={t.max_active_properties}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val !== t.max_active_properties) {
                          patchTenant(t.id, { max_active_properties: val }, 'Cupo actualizado.');
                        }
                      }}
                      className="w-16 rounded border border-white/10 bg-[#090A0D] px-2 py-1 font-mono text-white"
                    />
                    <span className="text-[#8891A5]">({t.active_properties_count} act.)</span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() =>
                      patchTenant(
                        t.id,
                        { status: t.status === 'active' ? 'suspended' : 'active' },
                        t.status === 'active'
                          ? 'Cuenta suspendida: acceso cortado.'
                          : 'Cuenta reactivada.'
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium ${
                      t.status === 'active'
                        ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                    }`}
                  >
                    {t.status === 'active' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldBan className="h-3.5 w-3.5" />
                    )}
                    {t.status === 'active' ? 'Activa (Suspender)' : 'Suspendida (Activar)'}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1.5">
                    <select
                      value={t.storage_provider_override_id ?? ''}
                      onChange={(e) =>
                        patchTenant(
                          t.id,
                          { storage_provider_override_id: e.target.value || null },
                          'Override S3 actualizado.'
                        )
                      }
                      className="rounded border border-white/10 bg-[#090A0D] px-2 py-1 text-[11px] text-white"
                    >
                      <option value="">S3: Global Default</option>
                      {storageProviders.map((p) => (
                        <option key={p.id} value={p.id} disabled={!p.is_verified}>
                          {p.name} {!p.is_verified ? '(Sin verificar)' : ''}
                        </option>
                      ))}
                    </select>
                    <select
                      value={t.compute_provider_override_id ?? ''}
                      onChange={(e) =>
                        patchTenant(
                          t.id,
                          { compute_provider_override_id: e.target.value || null },
                          'Override GPU actualizado.'
                        )
                      }
                      className="rounded border border-white/10 bg-[#090A0D] px-2 py-1 text-[11px] text-white"
                    >
                      <option value="">GPU: Global Default</option>
                      {computeProviders.map((p) => (
                        <option key={p.id} value={p.id} disabled={!p.is_verified}>
                          {p.name} {!p.is_verified ? '(Sin verificar)' : ''}
                        </option>
                      ))}
                    </select>
                    <select
                      value={t.ai_provider_override_id ?? ''}
                      onChange={(e) =>
                        patchTenant(
                          t.id,
                          { ai_provider_override_id: e.target.value || null },
                          'Override IA actualizado.'
                        )
                      }
                      className="rounded border border-white/10 bg-[#090A0D] px-2 py-1 text-[11px] text-white"
                    >
                      <option value="">IA: Global Default</option>
                      {aiProviders.map((p) => (
                        <option key={p.id} value={p.id} disabled={!p.is_verified}>
                          {p.name} {!p.is_verified ? '(Sin verificar)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => loadMigrationStatus(t.id)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 ${
                      selectedTenant?.id === t.id
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-white/10 bg-[#090A0D] text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    Espejo: {t.migration_status}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Asistente Visual de Migración en Modo Espejo */}
      {selectedTenant && (
        <div className="rounded-2xl border border-sky-500/30 bg-[#111319]/90 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-white">
                Asistente de Migración en Modo Espejo · {selectedTenant.name}
              </h3>
              <p className="text-xs text-[#8891A5]">
                Flujo sin downtime con verificación ETag/SHA-256 y rollback en 1 clic durante 7 días.
              </p>
            </div>
            <span className="rounded-full border border-[#D4AF7A]/35 bg-[#D4AF7A]/10 px-3 py-1 font-mono text-xs text-[#E5C591]">
              {selectedTenant.migration_status}
            </span>
          </div>

          <div className="mt-5 grid gap-2 sm:grid-cols-5">
            {MIGRATION_STEPS.map((step, idx) => {
              const currentIdx = MIGRATION_STEPS.indexOf(selectedTenant.migration_status);
              const isDone = idx < currentIdx;
              const isCurrent = idx === currentIdx;
              return (
                <div
                  key={step}
                  className={`rounded-xl border px-3 py-2.5 text-center font-mono text-xs ${
                    isCurrent
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : isDone
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-white/[0.07] bg-[#090A0D] text-slate-500'
                  }`}
                >
                  {idx + 1}. {step}
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {selectedTenant.migration_status === 'idle' && (
              <>
                <select
                  value={targetStorageId}
                  onChange={(e) => setTargetStorageId(e.target.value)}
                  className="rounded-xl border border-white/10 bg-[#090A0D] px-3 py-2 text-xs text-white"
                >
                  <option value="">Selecciona proveedor S3 destino (verificado)</option>
                  {storageProviders.map((p) => (
                    <option key={p.id} value={p.id} disabled={!p.is_verified}>
                      {p.name} {!p.is_verified ? '(Sin verificar)' : ''}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!targetStorageId || migrationLoading}
                  onClick={() =>
                    runMigrationAction(
                      selectedTenant.id,
                      {
                        action: 'start_dual_write',
                        target_storage_provider_id: targetStorageId,
                        auto_sync: true,
                      },
                      'Dual-write iniciado y sincronización espejo ejecutada.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF7A] px-4 py-2 text-xs font-semibold text-[#090A0D] hover:bg-[#E5C591] disabled:opacity-50"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Iniciar Dual-Write + Sync
                </button>
              </>
            )}

            {(selectedTenant.migration_status === 'dual_write' ||
              selectedTenant.migration_status === 'shadow_ready') && (
              <button
                disabled={migrationLoading}
                onClick={() =>
                  runMigrationAction(
                    selectedTenant.id,
                    { action: 'sync' },
                    'Sincronización espejo completada.'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF7A]/35 bg-[#D4AF7A]/10 px-4 py-2 text-xs font-semibold text-[#E5C591] hover:bg-sky-500/20"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Re-sincronizar objetos
              </button>
            )}

            {(selectedTenant.migration_status === 'shadow_ready' ||
              selectedTenant.migration_status === 'dual_write') && (
              <a
                href={`/viewer/${previewSlug}?preview_provider=target`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/10 px-4 py-2 text-xs font-semibold text-violet-300 hover:bg-violet-500/20"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Previsualizar en Sombra (?preview_provider=target)
              </a>
            )}

            {selectedTenant.migration_status === 'shadow_ready' && (
              <button
                disabled={migrationLoading}
                onClick={() =>
                  runMigrationAction(
                    selectedTenant.id,
                    { action: 'cutover', grace_days: 7 },
                    'Corte atómico (Cutover) ejecutado. Ventana de rollback activa por 7 días.'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-[#090A0D] hover:bg-emerald-400"
              >
                <Zap className="h-3.5 w-3.5" />
                Corte Atómico (Cutover)
              </button>
            )}

            {rollbackAvailable && (
              <button
                disabled={migrationLoading}
                onClick={() =>
                  runMigrationAction(
                    selectedTenant.id,
                    { action: 'rollback', target_status: 'shadow_ready' },
                    'Rollback completado: tráfico restaurado al proveedor anterior.'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-[#090A0D] hover:bg-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Rollback en 1 clic ({graceRemainingDays}d restantes)
              </button>
            )}

            {selectedTenant.migration_status === 'grace_period' && (
              <button
                disabled={migrationLoading}
                onClick={() =>
                  runMigrationAction(
                    selectedTenant.id,
                    { action: 'finalize' },
                    'Migración finalizada definitivamente.'
                  )
                }
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Finalizar migración
              </button>
            )}

            {selectedTenant.migration_status !== 'idle' &&
              selectedTenant.migration_status !== 'grace_period' && (
                <button
                  disabled={migrationLoading}
                  onClick={() =>
                    runMigrationAction(
                      selectedTenant.id,
                      { action: 'abort' },
                      'Migración abortada.'
                    )
                  }
                  className="rounded-xl border border-rose-500/40 px-4 py-2 text-xs text-rose-300 hover:bg-rose-500/15"
                >
                  Abortar
                </button>
              )}
          </div>

          {liveMigrationInfo && (
            <pre className="mt-4 max-h-40 overflow-auto rounded-xl border border-white/[0.07] bg-[#090A0D] p-3 text-[11px] text-slate-300">
              {JSON.stringify(liveMigrationInfo, null, 2)}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
