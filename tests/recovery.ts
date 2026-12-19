/** Local failure injection only. Never make the public site a test target. */
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
import type { Page } from 'playwright'
import { launch } from '../scripts/browser.ts'
import { localServer } from '../scripts/preview.ts'

const out = 'test-results/recovery/'
mkdirSync(out, { recursive: true })
const server = await localServer()
const browser = await launch()
const failed = { status: 503, contentType: 'text/plain', body: 'Unavailable' }
const issues: string[] = []
const open = async (width = 1440) => {
  const page = await browser.newPage({
    viewport: { width, height: width === 1440 ? 900 : 844 },
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(30000)
  page.on('pageerror', (error) => issues.push(error.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource:.*503/.test(m.text())) issues.push(m.text())
  })
  return page
}
function deferred() {
  let resume!: () => void
  const promise = new Promise<void>((r) => (resume = r))
  return { promise, resume }
}
async function snapshot(page: Page, name: string) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: out + name + '.png' })
  assert.deepEqual(issues, [])
}
async function flat(page: Page) {
  await page.waitForSelector('#app[data-ready][data-mode=flat]')
  assert.equal(await page.locator('#scene').count(), 1)
  const colors = await page.locator('canvas#scene').evaluate((node: HTMLCanvasElement) => {
    const ctx = node.getContext('2d')
    if (!ctx) return 0
    const pixels = ctx.getImageData(0, 0, node.width, node.height).data
    const set = new Set<number>()
    for (let i = 0; i < pixels.length; i += 4 * 27)
      set.add(pixels[i] * 65536 + pixels[i + 1] * 256 + pixels[i + 2])
    return set.size
  })
  assert(colors > 6, 'Fallback has no visible terrain')
}
async function lose(page: Page) {
  const scene = page.locator('#scene')
  await scene.focus()
  assert(
    await scene.evaluate((node: HTMLCanvasElement) => {
      const ext = node.getContext('webgl2')?.getExtension('WEBGL_lose_context')
      ext?.loseContext()
      return !!ext
    }),
    'Requires WEBGL_lose_context on a local test renderer',
  )
  await flat(page)
  assert(await scene.evaluate((n) => document.activeElement === n), 'Keyboard target was lost')
  await scene.press('ArrowRight')
}
try {
  for (const [width, entry] of [
    [1440, 'plan'],
    [390, 'trace'],
  ] as const) {
    const p = await open(width)
    await p.goto(server.url + '?show=' + entry)
    const marker = entry === 'plan' ? '.pair-summary' : '.trace-result'
    await p.waitForSelector(marker)
    await p.locator('#units').click()
    const before = await p.locator(marker).innerText()
    const minute = await p.locator('#scrub').inputValue()
    await lose(p)
    assert.equal(await p.locator(marker).innerText(), before)
    assert.equal(await p.locator('#scrub').inputValue(), minute)
    assert(await p.locator('#app.metric').count())
    await snapshot(p, 'loss-' + width)
    if (entry === 'plan') {
      await p.locator('#open-report').click()
      await p.waitForSelector('#print-report:enabled')
      await p.keyboard.press('Escape')
      await p.locator('#end-pair').click()
      await p.locator('[data-tool=drains]').click()
      assert.match(await p.locator('#detail').innerText(), /Worker/i)
    } else {
      await p.locator('#source-table').click()
      await p.waitForSelector('#sample-check')
      await p.keyboard.press('Escape')
      await p.locator('#scrub').press('ArrowLeft')
      assert.notEqual(await p.locator('#scrub').inputValue(), minute)
    }
    await p.close()
    console.log(width, 'Loss recovered with the selected time, units, focus and', entry)
  }
  {
    const p = await open()
    await p.goto(server.url + '?still=1')
    await p.locator('#app[data-ready]').waitFor()
    await p.locator('#tab-fix').click()
    await p.locator('[data-tool=paint]').click()
    await p.locator('#brush').selectOption('garden')
    await p.locator('[data-radius="24"]').click()
    const box = (await p.locator('#scene').boundingBox())!
    const x = box.x + (box.width - 402) / 2,
      y = box.y + box.height * 0.465
    await p.mouse.move(x - 38, y - 9)
    await p.mouse.down()
    await p.mouse.move(x + 45, y + 15, { steps: 9 })
    await p.mouse.up()
    if (await p.locator('#test-paint').isDisabled()) {
      await p.locator('#brush').selectOption('green')
      await p.locator('#scene').press('Enter')
    }
    assert(await p.locator('#test-paint').isEnabled())
    const cost = await p.locator('#paint-cost').textContent()
    await lose(p)
    assert.equal(await p.locator('#paint-cost').textContent(), cost)
    assert(await p.locator('#test-paint').isEnabled())
    await p.locator('#clear-paint').click()
    assert(await p.locator('#test-paint').isDisabled())
    await p.close()
    console.log('Painted work and editing survive graphics loss')
  }
  {
    const p = await open()
    const hold = deferred()
    let attempts = 0
    await p.route('**/scene-*.js', async (route) => {
      attempts++
      await route.fulfill(failed)
    })
    await p.route('**/grid.gz', async (r) => {
      await hold.promise
      await r.continue()
    })
    await p.goto(server.url + '?show=prove', { waitUntil: 'domcontentloaded' })
    await p.locator('#opening-view .peaks').waitFor()
    hold.resume()
    await flat(p)
    assert(attempts > 0)
    await p.waitForSelector('#tab-prove[aria-selected=true]')
    await snapshot(p, 'scene')
    await p.close()
    console.log('Scene chunk unavailable, evidence link opens on the flat map')
  }
  {
    const p = await open(390)
    const hold = deferred()
    await p.route(
      '**/grid.gz',
      async (r) => {
        await hold.promise
        await r.fulfill(failed)
      },
      { times: 1 },
    )
    await p.goto(server.url + '?show=tour', { waitUntil: 'domcontentloaded' })
    await p.locator('#opening-view .peaks').waitFor()
    const peaks = await p.locator('#opening-view .peaks').innerText()
    hold.resume()
    await p.waitForSelector('#retry-opening:focus')
    assert.equal(await p.locator('#boot .peaks').innerText(), peaks)
    assert.equal(await p.locator('#app[data-ready]').count(), 0)
    await snapshot(p, 'retry')
    await p.keyboard.press('Enter')
    await p.waitForSelector('#app[data-ready][data-stage="0"]')
    await p.locator('#skip').click()
    await p.close()
    console.log('Retry retains the requested entry and shows prior observations only when available')
  }
  {
    const p = await open()
    await p.route('**/plans.gz', (r) => r.fulfill(failed))
    await p.goto(server.url + '?show=plan')
    await p.waitForSelector('#retry-design')
    assert.equal(await p.locator('.pair-summary').count(), 0)
    await p.unroute('**/plans.gz')
    await p.locator('#retry-design').click()
    await p.waitForSelector('#auto-design')
    await p.locator('[data-plan=showcase]').click()
    await p.waitForSelector('.pair-summary')
    await p.close()
    console.log('Unavailable design data produces a retry, then a verified comparison')
  }
  for (const reject of [false, true]) {
    const p = await open()
    const hold = deferred()
    const pattern = '**/base-2026-08-20.gz'
    await p.route(pattern, async (r) => {
      await hold.promise
      if (reject) await r.fulfill(failed)
      else await r.continue()
    })
    await p.goto(server.url + '?still=1')
    await p.waitForSelector('#app[data-ready]')
    const label = await p.locator('#storm-button b').textContent()
    const waiting = p.waitForRequest(pattern)
    await p.locator('#storm-button').click()
    await p.locator('dialog [data-storm="2026-08-20"]').click()
    const pending = await waiting
    await p.locator('#tour').click()
    await p.waitForSelector('#app[data-stage="0"]')
    await p.locator('#tour-pause').click()
    hold.resume()
    const response = await pending.response()
    assert(response)
    await response.finished()
    await p.waitForTimeout(500)
    assert.equal(await p.locator('#storm-button b').textContent(), label)
    assert(await p.locator('#map-hint').isHidden())
    assert(await p.locator('#app[data-stage="0"]').count())
    await p.close()
    console.log('Stale', reject ? 'failure' : 'success', 'cannot replace the tour')
  }
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
  await server.close()
}
