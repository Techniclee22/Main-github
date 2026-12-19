import type { NextConfig } from "next";

const isolationHeaders = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
];

const nextConfig: NextConfig = {
  // Cross-origin isolation lets onnxruntime-web run Kokoro on several WASM threads.
  // Tesseract worker/core/traineddata are served same-origin from /tesseract.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: isolationHeaders,
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
