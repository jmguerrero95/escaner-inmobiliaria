'use client';

import type { FloorplanData, FloorplanRoom } from '@inmo3d/shared';
import { X } from 'lucide-react';

export function FloorplanMinimap({
  floorplan,
  activeRoomId,
  onSelectRoom,
  onClose,
}: {
  floorplan: FloorplanData;
  activeRoomId: string | null;
  onSelectRoom: (room: FloorplanRoom) => void;
  onClose: () => void;
}) {
  const halfW = floorplan.width_m / 2;
  const halfD = floorplan.depth_m / 2;
  const pad = 0.6;
  const viewBox = `${-halfW - pad} ${-halfD - pad} ${floorplan.width_m + pad * 2} ${floorplan.depth_m + pad * 2}`;

  return (
    <div className="w-72 rounded-2xl border border-white/10 bg-[#090A0D]/85 p-3.5 shadow-architectural backdrop-blur-xl">
      <div className="mb-2.5 flex items-center justify-between">
        <div>
          <h3 className="text-xs font-semibold text-white">Plano 2D</h3>
          <p className="font-mono text-[10px] text-[#9BA3B4] tabular-nums">
            {floorplan.total_area_m2.toFixed(1)} m² · clic para ir
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1 text-[#8891A5] transition hover:bg-white/10 hover:text-white"
          aria-label="Cerrar plano"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <svg viewBox={viewBox} className="w-full rounded-xl border border-white/[0.06] bg-[#111319] p-1">
        {floorplan.rooms.map((room) => {
          const points = room.polygon.map((p) => `${p.x},${p.z}`).join(' ');
          const cx =
            room.polygon.reduce((sum, p) => sum + p.x, 0) / Math.max(1, room.polygon.length);
          const cz =
            room.polygon.reduce((sum, p) => sum + p.z, 0) / Math.max(1, room.polygon.length);
          const isSelected = activeRoomId === room.id;
          const fill = room.color ?? '#D4AF7A';

          return (
            <g
              key={room.id}
              onClick={() => onSelectRoom(room)}
              className="cursor-pointer transition-opacity hover:opacity-100"
              opacity={isSelected ? 1 : 0.78}
            >
              <polygon
                points={points}
                fill={fill}
                fillOpacity={isSelected ? 0.35 : 0.16}
                stroke={isSelected ? '#F5F6F8' : fill}
                strokeWidth={isSelected ? 0.14 : 0.08}
              />
              <text
                x={cx}
                y={cz - 0.18}
                textAnchor="middle"
                fontSize="0.46"
                fontWeight="700"
                fill="#F5F6F8"
              >
                {room.name}
              </text>
              <text
                x={cx}
                y={cz + 0.42}
                textAnchor="middle"
                fontSize="0.38"
                fill="#CBD5E1"
              >
                {room.area_m2.toFixed(1)} m²
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
