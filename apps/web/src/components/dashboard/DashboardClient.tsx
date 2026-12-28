'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  Check,
  Copy,
  ExternalLink,
  Eye,
  KeyRound,
  LogOut,
  Palette,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { PropertyLayersConfig, PropertyStatus, UserRole } from '@inmo3d/shared';

interface DashboardProperty {
  id: string;
  slug: string;
  title: string;
  status: PropertyStatus;
  created_by: string | null;
  total_size_mb: number;
  views_count: number;
  layers_config_json: PropertyLayersConfig;
  created_at: string;
}

interface DashboardOverview {
  profile: { id: string; role: UserRole; full_name: string | null };
  tenant: {
    id: string;
    name: string;
    slug: string;
    plan: string;
    status: string;
    max_active_properties: number;
    branding_json: {
      logo_url?: string | null;
      primary_color?: string | null;
      whatsapp_number?: string | null;
    };
    allowed_domains: string[];
    has_api_key: boolean;
  };
  active_properties_count: number;
  properties: DashboardProperty[];
  team: Array<{ id: string; full_name: string | null; role: UserRole; created_at: string }>;
}

const STATUS_BADGE: Record<PropertyStatus, string> = {
  uploading: 'bg-sky-500/15 text-sky-300',
  queued: 'bg-indigo-500/15 text-indigo-300',
  processing: 'bg-amber-500/15 text-amber-300',
  ready: 'bg-emerald-500/15 text-emerald-300',
  archived: 'bg-slate-700/60 text-slate-300',
  failed: 'bg-rose-500/15 text-rose-300',
};

const LAYER_LABELS: Array<{ key: keyof PropertyLayersConfig; label: string }> = [
  { key: 'signal_heatmap_4g5g', label: 'Mapa 4G/5G' },
  { key: 'wifi_heatmap', label: 'Wi-Fi' },
  { key: 'solar_simulator', label: 'Luz Solar' },
  { key: 'measurements', label: 'Mediciones' },
  { key: 'floorplan_2d', label: 'Plano 2D' },
  { key: 'hd_hotspots', label: 'Hotspots HD' },
];

export function DashboardClient() {
  const router = useRouter();
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [rotatedApiKey, setRotatedApiKey] = useState<string | null>(null);

  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#0ea5e9');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [domainsText, setDomainsText] = useState('');
  const [savingBrand, setSavingBrand] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/dashboard/overview', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
      const overview = json as DashboardOverview;
      setData(overview);
      setLogoUrl(overview.tenant.branding_json?.logo_url ?? '');
      setPrimaryColor(overview.tenant.branding_json?.primary_color ?? '#0ea5e9');
      setWhatsappNumber(overview.tenant.branding_json?.whatsapp_number ?? '');
      setDomainsText((overview.tenant.allowed_domains ?? []).join('\n'));
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Error cargando panel de inmobiliaria',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function copyText(id: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  async function toggleLayer(prop: DashboardProperty, key: keyof PropertyLayersConfig) {
    const currentVal = prop.layers_config_json?.[key] ?? (key === 'floorplan_2d' ? true : false);
    try {
      const res = await fetch(`/api/dashboard/properties/${prop.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          layers_config_json: { [key]: !currentVal },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? 'Error actualizando capa');
      setNotice({ type: 'success', message: `Capa "${key}" actualizada en ${prop.title}.` });
      await loadOverview();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'No se pudo cambiar la capa',
      });
    }
  }

  async function archiveProperty(prop: DashboardProperty) {
    const nextStatus = prop.status === 'archived' ? 'ready' : 'archived';
    try {
      const res = await fetch(`/api/dashboard/properties/${prop.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? 'Error cambiando estado');
      setNotice({
        type: 'success',
        message:
          nextStatus === 'archived'
            ? `"${prop.title}" archivada. Cupo liberado.`
            : `"${prop.title}" reactivada.`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Error archivando propiedad',
      });
    }
  }

  async function saveBranding(e: React.FormEvent) {
    e.preventDefault();
    setSavingBrand(true);
    try {
      const allowed_domains = domainsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch('/api/dashboard/tenant', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branding_json: {
            logo_url: logoUrl || null,
            primary_color: primaryColor,
            whatsapp_number: whatsappNumber || null,
          },
          allowed_domains,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? 'Error guardando marca blanca');
      setNotice({ type: 'success', message: 'Marca blanca y dominios autorizados guardados.' });
      await loadOverview();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Error guardando configuración',
      });
    } finally {
      setSavingBrand(false);
    }
  }

  async function rotateApiKey() {
    try {
      const res = await fetch('/api/dashboard/api-key/rotate', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? 'Error rotando API Key');
      setRotatedApiKey(json.api_key);
      setNotice({
        type: 'success',
        message: 'Nueva API Key generada. Cópiala ahora: no volverá a mostrarse.',
      });
      await loadOverview();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Error rotando API Key',
      });
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  if (loading && !data) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-16 text-center text-sm text-slate-400">
        Cargando panel de inmobiliaria...
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16">
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6 text-sm text-amber-200">
          {notice?.message ?? 'No se pudo cargar el panel.'}
        </div>
      </main>
    );
  }

  const isTenantAdmin = data.profile.role === 'tenant_admin' || data.profile.role === 'super_admin';
  const quotaPct =
    data.tenant.max_active_properties > 0
      ? Math.min(100, Math.round((data.active_properties_count / data.tenant.max_active_properties) * 100))
      : 0;
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://app.inmo3d.local';
  const sampleSlug = data.properties[0]?.slug ?? 'demo';
  const sampleId = data.properties[0]?.id ?? 'demo';
  const whatsappShareUrl = `${origin}/viewer/${sampleSlug}`;
  const wpShortcode = `[inmo3d_tour id="${sampleId}" slug="${sampleSlug}" host="${origin}" height="600px"]`;
  const iframeSnippet = `<iframe src="${whatsappShareUrl}" width="100%" height="600" style="border:0;border-radius:12px;" allow="fullscreen; xr-spatial-tracking; accelerometer; gyroscope" loading="lazy"></iframe>`;

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-medium text-sky-300">
              Plan {data.tenant.plan}
            </span>
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-xs text-slate-300">
              {data.profile.role}
            </span>
          </div>
          <h1 className="mt-2 text-3xl font-bold text-white">{data.tenant.name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Actualizar
          </button>
          <Link
            href="/viewer/demo"
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-300 hover:bg-sky-500/20"
          >
            <Eye className="h-3.5 w-3.5" /> Visor Demo
          </Link>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" /> Salir
          </button>
        </div>
      </header>

      {notice && (
        <div
          className={`rounded-xl border p-3 text-xs ${
            notice.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {notice.message}
        </div>
      )}

      {/* Indicador de Cupos Activos */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-medium text-slate-300">Cupos de Propiedades Activas</h2>
            <p className="mt-1 text-2xl font-bold text-white">
              {data.active_properties_count}{' '}
              <span className="text-base font-normal text-slate-400">
                / {data.tenant.max_active_properties}
              </span>
            </p>
          </div>
          <span className="font-mono text-sm text-sky-300">{quotaPct}% utilizado</span>
        </div>
        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full rounded-full transition-all ${
              quotaPct > 85 ? 'bg-rose-500' : quotaPct >= 70 ? 'bg-amber-400' : 'bg-emerald-500'
            }`}
            style={{ width: `${quotaPct}%` }}
          />
        </div>
      </section>

      {/* Lista de Propiedades y Toggles de Capas */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Propiedades y Capas del Visor</h2>
        {data.properties.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-sm text-slate-400">
            Aún no hay propiedades cargadas. Usa la app de captura o{' '}
            <Link href="/viewer/demo" className="text-sky-400 underline">
              explora el visor demo
            </Link>
            .
          </div>
        ) : (
          <div className="space-y-3">
            {data.properties.map((prop) => {
              const canEditLayers = isTenantAdmin || prop.created_by === data.profile.id;
              return (
                <article
                  key={prop.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-white">{prop.title}</h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${STATUS_BADGE[prop.status]}`}
                        >
                          {prop.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Slug: <code>{prop.slug}</code> · {prop.views_count} vistas ·{' '}
                        {Number(prop.total_size_mb).toFixed(1)} MB
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        href={`/viewer/${prop.slug}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-300 hover:bg-sky-500/20"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Abrir visor
                      </Link>
                      {isTenantAdmin && (
                        <button
                          onClick={() => archiveProperty(prop)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                        >
                          <Archive className="h-3.5 w-3.5" />
                          {prop.status === 'archived' ? 'Reactivar' : 'Archivar (libera cupo)'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {LAYER_LABELS.map(({ key, label }) => {
                      const active =
                        prop.layers_config_json?.[key] ?? (key === 'floorplan_2d' ? true : false);
                      return (
                        <button
                          key={key}
                          disabled={!canEditLayers}
                          onClick={() => toggleLayer(prop, key)}
                          className={`rounded-lg border px-2.5 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            active
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-slate-700 bg-slate-950 text-slate-500'
                          }`}
                        >
                          {active ? 'ON' : 'OFF'} · {label}
                        </button>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Marca Blanca e Integración WordPress (solo tenant_admin) */}
      {isTenantAdmin && (
        <section className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={saveBranding}
            className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
          >
            <div className="flex items-center gap-2 text-base font-semibold text-white">
              <Palette className="h-4 w-4 text-sky-400" />
              Marca Blanca y Dominios CSP
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">URL del Logo</label>
              <input
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://tu-inmobiliaria.com/logo.png"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Color Primario</label>
                <input
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="h-10 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-1"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">WhatsApp (con prefijo)</label>
                <input
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="+34600123456"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">
                Dominios permitidos para iframe (uno por línea)
              </label>
              <textarea
                rows={3}
                value={domainsText}
                onChange={(e) => setDomainsText(e.target.value)}
                placeholder="https://tu-inmobiliaria.com"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingBrand}
              className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
            >
              {savingBrand ? 'Guardando...' : 'Guardar marca blanca'}
            </button>
          </form>

          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <h2 className="text-base font-semibold text-white">
              Integración WordPress, WhatsApp y API Key
            </h2>
            {[
              { id: 'wa', label: 'Enlace independiente para WhatsApp', value: whatsappShareUrl },
              { id: 'wp', label: 'Shortcode de WordPress', value: wpShortcode },
              { id: 'iframe', label: 'Código iframe directo', value: iframeSnippet },
            ].map((item) => (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{item.label}</span>
                  <button
                    onClick={() => copyText(item.id, item.value)}
                    className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copiar
                      </>
                    )}
                  </button>
                </div>
                <code className="block break-all rounded-lg border border-slate-800 bg-slate-950 p-2.5 text-[11px] text-slate-300">
                  {item.value}
                </code>
              </div>
            ))}

            <div className="border-t border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  API Key: {data.tenant.has_api_key ? 'Configurada (hash SHA-256)' : 'Sin generar'}
                </div>
                <button
                  onClick={rotateApiKey}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                >
                  Rotar API Key
                </button>
              </div>
              {rotatedApiKey && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">
                  <code className="break-all">{rotatedApiKey}</code>
                  <button onClick={() => copyText('apikey', rotatedApiKey)} className="shrink-0">
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Equipo */}
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex items-center gap-2 text-base font-semibold text-white">
          <Users className="h-4 w-4 text-sky-400" />
          Equipo ({data.team.length})
        </div>
        <div className="divide-y divide-slate-800/80 text-xs">
          {data.team.map((member) => (
            <div key={member.id} className="flex items-center justify-between py-2.5">
              <span className="text-slate-200">{member.full_name || member.id}</span>
              <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-slate-300">
                {member.role}
              </span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
