'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Plus,
  ShieldAlert,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminProviderItem } from './QuotaSemaphoreSection';

interface ProvidersManagerProps {
  providers: AdminProviderItem[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type ProviderType = 'storage_s3' | 'compute_gpu' | 'ai_llm';

export function ProvidersManagerSection({
  providers,
  onRefresh,
  onNotify,
}: ProvidersManagerProps) {
  const [testingId, setTestingId] = useState<string | null>(null);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<ProviderType>('storage_s3');
  const [endpoint, setEndpoint] = useState('');
  const [bucket, setBucket] = useState('');
  const [region, setRegion] = useState('auto');
  const [publicBaseUrl, setPublicBaseUrl] = useState('');
  const [maxQuotaGb, setMaxQuotaGb] = useState('500');
  const [workerUrl, setWorkerUrl] = useState('');
  const [modelName, setModelName] = useState('gpt-4o-mini');
  const [maxQuotaJobs, setMaxQuotaJobs] = useState('1000');
  const [accessKey, setAccessKey] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [saving, setSaving] = useState(false);

  function resetForm() {
    setEditingId(null);
    setName('');
    setType('storage_s3');
    setEndpoint('');
    setBucket('');
    setRegion('auto');
    setPublicBaseUrl('');
    setMaxQuotaGb('500');
    setWorkerUrl('');
    setModelName('gpt-4o-mini');
    setMaxQuotaJobs('1000');
    setAccessKey('');
    setSecretKey('');
    setApiToken('');
  }

  function startEdit(p: AdminProviderItem) {
    const cfg = p.config_json ?? {};
    setEditingId(p.id);
    setName(p.name);
    setType(p.type);
    setEndpoint(String(cfg.endpoint ?? ''));
    setBucket(String(cfg.bucket ?? ''));
    setRegion(String(cfg.region ?? 'auto'));
    setPublicBaseUrl(String(cfg.public_base_url ?? ''));
    setMaxQuotaGb(String(cfg.max_quota_gb ?? '500'));
    setWorkerUrl(String(cfg.worker_url ?? ''));
    setModelName(String(cfg.model_name ?? 'gpt-4o-mini'));
    setMaxQuotaJobs(String(cfg.max_quota_monthly_jobs ?? '1000'));
    setAccessKey('');
    setSecretKey('');
    setApiToken('');
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const config_json =
        type === 'storage_s3'
          ? {
              endpoint,
              bucket,
              region: region || 'auto',
              public_base_url: publicBaseUrl || null,
              force_path_style: true,
              presign_ttl_seconds: 900,
              max_quota_gb: Number(maxQuotaGb) || 500,
            }
          : type === 'compute_gpu'
            ? {
                worker_url: workerUrl,
                health_path: '/health',
                test_job_path: '/jobs/test',
                max_quota_monthly_jobs: Number(maxQuotaJobs) || 1000,
                timeout_ms: 15000,
              }
            : {
                endpoint,
                model_name: modelName,
                max_quota_monthly_jobs: Number(maxQuotaJobs) || 1000,
                timeout_ms: 15000,
              };

      const hasSecrets =
        type === 'storage_s3' ? Boolean(accessKey && secretKey) : Boolean(apiToken);

      if (!editingId && !hasSecrets) {
        onNotify('error', 'Debes proporcionar las credenciales para guardarlas en Supabase Vault.');
        setSaving(false);
        return;
      }

      const secrets = hasSecrets
        ? type === 'storage_s3'
          ? { access_key: accessKey, secret_key: secretKey }
          : { api_token: apiToken }
        : undefined;

      const res = await fetch(
        editingId ? `/api/admin/providers/${editingId}` : '/api/admin/providers',
        {
          method: editingId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            editingId
              ? { name, config_json, ...(secrets ? { secrets } : {}) }
              : { name, type, config_json, secrets }
          ),
        }
      );

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
      }

      onNotify(
        'success',
        editingId
          ? 'Proveedor actualizado (credenciales guardadas en Vault). Ejecuta la prueba aislada para re-verificar.'
          : 'Proveedor creado con secretos encriptados en Vault. Ejecuta la prueba aislada antes de usarlo.'
      );
      resetForm();
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error guardando proveedor');
    } finally {
      setSaving(false);
    }
  }

  async function runSandboxTest(id: string) {
    setTestingId(id);
    try {
      const res = await fetch(`/api/admin/providers/${id}/test`, { method: 'POST' });
      const json = await res.json();
      if (json?.verified) {
        onNotify('success', 'Prueba aislada superada. Proveedor marcado como verificado.');
      } else {
        onNotify(
          'error',
          `Prueba aislada fallida: ${json?.error ?? 'revisa los checks y CORS/credenciales.'}`
        );
      }
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error ejecutando prueba');
    } finally {
      setTestingId(null);
    }
  }

  async function promoteGlobalDefault(id: string) {
    setPromotingId(id);
    try {
      const res = await fetch(`/api/admin/providers/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_global_default: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
      }
      onNotify('success', 'Proveedor promovido a Global Default.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'No se pudo promover el proveedor');
    } finally {
      setPromotingId(null);
    }
  }

  async function deleteProvider(id: string) {
    try {
      const res = await fetch(`/api/admin/providers/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
      onNotify('success', 'Proveedor eliminado.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error eliminando proveedor');
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Gestión de Proveedores Estándar (Vault)
          </h2>
          <p className="text-xs text-[#8891A5]">
            Mientras <code>is_verified === false</code>, la promoción a Global Default y la
            asignación a inmobiliarias permanecen bloqueadas.
          </p>
        </div>
        <button
          onClick={() => {
            if (showForm) {
              resetForm();
              setShowForm(false);
            } else {
              setShowForm(true);
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF7A] px-3.5 py-2 text-xs font-semibold text-[#090A0D] transition hover:bg-[#E5C591]"
        >
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showForm ? 'Cancelar' : 'Agregar proveedor'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-white/10 bg-[#111319] p-5"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Nombre</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Cloudflare R2 Europa"
                className="w-full rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Tipo</label>
              <select
                disabled={Boolean(editingId)}
                value={type}
                onChange={(e) => setType(e.target.value as ProviderType)}
                className="w-full rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white disabled:opacity-60"
              >
                <option value="storage_s3">storage_s3 (R2 / Tigris / B2 / S3)</option>
                <option value="compute_gpu">compute_gpu (Worker Python)</option>
                <option value="ai_llm">ai_llm (OpenAI Compatible)</option>
              </select>
            </div>
          </div>

          {type === 'storage_s3' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <input
                required
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder="Endpoint (https://...)"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
              <input
                required
                value={bucket}
                onChange={(e) => setBucket(e.target.value)}
                placeholder="Bucket"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
              <input
                required
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="Region (auto)"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
              <input
                value={publicBaseUrl}
                onChange={(e) => setPublicBaseUrl(e.target.value)}
                placeholder="Public CDN URL (opcional)"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
              <input
                type="number"
                min={1}
                value={maxQuotaGb}
                onChange={(e) => setMaxQuotaGb(e.target.value)}
                placeholder="Cuota máxima GB"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
            </div>
          )}

          {type === 'compute_gpu' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <input
                required
                value={workerUrl}
                onChange={(e) => setWorkerUrl(e.target.value)}
                placeholder="Worker URL (http://localhost:8000)"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
              <input
                type="number"
                min={1}
                value={maxQuotaJobs}
                onChange={(e) => setMaxQuotaJobs(e.target.value)}
                placeholder="Cuota mensual de jobs"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
            </div>
          )}

          {type === 'ai_llm' && (
            <div className="grid gap-4 sm:grid-cols-3">
              <input
                required
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder="Endpoint (https://api.openai.com/v1/chat/completions)"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white sm:col-span-2"
              />
              <input
                required
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="Modelo"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
              <input
                type="number"
                min={1}
                value={maxQuotaJobs}
                onChange={(e) => setMaxQuotaJobs(e.target.value)}
                placeholder="Cuota mensual de jobs"
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-sm text-white"
              />
            </div>
          )}

          <div className="rounded-xl border border-white/[0.07] bg-[#090A0D] p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-emerald-300">
              <KeyRound className="h-3.5 w-3.5" />
              Secretos encriptados en Supabase Vault{' '}
              {editingId ? '(deja vacío para mantener los actuales)' : ''}
            </div>
            {type === 'storage_s3' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="password"
                  required={!editingId}
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  placeholder="access_key"
                  className="rounded-lg border border-white/10 bg-[#111319] px-3 py-2 text-sm text-white"
                />
                <input
                  type="password"
                  required={!editingId}
                  value={secretKey}
                  onChange={(e) => setSecretKey(e.target.value)}
                  placeholder="secret_key"
                  className="rounded-lg border border-white/10 bg-[#111319] px-3 py-2 text-sm text-white"
                />
              </div>
            ) : (
              <input
                type="password"
                required={!editingId}
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
                placeholder="api_token"
                className="w-full rounded-lg border border-white/10 bg-[#111319] px-3 py-2 text-sm text-white"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-[#090A0D] hover:bg-emerald-400 disabled:opacity-60"
          >
            {saving ? 'Guardando en Vault...' : editingId ? 'Actualizar proveedor' : 'Crear proveedor'}
          </button>
        </form>
      )}

      <div className="overflow-x-auto rounded-2xl border border-white/[0.07] bg-[#111319]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.07] bg-[#090A0D]/70 text-[#8891A5]">
            <tr>
              <th className="px-4 py-3 font-medium">Proveedor</th>
              <th className="px-4 py-3 font-medium">Tipo</th>
              <th className="px-4 py-3 font-medium">Vault</th>
              <th className="px-4 py-3 font-medium">Verificación Sandbox</th>
              <th className="px-4 py-3 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {providers.map((p) => (
              <tr key={p.id} className="hover:bg-slate-800/40">
                <td className="px-4 py-3">
                  <div className="font-semibold text-white">{p.name}</div>
                  {p.is_global_default && (
                    <span className="text-[10px] font-medium text-[#E5C591]">★ Global Default</span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-slate-300">{p.type}</td>
                <td className="px-4 py-3">
                  {p.has_secret ? (
                    <span className="text-emerald-300">En Vault</span>
                  ) : (
                    <span className="text-amber-300">Sin secreto</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {p.is_verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verificado
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-amber-300">
                      <ShieldAlert className="h-3.5 w-3.5" /> Pendiente de prueba
                    </span>
                  )}
                  {Array.isArray(
                    (p.last_test_result_json as { checks?: unknown } | null)?.checks
                  ) && (
                    <ul className="mt-1.5 space-y-0.5 text-[10px] text-[#8891A5]">
                      {(
                        (p.last_test_result_json as {
                          checks: Array<{ name: string; passed: boolean; detail: string }>;
                        }).checks
                      ).map((c) => (
                        <li key={c.name} className={c.passed ? 'text-emerald-400/90' : 'text-rose-400'}>
                          {c.passed ? '✓' : '✗'} {c.name}: {c.detail}
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      onClick={() => runSandboxTest(p.id)}
                      disabled={testingId === p.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF7A]/35 bg-[#D4AF7A]/10 px-2.5 py-1.5 text-[#E5C591] hover:bg-sky-500/20 disabled:opacity-50"
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                      {testingId === p.id ? 'Probando...' : 'Ejecutar Prueba Aislada'}
                    </button>

                    <button
                      onClick={() => promoteGlobalDefault(p.id)}
                      disabled={!p.is_verified || p.is_global_default || promotingId === p.id}
                      title={
                        !p.is_verified
                          ? 'Bloqueado: ejecuta primero la Prueba Aislada'
                          : 'Marcar como Global Default'
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-emerald-300 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-slate-800 disabled:text-slate-500"
                    >
                      <Star className="h-3.5 w-3.5" />
                      {p.is_global_default ? 'Default Activo' : 'Marcar como Global Default'}
                    </button>

                    <button
                      onClick={() => startEdit(p)}
                      className="rounded-lg border border-white/10 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
                    >
                      Editar
                    </button>

                    <button
                      onClick={() => deleteProvider(p.id)}
                      disabled={p.is_global_default}
                      className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300 hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-30"
                      title="Eliminar proveedor"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
