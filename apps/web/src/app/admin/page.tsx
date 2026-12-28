import Link from 'next/link';

export default function AdminPage() {
  const states = [
    { name: 'idle', desc: 'Estado normal en proveedor activo o Global Default.' },
    { name: 'dual_write', desc: 'Nuevas subidas generan Presigned URLs en origen y destino.' },
    { name: 'syncing', desc: 'Copia histórica con verificación de integridad por ETag / SHA-256.' },
    { name: 'shadow_ready', desc: 'Listo para previsualización ?preview_provider=target.' },
    { name: 'grace_period', desc: 'Cutover activo con ventana de rollback en 1 clic (7 días).' },
  ];

  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <Link href="/" className="text-sm text-sky-400 hover:underline">
        ← Volver al inicio
      </Link>
      <h1 className="mt-4 text-3xl font-bold text-white">Panel Super-Admin</h1>
      <p className="mt-2 text-slate-400">
        Vista base de infraestructura (Fase 1). Todas las acciones de administración requieren
        rol <code className="text-sky-300">super_admin</code> verificado contra Supabase Auth.
      </p>

      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <h2 className="text-lg font-semibold text-white">Máquina de estados · Migración en Espejo</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {states.map((s) => (
            <div key={s.name} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
              <code className="text-sm font-semibold text-emerald-400">{s.name}</code>
              <p className="mt-1 text-xs text-slate-400">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <h2 className="text-lg font-semibold text-white">Pruebas Aisladas (Sandbox)</h2>
        <p className="mt-1 text-sm text-slate-400">
          Ejecuta <code className="text-sky-300">POST /api/admin/providers/[id]/test</code> para
          verificar S3 (upload 10 KB + GET HTTP 200 + CORS + delete), Compute GPU o AI LLM antes de
          habilitar <code className="text-emerald-300">is_verified = true</code>.
        </p>
      </section>
    </main>
  );
}
