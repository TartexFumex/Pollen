/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';

// Published on GitHub Pages: https://tartexfumex.github.io/Pollen/
export default defineConfig({
  base: '/Pollen/',
  // package.json is the only place where the version is written; Settings displays it.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { chunkSizeWarningLimit: 1500 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
      // A web app manifest has a single language: it stays in French (the app's first audience).
      // The app itself follows the browser language, or the choice made in Settings.
      manifest: {
        name: 'Pollen – distance de sécurité',
        short_name: 'Pollen',
        description:
          "Pollen, l'abeille copilote, estime ton temps d'écart avec la voiture de devant grâce à la caméra et au GPS du téléphone.",
        lang: 'fr',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'fullscreen',
        orientation: 'any',
        background_color: '#0F0F0F',
        theme_color: '#FFD60A',
        categories: ['navigation', 'utilities'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // TensorFlow.js is large: allow it in the precache so the app works offline from the first visit.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [
          {
            // COCO-SSD model weights (lite_mobilenet_v2)
            urlPattern: ({ url }) => url.hostname === 'storage.googleapis.com' || url.hostname === 'tfhub.dev' || url.hostname === 'www.kaggle.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'pollen-modele',
              expiration: { maxEntries: 40 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'pollen-polices',
              expiration: { maxEntries: 20 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
