import { Suspense } from 'react';
import { TourViewerShell } from '@/components/viewer/TourViewerShell';

export default async function ViewerPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-screen items-center justify-center bg-slate-950 text-sm text-slate-300">
          Cargando recorrido 3D...
        </div>
      }
    >
      <TourViewerShell slug={slug} isDemo={slug === 'demo'} />
    </Suspense>
  );
}
