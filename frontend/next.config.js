/** @type {import('next').NextConfig} */
const nextConfig = {
  compress: true,
  images: {
    unoptimized: false,
    remotePatterns: [
      // Local backend (legacy proxied URLs)
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '5000',
        pathname: '/api/media/**',
      },
      // FIX: Supabase Storage — direct public URLs (e.g. https://xxxx.supabase.co/storage/v1/object/public/...)
      // Required because next/image blocks all external domains by default.
      // Note: We've switched media components to use plain <img> tags instead,
      // but this entry is kept so next/image works if re-introduced anywhere.
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        port: '',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
};

module.exports = nextConfig;