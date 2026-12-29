'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  Box,
  Building2,
  CheckCircle2,
  Database,
  Eye,
  LogOut,
  RefreshCw,
  Server,
  ShieldAlert,
} from 'lucide-react';
import { QuotaSemaphoreSection, type AdminProviderItem } from './QuotaSemaphoreSection';
import { ProvidersManagerSection } from './ProvidersManagerSection';
import {
  TenantsAndMigrationSection,
  type AdminTenantItem,
} from './TenantsAndMigrationSection';

type AdminTab = 'overview' | 'providers' | 'tenants';

export function AdminDashboardClient() {
  const router = useRouter();
  const [providers, setProviders] = useState<AdminProviderItem[]>([]);
  const [tenants, setTenants] = useState<AdminTenantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setNotice({ type, message });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, tRes] = await Promise.all([
        fetch('/api/admin/providers', { cache: 'no-store' }),
        fetch('/api/admin/tenants', { cache: 'no-store' }),
      ]);
      const pJson = await pRes.json();
      const tJson = await tRes.json();

      if (!pRes.ok) throw new Error(pJson?.error?.message ?? 'Error cargando proveedores');
      if (!tRes.ok) throw new Error(tJson?.error?.message ?? 'Error cargando inmobiliarias');

      setProviders(pJson.providers ?? []);
      setTenants(tJson.tenants ?? []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Error cargando datos del panel');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  const verifiedCount = providers.filter((p) => p.is_verified).length;
  const activeTenantsCount = tenants.filter((t) => t.status === 'active').length;
  const totalJobs = providers.reduce((s, p) => s + Number(p.current_monthly_jobs || 0), 0);
  const totalStorageGb =
    providers.reduce((s, p) => s + Number(p.current_usage_mb || 0), 0) / 1024;

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof Activity }> = [
    { id: 'overview', label: 'Resumen y Cuotas', icon: Activity },
    { id: 'providers', label: 'Proveedores y Vault', icon: Server },
    { id: 'tenants', label: 'Inmobiliarias', icon: Building2 },
  ];

  return (
    <div className="flex min-h-screen bg-[#090A0D] text-[#F5F6F8]">
      {/* Persistent Desktop Left Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-white/[0.06] bg-[#0D0F14] lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-white/[0.06] px-6">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF7A]/40 bg-[#D4AF7A]/15 text-[#E5C591]">
            <Box className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-white">INMO3D</p>
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#D4AF7A]">
              Super-Admin
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map(({ id, label, icon: Icon }) => {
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

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] bg-[#090A0D]/85 px-6 py-4 backdrop-blur-xl">
          <div>
            <h1 className="text-lg font-bold tracking-[-0.01em] text-white">
              Consola de Infraestructura y Tenants
            </h1>
            <p className="text-xs text-[#8891A5]">
              Control de cuotas, secretos en Supabase Vault y migraciones en modo espejo
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#111319] px-3 py-2 text-xs font-medium text-white transition hover:border-white/25"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
            <Link
              href="/viewer/demo"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF7A]/35 bg-[#D4AF7A]/10 px-3 py-2 text-xs font-medium text-[#E5C591] lg:hidden"
            >
              <Eye className="h-3.5 w-3.5" /> Demo
            </Link>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-[#8891A5] lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Mobile Tab Switcher */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.06] bg-[#0D0F14] px-4 py-2 lg:hidden">
          {navItems.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                activeTab === id
                  ? 'bg-[#D4AF7A]/15 text-[#E5C591]'
                  : 'text-[#8891A5]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <main className="mx-auto w-full max-w-6xl space-y-8 p-6">
          {notice && (
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                notice.type === 'success'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {notice.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                )}
                {notice.message}
              </span>
              <button onClick={() => setNotice(null)} className="text-white/60 hover:text-white">
                Cerrar
              </button>
            </div>
          )}

          {/* KPI Strip */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: 'Proveedores verificados',
                value: `${verifiedCount} / ${providers.length}`,
                icon: Server,
                accent: verifiedCount === providers.length && providers.length > 0,
              },
              {
                label: 'Inmobiliarias activas',
                value: `${activeTenantsCount} / ${tenants.length}`,
                icon: Building2,
                accent: false,
              },
              {
                label: 'Jobs GPU / IA (mes)',
                value: totalJobs.toLocaleString('es'),
                icon: Activity,
                accent: false,
              },
              {
                label: 'Almacenamiento usado',
                value: `${totalStorageGb.toFixed(2)} GB`,
                icon: Database,
                accent: false,
              },
            ].map(({ label, value, icon: Icon, accent }) => (
              <div
                key={label}
                className="rounded-2xl border border-white/[0.07] bg-[#111319] p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#8891A5]">{label}</span>
                  <Icon
                    className={`h-4 w-4 ${accent ? 'text-emerald-400' : 'text-[#D4AF7A]'}`}
                  />
                </div>
                <p className="mt-3 font-mono text-2xl font-semibold text-white tabular-nums">
                  {value}
                </p>
              </div>
            ))}
          </section>

          {loading && providers.length === 0 && tenants.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.07] bg-[#111319] p-12 text-center text-sm text-[#8891A5]">
              Cargando telemetría de infraestructura...
            </div>
          ) : (
            <>
              {(activeTab === 'overview') && (
                <>
                  <QuotaSemaphoreSection providers={providers} />
                  <ProvidersManagerSection
                    providers={providers}
                    onRefresh={loadData}
                    onNotify={notify}
                  />
                  <TenantsAndMigrationSection
                    tenants={tenants}
                    providers={providers}
                    onRefresh={loadData}
                    onNotify={notify}
                  />
                </>
              )}
              {activeTab === 'providers' && (
                <ProvidersManagerSection
                  providers={providers}
                  onRefresh={loadData}
                  onNotify={notify}
                />
              )}
              {activeTab === 'tenants' && (
                <TenantsAndMigrationSection
                  tenants={tenants}
                  providers={providers}
                  onRefresh={loadData}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
