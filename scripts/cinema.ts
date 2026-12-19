/** Drive the actual browser, including drawing, selecting a chart, and the
 * generated report. Only the camera, simulation clock and captions are staged. */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { preview } from 'vite'
import { launch } from './browser.ts'
import { manifest, filmFolder } from './film.ts'
import { slate, gesture, bounds, layoutAudit, type Gesture, type Rect } from './slate.ts'
import type { FilmClock, FrameCommand } from '../src/view/film.ts'
import { folder, json } from './local-site.ts'
import { featured } from '../src/data.ts'
import type { Storm } from '../src/model/site.ts'

const args = process.argv.slice(2)
const board = args.includes('--board')
const draft = args.includes('--rehearse')
const part = (key: string) => args.find((s) => s.startsWith('--' + key + '='))?.split('=')[1]
if (draft && !board) throw Error('Screening inputs can only produce a private storyboard')
const endAt = part('through')
const only = part('only')?.split(',')
const outDir = draft ? '.agent/film-preview' : filmFolder + 'build'
const { result: f } = manifest(draft)
const target = filmFolder + (draft ? 'draft/' : board ? 'proof/' : 'frames/')
mkdirSync(target, { recursive: true })
const may = json<Storm[]>(folder + 'storms.json').find((s) => s.id === featured)!
const peak = may.observations[0]!.peakSec / 60
const exposureMinute = json<{ peakMinute: number }>(folder + 'base-' + featured + '.json').peakMinute
const width = 1440,
  height = 810
const server = await preview({
  build: { outDir },
  preview: { port: 0, host: '127.0.0.1', open: false },
})
const browser = await launch()
const ease = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const point = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
type Info = ReturnType<FilmClock>

try {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 4 / 3,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(90000)
  const issues: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + r.url())
  })
  page.on('pageerror', (e) => issues.push(e.message))
  await page.goto(server.resolvedUrls!.local[0] + '?still=1')
  await page.waitForSelector('#app[data-ready]')
  assert(
    await page.evaluate(() => typeof window.rainprintFrame === 'function'),
    'Use the cinema-mode Vite build',
  )
  await page.evaluate(() => document.fonts.ready)
  await page.addStyleTag({ path: 'scripts/film.css' })
  const click = async (s: string) => page.locator(s).first().click()
  const wait = async (s: string) => page.locator(s).first().waitFor()
  const shot = (cmd: FrameCommand) => page.evaluate((c) => window.rainprintFrame!(c), cmd)
  const actual = await shot({ ms: 1000, minute: peak })
  const audit: Record<string, unknown> = {}
  const scroll = async (s: string, side: ScrollLogicalPosition = 'center') =>
    page
      .locator(s)
      .first()
      .evaluate((el, b) => el.scrollIntoView({ block: b, behavior: 'instant' }), side)
  const scrollReport = async (index: number) => {
    await page
      .frameLocator('#print-page')
      .locator('.sheet')
      .nth(index)
      .evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
  }
  let probe = { x: actual.x, y: actual.y }
  let camera = actual
  let selection = actual
  let brush = { x: 0, y: 0 },
    painted = false
  let previous: Buffer | undefined
  const firstShot = performance.now()
  const log = (s: string) =>
    console.log(s, Math.round((performance.now() - firstShot) / 1000) + ' s wall')
  const layout = async (scene: string, start: number) => {
    await page.evaluate(() => {
      document.body.removeAttribute('data-lead')
      document.body.removeAttribute('data-shot')
      document
        .querySelectorAll<HTMLImageElement>('#film-plan img')
        .forEach((img) => URL.revokeObjectURL(img.src))
      document.querySelector('#film-slate')?.remove()
    })
    const ms = 1000 + start * 1000
    switch (scene) {
      case 'rain':
        await shot({ ms, minute: 78, angle: -0.49, pitch: 0.81, east: 49, south: 20, zoom: 736 })
        break
      case 'point': {
        const v = await shot({
          ms,
          minute: peak,
          east: 20,
          south: 18,
          zoom: 475,
          angle: -0.36,
          pitch: 0.76,
        })
        camera = v
        // Choose exposed pavement adjacent to the gauge, not the marker.
        for (const [east, south] of [
          [-10, 4],
          [-15, 5],
          [11, -2],
          [-21, 8],
          [6, 15],
        ]) {
          const p = await shot({ ms, project: [east, south] })
          const visible = await page.evaluate(
            ({ x, y }) => document.elementFromPoint(x, y)?.id === 'scene',
            { x: p.x, y: p.y },
          )
          if (visible) {
            probe = { x: p.x, y: p.y }
            return
          }
        }
        throw Error('Could not reach the flooded street')
      }
      case 'paths':
        await page.mouse.click(probe.x, probe.y)
        await wait('.mix-keys strong')
        await wait('[data-lens="point"][aria-pressed=true]')
        selection = await shot({ ms })
        console.log('Query', probe, selection.zoom, selection.minute)
        break
      case 'ida':
        await click('#tab-trace')
        break
      case 'terrain':
        await click('#tab-trace')
        await shot({ ms, minute: 80, east: 165, south: 128, angle: -0.57, pitch: 0.92, zoom: 1660 })
        break
      case 'parcel':
        await click('#start-trace')
        await wait('.mix-keys strong')
        await wait('[data-lens=point][aria-pressed=true]')
        selection = await shot({ ms, angle: -0.405, pitch: 0.77 })
        break
      case 'blocks':
        await click('[data-lens=blocks]')
        await wait('.curve')
        selection = await shot({ ms })
        break
      case 'fates':
        await click('[data-lens=flow]')
        await wait('.fates')
        await scroll('.fates')
        break
      case 'paint':
        await click('#tab-fix')
        await wait('#auto-design')
        await click('[data-tool=paint]')
        await page.locator('#brush').selectOption('blue')
        await click('[data-radius="24"]')
        await scroll('#brush')
        {
          const pos = await shot({
            ms,
            minute: peak,
            angle: -0.38,
            pitch: 0.8,
            east: -112,
            south: -86,
            zoom: 390,
          })
          brush = { x: pos.w / 2 - 98, y: pos.y - 155 }
          await page.mouse.move(brush.x, brush.y)
          await page.mouse.down()
        }
        break
      case 'budget':
        if (!painted) await page.mouse.up()
        assert(await page.locator('#test-paint').isEnabled(), 'The brush must add eligible blue roofs')
        await click('#clear-paint')
        await click('[data-tool=auto]')
        await wait('#auto-design:enabled')
        await scroll('#auto-design')
        break
      case 'curve':
        await click('#auto-design')
        await wait('.pair-summary')
        await wait('#comparison:visible')
        await click('#compare-design')
        await wait('.invest-curve')
        await scroll('.invest-curve')
        break
      case 'random':
        await scroll('.placement-plot')
        break
      case 'split':
        await click('#close')
        await page.locator('#detail').evaluate((e) => (e.scrollTop = 0))
        await shot({
          ms,
          minute: exposureMinute,
          east: -214,
          south: -118,
          zoom: 890,
          pitch: 0.77,
          angle: -0.405,
          split: 0.81,
        })
        break
      case 'performance':
        await click('#depth-change')
        await wait('.difference-key')
        await shot({
          ms,
          minute: exposureMinute,
          east: 60,
          south: 38,
          zoom: 610,
          pitch: 0.77,
          angle: -0.405,
        })
        await scroll('.headline-benefit')
        break
      case 'prove':
        await click('#compare-design')
        await wait('.budget-choice')
        break
      case 'withhold':
        await click('#close')
        await click('#tab-prove')
        await wait('[data-score=withheld]')
        await shot({ ms, minute: 93, east: 38, south: 14, zoom: 620, angle: -0.405, pitch: 0.77 })
        await click('[data-score=withheld]')
        await scroll('[data-score=withheld]')
        break
      case 'matrix':
        await click('[data-evidence=folds]')
        await wait('.profile-grid')
        break
      case 'limits':
        await click('#close')
        await scroll('.study .peaks')
        break
      case 'bench':
        await click('#scorecard')
        await wait('#dialog[open]')
        break
      case 'report':
        await click('#close')
        await click('#open-exports')
        await wait('#print-report:enabled')
        await scrollReport(2)
        break
      case 'sheet':
        await page
          .frameLocator('#print-page')
          .locator('.sheet.p3')
          .evaluate((el) => {
            const s = (el as HTMLElement).style
            el.closest('main')!.style.removeProperty('zoom')
            s.removeProperty('clip-path')
          })
        await click('#go-plan')
        await scrollReport(1)
        break
      case 'downloads':
        await scrollReport(0)
        break
      case 'browser':
        await click('#close')
        await click('#tab-trace')
        await shot({ ms, minute: peak, east: 64, south: 8, zoom: 775 })
        break
      case 'use':
        await click('#start-trace')
        await wait('.mix-keys strong')
        await click('[data-lens=blocks]')
        await wait('.curve')
        selection = await shot({ ms })
        break
      case 'end':
        await click('[data-lens=point]')
        await wait('.mix-keys strong')
        selection = await shot({ ms })
        break
    }
  }
  async function pose(scene: string, t: number, start: number) {
    const a = ease(t)
    const cmd: FrameCommand = { ms: 1000 + start * 1000 }
    const g: Gesture = {}
    const center = (p: Info) => ({ east: p.east, south: p.south, zoom: p.zoom })
    const transit = (v: Info, w: Info, f: number) => ({
      east: mix(v.east, w.east, f),
      south: mix(v.south, w.south, f),
      zoom: mix(v.zoom, w.zoom, f),
    })
    const track = (
      east: number,
      south: number,
      zoom: number,
      angle: number,
      pitch: number,
      minute?: number,
    ) => Object.assign(cmd, { east, south, zoom, angle, pitch, minute })
    switch (scene) {
      case 'rain':
        track(49 - 11 * a, 20 - 4 * a, 736 - 122 * a, -0.49 + 0.073 * a, 0.81 - 0.02 * a, 78 + 19 * t)
        break
      case 'flood':
        track(
          38 - 18 * a,
          16 + 2 * a,
          614 - 139 * a,
          -0.417 + 0.057 * a,
          0.79 - 0.03 * a,
          97 + (peak - 97) * t,
        )
        break
      case 'point': {
        const f = ease((t - 0.12) / 0.62)
        g.pointer = { x: probe.x + 156 * (1 - f), y: probe.y + 83 * (1 - f) }
        g.pulse = (t - 0.9) * 6
        break
      }
      case 'paths': {
        const f = ease(t / 0.42)
        Object.assign(cmd, transit(camera, selection, f))
        if (t < 0.1) {
          g.pointer = probe
          g.pulse = 0.6 + t * 5
        }
        break
      }
      case 'title':
      case 'end': {
        const v = center(selection)
        track(
          v.east - 0.36 * v.zoom,
          v.south - 0.146 * v.zoom,
          v.zoom * (1.04 - 0.12 * a),
          -0.36 + 0.09 * a,
          0.76,
        )
        break
      }
      case 'ida':
        track(-112, -44, 430 + 54 * a, -0.35 - 0.065 * a, 0.76)
        break
      case 'world':
        track(-144, -69, 585 + 121 * a, -0.415 - 0.04 * a, 0.8 + 0.04 * a)
        break
      case 'sewers':
        track(-236, -108, 800 + 275 * a, -0.455 - 0.06 * a, 0.85 + 0.06 * a)
        break
      case 'terrain':
        track(
          165 - 113 * a,
          128 - 108 * a,
          1660 - 960 * a,
          -0.57 + 0.165 * a,
          0.92 - 0.15 * a,
          80 + (peak - 80) * t,
        )
        break
      case 'parcel':
        Object.assign(cmd, center(selection))
        break
      case 'blocks':
        Object.assign(cmd, center(selection), { zoom: selection.zoom * (1 - 0.08 * a) })
        break
      case 'concentration':
        g.outline = await bounds(page, '.big-finding')
        break
      case 'paint': {
        const f = ease((t - 0.04) / 0.59)
        await page.mouse.move(brush.x + 195 * f, brush.y + 28 * f)
        if (t >= 0.65 && !painted) {
          await page.mouse.up()
          painted = true
        }
        break
      }
      case 'budget': {
        const r = await bounds(page, '#auto-design')
        const p = point(r)
        const f = ease((t - 0.44) / 0.35)
        g.pointer = { x: p.x - 193 * (1 - f), y: p.y + 100 * (1 - f) }
        g.pulse = (t - 0.9) * 6
        break
      }
      case 'split': {
        cmd.split = 0.81 - 0.61 * ease(t / 0.62) + 0.27 * ease((t - 0.62) / 0.38)
        break
      }
      case 'performance':
        g.outline = await bounds(page, '.headline-benefit')
        break
      case 'prove': {
        const local = await bounds(page, '.budget-choice .pair:nth-child(2)')
        const caution = await bounds(page, '.margin-check')
        const f = ease((t - 0.42) / 0.15)
        g.outline = {
          x: local.x + (caution.x - local.x) * f,
          y: local.y + (caution.y - local.y) * f,
          width: local.width + (caution.width - local.width) * f,
          height: local.height + (caution.height - local.height) * f,
        }
        break
      }
      case 'withhold':
        cmd.minute = 93 + (peak - 93) * t
        g.outline = await bounds(page, '[data-score=withheld]')
        break
      case 'predicted':
        cmd.minute = peak + 22 * a
        g.outline = await bounds(page, '.study .peaks')
        break
      case 'limits':
        track(38 + 56 * a, 14 + 45 * a, 620 + 298 * a, -0.405, 0.77, peak + 22 + 24 * t)
        break
      case 'report': {
        const tables = page.frameLocator('#print-page').locator('.sheet.p3 table')
        const size = await tables.nth(1).boundingBox()
        const cost = await tables.first().boundingBox()
        if (!size || !cost) throw Error('Missing sizing or pricing table')
        const f = ease((t - 0.54) / 0.13)
        g.outline = {
          x: size.x,
          y: size.y + (cost.y - size.y) * f,
          width: size.width,
          height: size.height + (cost.height - size.height) * f,
        }
        break
      }
      case 'downloads':
        g.outline = await bounds(page, '#filebar')
        break
      case 'browser':
        track(64 - 22 * a, 8 + 5 * a, 775 - 118 * a, -0.405, 0.77, peak)
        break
      case 'use':
        Object.assign(cmd, center(selection), { zoom: selection.zoom * (1 - 0.12 * a) })
        break
    }
    await shot(cmd)
    if (scene === 'split') g.pointer = point(await bounds(page, '#split-handle'))
    await page.evaluate(gesture, g)
  }
  for (const cue of f.cues) {
    const { scene, start, end } = cue
    await layout(scene, start)
    // Empty lines occur only in a private storyboard before a run finishes.
    await slate(page, { ...cue, line: cue.line || 'Awaiting the measured result.' })
    const n = (end - start) * f.fps
    const still = [
      'concentration',
      'fates',
      'curve',
      'random',
      'performance',
      'matrix',
      'bench',
      'sheet',
      'downloads',
    ].includes(scene)
    const use = !only || only.includes(scene)
    let last = -1
    previous = undefined
    for (let i = 0; i < n; i++) {
      if ((board || !use) && i !== Math.round(n * 0.75) && i !== n - 1) continue
      if (!still || !previous) {
        if (scene === 'paint' && last === -1 && i > 0)
          await page.mouse.move(brush.x + 184, brush.y + 27, { steps: 15 })
        await pose(scene, i / (n - 1), start + i / f.fps)
        if (!use) continue
        if (last < 0 || i === n - 1) audit[scene] = await layoutAudit(page, cue)
        if (issues.length) throw Error(issues.join('; '))
        previous = await page.screenshot({
          type: 'jpeg',
          quality: board ? 88 : 96,
          scale: board ? 'css' : 'device',
        })
      }
      if (use) {
        const name = board
          ? scene + (i === n - 1 ? '-end' : '')
          : String(start * f.fps + i).padStart(5, '0')
        writeFileSync(target + name + '.jpg', previous!)
      }
      last = i
    }
    if (use) log('Captured ' + scene)
    if (scene === endAt) break
  }
  assert(!issues.length, issues.join('; '))
  writeFileSync(target + 'layout.json', JSON.stringify(audit, null, 2) + '\n')
  if (!board && !only && !endAt)
    for (let i = 0; i < f.fps * f.seconds; i++)
      assert(existsSync(target + String(i).padStart(5, '0') + '.jpg'))
} finally {
  await browser.close()
  await server.close()
}
