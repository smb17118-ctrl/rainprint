/** An event without a stored path archive must still answer a point query.
 * Seek while the worker runs, change tabs, then make a new selection and
 * check that an earlier promise cannot overwrite the fresh answer. */
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'

const outDir = process.argv[2] ?? 'dist'
const id = process.argv[3] ?? '2026-09-27'
const target = 'test-results/trace'
mkdirSync(target, { recursive: true })
const server = await preview({ build: { outDir }, preview: { port: 0, host: '127.0.0.1' } })
const browser = await launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1060, height: 780 },
    reducedMotion: 'reduce',
  })
  const errors: string[] = []
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const get = (s: string) => page.locator(s).first()
  const click = async (s: string) => await get(s).click()
  await page.goto(server.resolvedUrls!.local[0] + '?still=1&flat=1')
  await page.waitForSelector('#app[data-ready]')
  await click('#storm-button')
  await click('dialog [data-storm="' + id + '"]')
  await page.waitForSelector('#start-trace:has-text("Trace in this browser")')
  const setTime = (n: number) =>
    get('#scrub').evaluate((el, t) => {
      ;(el as HTMLInputElement).value = String(t)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, n)
  const ask = async (n: number) => {
    await setTime(n)
    await get('#scene').press('Enter')
    await page.waitForSelector('#trace-status:visible')
  }
  await ask(50)
  await setTime(2)
  await page.waitForSelector('#start-trace')
  assert((await get('#trace-status').count()) === 0)
  await ask(40)
  await click('#tab-prove')
  await click('#tab-trace')
  await page.waitForSelector('#start-trace')
  await ask(5)
  await page.waitForSelector('.trace-result')
  assert.match(await get('#detail').innerText(), /Independent 32 m run/)
  assert.equal(await page.locator('[data-lens]').count(), 0)
  assert.equal(await get('#scrub').inputValue(), '5')
  await page.screenshot({ path: target + '/worker-only.png' })
  await setTime(6)
  await page.waitForSelector('#start-trace')
  await page.waitForSelector('#origins[hidden]', { state: 'attached' })
  assert.deepEqual(errors, [])
  console.log('Point trace on', id, 'passed cancellation, tab release, fresh replay and next seek')
} finally {
  await browser.close()
  await server.close()
}
