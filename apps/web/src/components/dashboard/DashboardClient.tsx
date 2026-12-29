'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  Box,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Eye,
  KeyRound,
  LogOut,
  MessageCircle,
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

type DashTab = 'properties' | 'branding' | 'team';
type EmbedTab = 'wa' | 'wp' | 'iframe';

const STATUS_BADGE: Record<PropertyStatus, string> = {
  uploading: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  queued: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300',
  processing: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  ready: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  archived: 'border-white/10 bg-white/[0.05] text-[#9BA3B4]',
  failed: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
};

const LAYER_LABELS: Array<{ key: keyof PropertyLayersConfig; label: string }> = [
  { key: 'signal_heatmap_4g5g', label: 'Mapa 4G/5G' },
  { key: 'wifi_heatmap', label: 'Wi-Fi' },
  { key: 'solar_simulator', label: 'Luz Solar' },
  { key: 'measurements', label: 'Mediciones' },
  { key: 'floorplan_2d', label: 'Plano 2D' },
  { key: 'hd_hotspots', label: 'Hotspots HD' },
];

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#090A0D';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.55 ? '#090A0D' : '#F8FAFC';
}

export function DashboardClient() {
  const router = useRouter();
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DashTab>('properties');
  const [embedTab, setEmbedTab] = useState<EmbedTab>('wp');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [rotatedApiKey, setRotatedApiKey] = useState<string | null>(null);

  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#D4AF7A');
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
      setPrimaryColor(overview.tenant.branding_json?.primary_color ?? '#D4AF7A');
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
        body: JSON.stringify({ layers_config_json: { [key]: !currentVal } }),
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
      <main className="flex min-h-screen items-center justify-center bg-[#090A0D] text-sm text-[#8891A5]">
        Cargando espacio de inmobiliaria...
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16">
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-6 text-sm text-amber-200">
          {notice?.message ?? 'No se pudo cargar el panel.'}
        </div>
      </main>
    );
  }

  const isTenantAdmin = data.profile.role === 'tenant_admin' || data.profile.role === 'super_admin';
  const quotaPct =
    data.tenant.max_active_properties > 0
      ? Math.min(
          100,
          Math.round((data.active_properties_count / data.tenant.max_active_properties) * 100)
        )
      : 0;
  const totalViews = data.properties.reduce((s, p) => s + Number(p.views_count || 0), 0);
  const readyCount = data.properties.filter((p) => p.status === 'ready').length;
  const totalMb = data.properties.reduce((s, p) => s + Number(p.total_size_mb || 0), 0);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://app.inmo3d.local';
  const sampleSlug = data.properties[0]?.slug ?? 'demo';
  const sampleId = data.properties[0]?.id ?? 'demo';
  const embedValues: Record<EmbedTab, { label: string; code: string }> = {
    wa: {
      label: 'Enlace independiente para WhatsApp',
      code: `${origin}/viewer/${sampleSlug}`,
    },
    wp: {
      label: 'Shortcode de WordPress',
      code: `[inmo3d_tour id="${sampleId}" slug="${sampleSlug}" host="${origin}" height="600px"]`,
    },
    iframe: {
      label: 'HTML iFrame directo',
      code: `<iframe src="${origin}/viewer/${sampleSlug}" width="100%" height="600" style="border:0;border-radius:12px;" allow="fullscreen; xr-spatial-tracking; accelerometer; gyroscope" loading="lazy"></iframe>`,
    },
  };

  const navItems: Array<{ id: DashTab; label: string; icon: typeof Building2; show: boolean }> = [
    { id: 'properties', label: 'Propiedades', icon: Building2, show: true },
    { id: 'branding', label: 'Marca Blanca y Web', icon: Palette, show: isTenantAdmin },
    { id: 'team', label: 'Equipo', icon: Users, show: true },
  ];

  return (
    <div className="flex min-h-screen bg-[#090A0D] text-[#F5F6F8]">
      {/* Persistent Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-white/[0.06] bg-[#0D0F14] lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-white/[0.06] px-6">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF7A]/40 bg-[#D4AF7A]/15 text-[#E5C591]">
            <Box className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-white">{data.tenant.name}</p>
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#D4AF7A]">
              Plan {data.tenant.plan}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems
            .filter((i) => i.show)
            .map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-medium transition ${
                    active
                      ? 'bg-[#D4AF7A]/15 text-[#E5C591] ring-1 ring-[#D4AF7A]/25'
                      : 'text-[#8891A5] hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
        </nav>

        <div className="space-y-1.5 border-t border-white/[0.06] p-3">
          <Link
            href="/viewer/demo"
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#8891A5] transition hover:bg-white/[0.04] hover:text-white"
          >
            <Eye className="h-4 w-4 text-[#D4AF7A]" />
            Visor 3D Demo
          </Link>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-medium text-[#8891A5] transition hover:bg-rose-500/10 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] bg-[#090A0D]/85 px-6 py-4 backdrop-blur-xl">
          <div>
            <h1 className="text-lg font-bold text-white">{data.tenant.name}</h1>
            <p className="text-xs text-[#8891A5]">
              Rol: <span className="font-mono text-[#E5C591]">{data.profile.role}</span> · Estado:{' '}
              {data.tenant.status}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadOverview}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#111319] px-3 py-2 text-xs font-medium text-white hover:border-white/25"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-[#8891A5] lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Mobile Nav */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.06] bg-[#0D0F14] px-4 py-2 lg:hidden">
          {navItems
            .filter((i) => i.show)
            .map(({ id, label }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  activeTab === id ? 'bg-[#D4AF7A]/15 text-[#E5C591]' : 'text-[#8891A5]'
                }`}
              >
                {label}
              </button>
            ))}
        </div>

        <main className="mx-auto w-full max-w-6xl space-y-6 p-6">
          {notice && (
            <div
              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
                notice.type === 'success'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              }`}
            >
              <span>{notice.message}</span>
              <button onClick={() => setNotice(null)} className="text-white/60 hover:text-white">
                Cerrar
              </button>
            </div>
          )}

          {/* KPI Strip */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-white/[0.07] bg-[#111319] p-5">
              <div className="flex items-center justify-between text-xs text-[#8891A5]">
                <span>Cupo activo</span>
                <span className="font-mono text-[#E5C591]">{quotaPct}%</span>
              </div>
              <p className="mt-2.5 font-mono text-2xl font-semibold text-white tabular-nums">
                {data.active_properties_count}{' '}
                <span className="text-sm font-normal text-[#6B7280]">
                  / {data.tenant.max_active_properties}
                </span>
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className={`h-full rounded-full ${
                    quotaPct > 85 ? 'bg-rose-500' : quotaPct >= 70 ? 'bg-amber-400' : 'bg-[#D4AF7A]'
                  }`}
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#111319] p-5">
              <span className="text-xs text-[#8891A5]">Vistas totales</span>
              <p className="mt-2.5 font-mono text-2xl font-semibold text-white tabular-nums">
                {totalViews.toLocaleString('es')}
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#111319] p-5">
              <span className="text-xs text-[#8891A5]">Tours publicados</span>
              <p className="mt-2.5 font-mono text-2xl font-semibold text-white tabular-nums">
                {readyCount}
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#111319] p-5">
              <span className="text-xs text-[#8891A5]">Peso acumulado</span>
              <p className="mt-2.5 font-mono text-2xl font-semibold text-white tabular-nums">
                {totalMb.toFixed(1)} MB
              </p>
            </div>
          </section>

          {/* TAB: PROPIEDADES */}
          {activeTab === 'properties' && (
            <section className="space-y-4">
              <h2 className="text-base font-semibold text-white">Propiedades y capas del visor</h2>
              {data.properties.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-[#111319] p-10 text-center">
                  <Building2 className="mx-auto h-8 w-8 text-[#D4AF7A]/70" />
                  <p className="mt-3 text-sm font-medium text-white">
                    Aún no hay propiedades escaneadas
                  </p>
                  <p className="mt-1 text-xs text-[#8891A5]">
                    Captura tu primer inmueble desde la app Android INMO3D Capture o explora el{' '}
                    <Link href="/viewer/demo" className="text-[#E5C591] underline">
                      visor de demostración
                    </Link>
                    .
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.properties.map((prop) => {
                    const canEditLayers = isTenantAdmin || prop.created_by === data.profile.id;
                    return (
                      <article
                        key={prop.id}
                        className="rounded-2xl border border-white/[0.07] bg-[#111319] p-5 transition hover:border-white/[0.14]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2.5">
                              <h3 className="text-base font-semibold text-white">{prop.title}</h3>
                              <span
                                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase ${STATUS_BADGE[prop.status]}`}
                              >
                                {prop.status}
                              </span>
                            </div>
                            <p className="mt-1 font-mono text-[11px] text-[#8891A5]">
                              /{prop.slug} · {prop.views_count} vistas ·{' '}
                              {Number(prop.total_size_mb).toFixed(1)} MB
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => copyText(prop.id, `${origin}/viewer/${prop.slug}`)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-[#CBD5E1] hover:bg-white/[0.05]"
                            >
                              {copiedId === prop.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              Enlace
                            </button>
                            <Link
                              href={`/viewer/${prop.slug}`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF7A]/15 px-3 py-1.5 text-xs font-medium text-[#E5C591] ring-1 ring-[#D4AF7A]/30 hover:bg-[#D4AF7A]/25"
                            >
                              <ExternalLink className="h-3.5 w-3.5" /> Abrir visor
                            </Link>
                            {isTenantAdmin && (
                              <button
                                onClick={() => archiveProperty(prop)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-[#9BA3B4] hover:bg-white/[0.05] hover:text-white"
                              >
                                <Archive className="h-3.5 w-3.5" />
                                {prop.status === 'archived' ? 'Reactivar' : 'Archivar'}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Accessible Pill Switches */}
                        <div className="mt-4 grid gap-2 border-t border-white/[0.06] pt-4 sm:grid-cols-3 lg:grid-cols-6">
                          {LAYER_LABELS.map(({ key, label }) => {
                            const active =
                              prop.layers_config_json?.[key] ??
                              (key === 'floorplan_2d' ? true : false);
                            return (
                              <button
                                key={key}
                                type="button"
                                disabled={!canEditLayers}
                                onClick={() => toggleLayer(prop, key)}
                                className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#090A0D] px-3 py-2 text-left text-[11px] transition hover:border-white/20 disabled:opacity-50"
                              >
                                <span className={active ? 'text-white' : 'text-[#6B7280]'}>
                                  {label}
                                </span>
                                <span
                                  className={`relative ml-2 inline-flex h-4 w-7 shrink-0 items-center rounded-full transition ${
                                    active ? 'bg-[#D4AF7A]' : 'bg-[#262B38]'
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-3 w-3 rounded-full bg-[#090A0D] transition ${
                                      active ? 'translate-x-3.5' : 'translate-x-0.5'
                                    }`}
                                  />
                                </span>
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
          )}

          {/* TAB: MARCA BLANCA Y WEB */}
          {activeTab === 'branding' && isTenantAdmin && (
            <div className="grid gap-6 lg:grid-cols-12">
              <form
                onSubmit={saveBranding}
                className="space-y-4 rounded-2xl border border-white/[0.07] bg-[#111319] p-6 lg:col-span-7"
              >
                <h2 className="text-base font-semibold text-white">
                  Identidad visual y dominios CSP
                </h2>
                <div>
                  <label className="mb-1.5 block text-xs text-[#9BA3B4]">URL del Logo</label>
                  <input
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://tu-inmobiliaria.com/logo.png"
                    className="w-full rounded-xl border border-white/10 bg-[#090A0D] px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF7A] focus:outline-none"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs text-[#9BA3B4]">Color primario</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        className="h-10 w-14 cursor-pointer rounded-lg border border-white/10 bg-[#090A0D] p-1"
                      />
                      <input
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        className="flex-1 rounded-xl border border-white/10 bg-[#090A0D] px-3 py-2 font-mono text-xs text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs text-[#9BA3B4]">
                      WhatsApp (con prefijo)
                    </label>
                    <input
                      value={whatsappNumber}
                      onChange={(e) => setWhatsappNumber(e.target.value)}
                      placeholder="+573001234567"
                      className="w-full rounded-xl border border-white/10 bg-[#090A0D] px-3.5 py-2.5 text-sm text-white focus:border-[#D4AF7A] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-[#9BA3B4]">
                    Dominios autorizados para iframe (uno por línea)
                  </label>
                  <textarea
                    rows={3}
                    value={domainsText}
                    onChange={(e) => setDomainsText(e.target.value)}
                    placeholder="https://tu-inmobiliaria.com"
                    className="w-full rounded-xl border border-white/10 bg-[#090A0D] px-3.5 py-2.5 font-mono text-xs text-white focus:border-[#D4AF7A] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingBrand}
                  className="rounded-xl bg-[#D4AF7A] px-5 py-2.5 text-xs font-semibold text-[#090A0D] transition hover:bg-[#E5C591] disabled:opacity-60"
                >
                  {savingBrand ? 'Guardando...' : 'Guardar configuración'}
                </button>
              </form>

              {/* Live White-Label Preview + Embeds */}
              <div className="space-y-4 lg:col-span-5">
                <div className="rounded-2xl border border-white/[0.07] bg-[#111319] p-5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#D4AF7A]">
                    Vista previa marca blanca
                  </p>
                  <div className="relative mt-3 h-40 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-[#1B1F2A] to-[#090A0D] p-3">
                    <div className="inline-flex items-center gap-2 rounded-lg bg-[#090A0D]/80 px-2.5 py-1.5 backdrop-blur">
                      {logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logoUrl} alt="Logo" className="h-5 w-auto" />
                      ) : (
                        <span className="text-[11px] font-bold text-white">{data.tenant.name}</span>
                      )}
                    </div>
                    <span
                      style={{
                        backgroundColor: primaryColor,
                        color: getContrastText(primaryColor),
                      }}
                      className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold shadow-lg"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.07] bg-[#111319] p-5">
                  <div className="flex gap-1 rounded-lg bg-[#090A0D] p-1">
                    {([
                      ['wp', 'WordPress'],
                      ['wa', 'WhatsApp'],
                      ['iframe', 'iFrame'],
                    ] as const).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setEmbedTab(id)}
                        className={`flex-1 rounded-md py-1.5 text-[11px] font-medium transition ${
                          embedTab === id
                            ? 'bg-[#D4AF7A]/20 text-[#E5C591]'
                            : 'text-[#8891A5] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-[#8891A5]">
                    <span>{embedValues[embedTab].label}</span>
                    <button
                      type="button"
                      onClick={() => copyText(embedTab, embedValues[embedTab].code)}
                      className="inline-flex items-center gap-1 text-[#E5C591]"
                    >
                      {copiedId === embedTab ? (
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
                  <code className="mt-2 block break-all rounded-xl border border-white/[0.06] bg-[#090A0D] p-3 font-mono text-[11px] text-[#CBD5E1]">
                    {embedValues[embedTab].code}
                  </code>

                  <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-4">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#9BA3B4]">
                      <KeyRound className="h-3.5 w-3.5 text-[#D4AF7A]" />
                      {data.tenant.has_api_key ? 'API Key activa' : 'Sin API Key'}
                    </span>
                    <button
                      type="button"
                      onClick={rotateApiKey}
                      className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
                    >
                      Rotar clave
                    </button>
                  </div>
                  {rotatedApiKey && (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-200">
                      <code className="break-all">{rotatedApiKey}</code>
                      <button type="button" onClick={() => copyText('apikey', rotatedApiKey)}>
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: EQUIPO */}
          {activeTab === 'team' && (
            <section className="rounded-2xl border border-white/[0.07] bg-[#111319] p-6">
              <h2 className="mb-4 text-base font-semibold text-white">
                Miembros del equipo ({data.team.length})
              </h2>
              <div className="divide-y divide-white/[0.06]">
                {data.team.map((member) => {
                  const initials = (member.full_name || 'U')
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  return (
                    <div key={member.id} className="flex items-center justify-between py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D4AF7A]/30 bg-[#D4AF7A]/10 text-xs font-semibold text-[#E5C591]">
                          {initials}
                        </span>
                        <div>
                          <p className="text-sm font-medium text-white">
                            {member.full_name || member.id}
                          </p>
                          <p className="font-mono text-[10px] text-[#6B7280]">{member.id}</p>
                        </div>
                      </div>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-[#CBD5E1]">
                        {member.role}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
