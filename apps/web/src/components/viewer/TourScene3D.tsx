'use client';

import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, Line, OrbitControls, Splat } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { TelemetryData } from '@inmo3d/shared';

export type CameraMode = 'first_person' | 'dollhouse';
export type HeatmapMode = 'none' | 'cellular' | 'wifi';

export interface CameraTargetRequest {
  position: [number, number, number];
  target: [number, number, number];
  nonce: number;
}

export interface MeasurementSegment {
  id: string;
  start: [number, number, number];
  end: [number, number, number];
  distanceMeters: number;
}

interface TourScene3DProps {
  isDemo: boolean;
  splatUrl: string | null;
  meshUrl: string | null;
  cameraMode: CameraMode;
  cameraRequest: CameraTargetRequest | null;
  solarHour: number;
  solarEnabled: boolean;
  telemetry: TelemetryData | null;
  heatmapMode: HeatmapMode;
  measureMode: boolean;
  measurements: MeasurementSegment[];
  pendingPoint: [number, number, number] | null;
  onMeasurePoint: (pt: [number, number, number]) => void;
  hotspotsVisible: boolean;
  hotspots: Array<{
    id: string;
    label: string;
    url: string;
    position: { x: number; y: number; z: number };
    description?: string;
  }>;
  onSelectHotspot: (id: string) => void;
  onSplatError: (reason: string) => void;
}

class SplatErrorBoundary extends Component<
  { onError: (reason: string) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError('No se pudo renderizar el archivo 3DGS');
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function signalColor(value: number, mode: 'cellular' | 'wifi'): string {
  if (mode === 'cellular') {
    // RSRP dBm: >= -85 excellent (green), -85..-100 medium (yellow), < -100 weak (red)
    if (value >= -85) return '#22c55e';
    if (value >= -98) return '#eab308';
    return '#ef4444';
  }
  // Wi-Fi RSSI dBm
  if (value >= -55) return '#0ea5e9';
  if (value >= -67) return '#eab308';
  return '#ef4444';
}

function MetricMeshLayer({
  url,
  onPickPoint,
}: {
  url: string;
  onPickPoint: (pt: [number, number, number]) => void;
}) {
  const [scene, setScene] = useState<THREE.Group | null>(null);

  useEffect(() => {
    const loader = new GLTFLoader();
    let cancelled = false;
    loader.load(
      url,
      (gltf) => {
        if (cancelled) return;
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.material = new THREE.MeshBasicMaterial({
              color: 0xffffff,
              transparent: true,
              opacity: 0.0,
              depthWrite: false,
            });
          }
        });
        setScene(gltf.scene);
      },
      undefined,
      () => {
        // Silent fallback if metric mesh is unavailable
      }
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!scene) return null;

  return (
    <primitive
      object={scene}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onPickPoint([e.point.x, e.point.y, e.point.z]);
      }}
    />
  );
}

function SpzPointCloudLayer({
  url,
  onError,
}: {
  url: string;
  onError: (reason: string) => void;
}) {
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadSpz() {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buffer = await res.arrayBuffer();

        // Attempt gzip decompression for .spz blobs when supported
        let rawBytes = new Uint8Array(buffer);
        if (
          rawBytes[0] === 0x1f &&
          rawBytes[1] === 0x8b &&
          typeof DecompressionStream !== 'undefined'
        ) {
          const ds = new DecompressionStream('gzip');
          const stream = new Blob([rawBytes]).stream().pipeThrough(ds);
          rawBytes = new Uint8Array(await new Response(stream).arrayBuffer());
        }

        // Standard 32-byte splat stride check fallback
        if (rawBytes.byteLength < 64) {
          throw new Error('SPZ payload demasiado pequeño');
        }
        const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
        const stride = 32;
        const count = Math.min(20000, Math.floor(rawBytes.byteLength / stride));
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          const off = i * stride;
          positions[i * 3] = view.getFloat32(off, true);
          positions[i * 3 + 1] = view.getFloat32(off + 4, true);
          positions[i * 3 + 2] = view.getFloat32(off + 8, true);
          colors[i * 3] = rawBytes[off + 24] / 255;
          colors[i * 3 + 1] = rawBytes[off + 25] / 255;
          colors[i * 3 + 2] = rawBytes[off + 26] / 255;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        if (!cancelled) setGeometry(geo);
      } catch {
        if (!cancelled) onError('Error decodificando .spz — cambiando a respaldo 360°');
      }
    }
    loadSpz();
    return () => {
      cancelled = true;
    };
  }, [url, onError]);

  if (!geometry) return null;
  return (
    <points geometry={geometry}>
      <pointsMaterial size={0.04} vertexColors sizeAttenuation />
    </points>
  );
}

function ProceduralDemoApartment({
  dollhouse,
  onPickPoint,
}: {
  dollhouse: boolean;
  onPickPoint: (pt: [number, number, number]) => void;
}) {
  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onPickPoint([e.point.x, e.point.y, e.point.z]);
  };

  return (
    <group onClick={handleClick}>
      {/* Suelo Salón (roble claro) */}
      <mesh position={[-2, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[6, 7]} />
        <meshStandardMaterial color="#b08968" roughness={0.7} />
      </mesh>
      {/* Suelo Cocina (porcelánico gris) */}
      <mesh position={[3, 0, -1.75]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[4, 3.5]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.4} />
      </mesh>
      {/* Suelo Dormitorio Suite */}
      <mesh position={[3, 0, 1.75]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[4, 3.5]} />
        <meshStandardMaterial color="#9f7f64" roughness={0.8} />
      </mesh>

      {/* Muros exteriores */}
      <mesh position={[-5, 1.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.18, 2.8, 7]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.85} />
      </mesh>
      <mesh position={[5, 1.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.18, 2.8, 7]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
      </mesh>
      {/* Muro Norte con ventanal panorámico */}
      <mesh position={[-2, 0.35, -3.5]} receiveShadow>
        <boxGeometry args={[6, 0.7, 0.18]} />
        <meshStandardMaterial color="#f1f5f9" />
      </mesh>
      <mesh position={[-2, 2.55, -3.5]}>
        <boxGeometry args={[6, 0.5, 0.18]} />
        <meshStandardMaterial color="#f1f5f9" />
      </mesh>
      <mesh position={[-2, 1.45, -3.5]}>
        <boxGeometry args={[5.6, 1.6, 0.06]} />
        <meshPhysicalMaterial
          color="#bae6fd"
          transparent
          opacity={0.28}
          roughness={0.1}
          metalness={0.1}
        />
      </mesh>
      <mesh position={[3, 1.4, -3.5]} castShadow receiveShadow>
        <boxGeometry args={[4, 2.8, 0.18]} />
        <meshStandardMaterial color="#e2e8f0" />
      </mesh>
      {/* Muro Sur (oculto parcialmente en Maqueta para mejor visibilidad) */}
      {!dollhouse && (
        <mesh position={[0, 1.4, 3.5]} receiveShadow>
          <boxGeometry args={[10, 2.8, 0.18]} />
          <meshStandardMaterial color="#e2e8f0" />
        </mesh>
      )}

      {/* Tabique parcial Cocina / Suite */}
      <mesh position={[3, 1.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.8, 2.8, 0.14]} />
        <meshStandardMaterial color="#cbd5e1" />
      </mesh>

      {/* Techo (solo en Primera Persona) */}
      {!dollhouse && (
        <mesh position={[0, 2.8, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[10, 7]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.9} />
        </mesh>
      )}

      {/* Mobiliario Salón: Sofá + mesa centro + alfombra */}
      <mesh position={[-2.1, 0.02, -0.3]} receiveShadow>
        <boxGeometry args={[2.8, 0.03, 1.9]} />
        <meshStandardMaterial color="#334155" roughness={0.95} />
      </mesh>
      <mesh position={[-2.1, 0.35, 1.1]} castShadow receiveShadow>
        <boxGeometry args={[2.6, 0.5, 0.9]} />
        <meshStandardMaterial color="#475569" roughness={0.85} />
      </mesh>
      <mesh position={[-2.1, 0.72, 1.42]} castShadow>
        <boxGeometry args={[2.6, 0.55, 0.25]} />
        <meshStandardMaterial color="#3b4c63" roughness={0.85} />
      </mesh>
      <mesh position={[-2.1, 0.28, -0.3]} castShadow receiveShadow>
        <boxGeometry args={[1.3, 0.36, 0.7]} />
        <meshStandardMaterial color="#7c5c3e" roughness={0.5} />
      </mesh>

      {/* Isla de Cocina */}
      <mesh position={[3.0, 0.45, -1.6]} castShadow receiveShadow>
        <boxGeometry args={[2.4, 0.9, 0.95]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      <mesh position={[3.0, 0.93, -1.6]} castShadow receiveShadow>
        <boxGeometry args={[2.52, 0.07, 1.05]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.2} />
      </mesh>

      {/* Encimera trasera Cocina */}
      <mesh position={[3.0, 0.45, -3.1]} castShadow receiveShadow>
        <boxGeometry args={[3.6, 0.9, 0.6]} />
        <meshStandardMaterial color="#334155" />
      </mesh>

      {/* Cama Suite Principal */}
      <mesh position={[3.6, 0.28, 1.8]} castShadow receiveShadow>
        <boxGeometry args={[2.0, 0.46, 1.75]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.9} />
      </mesh>
      <mesh position={[4.1, 0.42, 1.8]} castShadow>
        <boxGeometry args={[0.9, 0.28, 1.78]} />
        <meshStandardMaterial color="#0ea5e9" roughness={0.8} />
      </mesh>
      <mesh position={[4.68, 0.68, 1.8]} castShadow>
        <boxGeometry args={[0.14, 1.15, 1.9]} />
        <meshStandardMaterial color="#64748b" />
      </mesh>
    </group>
  );
}

function SolarLightRig({
  solarHour,
  compassNorthDeg,
  enabled,
}: {
  solarHour: number;
  compassNorthDeg: number;
  enabled: boolean;
}) {
  // 6:00 AM -> East (0 rad), 12:00 -> Zenith, 18:00 -> West (PI rad)
  const progress = Math.max(0, Math.min(1, (solarHour - 6) / 12));
  const elevation = Math.sin(progress * Math.PI) * 10 + 1.8;
  const azimuthBase = Math.cos(progress * Math.PI) * 11;
  const northRad = (compassNorthDeg * Math.PI) / 180;

  const lx = azimuthBase * Math.cos(northRad) - 5.5 * Math.sin(northRad);
  const lz = azimuthBase * Math.sin(northRad) + 5.5 * Math.cos(northRad);

  const warmth =
    progress < 0.2 || progress > 0.8 ? '#fdba74' : progress > 0.35 && progress < 0.65 ? '#ffffff' : '#fef08a';
  const intensity = enabled ? 0.9 + Math.sin(progress * Math.PI) * 1.6 : 1.1;

  return (
    <>
      <ambientLight intensity={enabled ? 0.35 : 0.65} color="#dbeafe" />
      <directionalLight
        position={[lx, elevation, lz]}
        intensity={intensity}
        color={enabled ? warmth : '#ffffff'}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
      />
      {enabled && (
        <group position={[-4.2, 0.04, 2.7]} rotation={[0, -northRad, 0]}>
          <Line
            points={[
              [0, 0, 0.35],
              [0, 0, -0.45],
            ]}
            color="#38bdf8"
            lineWidth={2}
          />
          <Html position={[0, 0.12, -0.58]} center>
            <div className="rounded bg-slate-950/90 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
              N {compassNorthDeg}°
            </div>
          </Html>
        </group>
      )}
    </>
  );
}

function SignalHeatmap3D({
  telemetry,
  mode,
}: {
  telemetry: TelemetryData;
  mode: 'cellular' | 'wifi';
}) {
  return (
    <group>
      {telemetry.samples.map((s, idx) => {
        const val = mode === 'cellular' ? s.rsrp_dbm : (s.wifi_rssi_dbm ?? -80);
        const color = signalColor(val, mode);
        return (
          <group key={idx} position={[s.x, s.y, s.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.72, 24]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={0.42}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0, 0.08, 0]}>
              <sphereGeometry args={[0.1, 12, 12]} />
              <meshBasicMaterial color={color} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function MeasurementOverlay3D({
  segments,
  pendingPoint,
}: {
  segments: MeasurementSegment[];
  pendingPoint: [number, number, number] | null;
}) {
  return (
    <group>
      {pendingPoint && (
        <mesh position={pendingPoint}>
          <sphereGeometry args={[0.08, 16, 16]} />
          <meshBasicMaterial color="#f59e0b" />
        </mesh>
      )}
      {segments.map((seg) => {
        const mid: [number, number, number] = [
          (seg.start[0] + seg.end[0]) / 2,
          (seg.start[1] + seg.end[1]) / 2 + 0.22,
          (seg.start[2] + seg.end[2]) / 2,
        ];
        return (
          <group key={seg.id}>
            <Line points={[seg.start, seg.end]} color="#f59e0b" lineWidth={3} />
            <mesh position={seg.start}>
              <sphereGeometry args={[0.08, 16, 16]} />
              <meshBasicMaterial color="#f59e0b" />
            </mesh>
            <mesh position={seg.end}>
              <sphereGeometry args={[0.08, 16, 16]} />
              <meshBasicMaterial color="#f59e0b" />
            </mesh>
            <Html position={mid} center>
              <div className="whitespace-nowrap rounded-full border border-amber-400/70 bg-slate-950/90 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300 shadow">
                {seg.distanceMeters.toFixed(2)} m
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}

function CameraRig({
  cameraMode,
  cameraRequest,
}: {
  cameraMode: CameraMode;
  cameraRequest: CameraTargetRequest | null;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const goalPos = useRef<THREE.Vector3 | null>(null);
  const goalTarget = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    if (cameraMode === 'dollhouse') {
      goalPos.current = new THREE.Vector3(0, 10.5, 9.5);
      goalTarget.current = new THREE.Vector3(0, 0.4, 0);
    } else {
      goalPos.current = new THREE.Vector3(-3.4, 1.55, 2.2);
      goalTarget.current = new THREE.Vector3(-1.2, 1.0, -1.5);
    }
  }, [cameraMode]);

  useEffect(() => {
    if (!cameraRequest) return;
    goalPos.current = new THREE.Vector3(...cameraRequest.position);
    goalTarget.current = new THREE.Vector3(...cameraRequest.target);
  }, [cameraRequest]);

  useFrame((_, delta) => {
    if (!goalPos.current || !goalTarget.current || !controlsRef.current) return;
    const t = Math.min(1, delta * 5);
    camera.position.lerp(goalPos.current, t);
    controlsRef.current.target.lerp(goalTarget.current, t);
    controlsRef.current.update();
    if (camera.position.distanceTo(goalPos.current) < 0.05) {
      goalPos.current = null;
      goalTarget.current = null;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={cameraMode === 'dollhouse' ? Math.PI / 2.1 : Math.PI * 0.85}
      minDistance={0.6}
      maxDistance={22}
    />
  );
}

export function TourScene3D(props: TourScene3DProps) {
  const {
    isDemo,
    splatUrl,
    meshUrl,
    cameraMode,
    cameraRequest,
    solarHour,
    solarEnabled,
    telemetry,
    heatmapMode,
    measureMode,
    measurements,
    pendingPoint,
    onMeasurePoint,
    hotspotsVisible,
    hotspots,
    onSelectHotspot,
    onSplatError,
  } = props;

  const isSpz = useMemo(
    () => Boolean(splatUrl && splatUrl.toLowerCase().includes('.spz')),
    [splatUrl]
  );

  const handlePick = (pt: [number, number, number]) => {
    if (!measureMode) return;
    onMeasurePoint(pt);
  };

  return (
    <Canvas
      shadows
      camera={{ position: [-3.4, 1.55, 2.2], fov: 58, near: 0.1, far: 120 }}
      className="h-full w-full"
    >
      <color attach="background" args={['#020617']} />
      <SolarLightRig
        solarHour={solarHour}
        compassNorthDeg={telemetry?.compass_north_deg ?? 0}
        enabled={solarEnabled}
      />

      <CameraRig cameraMode={cameraMode} cameraRequest={cameraRequest} />

      {/* Motor Híbrido: 3DGS (.splat / .spz) + Malla Métrica (.glb) o Escena Demo */}
      {splatUrl ? (
        <SplatErrorBoundary onError={onSplatError}>
          {isSpz ? (
            <SpzPointCloudLayer url={splatUrl} onError={onSplatError} />
          ) : (
            <Splat src={splatUrl} />
          )}
        </SplatErrorBoundary>
      ) : null}

      {meshUrl ? <MetricMeshLayer url={meshUrl} onPickPoint={handlePick} /> : null}

      {isDemo || (!splatUrl && !meshUrl) ? (
        <ProceduralDemoApartment
          dollhouse={cameraMode === 'dollhouse'}
          onPickPoint={handlePick}
        />
      ) : null}

      {/* Mapa de Calor 4G/5G o Wi-Fi */}
      {telemetry && heatmapMode !== 'none' && (
        <SignalHeatmap3D telemetry={telemetry} mode={heatmapMode} />
      )}

      {/* Mediciones punto a punto */}
      <MeasurementOverlay3D segments={measurements} pendingPoint={pendingPoint} />

      {/* Hotspots HD */}
      {hotspotsVisible &&
        hotspots.map((hs) => (
          <Html
            key={hs.id}
            position={[hs.position.x, hs.position.y, hs.position.z]}
            center
            distanceFactor={10}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                onSelectHotspot(hs.id);
              }}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/70 bg-slate-950/85 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg backdrop-blur transition hover:scale-105 hover:bg-sky-500 hover:text-slate-950"
            >
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              {hs.label}
            </button>
          </Html>
        ))}
    </Canvas>
  );
}
