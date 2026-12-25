import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  experimental: {
    // Next.js 16.4.6: a dev server restarted on this cache reloads open pages endlessly.
    turbopackFileSystemCacheForDev: false,
    serverActions: {
      bodySizeLimit: "4200kb",
    },
  },
}

export default nextConfig
