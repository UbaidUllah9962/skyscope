import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: process.env.CODEX_PREVIEW_HOST
    ? [process.env.CODEX_PREVIEW_HOST]
    : [],
};
export default nextConfig;
