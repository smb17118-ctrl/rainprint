/** Real-data interaction tests for the two design paths and equal-cost control. */
import { mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'

const outDir = process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 'dist'
const testLive = process.argv.includes('--solve')
const full = process.argv.includes('--full')
const root = 'test-results/design/'
mkdirSync(root, { recursive: true })
const server = await preview({
  build: { outDir },
  preview: { port: 0, host: '127.0.0.1', open: false },
})
const browser = await launch()
try {
  for (const [width, height, flat] of [
    [1440, 900, false],
    [390, 844, false],
    [1060, 780, true],
  ] as const) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(120000)
    const errors: string[] = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.warn(e.stack)
    })
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    page.on('response', (e) => {
      if (e.status() >= 400) errors.push(e.url())
    })
    const el = (s: string) => page.locator(s).first()
    const click = (s: string) => el(s).click()
    const shot = async (name: string) => {
      await page.waitForTimeout(flat ? 550 : 330)
      await page.screenshot({ path: root + width + '-' + name + '.png' })
      for (const s of ['#detail', 'dialog[open] #dialog-body']) {
        const loc = el(s)
        if (await loc.count())
          assert(
            await loc.evaluate((n) => n.clientWidth + 1 >= n.scrollWidth),
            s + ' overflow in ' + name,
          )
      }
      assert.equal(errors.length, 0, errors.join('\n'))
    }
    const mobile = width < 760
    const expand = async (state: boolean) => {
      if (mobile && ((await el('#drawer').getAttribute('aria-expanded')) === 'true') !== state)
        await click('#drawer')
    }
    async function probeSensor() {
      const p = await el('.marker[data-site="0"]').evaluate((marker) => {
        const screen = document.getElementById('scene')!.getBoundingClientRect()
        const m = new DOMMatrix((marker as HTMLElement).style.transform)
        return { x: screen.left + m.e, y: screen.top + m.f }
      })
      await page.mouse.click(p.x, p.y)
    }
    const highlight = async () => {
      await page.waitForSelector('#comparison:visible')
      await expand(false)
      assert(await el('#division').isVisible(), 'split view expected')
      await click('#depth-change')
      await page.waitForSelector('.difference-key:visible')
      assert(await el('#division').isHidden())
      assert.match(await el('#legend').innerText(), /1\.2 in/)
      assert.equal(await el('#depth-change').innerText(), 'Back to split view')
      await shot('change')
      await el('#scene').press('Enter')
      await page.waitForSelector('#map-hint:visible')
      assert.match(await el('#map-hint').innerText(), /No water shown here|before → .+ with plan/)
      if (width === 1440) {
        await probeSensor()
        assert.match(await el('#map-hint').innerText(), /in before → .+ in with plan/)
      }
      await click('#units')
      assert(await el('#map-hint').isHidden())
      assert.match(await el('#legend').innerText(), /3\.0 cm/)
      const prior = await el('#scrub').inputValue()
      await el('#scrub').press('ArrowLeft')
      assert.notEqual(await el('#scrub').inputValue(), prior)
      assert(await el('#division').isHidden())
      await el('#scene').press('Enter')
      assert.match(await el('#map-hint').innerText(), /No water shown here|before → .+ with plan/)
      if (width === 1440) {
        await probeSensor()
        assert.match(await el('#map-hint').innerText(), /cm before → .+ cm with plan/)
      }
      await shot('change-value')
      await el('#scrub').press('ArrowRight')
      await click('#units')
      await click('#depth-change')
      assert(await el('#division').isVisible())
      await click('#depth-change')
      await click('#tab-trace')
      assert(await el('#comparison').isHidden())
      assert.match(await el('#legend').innerText(), /Water depth/)
      await click('#tab-fix')
      assert(await el('#division').isVisible())
      assert((await el('.difference-key').count()) === 0)
      console.log(width, flat ? 'flat' : 'WebGL', 'change map, time, probe, units, reset')
    }
    const compareBudgets = async () => {
      const current = el('.budget-choice')
      await current.waitFor()
      assert.equal(await current.getAttribute('data-sensor'), '0')
      assert.match(await current.innerText(), /Baseline peak [\d.]+ in/)
      const measure = await current.innerText()
      assert(measure.includes('FloodNet measured 46.14 in'))
      assert.match(
        await el('.margin-check').innerText(),
        /differ by [\d.]+ in .*missed the measured peak by [\d.]+ in/,
      )
      await shot('choice')
      const box = el('.budget-study')
      await box.waitFor()
      await click('.budget-study summary')
      const plot = el('svg.budget-plot')
      await plot.scrollIntoViewIfNeeded()
      assert(await plot.isVisible())
      const desc = await plot.locator('desc').textContent()
      assert(desc?.includes('Moderate, surface'))
      if (full) assert(desc?.includes('2026-05-20, surface'))
      const bounds = await plot.locator('text').evaluateAll((nodes) =>
        nodes.map((el) => {
          const { x, y, width, height } = el.getBoundingClientRect()
          return { x, y, width, height }
        }),
      )
      for (const [i, a] of bounds.entries()) {
        assert(a.height >= 11, 'Readability of numbers')
        for (const b of bounds.slice(i + 1)) {
          const overlaps =
            a.x + a.width > b.x + 0.5 &&
            b.x + b.width > a.x + 0.5 &&
            a.y + a.height > b.y + 1 &&
            b.y + b.height > a.y + 1
          assert(!overlaps, 'Overlapping comparison labels')
        }
      }
      await shot('equal-budget')
      await click('.budget-study summary')
      assert(await plot.isHidden())
      const phase = el('.phase-study')
      await click('.phase-study summary')
      await phase.evaluate((n) => n.scrollIntoView({ behavior: 'instant', block: 'center' }))
      assert.equal(await phase.locator('tbody tr').count(), 3)
      assert.match(await phase.innerText(), /accounts for [\d.]+% of the modeled reduction/)
      await shot('phased')
      await click('.phase-study summary')
    }
    const compare = async (name: string) => {
      await page.waitForSelector('.pair-summary')
      await page.waitForSelector('#comparison:visible')
      await shot(name)
      const left = await el('#split-handle').getAttribute('aria-valuenow')
      await el('#split-handle').press('ArrowRight')
      assert.notEqual(await el('#split-handle').getAttribute('aria-valuenow'), left)
      await el('#split-handle').press('ArrowLeft')
      await expand(true)
      if (mobile) await shot(name + '-tall')
      await click('#impact-detail')
      await shot(name + '-impact')
      await click('#close')
      await click('#paint-costs')
      await shot(name + '-cost')
      await click('#close')
      await click('#fit-plan')
      await shot(name + '-works')
    }
    try {
      await page.goto(server.resolvedUrls!.local[0] + '?still=1' + (flat ? '&flat=1' : ''), {
        waitUntil: 'domcontentloaded',
      })
      await page.waitForSelector('#app[data-ready]')
      await page.evaluate(() => document.fonts.ready)
      await click('#tab-fix')
      if (process.argv.includes('--budgets')) {
        await expand(true)
        await click('#compare-design')
        await compareBudgets()
        await click('#close')
        continue
      }
      if (process.argv.includes('--changes')) {
        await click('#auto-design')
        await highlight()
        continue
      }
      if (full) {
        await page.waitForSelector('#auto-design')
        await shot('home')
        await expand(true)
        await click('#compare-design')
        await shot('curve')
        await compareBudgets()
        const plot = page.locator('.placement-plot')
        if (await plot.count()) {
          await plot.scrollIntoViewIfNeeded()
          assert.equal(await plot.locator('circle').count(), 200)
          await shot('placements')
        }
        await click('.step-table summary')
        assert((await page.locator('.step-table tbody tr').count()) > 0)
        await click('#close')
        await click('#auto-design')
        await highlight()
        await compare('saved')
        for (const key of ['grey', 'starter', 'showcase']) {
          await click('[data-plan=' + key + ']')
          await page.waitForSelector('[data-plan=' + key + '][aria-pressed=true]')
          await shot(key)
        }
        await click('#storm-button')
        if (await el('[data-storm=moderate]').count()) {
          await click('[data-storm=moderate]')
          await page.waitForSelector('#storm-button:has-text("Moderate")')
          await page.waitForSelector('[data-plan=showcase][aria-pressed=true]')
          await shot('design-storm')
        } else await click('#close')
        await click('#end-pair')
        if (testLive && width === 1440) {
          await el('#live-budget').press('Home')
          await click('#quick')
          await shot('search')
          await page.waitForSelector('#stop-design', { state: 'detached', timeout: 180000 })
          if (await el('#quick-details').count()) {
            await click('#quick-details')
            await shot('quick-steps')
            await click('#close')
            await click('#end-pair')
          } else {
            console.log('Live result', await el('#map-hint').textContent())
            await shot('quick-result')
          }
        }
      }
      await click('[data-tool=paint]')
      await shot('paint')
      await expand(true)
      assert.equal(await page.locator('#brush option').count(), 7)
      for (const type of ['tank', 'permeable', 'plaza', 'sewer', 'blue', 'green', 'garden']) {
        await el('#brush').selectOption(type)
        assert.equal(await el('#brush').inputValue(), type)
      }
      await click('[data-radius="24"]')
      await expand(false)
      const canvas = (await el('#scene').boundingBox())!
      const x = (canvas.width - (mobile ? 0 : 402)) * 0.5,
        y = canvas.y + canvas.height * 0.465
      await page.mouse.move(x - 38, y - 9)
      await page.mouse.down()
      await page.mouse.move(x + 45, y + 15, { steps: 9 })
      await page.mouse.up()
      if (await el('#test-paint').isDisabled()) {
        await el('#brush').selectOption('green')
        await el('#scene').press('Enter')
      }
      assert(await el('#test-paint').isEnabled(), 'Expected nonempty plan')
      const first = await el('#paint-cost').textContent()
      console.log(width, 'painted', first)
      await shot('drawn')
      await expand(true)
      await click('#clear-paint')
      assert(await el('#test-paint').isDisabled())
      await click('#undo')
      assert.equal(await el('#paint-cost').textContent(), first)
      await click('#paint-costs')
      await shot('bill')
      await click('#close')
      await click('[data-brush=pan]')
      assert(!(await el('#app').evaluate((a) => a.classList.contains('painting'))))
      if (mobile) await shot('draft-tall')
      await click('#test-paint')
      await shot('running')
      if (testLive && !mobile) {
        await compare('trial')
        await click('#open-report')
        await page.frameLocator('#print-page').locator('.sheet').first().waitFor()
        const stem = root + width + '-trial'
        for (const type of ['geojson', 'csv', 'dxf', 'sites', 'runs']) {
          const pending = page.waitForEvent('download')
          await click('[data-save="' + type + '"]')
          const file = await pending
          const ext = type === 'sites' || type === 'runs' ? type + '.csv' : type
          await file.saveAs(stem + '.' + ext)
        }
        const name = JSON.parse(readFileSync(stem + '.geojson', 'utf8')).name
        const lines = readFileSync(stem + '.runs.csv', 'utf8')
          .trimEnd()
          .split('\r\n')
        assert.equal(lines.length, 2, 'Only one event was evaluated in the edited trial')
        const [drawing, plan, source, mesh, storm] = lines[1].split(',')
        assert.equal(plan, 'edited')
        assert.equal(drawing, name)
        assert(['GPU', 'Worker'].includes(source))
        assert(Number(mesh) > 0 && storm)
        assert(readFileSync(stem + '.sites.csv', 'utf8').includes('\r\n' + name + ','))
        console.log(width, 'Downloaded the edited plan for', storm, source, mesh)
        await click('#close')
        await click('#end-pair')
        assert.equal(await el('#paint-cost').textContent(), first)
      } else if (await el('#stop-design').count()) await click('#stop-design')
      await click('[data-tool=drains]')
      await page.waitForSelector('#solve')
      await shot('capacity')
      await click('#tab-trace')
      assert(await el('#comparison').isHidden())
      await shot('reset')
    } catch (e) {
      await page.screenshot({ path: root + width + '-failure.png' })
      console.error(
        errors,
        await el('#detail')
          .innerText({ timeout: 3000 })
          .catch(() => 'No panel'),
      )
      throw e
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
}
