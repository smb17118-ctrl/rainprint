import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    watch: {
      ignored: ['**/.venv/**', '**/.tools/**', '**/.agent/**', '**/.cache/**', '**/submission/**'],
    },
  },
  preview: { host: '127.0.0.1' },
  build: { target: 'es2022', chunkSizeWarningLimit: 680 },
  worker: { format: 'es' },
})
