import { cp } from 'node:fs/promises'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  publicDir: '../public',
  build: { copyPublicDir: false },
  plugins: [vue(), {
    name: 'catalog-images',
    apply: 'build',
    async writeBundle({ dir }) {
      // Keep seed URLs identical across origins without copying the model or the shop worker.
      for (const item of ['images', 'favicon.svg']) {
        await cp(new URL('../public/' + item, import.meta.url), join(dir, item), { recursive: true })
      }
    }
  }],
  resolve: {
    dedupe: ['vue', 'vue-router'],
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/tests/**/*.test.js']
  },
  server: {
    port: 5174,
    fs: {
      allow: ['.', '../src/lib/storeTime.js', '../src/lib/catalogImage.js', '../src/shared', '../src/content/catalog.js']
        .map(path => fileURLToPath(new URL(path, import.meta.url)))
    },
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true
      },
      '/uploads': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true
      }
    }
  }
})
