import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'framework', test: /node_modules\/(?:@vue|vue|vue-router|pinia)\// },
            { name: 'motion', test: /node_modules\/gsap\// },
            // The on-device image search engine is loaded only on demand.
            { name: 'tf-webgl', test: /@tensorflow\/tfjs-backend-webgl\// },
            { name: 'tf-cpu', test: /@tensorflow\/tfjs-backend-cpu\// },
            { name: 'tf-core', test: /@tensorflow\/tfjs-core\// },
            { name: 'tf-model', test: /@tensorflow(?:-models)?\// }
          ]
        }
      }
    }
  },
  resolve: {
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
    allowedHosts: ['petlife.20050129.xyz'],
    port: 5173,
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
