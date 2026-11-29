/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Publié sur GitHub Pages : https://tartexfumex.github.io/Pollen/
export default defineConfig({
  base: '/Pollen/',
  build: { chunkSizeWarningLimit: 1500 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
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
        // TensorFlow.js est gros : on l'autorise dans le précache pour que l'appli marche hors ligne dès la 1re visite.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [
          {
            // Poids du modèle COCO-SSD (lite_mobilenet_v2)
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
