import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@inmo3d/shared'],
  reactStrictMode: true,
};

export default nextConfig;
