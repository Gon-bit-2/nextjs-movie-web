import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    // Ưu tiên nén WebP thay vì AVIF để tăng tốc xử lý ảnh mới gấp 8-10 lần CPU khi cache lạnh
    formats: ['image/webp'],
    minimumCacheTTL: 2592000, // Lưu đệm ảnh đã tối ưu trong 30 ngày giảm tải CPU resize lặp lại
    deviceSizes: [640, 750, 828, 1080, 1280, 1536, 1920],
    imageSizes: [48, 96, 160, 200, 260, 320],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'phimimg.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'phimapi.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'image.tmdb.org',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        pathname: '/**',
      },
    ],
  },
  experimental: {
    optimizePackageImports: ['lucide-react', '@supabase/supabase-js'],
  },
};

export default nextConfig;
