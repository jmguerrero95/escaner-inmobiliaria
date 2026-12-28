import { z } from 'zod';
import { relativePathSchema } from './uploads';

export const vector3Schema = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});

export const quaternionSchema = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number(),
  w: z.number(),
});

export const cameraIntrinsicsSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fx: z.number().positive(),
  fy: z.number().positive(),
  cx: z.number().nonnegative(),
  cy: z.number().nonnegative(),
  distortion_model: z.enum(['none', 'radial_tangential', 'kannala_brandt']),
  distortion_coeffs: z.array(z.number()).max(8),
});

export const poseFrameSchema = z.object({
  frame_index: z.number().int().nonnegative(),
  timestamp_ns: z.number().int().nonnegative(),
  image_file: relativePathSchema,
  depth_file: relativePathSchema.nullable().optional(),
  tracking_state: z.enum(['TRACKING', 'PAUSED', 'STOPPED']),
  exposure_time_ns: z.number().int().positive().optional(),
  pose_6dof: z.object({
    position: vector3Schema,
    orientation_quaternion: quaternionSchema,
    transform_matrix_4x4: z.array(z.number()).length(16).optional(),
  }),
});

export const posesDocumentSchema = z.object({
  schema_version: z.literal('1.0.0'),
  document_type: z.literal('poses'),
  session_id: z.string().uuid(),
  property_id: z.string().uuid(),
  device_model: z.string().min(1),
  arcore_capture_level: z.union([z.literal(1), z.literal(2)]),
  coordinate_system: z.literal('right_handed_y_up_meters'),
  camera_intrinsics: cameraIntrinsicsSchema,
  frames: z.array(poseFrameSchema).min(1),
});

export const cellularReadingSchema = z.object({
  network_type: z.enum(['4G_LTE', '5G_NSA', '5G_SA', '3G', 'UNKNOWN']),
  carrier: z.string().optional(),
  rsrp_dbm: z.number().min(-160).max(-20),
  rsrq_db: z.number().min(-40).max(5).optional(),
  sinr_db: z.number().min(-30).max(60).optional(),
  cell_id: z.string().optional(),
});

export const wifiReadingSchema = z.object({
  ssid_hash: z.string().optional(),
  bssid_hash: z.string().optional(),
  rssi_dbm: z.number().min(-120).max(0),
  frequency_mhz: z.number().int().min(2400).max(7200).optional(),
  link_speed_mbps: z.number().positive().optional(),
});

export const sensorSampleSchema = z.object({
  timestamp_ns: z.number().int().nonnegative(),
  position: vector3Schema,
  magnetometer: z.object({
    x_ut: z.number(),
    y_ut: z.number(),
    z_ut: z.number(),
    heading_deg: z.number().min(0).max(360),
    accuracy: z.enum(['high', 'medium', 'low', 'unreliable']),
  }),
  cellular: cellularReadingSchema.nullable().optional(),
  wifi: wifiReadingSchema.nullable().optional(),
});

export const sensorsDocumentSchema = z.object({
  schema_version: z.literal('1.0.0'),
  document_type: z.literal('sensors'),
  session_id: z.string().uuid(),
  ultrasound_self_test: z.object({
    supported: z.boolean(),
    passed: z.boolean(),
    enabled_for_capture: z.boolean(),
    snr_db: z.number().nullable().optional(),
    diagnostic_code: z.string(),
  }),
  compass_north_alignment: z.object({
    true_north_offset_deg: z.number().min(-180).max(180),
    magnetic_declination_deg: z.number().min(-180).max(180),
    accuracy_deg: z.number().nonnegative(),
    calibrated: z.boolean(),
  }),
  samples: z.array(sensorSampleSchema).min(1),
});

export const captureBundleSchema = z.object({
  poses: posesDocumentSchema,
  sensors: sensorsDocumentSchema,
});

export type PosesDocument = z.infer<typeof posesDocumentSchema>;
export type SensorsDocument = z.infer<typeof sensorsDocumentSchema>;
export type CaptureBundle = z.infer<typeof captureBundleSchema>;
