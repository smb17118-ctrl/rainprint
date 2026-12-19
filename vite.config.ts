import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
const packages = ['three', 'fflate', '@fontsource-variable/inter', '@fontsource/ibm-plex-mono']
export default defineConfig({
  plugins: [
    {
      name: 'rainprint-software-notices',
      apply: 'build',
      // A browser test can distinguish a new release from a cached Pages build.
      transformIndexHtml(html) {
        const sha = process.env.GITHUB_SHA
        if (!sha || !/^[0-9a-f]{40}$/.test(sha)) return html
        return [
          {
            tag: 'meta',
            attrs: { name: 'rainprint-revision', content: sha },
            injectTo: 'head' as const,
          },
        ]
      },
      generateBundle() {
        const source = packages
          .map((name) => name + '\n\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
          .join('\n\n')
        this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY.txt', source })
      },
    },
  ],
  base: './',
  server: {
    host: '127.0.0.1',
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.cache/**',
        '**/.agent/**',
        '**/.venv/**',
        '**/.tools/**',
        '**/submission/**',
      ],
    },
    watch: {
      ignored: ['**/.venv/**', '**/.tools/**', '**/.agent/**', '**/.cache/**', '**/submission/**'],
    },
  },
  preview: { host: '127.0.0.1' },
  build: { target: 'es2022', chunkSizeWarningLimit: 680 },
  worker: { format: 'es' },
})
