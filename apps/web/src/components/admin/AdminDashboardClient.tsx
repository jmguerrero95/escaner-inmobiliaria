'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Eye, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { QuotaSemaphoreSection, type AdminProviderItem } from './QuotaSemaphoreSection';
import { ProvidersManagerSection } from './ProvidersManagerSection';
import {
  TenantsAndMigrationSection,
  type AdminTenantItem,
} from './TenantsAndMigrationSection';

export function AdminDashboardClient() {
  const router = useRouter();
  const [providers, setProviders] = useState<AdminProviderItem[]>([]);
  const [tenants, setTenants] = useState<AdminTenantItem[]>([]);
  const [loading, setLoading] = useState(true);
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

  return (
    <main className="mx-auto max-w-7xl space-y-10 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <span className="inline-block rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-0.5 text-xs font-medium text-sky-300">
            Super-Admin Console
          </span>
          <h1 className="mt-2 text-3xl font-bold text-white">
            Infraestructura, Cuotas y Migraciones Espejo
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
          <Link
            href="/viewer/demo"
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-300 hover:bg-sky-500/20"
          >
            <Eye className="h-3.5 w-3.5" />
            Visor Demo
          </Link>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Salir
          </button>
        </div>
      </header>

      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
            notice.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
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
          <button onClick={() => setNotice(null)} className="text-slate-400 hover:text-white">
            Cerrar
          </button>
        </div>
      )}

      {loading && providers.length === 0 && tenants.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-400">
          Cargando estado de infraestructura...
        </div>
      ) : (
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
    </main>
  );
}
