import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Habilita "use cache" / cacheLife / cacheTag (caché de las APIs de Meta y GHL).
  cacheComponents: true,
  partialPrefetching: true,
  reactStrictMode: true,
  poweredByHeader: false,
  // La app vive dentro del repo del sitio: su raíz es esta carpeta, no la del repo.
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // Sin referer hacia otros sitios (las miniaturas de Meta además usan referrerPolicy="no-referrer").
          // No usar "no-referrer": haría que los POST lleven Origin: null y Next rechace las server actions.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
