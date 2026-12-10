import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

const commit = readFileSync(new URL('./core/NESTOPIA_COMMIT', import.meta.url), 'utf8').trim()

export default defineConfig({
  base: './',
  define: {
    __CORE_BUILD__: JSON.stringify(commit + '-glue1'),
    __BUILD_TIME__: JSON.stringify(new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm,png,webmanifest,ttf}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        // 같은 사이트의 /spike/(HD 시험판)는 이 앱의 index.html로 바꿔치지 않는다
        navigateFallbackDenylist: [/\/spike\//],
      },
      manifest: {
        name: '격신 프리저 2',
        short_name: '격신프리저2',
        lang: 'ko',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
})
