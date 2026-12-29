import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'INMO3D — Gemelos Digitales 3D para Inmobiliarias',
  description:
    'Plataforma inmobiliaria profesional de escaneo espacial 3D, planos métricos exactos y tours interactivos marca blanca.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#090A0D] font-sans text-[#F5F6F8] antialiased selection:bg-[#D4AF7A]/30 selection:text-[#F0DAB6]">
        {children}
      </body>
    </html>
  );
}
