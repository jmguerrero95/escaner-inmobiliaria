import Link from 'next/link';

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <Link href="/" className="text-sm text-sky-400 hover:underline">
        ← Volver al inicio
      </Link>
      <h1 className="mt-4 text-3xl font-bold text-white">Panel de Inmobiliaria</h1>
      <p className="mt-2 text-slate-400">
        Espacio multi-tenant aislado por Row Level Security (RLS). Los roles{' '}
        <code className="text-sky-300">tenant_admin</code> y{' '}
        <code className="text-sky-300">agent</code> solo ven datos de su propio{' '}
        <code className="text-sky-300">tenant_id</code>.
      </p>

      <section className="mt-8 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <h2 className="text-lg font-semibold text-white">Subida Presignada (Dual-Write Ready)</h2>
          <p className="mt-2 text-sm text-slate-400">
            Invoca <code className="text-sky-300">POST /api/uploads/presign</code> con rutas
            relativas seguras. Si el tenant está en migración espejo, la respuesta incluye
            simultáneamente <code className="text-emerald-300">primary</code> y{' '}
            <code className="text-emerald-300">mirror</code>.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <h2 className="text-lg font-semibold text-white">Regla Crítica de Rutas</h2>
          <p className="mt-2 text-sm text-slate-400">
            En base de datos solo se almacena{' '}
            <code className="text-amber-300">tenants/&#123;tenant_id&#125;/props/&#123;prop_id&#125;</code>{' '}
            y nombres de archivo relativos (<code className="text-amber-300">model.spz</code>,{' '}
            <code className="text-amber-300">mesh.glb</code>). Nunca URLs absolutas.
          </p>
        </div>
      </section>
    </main>
  );
}
