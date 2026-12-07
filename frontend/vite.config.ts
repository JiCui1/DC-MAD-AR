/// <reference types="vitest/config" />

import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// In dev, serve the AR viewer for /v/:slug just like the Go server does in production.
const viewerRoute: Plugin = {
  name: "reflect-viewer-route",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url?.startsWith("/v/")) req.url = "/viewer.html";
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), viewerRoute],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:8080" },
  },
  build: {
    // The lazily loaded editor chunk carries three.js (~1 MB); everything else is small.
    chunkSizeWarningLimit: 1200,
    rolldownOptions: { input: { main: "index.html", viewer: "viewer.html" } },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
    css: false,
  },
});
