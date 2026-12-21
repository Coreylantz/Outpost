import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { VitePWA } from "vite-plugin-pwa";
import { visualizer } from "rollup-plugin-visualizer";
import { local } from "../../local.config.ts";

const host = local.app.hostname;
const proxy = { "/api": local.apiOrigin };
export default defineConfig({
  server: { host, port: Number(local.app.port), proxy, strictPort: true },
  preview: { host, port: local.previewPort, proxy, strictPort: true },
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png}"],
        navigateFallbackDenylist: [/^\/api\//],
      },
      manifest: {
        name: "Job Hunter",
        short_name: "Job Hunter",
        description: "Save and revisit job postings.",
        display: "standalone",
        start_url: "/",
        theme_color: "#20204c",
        background_color: "#fff8e8",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
    }),
    process.env.ANALYZE_BUNDLE === "1" &&
      visualizer({
        filename: fileURLToPath(new URL("../../dist/bundle.html", import.meta.url)),
        gzipSize: true,
      }),
  ],
});
