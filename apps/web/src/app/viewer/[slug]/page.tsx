'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import type { TourManifest } from '@inmo3d/shared';

export default function ViewerPage() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const slug = params?.slug ?? '';
  const previewProvider = searchParams.get('preview_provider');

  const [manifest, setManifest] = useState<TourManifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    const qs = previewProvider ? `?preview_provider=${encodeURIComponent(previewProvider)}` : '';
    setLoading(true);
    setError(null);

    fetch(`/api/tours/${encodeURIComponent(slug)}/manifest${qs}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
        }
        setManifest(json as TourManifest);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Error cargando manifiesto');
      })
      .finally(() => setLoading(false));
  }, [slug, previewProvider]);

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm text-sky-400 hover:underline">
          ← Volver al inicio
        </Link>
        <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-300">
          Visor 3D Shell · Slug: {slug}
        </span>
      </div>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        {loading && <p className="text-sm text-slate-400">Resolviendo manifiesto dinámico...</p>}

        {error && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
            No se pudo cargar el manifiesto para <code className="font-semibold">{slug}</code>:{' '}
            {error}. Configura Supabase local y crea una propiedad para probar el visor.
          </div>
        )}

        {manifest && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-2xl font-bold text-white">{manifest.property.title}</h1>
                <p className="text-sm text-slate-400">
                  Tenant: {manifest.tenant.name} · Proveedor activo: {manifest.provider_name} (
                  {manifest.provider_mode})
                </p>
              </div>
              <span className="rounded bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
                {manifest.property.status}
              </span>
            </div>

            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950 p-10 text-center">
              <p className="text-sm text-slate-300">
                Contenedor reservado para el motor WebGL / Gaussian Splatting (Fase 2)
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Base relative path: <code>{manifest.property.base_relative_path}</code>
              </p>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
