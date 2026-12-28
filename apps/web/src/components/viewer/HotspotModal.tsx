'use client';

import { X } from 'lucide-react';

export interface HotspotItem {
  id: string;
  label: string;
  url: string;
  description?: string;
}

export function HotspotModal({
  hotspot,
  onClose,
}: {
  hotspot: HotspotItem | null;
  onClose: () => void;
}) {
  if (!hotspot) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
              Hotspot HD de Detalle
            </span>
            <h3 className="text-base font-bold text-white">{hotspot.label}</h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar detalle"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="bg-slate-950">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={hotspot.url}
            alt={hotspot.label}
            className="max-h-[60vh] w-full object-contain"
          />
        </div>
        {hotspot.description && (
          <p className="px-5 py-3.5 text-sm text-slate-300">{hotspot.description}</p>
        )}
      </div>
    </div>
  );
}
