# INMO3D — Plataforma SaaS Multi-Tenant de Gemelos Digitales 3D (Fase 1)

Arquitectura base monorepo desacoplada de proveedores, con seguridad estricta RLS + Vault en Supabase, adaptadores S3/GPU/IA y motor de migración en modo espejo sin downtime.

## Estructura del Monorepo
```text
/apps
  /web              Next.js (App Router, TypeScript, Tailwind) + API Core + Paneles + Visor Shell
  /worker-python    Esqueleto del pipeline 3D/IA con feature_flags.json y API FastAPI
  /android-capture  Contrato JSON Schema (poses.json y sensors.json) para la app Kotlin
  /wp-plugin        Plugin ultraligero de WordPress ([inmo3d_tour])
/packages
  /shared           Tipos TypeScript, utilidades de rutas/CSP y validadores Zod
/supabase           Migraciones SQL (esquema, RLS estricto, Vault y RPCs atómicos)
```

## Levantar en Local

### 1. Instalar dependencias Node
```powershell
npm install
```

### 2. Levantar Supabase Local (requiere Docker Desktop)
```powershell
npm run supabase:start
npm run supabase:reset
```
Copia la URL y claves que imprime `supabase start` en `apps/web/.env.local` partiendo de `.env.example`:
```powershell
Copy-Item .env.example apps/web/.env.local
```

### 3. Levantar Next.js
```powershell
npm run dev
```
Disponible en `http://localhost:3000`:
- `/` — Portal de arquitectura
- `/admin` — Panel Super-Admin (shell)
- `/dashboard` — Panel Inmobiliaria (shell)
- `/viewer/[slug]` — Visor 3D independiente (shell)

### 4. Endpoints Core (Fase 1)
| Endpoint | Auth | Propósito |
| --- | --- | --- |
| `POST /api/uploads/presign` | Bearer/Session | Valida cuota y genera Presigned URLs (dobles si está en `dual_write`). |
| `GET /api/tours/[slug]/manifest` | Pública (`super_admin` para `?preview_provider=target`) | Resuelve URLs desde rutas relativas y devuelve CSP `frame-ancestors`. |
| `POST /api/admin/providers/[id]/test` | `super_admin` | Test Sandbox aislado (S3 10 KB + GET 200 + CORS + delete, GPU ping/job, AI JSON). |
| `GET/POST /api/admin/tenants/[id]/migrate` | `super_admin` | Máquina de estados espejo: `start_dual_write`, `sync`, `cutover`, `rollback`, `finalize`, `abort`. |

### 5. Verificaciones
```powershell
npm run typecheck
npm run test
npm run build
```

Para levantar el worker Python consulta [apps/worker-python/README.md](apps/worker-python/README.md).
