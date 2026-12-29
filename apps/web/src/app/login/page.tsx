'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { sanitizeInternalNextPath } from '@/lib/auth/permissions';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';

const ERROR_MESSAGES: Record<string, string> = {
  tenant_suspended:
    'La cuenta de tu inmobiliaria está suspendida temporalmente. Contacta con el administrador.',
  forbidden: 'No tienes permisos suficientes para acceder a esa sección.',
  missing_tenant: 'Tu usuario no tiene una inmobiliaria asignada.',
  env_missing:
    'Faltan variables de entorno de Supabase en apps/web/.env.local para iniciar sesión.',
  profile_lookup_failed: 'No se pudo verificar el perfil del usuario. Reintenta en unos segundos.',
};

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next');
  const queryError = searchParams.get('error');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    queryError ? (ERROR_MESSAGES[queryError] ?? 'Acceso restringido.') : null
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setErrorMsg(error.message);
        setLoading(false);
        return;
      }

      const meRes = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!meRes.ok) {
        setErrorMsg('Sesión iniciada, pero no se encontró un perfil válido en la base de datos.');
        setLoading(false);
        return;
      }

      const data = (await meRes.json()) as {
        profile: { role: 'super_admin' | 'tenant_admin' | 'agent' };
        tenant: { status: 'active' | 'suspended' } | null;
      };

      if (data.profile.role !== 'super_admin' && data.tenant?.status === 'suspended') {
        await fetch('/api/auth/logout', { method: 'POST' });
        setErrorMsg(ERROR_MESSAGES.tenant_suspended);
        setLoading(false);
        return;
      }

      const safeNext = sanitizeInternalNextPath(nextPath);
      if (safeNext) {
        router.push(safeNext);
      } else if (data.profile.role === 'super_admin') {
        router.push('/admin');
      } else {
        router.push('/dashboard');
      }
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error inesperado al iniciar sesión.');
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md">
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-1.5 text-xs font-medium text-[#8891A5] transition hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Volver al inicio
      </Link>

      <div className="rounded-2xl border border-white/[0.08] bg-[#111319] p-8 shadow-architectural">
        <div className="mb-7">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#D4AF7A]">
            Área privada
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-white">
            Iniciar sesión
          </h1>
          <p className="mt-1.5 text-sm text-[#8891A5]">
            Accede al panel de tu inmobiliaria o a la consola de administración.
          </p>
        </div>

        {errorMsg && (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
              Correo electrónico
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#6B7280]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@inmobiliaria.com"
                className="w-full rounded-xl border border-white/10 bg-[#090A0D] py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-[#4B5563] transition focus:border-[#D4AF7A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">Contraseña</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#6B7280]" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-white/10 bg-[#090A0D] py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-[#4B5563] transition focus:border-[#D4AF7A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-2.5 text-[#6B7280] transition hover:text-white"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-xl bg-[#D4AF7A] py-3 text-sm font-semibold text-[#090A0D] transition hover:bg-[#E5C591] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Verificando credenciales...' : 'Continuar'}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-white/[0.06] pt-5 text-xs text-[#8891A5]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF7A]" />
            Sesión segura RLS
          </span>
          <Link href="/viewer/demo" className="font-medium text-[#E5C591] hover:underline">
            Abrir Visor Demo
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="grid min-h-screen bg-[#090A0D] lg:grid-cols-2">
      {/* Left Architectural Showcase Panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-white/[0.06] bg-[#0D0F14] p-12 lg:flex">
        <div className="arch-grid-bg pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute -left-24 bottom-0 h-[420px] w-[420px] rounded-full bg-[#D4AF7A]/[0.09] blur-[110px]" />

        <div className="relative flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#D4AF7A]/40 bg-[#D4AF7A]/15 text-[#E5C591]">
            <Box className="h-4.5 w-4.5" />
          </span>
          <span className="text-sm font-bold tracking-[0.16em] text-white">INMO3D</span>
        </div>

        <div className="relative max-w-md space-y-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#D4AF7A]">
            Estudio Espacial Multi-Tenant
          </p>
          <h2 className="text-4xl font-bold leading-tight tracking-[-0.03em] text-white">
            Control total sobre tus recorridos 3D e infraestructura.
          </h2>
          <p className="text-sm leading-relaxed text-[#9BA3B4]">
            Cada agencia opera en un espacio estrictamente aislado con marca blanca, integración
            directa en WordPress y almacenamiento cifrado con migración en espejo.
          </p>
        </div>

        <div className="relative flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#111319]/80 p-5 backdrop-blur">
          <div>
            <p className="text-xs font-semibold text-white">¿Quieres explorar primero?</p>
            <p className="mt-0.5 text-xs text-[#8891A5]">
              Prueba el visor interactivo con mediciones y luz solar.
            </p>
          </div>
          <Link
            href="/viewer/demo"
            className="rounded-lg border border-[#D4AF7A]/35 bg-[#D4AF7A]/15 px-3.5 py-2 text-xs font-semibold text-[#E5C591] transition hover:bg-[#D4AF7A]/25"
          >
            Ver demo
          </Link>
        </div>
      </aside>

      {/* Right Login Column */}
      <section className="flex items-center justify-center px-6 py-12">
        <Suspense fallback={<div className="text-sm text-[#8891A5]">Cargando acceso...</div>}>
          <LoginForm />
        </Suspense>
      </section>
    </main>
  );
}
