import { NextResponse } from 'next/server';
import {
  buildFrameAncestorsCsp,
  joinRelativeStorageKey,
  type PropertyRecord,
  type TenantRecord,
  type TourManifest,
} from '@inmo3d/shared';
import {
  createStorageAdapter,
  getProviderById,
  resolveProviderForTenant,
} from '@/lib/providers/provider-resolver';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest, requireSuperAdmin } from '@/lib/supabase/auth';
import { ApiError, handleApiError } from '@/lib/supabase/errors';

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const url = new URL(request.url);
    const previewProvider = url.searchParams.get('preview_provider');
    const isPreviewTarget = previewProvider === 'target';

    if (previewProvider && !isPreviewTarget) {
      throw new ApiError(
        400,
        'INVALID_PREVIEW_PROVIDER',
        'Supported preview_provider value is "target"'
      );
    }

    // Strict Super-Admin guard when previewing the mirror migration target bucket
    if (isPreviewTarget) {
      await requireSuperAdmin(request);
    }

    const admin = getSupabaseAdminClient();
    const { data: propertyData, error: propError } = await admin
      .from('properties')
      .select('*')
      .eq('slug', slug)
      .single();

    if (propError || !propertyData) {
      throw new ApiError(404, 'PROPERTY_NOT_FOUND', `Tour "${slug}" not found`);
    }

    const property = propertyData as PropertyRecord;

    // Prevent unauthenticated enumeration of non-ready (draft/uploading/archived/failed) properties
    if (property.status !== 'ready' && !isPreviewTarget) {
      const ctx = await authenticateRequest(request);
      const canPreviewDraft =
        ctx && (ctx.profile.role === 'super_admin' || ctx.profile.tenant_id === property.tenant_id);
      if (!canPreviewDraft) {
        throw new ApiError(404, 'PROPERTY_NOT_FOUND', `Tour "${slug}" not found`);
      }
    }

    const { data: tenantData, error: tenantError } = await admin
      .from('tenants')
      .select('*')
      .eq('id', property.tenant_id)
      .single();

    if (tenantError || !tenantData) {
      throw new ApiError(404, 'TENANT_NOT_FOUND', `Tenant for tour "${slug}" not found`);
    }

    const tenant = tenantData as TenantRecord;
    if (tenant.status !== 'active' && !isPreviewTarget) {
      throw new ApiError(403, 'TENANT_SUSPENDED', 'This tour is currently unavailable');
    }

    const provider = isPreviewTarget
      ? (() => {
          if (!tenant.target_storage_provider_id) {
            throw new ApiError(
              409,
              'NO_TARGET_PROVIDER',
              'Tenant does not have a target_storage_provider_id configured'
            );
          }
          return getProviderById(tenant.target_storage_provider_id);
        })()
      : resolveProviderForTenant(tenant, 'storage_s3').then((res) => res.provider);

    const resolvedProvider = await provider;
    const adapter = await createStorageAdapter(resolvedProvider);

    const resolveOptional = async (relativeFile: string | null): Promise<string | null> => {
      if (!relativeFile) return null;
      const key = joinRelativeStorageKey(property.base_relative_path, relativeFile);
      return adapter.resolveAssetUrl(key);
    };

    const [splatUrl, meshUrl, fallback360Url, hdHotspots] = await Promise.all([
      resolveOptional(property.splat_file),
      resolveOptional(property.mesh_file),
      resolveOptional(property.fallback_360_path),
      Promise.all(
        (property.hd_hotspots_json ?? []).map(async (hotspot) => ({
          id: hotspot.id,
          label: hotspot.label,
          relative_path: hotspot.relative_path,
          url: await adapter.resolveAssetUrl(
            joinRelativeStorageKey(property.base_relative_path, hotspot.relative_path)
          ),
          position: hotspot.position,
          ...(hotspot.description ? { description: hotspot.description } : {}),
        }))
      ),
    ]);

    const manifest: TourManifest = {
      schema_version: '1.0.0',
      generated_at: new Date().toISOString(),
      provider_mode: isPreviewTarget ? 'preview_target' : 'active',
      provider_id: resolvedProvider.id,
      provider_name: resolvedProvider.name,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        branding: {
          logo_url: tenant.branding_json?.logo_url ?? null,
          primary_color: tenant.branding_json?.primary_color ?? null,
          secondary_color: tenant.branding_json?.secondary_color ?? null,
          whatsapp_number: tenant.branding_json?.whatsapp_number ?? null,
        },
      },
      property: {
        id: property.id,
        slug: property.slug,
        title: property.title,
        status: property.status,
        base_relative_path: property.base_relative_path,
        total_size_mb: Number(property.total_size_mb),
        views_count: Number(property.views_count),
      },
      assets: {
        splat_url: splatUrl,
        mesh_url: meshUrl,
        fallback_360_url: fallback360Url,
        hd_hotspots: hdHotspots,
      },
      floorplan: property.floorplan_json ?? null,
      telemetry: property.telemetry_json ?? null,
      layers_config: {
        ...property.layers_config_json,
        floorplan_2d: property.layers_config_json?.floorplan_2d ?? true,
      },
    };

    const cspHeader = buildFrameAncestorsCsp(tenant.allowed_domains);

    // Non-blocking atomic view increment for published tours.
    // Note: Supabase Postgrest builders are lazy; attaching .then() actually dispatches the query.
    if (!isPreviewTarget && property.status === 'ready') {
      void admin
        .rpc('increment_property_views', { p_property_id: property.id })
        .then(
          ({ error: viewErr }) => {
            if (viewErr) {
              console.warn('[TOUR_MANIFEST] increment_property_views skipped:', viewErr.message);
            }
          },
          () => {
            // Swallow transient network errors so manifest delivery is never blocked
          }
        );
    }

    return NextResponse.json(manifest, {
      headers: {
        'Content-Security-Policy': cspHeader,
        'Cache-Control': isPreviewTarget ? 'no-store' : 'private, max-age=60',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
