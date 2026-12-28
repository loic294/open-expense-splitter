import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import tailwindcss from "@tailwindcss/vite";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [
    {
      name: "pre-render-preferences",
      async transformIndexHtml(html) {
        const result = await build({
          entryPoints: [fileURLToPath(new URL("./src/bootstrap.ts", import.meta.url))],
          bundle: true, write: false, format: "iife", minify: true, target: "es2020",
        });
        const release = /^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA || "") ? process.env.GITHUB_SHA : "unversioned";
        return {
          html: html.replace('data-release="unversioned"', `data-release="${release}"`),
          tags: [{ tag: "script", children: result.outputFiles[0].text, injectTo: "head-prepend" }],
        };
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.svg", "favicon.png", "apple-touch-icon.png"],
      devOptions: {
        enabled: false,
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg,ico,woff2}"],
        globIgnores: ["docs/**"],
        navigateFallbackDenylist: [
          /^\/docs(?:\/|$)/,
          /^\/api(?:\/|$)/,
          /^\/\.well-known\/oauth-protected-resource(?:\/|$)/,
        ],
        cleanupOutdatedCaches: true,
      },
      manifest: {
        name: "Open Expense Splitter",
        short_name: "Expense Splitter",
        description: "Split and track shared expenses across groups.",
        theme_color: "#f5f6f6",
        background_color: "#f5f6f6",
        display: "standalone",
        start_url: "/",
        scope: "/",
        icons: [
          {
            src: "pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "pwa-maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
    }),
  ],
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
});
