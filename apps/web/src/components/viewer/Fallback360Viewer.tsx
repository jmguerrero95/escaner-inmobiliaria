'use client';

import { useRef, useState } from 'react';
import { Compass } from 'lucide-react';

export function Fallback360Viewer({
  imageUrl,
  title,
  reason,
}: {
  imageUrl: string | null;
  title: string;
  reason?: string;
}) {
  const [yaw, setYaw] = useState(0);
  const dragRef = useRef<{ active: boolean; startX: number; startYaw: number }>({
    active: false,
    startX: 0,
    startYaw: 0,
  });

  function handlePointerDown(e: React.PointerEvent) {
    dragRef.current = { active: true, startX: e.clientX, startYaw: yaw };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    setYaw(dragRef.current.startYaw + dx * 0.35);
  }

  function handlePointerUp() {
    dragRef.current.active = false;
  }

  return (
    <div
      className="relative h-full w-full cursor-grab select-none overflow-hidden bg-slate-950 active:cursor-grabbing"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {imageUrl ? (
        <div
          className="h-full w-full bg-repeat-x transition-none"
          style={{
            backgroundImage: `url("${imageUrl}")`,
            backgroundSize: 'auto 100%',
            backgroundPosition: `${yaw * 4}px center`,
          }}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center p-8 text-center text-sm text-slate-400">
          No hay panorama 360° de respaldo disponible para {title}.
        </div>
      )}

      <div className="pointer-events-none absolute left-1/2 top-20 -translate-x-1/2 rounded-full border border-amber-500/40 bg-slate-950/80 px-4 py-1.5 text-xs text-amber-200 backdrop-blur">
        <span className="inline-flex items-center gap-1.5">
          <Compass className="h-3.5 w-3.5" />
          Modo Ligero 360° {reason ? `· ${reason}` : '· Arrastra para explorar'}
        </span>
      </div>
    </div>
  );
}
