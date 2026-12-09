import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

const commit = readFileSync(new URL('./core/NESTOPIA_COMMIT', import.meta.url), 'utf8').trim()

export default defineConfig({
  base: './',
  define: {
    __CORE_BUILD__: JSON.stringify(commit + '-glue1'),
  },
})
