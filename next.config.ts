import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/**
 * Side quests with a write-up page (content/side-quests/*.mdx). One that used to be an experiment
 * keeps its old /experiments/<slug> address working through a permanent redirect.
 */
const sideQuestSlugs = (() => {
  const dir = path.join(process.cwd(), "content", "side-quests");
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".mdx") && !f.startsWith("_")).map((f) => f.replace(/\.mdx$/, "")) : [];
})();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Lets phones on the home network use the dev server at http://192.168.1.215:3000 (dev only).
  allowedDevOrigins: ["192.168.1.215"],
  // These run per request and read content/ at run time (the experiment pages are prerendered,
  // so nothing else traces it): /api/track checks page keys, /admin lists reports and links.
  outputFileTracingIncludes: {
    "/api/track": ["./content/**/*"],
    "/admin": ["./content/**/*"],
  },
  async redirects() {
    return sideQuestSlugs.map((slug) => ({ source: `/experiments/${slug}`, destination: `/side-quests/${slug}`, permanent: true }));
  },
  // Cross-origin isolation lets the cube solver's CPU fallback (onnxruntime-web WASM) use
  // several threads. Safe here because every asset is same-origin (next/font self-hosts the
  // fonts); an embed from another origin would need CORP/CORS headers to keep loading.
  // The résumé lives in Vercel Blob (store "portfolio-files"), not in git or the deploy, so
  // deploys from GitHub still serve it. This keeps the short /Ryan_Wong_Resume.pdf address
  // (site.config `resume`). To update it: `npm run resume [-- path/to/new.pdf]`.
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/Ryan_Wong_Resume.pdf",
          destination: "https://jjefuzfn66yfgovv.public.blob.vercel-storage.com/Ryan_Wong_Resume.pdf",
        },
        // Project reports (PDFs) in the same Blob store, under reports/, e.g. /reports/RegMem_report.pdf.
        {
          source: "/reports/:file",
          destination: "https://jjefuzfn66yfgovv.public.blob.vercel-storage.com/reports/:file",
        },
        // Anime cover art for the recommender demo, proxied so it is same-origin: the COEP
        // header set in headers() below blocks <img> from cdn.myanimelist.net, which sends no CORP header.
        {
          source: "/mal-img/:path*",
          destination: "https://cdn.myanimelist.net/images/anime/:path*",
        },
      ],
    };
  },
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
