import Link from 'next/link';
import {
  ArrowRight,
  Box,
  Compass,
  Globe,
  Layers,
  Lock,
  Ruler,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#090A0D] text-[#F5F6F8]">
      {/* Sticky Minimal Navigation */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#090A0D]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF7A]/40 bg-[#D4AF7A]/15 text-[#E5C591]">
              <Box className="h-4 w-4" />
            </span>
            <span className="text-sm font-bold tracking-[0.14em] text-white">INMO3D</span>
          </Link>

          <nav className="hidden items-center gap-8 text-xs font-medium text-[#9BA3B4] md:flex">
            <a href="#flujo" className="transition hover:text-white">
              Flujo espacial
            </a>
            <a href="#capacidades" className="transition hover:text-white">
              Capacidades
            </a>
            <Link href="/viewer/demo" className="transition hover:text-white">
              Visor interactivo
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/viewer/demo"
              className="hidden rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-white transition hover:border-white/25 hover:bg-white/[0.04] sm:inline-flex"
            >
              Ver demo
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF7A] px-4 py-2 text-xs font-semibold text-[#090A0D] transition hover:bg-[#E5C591]"
            >
              Iniciar sesión
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Editorial Hero */}
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        <div className="arch-grid-bg pointer-events-none absolute inset-0 opacity-70" />
        <div className="pointer-events-none absolute left-1/2 top-0 h-[480px] w-[900px] -translate-x-1/2 rounded-full bg-[#D4AF7A]/[0.07] blur-[120px]" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-6 py-20 lg:grid-cols-12 lg:py-28">
          <div className="lg:col-span-7">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#E5C591]">
              Plataforma de Gemelos Digitales Inmobiliarios
            </p>
            <h1 className="mt-5 text-4xl font-bold leading-[1.08] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
              Vende propiedades con precisión espacial real.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#9BA3B4] sm:text-lg">
              Escanea desde tu teléfono Android, procesa nubes 3D Gaussian Splatting con planos
              métricos exactos y publica tours marca blanca en WordPress y WhatsApp en minutos.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <Link
                href="/viewer/demo"
                className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF7A] px-6 py-3.5 text-sm font-semibold text-[#090A0D] transition hover:bg-[#E5C591]"
              >
                <Compass className="h-4 w-4" />
                Explorar Visor 3D
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.03] px-6 py-3.5 text-sm font-medium text-white transition hover:border-white/30 hover:bg-white/[0.07]"
              >
                Acceder al Panel
              </Link>
            </div>

            <div className="mt-10 grid max-w-lg grid-cols-3 gap-6 border-t border-white/[0.08] pt-6">
              <div>
                <p className="font-mono text-xl font-semibold text-white tabular-nums">±2 cm</p>
                <p className="mt-1 text-xs text-[#8891A5]">Medición métrica</p>
              </div>
              <div>
                <p className="font-mono text-xl font-semibold text-white tabular-nums">3DGS</p>
                <p className="mt-1 text-xs text-[#8891A5]">Fotorrealismo web</p>
              </div>
              <div>
                <p className="font-mono text-xl font-semibold text-white tabular-nums">100%</p>
                <p className="mt-1 text-xs text-[#8891A5]">Marca blanca</p>
              </div>
            </div>
          </div>

          {/* Architectural Telemetry Showcase Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-white/[0.1] bg-[#111319]/90 p-6 shadow-architectural backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E5C591]">
                    Ejemplo en vivo
                  </p>
                  <p className="mt-1 text-base font-semibold text-white">
                    Penthouse Horizonte · 91.8 m²
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  READY
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                {[
                  { icon: Ruler, label: 'Plano 2D exacto', value: '3 zonas medidas' },
                  { icon: Sun, label: 'Simulador solar', value: 'Alineado al Norte' },
                  { icon: Layers, label: 'Cobertura móvil', value: 'Heatmap 4G / 5G' },
                  { icon: Globe, label: 'Embebido seguro', value: 'CSP frame-ancestors' },
                ].map(({ icon: Icon, label, value }) => (
                  <div
                    key={label}
                    className="rounded-xl border border-white/[0.06] bg-[#090A0D] p-3.5"
                  >
                    <Icon className="h-4 w-4 text-[#D4AF7A]" />
                    <p className="mt-2.5 text-xs font-medium text-white">{label}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#8891A5]">{value}</p>
                  </div>
                ))}
              </div>

              <Link
                href="/viewer/demo"
                className="mt-5 flex w-full items-center justify-between rounded-xl border border-[#D4AF7A]/30 bg-[#D4AF7A]/10 px-4 py-3 text-xs font-semibold text-[#E5C591] transition hover:bg-[#D4AF7A]/20"
              >
                Abrir recorrido interactivo de demostración
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step Workflow */}
      <section id="flujo" className="mx-auto max-w-7xl px-6 py-20">
        <div className="mb-12 max-w-xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#D4AF7A]">
            Flujo de extremo a extremo
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-[-0.02em] text-white">
            Del escaneo con teléfono a la publicación en minutos.
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {[
            {
              step: '01',
              icon: Smartphone,
              title: 'Captura guiada ARCore',
              text: 'Cámara en vivo a 60 FPS con control de velocidad, radar de cobertura, selector de habitaciones y fotos HD ancladas en 3D.',
            },
            {
              step: '02',
              icon: Box,
              title: 'Reconstrucción 3DGS + Plano',
              text: 'Pipeline GPU que filtra desenfoque, entrena el modelo visual, genera la malla métrica y calcula áreas reales en m².',
            },
            {
              step: '03',
              icon: Globe,
              title: 'Publicación marca blanca',
              text: 'Visor ligero optimizado para móvil y WhatsApp, shortcode para WordPress y control granular de capas por propiedad.',
            },
          ].map(({ step, icon: Icon, title, text }) => (
            <div
              key={step}
              className="rounded-2xl border border-white/[0.07] bg-[#111319] p-7 transition hover:border-white/[0.14]"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#D4AF7A]/25 bg-[#D4AF7A]/10 text-[#E5C591]">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="font-mono text-xs text-[#6B7280]">{step}</span>
              </div>
              <h3 className="mt-5 text-lg font-semibold text-white">{title}</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#9BA3B4]">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Consoles & Security */}
      <section
        id="capacidades"
        className="border-t border-white/[0.06] bg-[#0D0F14] py-16"
      >
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid gap-5 md:grid-cols-3">
            <Link
              href="/dashboard"
              className="group rounded-2xl border border-white/[0.07] bg-[#111319] p-6 transition hover:border-[#D4AF7A]/40"
            >
              <div className="flex items-center justify-between">
                <Lock className="h-4 w-4 text-[#D4AF7A]" />
                <ArrowRight className="h-4 w-4 text-[#6B7280] transition group-hover:translate-x-0.5 group-hover:text-[#E5C591]" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-white">Panel Inmobiliaria</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#8891A5]">
                Gestión de propiedades, cupos, capas interactivas, marca blanca y API Keys.
              </p>
            </Link>

            <Link
              href="/admin"
              className="group rounded-2xl border border-white/[0.07] bg-[#111319] p-6 transition hover:border-[#D4AF7A]/40"
            >
              <div className="flex items-center justify-between">
                <ShieldCheck className="h-4 w-4 text-[#D4AF7A]" />
                <ArrowRight className="h-4 w-4 text-[#6B7280] transition group-hover:translate-x-0.5 group-hover:text-[#E5C591]" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-white">Consola Super-Admin</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#8891A5]">
                Semáforo de cuotas, proveedores en Vault, pruebas sandbox y migración espejo.
              </p>
            </Link>

            <Link
              href="/viewer/demo"
              className="group rounded-2xl border border-white/[0.07] bg-[#111319] p-6 transition hover:border-[#D4AF7A]/40"
            >
              <div className="flex items-center justify-between">
                <Compass className="h-4 w-4 text-[#D4AF7A]" />
                <ArrowRight className="h-4 w-4 text-[#6B7280] transition group-hover:translate-x-0.5 group-hover:text-[#E5C591]" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-white">Visor 3D de Demostración</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#8891A5]">
                Recorrido en primera persona, vista maqueta, medición real y simulador solar.
              </p>
            </Link>
          </div>

          <footer className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] pt-6 text-xs text-[#6B7280]">
            <span>© {new Date().getFullYear()} INMO3D · Arquitectura Multi-Tenant aislada</span>
            <span className="font-mono">RLS · Vault · S3 · 3DGS</span>
          </footer>
        </div>
      </section>
    </div>
  );
}
