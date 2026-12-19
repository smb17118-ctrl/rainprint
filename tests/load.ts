import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { chromium, firefox, webkit } from 'playwright'
import { launch } from '../scripts/browser.ts'
import { localServer } from '../scripts/preview.ts'
import { live } from '../src/data.ts'
import { folder } from '../scripts/local-site.ts'

const arg = (label: string) => process.argv.find((s) => s.startsWith('--' + label + '='))?.split('=')[1]
const sessions = Number(arg('n') ?? 1)
const mbps = Number(arg('mbps') ?? 0),
  latency = Number(arg('latency') ?? 25)
const remote = process.argv.includes('--live')
const name = arg('name') ?? (remote ? 'live' : 'local')
assert(/^[a-z0-9_-]+$/i.test(name))
const engine = arg('engine') ?? 'chromium'
assert(engine === 'chromium' || engine === 'firefox' || engine === 'webkit')
assert(engine === 'chromium' || !mbps, 'Network emulation requires Chromium')
const server = remote ? null : await localServer()
const browser = await launch({ chromium, firefox, webkit }[engine])
const trials = []
const out = 'test-results/load/'
mkdirSync(out, { recursive: true })
try {
  for (const [width, height, mode] of [
    [1440, 900, 'desktop'],
    [390, 844, 'phone'],
    [1440, 900, 'flat'],
  ] as const) {
    if (process.argv.includes('--desktop') && mode !== 'desktop') continue
    for (let i = 0; i < sessions; i++) {
      const page = await browser.newPage({ viewport: { width, height } })
      page.setDefaultTimeout(90000)
      const errors: string[] = []
      page.on('response', (r) => {
        if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
      })
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      if (mbps > 0) {
        const session = await page.context().newCDPSession(page)
        await session.send('Network.enable')
        await session.send('Network.emulateNetworkConditions', {
          offline: false,
          latency,
          downloadThroughput: mbps * 125000,
          uploadThroughput: (mbps * 125000) / 4,
        })
      }
      await page.addInitScript(() => {
        const target = new MutationObserver(() => {
          if (document.querySelector('#app[data-ready]')) {
            target.disconnect()
            performance.mark('controls')
            requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('presented')))
          }
        })
        target.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-ready'] })
      })
      if (process.argv.includes('--no-stream'))
        await page.addInitScript(() => {
          Object.defineProperty(window, 'DecompressionStream', { value: undefined })
        })
      await page.goto((server?.url ?? live) + (mode === 'flat' ? '?flat=1' : ''), {
        waitUntil: 'domcontentloaded',
      })
      await page.waitForFunction(() => performance.getEntriesByName('presented').length > 0)
      const sample = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
        const ms = Math.round
        const marks = Object.fromEntries(
          performance.getEntriesByType('mark').map((e) => [e.name, ms(e.startTime)]),
        )
        const assets = performance.getEntriesByType('resource').map((v) => {
          const e = v as PerformanceResourceTiming
          return {
            key: new URL(e.name).pathname.split('/').at(-1),
            start: ms(e.startTime),
            end: ms(e.responseEnd),
            bytes: e.encodedBodySize,
          }
        })
        return {
          mode: document.querySelector<HTMLElement>('#app')!.dataset.mode,
          ttfb: ms(nav.responseStart),
          marks,
          assets,
        }
      })
      for (const key of ['base-2026-05-20.gz', 'grid.gz', 'buildings.gz']) {
        assert.equal(sample.assets.filter((a) => a.key === key).length, 1, 'Load once: ' + key)
      }
      await page.locator('#units').click()
      await page.waitForFunction(() => document.querySelector('.peaks')?.textContent?.includes('cm'))
      assert.deepEqual(errors, [])
      if (i === 0) await page.screenshot({ path: out + name + '-' + mode + '.png' })
      trials.push({ width, height, ...sample })
      console.log(name, width, sample.mode, 'ttfb', sample.ttfb, 'ms', JSON.stringify(sample.marks))
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
const bytes = readdirSync(folder).reduce((n, k) => n + statSync(folder + k).size, 0)
const jsBytesGzip = readdirSync('dist/assets')
  .filter((f) => f.endsWith('.js'))
  .reduce((n, k) => n + gzipSync(readFileSync('dist/assets/' + k), { level: 9 }).length, 0)
const result = {
  url: remote ? live : 'local production preview',
  browser: engine,
  engine: browser.version(),
  stream: !process.argv.includes('--no-stream'),
  mbps: mbps || null,
  latency: mbps ? latency : null,
  bytes,
  jsBytesGzip,
  trials,
}
writeFileSync(out + name + '.json', JSON.stringify(result, null, 2) + '\n')
console.log('Scenario bytes', bytes, 'All JS gzip', jsBytesGzip)
assert(jsBytesGzip <= 1_500_000 && bytes <= 30_000_000)
