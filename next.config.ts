import type { NextConfig } from "next";

// En GitHub Pages el sitio vive en /AjedrezCtrl; en local queda en la raíz.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

const nextConfig: NextConfig = {
  // Sitio 100% estático (carpeta `out/`) para GitHub Pages: todo el acceso a
  // datos pasa por Supabase desde el navegador.
  output: "export",
  trailingSlash: true,
  basePath,
  images: { unoptimized: true },
  allowedDevOrigins: ["192.168.100.10"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
