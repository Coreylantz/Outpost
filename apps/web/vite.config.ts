import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { apiPort } from "@job-hunter/contracts";

const host = "127.0.0.1";
const proxy = { "/api": "http://" + host + ":" + apiPort };
export default defineConfig({
  define: { "process.env.JOB_HUNTER_API_PORT": JSON.stringify(String(apiPort)) },
  server: { host, proxy, strictPort: true },
  preview: { host, proxy, strictPort: true },
  plugins: [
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
  ],
});
