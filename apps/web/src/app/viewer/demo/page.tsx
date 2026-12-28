import { Suspense } from 'react';
import { TourViewerShell } from '@/components/viewer/TourViewerShell';

export default function DemoViewerPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-screen items-center justify-center bg-slate-950 text-sm text-slate-300">
          Inicializando escena 3D demo...
        </div>
      }
    >
      <TourViewerShell isDemo />
    </Suspense>
  );
}
