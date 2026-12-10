import type { NextConfig } from "next";

// El frontend llama siempre a /api/* (mismo origen) y Next lo reenvía al backend FastAPI.
const backend = process.env.BACKEND_URL ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
