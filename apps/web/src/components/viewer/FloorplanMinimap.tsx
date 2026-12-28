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
    <div className="w-72 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-3 shadow-2xl backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h3 className="text-xs font-semibold text-white">Plano 2D Interactivo</h3>
          <p className="text-[10px] text-slate-400">
            Total: {floorplan.total_area_m2.toFixed(1)} m² · clic para ir
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label="Cerrar plano"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <svg viewBox={viewBox} className="w-full rounded-xl bg-slate-950/90 p-1">
        {floorplan.rooms.map((room) => {
          const points = room.polygon.map((p) => `${p.x},${p.z}`).join(' ');
          const cx =
            room.polygon.reduce((sum, p) => sum + p.x, 0) / Math.max(1, room.polygon.length);
          const cz =
            room.polygon.reduce((sum, p) => sum + p.z, 0) / Math.max(1, room.polygon.length);
          const isSelected = activeRoomId === room.id;
          const fill = room.color ?? '#0ea5e9';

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
                fillOpacity={isSelected ? 0.38 : 0.18}
                stroke={isSelected ? '#ffffff' : fill}
                strokeWidth={isSelected ? 0.14 : 0.08}
              />
              <text
                x={cx}
                y={cz - 0.18}
                textAnchor="middle"
                fontSize="0.46"
                fontWeight="700"
                fill="#f8fafc"
              >
                {room.name}
              </text>
              <text
                x={cx}
                y={cz + 0.42}
                textAnchor="middle"
                fontSize="0.38"
                fill="#cbd5e1"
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
