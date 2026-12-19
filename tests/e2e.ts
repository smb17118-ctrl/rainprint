import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { launch } from '../scripts/browser.ts'
import { localServer } from '../scripts/preview.ts'
import { live } from '../src/data.ts'
import type { Page } from 'playwright'

const remote = process.argv.includes('--live')
const trial = process.argv.includes('--trial')
const quick = process.argv.includes('--quick')
const expected = process.argv.find((arg) => arg.startsWith('--revision='))?.slice('--revision='.length)
if (expected !== undefined) assert.match(expected, /^[0-9a-f]{40}$/, 'Pass the full commit SHA')
let servedRevision: string | null | undefined
const scored = existsSync('results/validation.json')
const server = remote ? null : await localServer(),
  url = server?.url ?? live
const root = 'test-results/' + (remote ? 'live' : 'local') + '/'
mkdirSync(root, { recursive: true })
const errors: string[] = [],
  checks: unknown[] = []
function watch(page: Page) {
  page.on('pageerror', (error) => {
    errors.push(error.message)
    console.error(error)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (m.type() === 'error' || m.type() === 'warning') console.log(m.type(), m.text().slice(0, 600))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
}
async function inspect(page: Page, name: string, query = '') {
  watch(page)
  const started = performance.now()
  await page.goto(url + query, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#app[data-ready]', { timeout: 30000 })
  const elapsed = Math.round(performance.now() - started)
  const revision = await page.evaluate(
    () => document.querySelector<HTMLMetaElement>('meta[name="rainprint-revision"]')?.content ?? null,
  )
  if (revision !== null) assert.match(revision, /^[0-9a-f]{40}$/)
  if (expected !== undefined) assert.equal(revision, expected, 'Page serves a different build')
  if (servedRevision !== undefined) assert.equal(revision, servedRevision, 'Mixed releases')
  servedRevision = revision
  const mode = await page.locator('#app').getAttribute('data-mode')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await page.screenshot({ path: root + name + '.png' })
  const viewport = await page.evaluate(() => [window.innerWidth, window.innerHeight])
  const peak = await page.locator('.peaks strong').first().innerText()
  const size = await page.locator('#scene').boundingBox()
  assert(peak.includes('46.14'))
  assert(size && size.height > 240 && size.width >= 380)
  assert.equal(await page.locator('.marker.selected:visible').count(), 1)
  assert(await page.locator('#tour').isEnabled())
  assert.equal(await page.locator('#detail').evaluate((e) => e.scrollWidth - e.clientWidth), 0)
  console.log(name, mode, elapsed + ' ms', peak)
  checks.push({ name, elapsed, mode, viewport, peak })
  return mode
}
async function interact(page: Page) {
  const scrub = page.locator('#scrub')
  await page.locator('#play').click()
  await scrub.focus()
  await scrub.press('Home')
  assert.equal(Number(await scrub.inputValue()), 0)
  await scrub.press('End')
  assert(Number(await scrub.inputValue()) >= 60)
  await page.locator('#units').click()
  assert((await page.locator('.peaks').innerText()).includes('cm'))
  await page.locator('#units').click()
  await page.locator('#switch-sensor').click()
  await page.locator('dialog [data-site="1"]').click()
  assert((await page.locator('.peaks').innerText()).includes('32.09'))
  await page.locator('#evidence').click()
  await page.locator('#scorecard').click()
  assert((await page.locator('dialog').innerText()).includes('G1'))
  await page.locator('#close').click()
  await page.locator('#tab-trace').click()
}
// Observe the real clock and require each chapter to render its evidence.
async function watchTour(page: Page, name: string) {
  const ready = [
    '.marker.selected',
    '.marker.selected',
    '#origins:visible',
    '#comparison:visible',
    scored ? '.study .graph' : '.graph',
    '#tour-drawing svg',
  ]
  const chapters = []
  const control = page.locator('#tour')
  const started = performance.now()
  await control.click()
  for (const [i, selector] of ready.entries()) {
    const stage = page.locator('#app[data-stage="' + i + '"]')
    await stage.waitFor({ timeout: 20000 })
    await stage.locator(selector).first().waitFor({ timeout: 9000 })
    if (i === 2) await stage.locator('.ranked').first().waitFor({ timeout: 7000 })
    if (i === 3) await stage.locator('.pair-summary').first().waitFor({ timeout: 7000 })
    if (i === 4 && scored)
      assert.equal(
        await stage.locator('[data-score="withheld"]').first().getAttribute('aria-pressed'),
        'true',
      )
    // Allow the storm, the amber paths and the divider to move into view.
    await page.waitForTimeout(i === 2 ? 2500 : 1250)
    const title = await stage.locator('#tour-card h3').innerText({ timeout: 4000 })
    const at = Math.round((performance.now() - started) / 100) / 10
    const file = name + '-tour-' + (i + 1) + '.png'
    await page.screenshot({ path: root + file })
    assert(await stage.isVisible(), 'Missed a chapter during automatic playback')
    chapters.push({ at, title, file })
  }
  await page.waitForSelector('#tour-card[hidden]', { state: 'attached', timeout: 12000 })
  const duration = (performance.now() - started) / 1000
  console.log(name, 'Tour', duration.toFixed(1) + ' s', chapters.length, 'chapters')
  assert(duration >= 59 && duration <= 76)
  assert.equal(await control.getAttribute('aria-pressed'), 'false')
  checks.push({ name, tour: 'completed', duration, chapters })
}
async function trySolve(page: Page, name: string) {
  await page.locator('#tab-fix').click()
  await page.locator('[data-tool="drains"]').click()
  const t = performance.now()
  await page.locator('#solve').click()
  await page.waitForSelector('#comparison:visible', { timeout: 150000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: root + name + '-comparison.png' })
  const result = await page.locator('#detail').innerText()
  const engine = /Preview engine\s+(GPU|Worker)/i.exec(result)?.[1]
  assert(engine)
  if (name === 'worker') assert.equal(engine, 'Worker')
  const elapsed = Math.round(performance.now() - t)
  checks.push({ preview: name, engine, elapsed })
  console.log(name + ' solve', engine, elapsed + ' ms')
  await page.locator('#clear').click()
}
try {
  const browser = await launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await inspect(page, 'desktop')
    const m0 = await page.locator('#scrub').inputValue()
    await page.waitForTimeout(700)
    assert.notEqual(await page.locator('#scrub').inputValue(), m0)
    await interact(page)
    if (trial) await trySolve(page, 'desktop')
    if (!quick) await watchTour(page, 'desktop')
    await page.close()
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    await inspect(phone, 'mobile')
    await interact(phone)
    await phone.locator('#tour').click()
    await phone.locator('#next').click()
    await phone.locator('#skip').click()
    assert(await phone.locator('#tour-card').isHidden())
    if (!quick) await watchTour(phone, 'mobile')
    await phone.close()
    if (trial) {
      const worker = await browser.newPage({ viewport: { width: 1440, height: 900 } })
      await inspect(worker, 'worker', '?worker=1&still=1')
      await trySolve(worker, 'worker')
      await worker.close()
    }
  } finally {
    await browser.close()
  }
  const fallback = await launch(undefined, ['--disable-webgl'])
  try {
    const page = await fallback.newPage({ viewport: { width: 1440, height: 900 } })
    assert.equal(await inspect(page, 'no-webgl'), 'flat')
    await page.locator('#tab-prove').click()
    assert(await page.locator('.graph').isVisible())
    if (!quick) await watchTour(page, 'no-webgl')
  } finally {
    await fallback.close()
  }
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  await server?.close()
  writeFileSync(
    root + 'browser.json',
    JSON.stringify(
      { url, revision: servedRevision, checkedAt: new Date().toISOString(), checks, errors },
      null,
      2,
    ) + '\n',
  )
}
