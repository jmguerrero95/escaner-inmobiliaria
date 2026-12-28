import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'INMO3D — Plataforma SaaS de Gemelos Digitales 3D',
  description:
    'Arquitectura Multi-Tenant con enrutamiento dinámico de proveedores S3/GPU/IA y migración en modo espejo.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
