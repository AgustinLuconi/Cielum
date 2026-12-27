import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  base: './', // rutas relativas: sirve en GitHub Pages y dentro de Capacitor
  plugins: [
    react(),
    tailwindcss(),
    mode !== 'demo' && VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/*.png'],
      workbox: { importScripts: ['push-sw.js'], globPatterns: ['**/*.{js,css,html,png,woff2}'], globIgnores: ['**/*vietnamese*', '**/WeatherMap*', '**/maplibre*', 'push-sw.js'], maximumFileSizeToCacheInBytes: 1_000_000 },
      manifest: {
        id: './', name: 'Cielum', short_name: 'Cielum', lang: 'es-AR',
        description: 'Todos los datos del clima, hora por hora, para cualquier ciudad.',
        start_url: './', scope: './', display: 'standalone',
        background_color: '#97D0F4', theme_color: '#6DB8EC', categories: ['weather'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['{src,server}/**/*.test.ts'] },
}));
