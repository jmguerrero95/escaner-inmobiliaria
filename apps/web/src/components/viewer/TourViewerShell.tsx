'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  Box,
  Compass,
  Map as MapIcon,
  Maximize2,
  MessageCircle,
  Minimize2,
  Pin,
  Radio,
  Ruler,
  Sun,
  Trash2,
  User,
  Wifi,
} from 'lucide-react';
import type { FloorplanData, FloorplanRoom, TelemetryData, TourManifest } from '@inmo3d/shared';
import { DEMO_TOUR_MANIFEST } from '@/lib/viewer/demo-manifest';
import { isWebGL2Supported } from '@/lib/viewer/webgl-detect';
import { Fallback360Viewer } from './Fallback360Viewer';
import { FloorplanMinimap } from './FloorplanMinimap';
import { HotspotModal } from './HotspotModal';
import type {
  CameraMode,
  CameraTargetRequest,
  HeatmapMode,
  MeasurementSegment,
} from './TourScene3D';

const TourScene3D = dynamic(
  () => import('./TourScene3D').then((m) => m.TourScene3D),
  { ssr: false }
);

function formatSolarHour(hour: number): string {
  const hrs = Math.floor(hour);
  const mins = Math.round((hour - hrs) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function euclideanDistance(a: [number, number, number], b: [number, number, number]): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#090A0D';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55 ? '#090A0D' : '#F8FAFC';
}

export function TourViewerShell({
  slug,
  isDemo = false,
}: {
  slug?: string;
  isDemo?: boolean;
}) {
  const searchParams = useSearchParams();
  const previewProvider = searchParams.get('preview_provider');

  const [manifest, setManifest] = useState<TourManifest | null>(
    isDemo ? DEMO_TOUR_MANIFEST : null
  );
  const [loading, setLoading] = useState(!isDemo);
  const [error, setError] = useState<string | null>(null);

  const [webgl2Available, setWebgl2Available] = useState(true);
  const [splatFallbackReason, setSplatFallbackReason] = useState<string | null>(null);
  const [force360, setForce360] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [cameraMode, setCameraMode] = useState<CameraMode>('first_person');
  const [cameraRequest, setCameraRequest] = useState<CameraTargetRequest | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>('living');

  const [showFloorplan, setShowFloorplan] = useState(false);
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>('none');
  const [solarEnabled, setSolarEnabled] = useState(true);
  const [solarHour, setSolarHour] = useState(11.5);
  const [measureMode, setMeasureMode] = useState(false);
  const [pendingPoint, setPendingPoint] = useState<[number, number, number] | null>(null);
  const [measurements, setMeasurements] = useState<MeasurementSegment[]>([]);
  const [hotspotsVisible, setHotspotsVisible] = useState(true);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);

  useEffect(() => {
    setWebgl2Available(isWebGL2Supported());
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (isDemo) {
      setManifest(DEMO_TOUR_MANIFEST);
      setLoading(false);
      return;
    }
    if (!slug) return;
    const controller = new AbortController();
    const qs = previewProvider ? `?preview_provider=${encodeURIComponent(previewProvider)}` : '';
    setLoading(true);
    setError(null);

    fetch(`/api/tours/${encodeURIComponent(slug)}/manifest${qs}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
        setManifest(json as TourManifest);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Error cargando el recorrido 3D');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [isDemo, slug, previewProvider]);

  const floorplan = (manifest?.floorplan ?? null) as FloorplanData | null;
  const telemetry = (manifest?.telemetry ?? null) as TelemetryData | null;
  const primaryColor = manifest?.tenant.branding.primary_color || '#D4AF7A';
  const whatsappClean = (manifest?.tenant.branding.whatsapp_number || '').replace(/[^0-9]/g, '');
  const whatsappUrl = whatsappClean
    ? `https://wa.me/${whatsappClean}?text=${encodeURIComponent(
        `Hola, me gustaría agendar una visita para "${manifest?.property.title ?? 'esta propiedad'}".`
      )}`
    : null;

  const activeHotspot = useMemo(
    () => manifest?.assets.hd_hotspots.find((h) => h.id === activeHotspotId) ?? null,
    [manifest, activeHotspotId]
  );

  const handleMeasurePoint = useCallback(
    (pt: [number, number, number]) => {
      if (!pendingPoint) {
        setPendingPoint(pt);
        return;
      }
      const distanceMeters = euclideanDistance(pendingPoint, pt);
      setMeasurements((prev) => [
        ...prev,
        { id: `${Date.now()}`, start: pendingPoint, end: pt, distanceMeters },
      ]);
      setPendingPoint(null);
    },
    [pendingPoint]
  );

  const handleSplatError = useCallback((reason: string) => {
    setSplatFallbackReason(reason);
  }, []);

  const handleSelectHotspot = useCallback((id: string) => {
    setActiveHotspotId(id);
  }, []);

  function handleSelectRoom(room: FloorplanRoom) {
    setActiveRoomId(room.id);
    setCameraMode('first_person');
    setCameraRequest({
      position: [room.teleport_position.x, room.teleport_position.y, room.teleport_position.z],
      target: [room.teleport_target.x, room.teleport_target.y, room.teleport_target.z],
      nonce: Date.now(),
    });
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
    }
  }

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#090A0D] text-sm text-[#9BA3B4]">
        Preparando Gemelo Digital 3D...
      </div>
    );
  }

  if (error || !manifest) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[#090A0D] px-6 text-center">
        <h1 className="text-lg font-bold text-white">No se pudo cargar el recorrido</h1>
        <p className="max-w-md text-sm text-[#8891A5]">{error ?? 'Manifiesto no disponible.'}</p>
        <a
          href="/viewer/demo"
          className="mt-2 rounded-xl bg-[#D4AF7A] px-5 py-2.5 text-xs font-semibold text-[#090A0D] hover:bg-[#E5C591]"
        >
          Abrir Visor Demo
        </a>
      </div>
    );
  }

  const layers = manifest.layers_config;
  const shouldShowFallback360 =
    force360 ||
    !webgl2Available ||
    Boolean(splatFallbackReason) ||
    (!isDemo && !manifest.assets.splat_url && !manifest.assets.mesh_url);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#090A0D] text-white">
      {shouldShowFallback360 ? (
        <Fallback360Viewer
          imageUrl={manifest.assets.fallback_360_url}
          title={manifest.property.title}
          reason={
            !webgl2Available ? 'WebGL2 no disponible' : (splatFallbackReason ?? undefined)
          }
        />
      ) : (
        <TourScene3D
          isDemo={isDemo}
          splatUrl={manifest.assets.splat_url}
          meshUrl={manifest.assets.mesh_url}
          cameraMode={cameraMode}
          cameraRequest={cameraRequest}
          solarHour={solarHour}
          solarEnabled={Boolean(layers.solar_simulator && solarEnabled)}
          telemetry={telemetry}
          heatmapMode={heatmapMode}
          measureMode={Boolean(layers.measurements && measureMode)}
          measurements={measurements}
          pendingPoint={pendingPoint}
          onMeasurePoint={handleMeasurePoint}
          hotspotsVisible={Boolean(layers.hd_hotspots && hotspotsVisible)}
          hotspots={manifest.assets.hd_hotspots}
          onSelectHotspot={handleSelectHotspot}
          onSplatError={handleSplatError}
        />
      )}

      {/* Top Minimal Floating Glass Bar */}
      <div className="pointer-events-none absolute left-4 right-4 top-4 z-20 flex items-start justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-white/10 bg-[#090A0D]/75 px-4 py-2.5 shadow-glass backdrop-blur-xl">
          {manifest.tenant.branding.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={manifest.tenant.branding.logo_url}
              alt={manifest.tenant.name}
              className="h-6 w-auto"
            />
          ) : (
            <span className="text-xs font-bold tracking-[0.06em] text-white">
              {manifest.tenant.name}
            </span>
          )}
          <div className="hidden border-l border-white/10 pl-3 sm:block">
            <h1 className="text-xs font-semibold text-white">{manifest.property.title}</h1>
            <p className="font-mono text-[10px] text-[#9BA3B4]">
              {manifest.provider_mode === 'preview_target'
                ? 'PREVISUALIZACIÓN SOMBRA'
                : isDemo
                  ? 'DEMOSTRACIÓN INTERACTIVA'
                  : 'TOUR 3D EN VIVO'}
            </p>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => setForce360((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#090A0D]/75 px-3 py-2 text-[11px] font-medium text-[#E5E7EB] backdrop-blur-xl transition hover:border-white/25 hover:bg-[#111319]"
          >
            <Compass className="h-3.5 w-3.5 text-[#D4AF7A]" />
            {shouldShowFallback360 && !splatFallbackReason && webgl2Available ? '3D' : '360°'}
          </button>
          <button
            onClick={toggleFullscreen}
            className="rounded-xl border border-white/10 bg-[#090A0D]/75 p-2 text-[#E5E7EB] backdrop-blur-xl transition hover:border-white/25 hover:bg-[#111319]"
            aria-label="Pantalla completa"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Solar Simulator Floating Card */}
      {layers.solar_simulator && solarEnabled && !shouldShowFallback360 && (
        <div className="absolute right-4 top-20 z-10 w-56 rounded-2xl border border-white/10 bg-[#090A0D]/78 p-3.5 shadow-glass backdrop-blur-xl">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#E5C591]">
              <Sun className="h-3.5 w-3.5" /> Luz solar
            </span>
            <span className="font-mono text-white tabular-nums">{formatSolarHour(solarHour)}</span>
          </div>
          <input
            type="range"
            min={6}
            max={18}
            step={0.25}
            value={solarHour}
            onChange={(e) => setSolarHour(Number(e.target.value))}
            className="w-full accent-[#D4AF7A]"
          />
          <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[#8891A5]">
            <span>06:00</span>
            <span>N {telemetry?.compass_north_deg ?? 0}°</span>
            <span>18:00</span>
          </div>
        </div>
      )}

      {/* Heatmap Legend */}
      {heatmapMode !== 'none' && !shouldShowFallback360 && (
        <div className="absolute left-4 top-20 z-10 rounded-xl border border-white/10 bg-[#090A0D]/78 px-3.5 py-2.5 text-[11px] shadow-glass backdrop-blur-xl">
          <div className="font-semibold text-white">
            {heatmapMode === 'cellular' ? 'Señal 4G/5G (RSRP)' : 'Señal Wi-Fi (RSSI)'}
          </div>
          <div className="mt-1.5 flex items-center gap-2.5 text-[10px] text-[#9BA3B4]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Alta
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Media
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-rose-500" /> Baja
            </span>
          </div>
        </div>
      )}

      {/* Measurement Pill */}
      {measureMode && !shouldShowFallback360 && (
        <div className="absolute left-1/2 top-20 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#D4AF7A]/50 bg-[#090A0D]/88 px-4 py-2 text-xs text-[#F0DAB6] shadow-glass backdrop-blur-xl">
          <Ruler className="h-3.5 w-3.5" />
          {pendingPoint ? 'Selecciona el segundo punto' : 'Toca el primer punto'}
          {measurements.length > 0 && (
            <button
              onClick={() => {
                setMeasurements([]);
                setPendingPoint(null);
              }}
              className="ml-1 inline-flex items-center gap-1 rounded-full bg-[#D4AF7A]/20 px-2.5 py-0.5 text-[10px] font-medium hover:bg-[#D4AF7A]/30"
            >
              <Trash2 className="h-3 w-3" /> {measurements.length}
            </button>
          )}
        </div>
      )}

      {/* 2D Floorplan Minimap */}
      {layers.floorplan_2d !== false && floorplan && showFloorplan && (
        <div className="absolute bottom-24 left-4 z-20">
          <FloorplanMinimap
            floorplan={floorplan}
            activeRoomId={activeRoomId}
            onSelectRoom={handleSelectRoom}
            onClose={() => setShowFloorplan(false)}
          />
        </div>
      )}

      {/* Bottom Luxury Dock */}
      <nav className="absolute bottom-4 left-1/2 z-20 flex max-w-[95vw] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-[#090A0D]/82 p-1.5 shadow-architectural backdrop-blur-xl">
        <button
          onClick={() => setCameraMode('first_person')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
            cameraMode === 'first_person'
              ? 'bg-[#D4AF7A] text-[#090A0D]'
              : 'text-[#CBD5E1] hover:bg-white/[0.07]'
          }`}
        >
          <User className="h-3.5 w-3.5" /> Recorrer
        </button>

        <button
          onClick={() => setCameraMode('dollhouse')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
            cameraMode === 'dollhouse'
              ? 'bg-[#D4AF7A] text-[#090A0D]'
              : 'text-[#CBD5E1] hover:bg-white/[0.07]'
          }`}
        >
          <Box className="h-3.5 w-3.5" /> Maqueta
        </button>

        {layers.measurements && (
          <button
            onClick={() => {
              setMeasureMode((v) => !v);
              setPendingPoint(null);
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              measureMode
                ? 'bg-amber-400 text-[#090A0D]'
                : 'text-[#CBD5E1] hover:bg-white/[0.07]'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" /> Medir
          </button>
        )}

        {layers.floorplan_2d !== false && floorplan && (
          <button
            onClick={() => setShowFloorplan((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              showFloorplan
                ? 'bg-[#D4AF7A] text-[#090A0D]'
                : 'text-[#CBD5E1] hover:bg-white/[0.07]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" /> Plano
          </button>
        )}

        {layers.signal_heatmap_4g5g && telemetry && (
          <button
            onClick={() => setHeatmapMode((m) => (m === 'cellular' ? 'none' : 'cellular'))}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              heatmapMode === 'cellular'
                ? 'bg-emerald-400 text-[#090A0D]'
                : 'text-[#CBD5E1] hover:bg-white/[0.07]'
            }`}
          >
            <Radio className="h-3.5 w-3.5" /> 4G/5G
          </button>
        )}

        {layers.wifi_heatmap && telemetry && (
          <button
            onClick={() => setHeatmapMode((m) => (m === 'wifi' ? 'none' : 'wifi'))}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              heatmapMode === 'wifi'
                ? 'bg-sky-400 text-[#090A0D]'
                : 'text-[#CBD5E1] hover:bg-white/[0.07]'
            }`}
          >
            <Wifi className="h-3.5 w-3.5" /> Wi-Fi
          </button>
        )}

        {layers.solar_simulator && (
          <button
            onClick={() => setSolarEnabled((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              solarEnabled
                ? 'bg-[#E5C591] text-[#090A0D]'
                : 'text-[#CBD5E1] hover:bg-white/[0.07]'
            }`}
          >
            <Sun className="h-3.5 w-3.5" /> Sol
          </button>
        )}

        {layers.hd_hotspots && manifest.assets.hd_hotspots.length > 0 && (
          <button
            onClick={() => setHotspotsVisible((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              hotspotsVisible
                ? 'bg-violet-400 text-[#090A0D]'
                : 'text-[#CBD5E1] hover:bg-white/[0.07]'
            }`}
          >
            <Pin className="h-3.5 w-3.5" /> HD
          </button>
        )}
      </nav>

      {/* White-Label WhatsApp CTA with Auto-Contrast */}
      {whatsappUrl && (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noreferrer"
          style={{
            backgroundColor: primaryColor,
            color: getContrastText(primaryColor),
          }}
          className="fixed bottom-20 right-4 z-30 inline-flex items-center gap-2 rounded-full px-4 py-3 text-xs font-bold shadow-architectural transition hover:scale-105 sm:bottom-4"
        >
          <MessageCircle className="h-4 w-4" />
          Agendar visita
        </a>
      )}

      <HotspotModal hotspot={activeHotspot} onClose={() => setActiveHotspotId(null)} />
    </div>
  );
}
