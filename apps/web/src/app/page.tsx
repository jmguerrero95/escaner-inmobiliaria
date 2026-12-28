import Link from 'next/link';

export default function HomePage() {
  const modules = [
    {
      title: 'Panel Super-Admin',
      href: '/admin',
      description:
        'Gestión de proveedores intercambiables (S3, GPU, AI LLM), Test Sandbox aislado y Migración en Modo Espejo con cutover atómico y rollback de 7 días.',
      endpoints: [
        'POST /api/admin/providers/[id]/test',
        'GET/POST /api/admin/tenants/[id]/migrate',
      ],
    },
    {
      title: 'Panel Inmobiliaria',
      href: '/dashboard',
      description:
        'Control de propiedades con rutas relativas estrictas, cuota por plan (agent/pro/agency) y generación de Presigned URLs (incluyendo dual-write).',
      endpoints: ['POST /api/uploads/presign'],
    },
    {
      title: 'Visor 3D Independiente',
      href: '/viewer/demo-penthouse',
      description:
        'Visor embebible vía iframe con cabecera CSP frame-ancestors dinámica por tenant y soporte ?preview_provider=target para Super-Admin.',
      endpoints: ['GET /api/tours/[slug]/manifest'],
    },
  ];

  return (
    <main className="mx-auto max-w-6xl px-6 py-16">
      <header className="mb-12">
        <span className="inline-block rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
          Fase 1 · Arquitectura Base + Backend Core
        </span>
        <h1 className="mt-4 text-4xl font-bold tracking-tight text-white">
          INMO3D — Gemelos Digitales 3D Multi-Tenant
        </h1>
        <p className="mt-3 max-w-2xl text-slate-400">
          Base SaaS desacoplada de proveedores con Supabase PostgreSQL (RLS + Vault),
          adaptadores S3/GPU/IA y máquina de estados para migraciones sin downtime.
        </p>
      </header>

      <section className="grid gap-6 md:grid-cols-3">
        {modules.map((mod) => (
          <div
            key={mod.href}
            className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
          >
            <div>
              <h2 className="text-xl font-semibold text-white">{mod.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{mod.description}</p>
              <div className="mt-4 space-y-1">
                {mod.endpoints.map((ep) => (
                  <code
                    key={ep}
                    className="block rounded bg-slate-950 px-2 py-1 text-xs text-sky-300"
                  >
                    {ep}
                  </code>
                ))}
              </div>
            </div>
            <Link
              href={mod.href}
              className="mt-6 inline-flex items-center justify-center rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-sky-400"
            >
              Abrir módulo
            </Link>
          </div>
        ))}
      </section>
    </main>
  );
}
