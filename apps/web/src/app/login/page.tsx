'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, Eye, Lock, Mail, ShieldCheck } from 'lucide-react';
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
    <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl backdrop-blur">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Acceso INMO3D</h1>
          <p className="text-xs text-slate-400">Panel Super-Admin e Inmobiliarias</p>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Correo electrónico
          </label>
          <div className="relative">
            <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@inmobiliaria.com"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">Contraseña</label>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? 'Verificando sesión...' : 'Iniciar sesión'}
        </button>
      </form>

      <div className="mt-6 flex items-center justify-between border-t border-slate-800 pt-5 text-xs">
        <Link href="/" className="text-slate-400 hover:text-white">
          ← Inicio
        </Link>
        <Link
          href="/viewer/demo"
          className="inline-flex items-center gap-1.5 font-medium text-sky-400 hover:text-sky-300"
        >
          <Eye className="h-3.5 w-3.5" />
          Probar Visor 3D Demo
        </Link>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 px-4 py-12">
      <Suspense fallback={<div className="text-sm text-slate-400">Cargando acceso...</div>}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
