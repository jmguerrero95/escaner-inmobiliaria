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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0D]/85 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#111319] shadow-architectural"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#D4AF7A]">
              Fotografía HD de detalle
            </span>
            <h3 className="mt-0.5 text-base font-semibold text-white">{hotspot.label}</h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#8891A5] transition hover:bg-white/10 hover:text-white"
            aria-label="Cerrar detalle"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="bg-[#090A0D]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={hotspot.url}
            alt={hotspot.label}
            className="max-h-[60vh] w-full object-contain"
          />
        </div>
        {hotspot.description && (
          <p className="border-t border-white/[0.06] px-5 py-3.5 text-sm text-[#9BA3B4]">
            {hotspot.description}
          </p>
        )}
      </div>
    </div>
  );
}
