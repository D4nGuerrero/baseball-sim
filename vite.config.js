import { copyFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { BASE_PATH } from './src/config/site.js'

// GitHub Pages has no file for a client route, so the first direct visit 404s.
// Serving a copy of the app as 404.html lets React Router handle that URL.
function githubPagesFallback() {
  let outDir = ''
  return {
    name: 'github-pages-spa-fallback',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html'))
      // Serve the /simulator alias as a real file so it returns 200 instead of the 404 fallback.
      mkdirSync(resolve(outDir, 'simulator'), { recursive: true })
      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, 'simulator', 'index.html'))
    },
  }
}

// Single source of truth for the public path: src/config/site.js
const base = BASE_PATH

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.ico', 'favicon.svg', 'favicon-32.png', 'icons/*.png'],
      manifest: {
        id: base,
        name: 'Baseball Sim',
        short_name: 'Baseball Sim',
        description: 'Play at the plate, watch the defense or fast-forward a game.',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        scope: base,
        start_url: base,
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/maskable_icon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globIgnores: ['**/pa/**'],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,webmanifest,wasm,mp3,wav}'],
        navigateFallback: 'index.html',
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /\/pa\/\d+\.mp3$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'park-pa', expiration: { maxEntries: 60 } },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
    githubPagesFallback(),
  ],
})
