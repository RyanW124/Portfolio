import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Lets phones on the home network use the dev server at http://192.168.1.215:3000 (dev only).
  allowedDevOrigins: ["192.168.1.215"],
  // Cross-origin isolation lets the cube solver's CPU fallback (onnxruntime-web WASM) use
  // several threads. Safe here because every asset is same-origin (next/font self-hosts the
  // fonts); an embed from another origin would need CORP/CORS headers to keep loading.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
        ],
      },
    ];
  },
};

export default nextConfig;
