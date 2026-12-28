import Link from 'next/link';

export default function HomePage() {
  const modules = [
    {
      title: 'Panel Super-Admin',
      href: '/admin',
      badge: 'Rol: super_admin',
      description:
        'Semáforo de cuotas (Verde/Amarillo/Rojo), CRUD de proveedores con Supabase Vault, prueba aislada Sandbox y asistente de migración espejo.',
    },
    {
      title: 'Panel Inmobiliaria',
      href: '/dashboard',
      badge: 'tenant_admin / agent',
      description:
        'Control de cupos activos, toggle de capas por propiedad, archivado, marca blanca, shortcode WordPress y rotación de API Key.',
    },
    {
      title: 'Visor 3D Demo',
      href: '/viewer/demo',
      badge: 'Público · Marca Blanca',
      description:
        'Apartamento 3D procedural interactivo con vista maqueta, medición en metros, plano 2D, mapa 4G/5G, simulador solar y WhatsApp.',
    },
  ];

  return (
    <main className="mx-auto max-w-6xl px-6 py-16">
      <header className="mb-12 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-block rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
            Fase 2 · Auth RBAC, Paneles SaaS y Visor 3D Interactivo
          </span>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-white">
            INMO3D — Gemelos Digitales 3D Multi-Tenant
          </h1>
          <p className="mt-3 max-w-2xl text-slate-400">
            Plataforma SaaS completa con autenticación Supabase SSR, middleware por roles,
            enrutamiento dinámico de proveedores y visor web 3DGS/malla/360°.
          </p>
        </div>
        <Link
          href="/login"
          className="rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
        >
          Iniciar sesión
        </Link>
      </header>

      <section className="grid gap-6 md:grid-cols-3">
        {modules.map((mod) => (
          <div
            key={mod.href}
            className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
          >
            <div>
              <span className="inline-block rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-medium text-sky-300">
                {mod.badge}
              </span>
              <h2 className="mt-3 text-xl font-semibold text-white">{mod.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{mod.description}</p>
            </div>
            <Link
              href={mod.href}
              className="mt-6 inline-flex items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-sm font-medium text-sky-300 transition hover:bg-sky-500 hover:text-slate-950"
            >
              Abrir módulo
            </Link>
          </div>
        ))}
      </section>
    </main>
  );
}
