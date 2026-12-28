export interface FloorplanRoom {
  id: string;
  name: string;
  area_m2: number;
  color?: string;
  /** 2D polygon vertices in meters (mapped to X/Z floor plane) */
  polygon: Array<{ x: number; z: number }>;
  /** 3D camera teleport destination inside the room */
  teleport_position: { x: number; y: number; z: number };
  teleport_target: { x: number; y: number; z: number };
}

export interface FloorplanData {
  unit: 'meters';
  width_m: number;
  depth_m: number;
  total_area_m2: number;
  rooms: FloorplanRoom[];
}

export interface TelemetrySample {
  x: number;
  y: number;
  z: number;
  network_type?: '4G_LTE' | '5G_NSA' | '5G_SA' | '3G' | 'UNKNOWN';
  rsrp_dbm: number;
  wifi_rssi_dbm?: number | null;
}

export interface TelemetryData {
  compass_north_deg: number;
  magnetic_declination_deg?: number;
  samples: TelemetrySample[];
}
