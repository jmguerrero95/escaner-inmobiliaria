import type { FloorplanData, TelemetryData, TourManifest } from '@inmo3d/shared';

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEMO_LOGO_URI = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 44"><rect width="44" height="44" rx="10" fill="#0ea5e9"/><path d="M12 24L22 14l10 10v10H12z" fill="#fff"/><text x="54" y="29" font-family="sans-serif" font-weight="700" font-size="18" fill="#fff">HORIZONTE</text></svg>`
);

const DEMO_HOTSPOT_IMG_KITCHEN = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/></linearGradient></defs><rect width="800" height="500" fill="url(#g1)"/><rect x="120" y="250" width="560" height="150" rx="14" fill="#cbd5e1"/><rect x="110" y="235" width="580" height="24" rx="6" fill="#f8fafc"/><rect x="200" y="90" width="400" height="100" rx="10" fill="#334155"/><circle cx="320" cy="140" r="18" fill="#fde047" opacity="0.8"/><circle cx="480" cy="140" r="18" fill="#fde047" opacity="0.8"/><text x="400" y="455" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#e2e8f0">Encimera de cuarzo Calacatta · Isla central 2.8m</text></svg>`
);

const DEMO_HOTSPOT_IMG_WINDOW = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0284c7"/><stop offset="100%" stop-color="#bae6fd"/></linearGradient></defs><rect width="800" height="500" fill="url(#sky)"/><rect x="80" y="60" width="640" height="360" fill="none" stroke="#0f172a" stroke-width="24"/><line x1="400" y1="60" x2="400" y2="420" stroke="#0f172a" stroke-width="14"/><rect x="0" y="340" width="800" height="160" fill="#334155" opacity="0.35"/><text x="400" y="468" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#f8fafc">Ventanal acústico Climalit · Orientación Sur-Oeste</text></svg>`
);

const DEMO_HOTSPOT_IMG_BEDROOM = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="#1e293b"/><rect x="150" y="210" width="500" height="200" rx="18" fill="#f1f5f9"/><rect x="150" y="160" width="500" height="70" rx="12" fill="#475569"/><rect x="180" y="225" width="200" height="55" rx="10" fill="#e2e8f0"/><rect x="420" y="225" width="200" height="55" rx="10" fill="#e2e8f0"/><rect x="150" y="295" width="500" height="115" rx="14" fill="#0ea5e9" opacity="0.75"/><text x="400" y="465" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#e2e8f0">Suite principal con armario empotrado de roble</text></svg>`
);

export const DEMO_FALLBACK_360_URI = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 600"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="45%" stop-color="#334155"/><stop offset="55%" stop-color="#475569"/><stop offset="100%" stop-color="#1e293b"/></linearGradient></defs><rect width="1600" height="600" fill="url(#bg)"/><rect x="180" y="140" width="320" height="220" rx="8" fill="#38bdf8" opacity="0.45"/><rect x="700" y="190" width="260" height="170" rx="8" fill="#e2e8f0" opacity="0.25"/><rect x="1160" y="160" width="280" height="210" rx="8" fill="#38bdf8" opacity="0.35"/><line x1="0" y1="360" x2="1600" y2="360" stroke="#94a3b8" stroke-width="2" opacity="0.5"/><text x="400" y="510" font-family="sans-serif" font-size="28" fill="#e2e8f0">Salón Comedor (28.5 m²)</text><text x="1080" y="510" font-family="sans-serif" font-size="28" fill="#e2e8f0">Cocina / Suite Principal</text></svg>`
);

export const DEMO_FLOORPLAN: FloorplanData = {
  unit: 'meters',
  width_m: 10,
  depth_m: 7,
  total_area_m2: 57.7,
  rooms: [
    {
      id: 'living',
      name: 'Salón Comedor',
      area_m2: 28.5,
      color: '#0ea5e9',
      polygon: [
        { x: -5, z: -3.5 },
        { x: 1, z: -3.5 },
        { x: 1, z: 3.5 },
        { x: -5, z: 3.5 },
      ],
      teleport_position: { x: -3.4, y: 1.55, z: 2.2 },
      teleport_target: { x: -1.5, y: 1.0, z: -1.2 },
    },
    {
      id: 'kitchen',
      name: 'Cocina Abierta',
      area_m2: 12.4,
      color: '#10b981',
      polygon: [
        { x: 1, z: -3.5 },
        { x: 5, z: -3.5 },
        { x: 5, z: 0 },
        { x: 1, z: 0 },
      ],
      teleport_position: { x: 2.2, y: 1.55, z: -0.5 },
      teleport_target: { x: 3.2, y: 1.0, z: -2.2 },
    },
    {
      id: 'bedroom',
      name: 'Dormitorio Suite',
      area_m2: 16.8,
      color: '#8b5cf6',
      polygon: [
        { x: 1, z: 0 },
        { x: 5, z: 0 },
        { x: 5, z: 3.5 },
        { x: 1, z: 3.5 },
      ],
      teleport_position: { x: 1.6, y: 1.55, z: 1.8 },
      teleport_target: { x: 3.7, y: 0.9, z: 1.8 },
    },
  ],
};

export const DEMO_TELEMETRY: TelemetryData = {
  compass_north_deg: 35,
  magnetic_declination_deg: 1.4,
  samples: [
    // Salón (fuerte 5G junto al ventanal)
    { x: -4.0, y: 0.12, z: -2.4, network_type: '5G_SA', rsrp_dbm: -74, wifi_rssi_dbm: -56 },
    { x: -2.4, y: 0.12, z: -2.4, network_type: '5G_SA', rsrp_dbm: -78, wifi_rssi_dbm: -48 },
    { x: -0.8, y: 0.12, z: -2.4, network_type: '5G_SA', rsrp_dbm: -82, wifi_rssi_dbm: -42 },
    { x: -4.0, y: 0.12, z: -0.2, network_type: '5G_NSA', rsrp_dbm: -81, wifi_rssi_dbm: -54 },
    { x: -2.2, y: 0.12, z: -0.2, network_type: '5G_SA', rsrp_dbm: -83, wifi_rssi_dbm: -44 },
    { x: -0.4, y: 0.12, z: -0.2, network_type: '5G_SA', rsrp_dbm: -86, wifi_rssi_dbm: -38 },
    { x: -4.0, y: 0.12, z: 2.0, network_type: '4G_LTE', rsrp_dbm: -92, wifi_rssi_dbm: -58 },
    { x: -2.2, y: 0.12, z: 2.0, network_type: '4G_LTE', rsrp_dbm: -90, wifi_rssi_dbm: -49 },
    { x: -0.4, y: 0.12, z: 2.0, network_type: '5G_NSA', rsrp_dbm: -87, wifi_rssi_dbm: -46 },
    // Cocina
    { x: 1.8, y: 0.12, z: -2.5, network_type: '4G_LTE', rsrp_dbm: -95, wifi_rssi_dbm: -47 },
    { x: 3.4, y: 0.12, z: -2.5, network_type: '4G_LTE', rsrp_dbm: -101, wifi_rssi_dbm: -52 },
    { x: 1.8, y: 0.12, z: -0.9, network_type: '4G_LTE', rsrp_dbm: -94, wifi_rssi_dbm: -43 },
    { x: 3.6, y: 0.12, z: -0.9, network_type: '4G_LTE', rsrp_dbm: -98, wifi_rssi_dbm: -50 },
    // Dormitorio Suite
    { x: 1.8, y: 0.12, z: 1.2, network_type: '4G_LTE', rsrp_dbm: -104, wifi_rssi_dbm: -61 },
    { x: 3.5, y: 0.12, z: 1.2, network_type: '4G_LTE', rsrp_dbm: -109, wifi_rssi_dbm: -68 },
    { x: 1.8, y: 0.12, z: 2.6, network_type: '4G_LTE', rsrp_dbm: -106, wifi_rssi_dbm: -65 },
    { x: 3.5, y: 0.12, z: 2.6, network_type: '4G_LTE', rsrp_dbm: -112, wifi_rssi_dbm: -74 },
  ],
};

export const DEMO_TOUR_MANIFEST: TourManifest = {
  schema_version: '1.0.0',
  generated_at: '2026-12-28T16:00:00.000Z',
  provider_mode: 'active',
  provider_id: '11111111-1111-4111-8111-111111111101',
  provider_name: 'Escena Procedural Demo (Three.js)',
  tenant: {
    id: '22222222-2222-4222-8222-222222222201',
    name: 'Inmobiliaria Horizonte Demo',
    slug: 'demo-horizonte',
    branding: {
      logo_url: DEMO_LOGO_URI,
      primary_color: '#0ea5e9',
      secondary_color: '#0f172a',
      whatsapp_number: '+34600123456',
    },
  },
  property: {
    id: '99999999-9999-4999-8999-999999999901',
    slug: 'demo',
    title: 'Ático Luminoso Reforma Integral · Demo 3D',
    status: 'ready',
    base_relative_path: 'tenants/demo/props/atico-luminoso',
    total_size_mb: 18.4,
    views_count: 1420,
  },
  assets: {
    splat_url: null,
    mesh_url: null,
    fallback_360_url: DEMO_FALLBACK_360_URI,
    hd_hotspots: [
      {
        id: 'hs-kitchen',
        label: 'Isla de Cuarzo',
        relative_path: 'hotspots/kitchen.svg',
        url: DEMO_HOTSPOT_IMG_KITCHEN,
        position: { x: 3.0, y: 1.45, z: -1.6 },
        description: 'Encimera de cuarzo blanco Calacatta con electrodomésticos integrados.',
      },
      {
        id: 'hs-window',
        label: 'Ventanal Panorámico',
        relative_path: 'hotspots/window.svg',
        url: DEMO_HOTSPOT_IMG_WINDOW,
        position: { x: -2.0, y: 1.7, z: -3.2 },
        description: 'Doble acristalamiento térmico y acústico orientado al Sur-Oeste.',
      },
      {
        id: 'hs-bedroom',
        label: 'Suite Principal',
        relative_path: 'hotspots/bedroom.svg',
        url: DEMO_HOTSPOT_IMG_BEDROOM,
        position: { x: 3.5, y: 1.35, z: 1.8 },
        description: 'Dormitorio silencioso con iluminación cálida indirecta y vestidor.',
      },
    ],
  },
  floorplan: DEMO_FLOORPLAN as unknown as Record<string, unknown>,
  telemetry: DEMO_TELEMETRY as unknown as Record<string, unknown>,
  layers_config: {
    signal_heatmap_4g5g: true,
    wifi_heatmap: true,
    solar_simulator: true,
    measurements: true,
    floorplan_2d: true,
    hd_hotspots: true,
  },
};
