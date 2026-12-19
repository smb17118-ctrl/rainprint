import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { launch } from '../scripts/browser.ts'
import type { compare } from './gpu-browser.ts'
const factor = Number(process.argv[2] ?? 4)
if (![1, 2, 4, 8].includes(factor)) throw new Error('Bad factor')
const independent = process.argv.includes('--adaptive')
const inlets = process.argv.includes('--inlets')
const path = '.cache/gate/' + factor + (inlets ? '-L1' : '') + '/'
const server = await createServer({
  configFile: false,
  base: '/',
  cacheDir: '.cache/gpu-vite',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  // All dependencies in this browser test are ESM. Avoid replacing an
  // optimizer cache another verify run or a dev server may still be using.
  optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [
    {
      name: 'gate-inputs',
      configureServer(s) {
        s.middlewares.use((req, res, next) => {
          if (req.url === '/gate') {
            res.setHeader('content-type', 'text/html')
            res.end(
              '<!DOCTYPE html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="module" src="/tests/gpu-browser.ts"></script>',
            )
          } else if (
            req.url &&
            ['/reference/cpu.json', '/reference/max.bin', '/reference/schedule.json'].includes(req.url)
          )
            res.end(readFileSync(path + req.url.slice(11)))
          else next()
        })
      },
    },
  ],
})
try {
  await server.listen()
  const browser = await launch()
  try {
    const page = await browser.newPage()
    const errors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error') {
        console.error(m.text())
        errors.push(m.text())
      }
    })
    page.on('pageerror', (e) => {
      console.error(e)
      errors.push(String(e))
    })
    await page.goto(server.resolvedUrls!.local[0] + 'gate')
    await page.waitForFunction(
      () => typeof (window as unknown as { compare: typeof compare }).compare === 'function',
    )
    const result = await page.evaluate(
      async ([factor, independent]) =>
        (window as unknown as { compare: typeof compare }).compare(factor, independent),
      [factor, independent] as const,
    )
    console.log('G1', JSON.stringify(result))
    assert.equal(errors.length, 0)
    writeFileSync(path + 'gpu.json', JSON.stringify(result, null, 2) + '\n')
    assert(result.pass, 'G1 failed')
    if (process.argv.includes('--record'))
      writeFileSync(
        'results/' +
          (factor === 4 ? 'gpu' : 'gpu-' + result.dx + 'm') +
          (inlets ? '-l1' : '') +
          (independent && factor === 1 ? '-adaptive' : '') +
          '.json',
        JSON.stringify(result, null, 2) + '\n',
      )
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
