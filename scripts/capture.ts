import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import type { Page } from 'playwright'
import { localServer } from './preview.ts'
import { launch } from './browser.ts'
import { live } from '../src/data.ts'
import { json, folder } from './local-site.ts'
import type { Storm } from '../src/model/site.ts'
import { featured } from '../src/data.ts'

type Shot = {
  start: number
  duration: number
  act: string
  line: string
  from: number
  to: number
  enter?: (page: Page) => Promise<unknown>
  move?: (page: Page, f: number) => Promise<unknown>
}
const may = json<Storm[]>(folder + 'storms.json').find((s) => s.id === featured)!
const peak = may.observations[0]!
const t0 = peak.peakSec / 60
const src = 'submission/'
const dir = '.cache/media/early/'
mkdirSync(src, { recursive: true })
mkdirSync(dir, { recursive: true })
const fps = 12
const shots: Shot[] = []
let seconds = 0
function shot(
  duration: number,
  act: string,
  line: string,
  from: number,
  to: number,
  enter?: Shot['enter'],
  move?: Shot['move'],
) {
  shots.push({ start: seconds, duration, act, line, from, to, enter, move })
  seconds += duration
}
shot(6, 'HOLLIS, QUEENS', 'New York designs new sewers for 1.75 inches of rain per hour.', 77, 97)
shot(
  6,
  'A FLOODNET MEASUREMENT · MAY 20, 2026',
  'A street sensor here measured ' + peak.peakIn.toFixed(2) + ' inches of standing water.',
  97,
  t0,
)
shot(
  6,
  'TRACE · COMPARE THE CURVES',
  'The sensor falls back to zero. The blue model curve stays too high.',
  t0,
  159,
)
shot(
  5,
  'TRACE · THE NEIGHBORHOOD',
  'Check another street before trusting a local match.',
  159,
  111,
  async (p) => {
    await p.locator('#switch-sensor').click()
    await p.locator('dialog [data-site="1"]').click()
    await p.locator('[data-camera="expand"]').click()
  },
)
shot(
  5,
  'FIX · TEST AN ASSUMPTION',
  'What changes if drains can take more water?',
  111,
  117,
  async (p) => {
    await p.locator('#switch-sensor').click()
    await p.locator('dialog [data-site="0"]').click()
    await p.locator('#tab-fix').click()
    const drains = p.locator('[data-tool="drains"]')
    if (await drains.isVisible()) await drains.click()
  },
)
shot(
  8,
  'FIX · MATCHED COARSE PREVIEWS',
  'Two runs on the same grid isolate the effect of drainage capacity.',
  117,
  138,
  async (p) => {
    await p.locator('#solve').click()
    await p.locator('#comparison:visible').waitFor({ timeout: 180000 })
    const h = await p.locator('#split-handle').boundingBox()
    if (!h) throw new Error('No divider')
    await p.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
    await p.mouse.down()
  },
  async (p, f) => p.mouse.move(721 + 436 * Math.sin(f * 2 * Math.PI), 449),
)
shot(
  5,
  'PROVE · CHECK THE PHYSICS',
  'Conservation and known solutions test the solver itself.',
  138,
  138,
  async (p) => {
    await p.mouse.up()
    await p.locator('#tab-prove').click()
    await p.locator('#scorecard').click()
  },
)
shot(
  5,
  'PROVE · CHECK THE STREET',
  'A physics test cannot tell us how well the next storm will match.',
  90,
  130,
  async (p) => p.locator('#close').click(),
)
shot(
  6,
  'RAINPRINT · AI-ASSISTED DESIGN AND IMPLEMENTATION',
  'Every flood has a rainprint. Trace it. Fix it. Prove it.',
  116,
  t0,
  async (p) => p.locator('#tab-trace').click(),
)
const timecode = (n: number) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
if (process.argv.includes('--manifest')) {
  const cues = shots.map((s) => ({
    start: timecode(s.start),
    end: timecode(s.start + s.duration),
    copy: (s.act + ' — ' + s.line)
      .replace('1.75 inches', '{{@sewerRate}} inches')
      .replace('MAY 20, 2026', 'MAY {{@mayDay}}, {{@mayYear}}')
      .replace(peak.peakIn.toFixed(2) + ' inches', '{{@measured}} inches'),
  }))
  writeFileSync('results/film.json', JSON.stringify({ seconds, fps, cues }, null, 2) + '\n')
  process.exit(0)
}
const notes = shots
  .map(
    (s) =>
      '- ' + timecode(s.start) + '–' + timecode(s.start + s.duration) + ' · ' + s.act + ' — ' + s.line,
  )
  .join('\n')
writeFileSync(src + 'script.md', '# Rainprint · caption script\n\n' + notes + '\n\n' + live + '\n')
const encoding = process.argv.includes('--encode-only')
async function capture() {
  const server = await localServer(),
    browser = await launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      reducedMotion: 'reduce',
    })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    await page.goto(server.url + '?still=1')
    await page.locator('#app[data-ready]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.addStyleTag({
      content: `
    #legend,#scale,#map-hint{display:none!important}
    #caption{z-index:40;position:fixed;bottom:162px;left:83px;width:1280px;pointer-events:none;
      background:#07121bf5;border:1px solid #7ecde45e;border-left:5px solid var(--cyan);border-radius:12px;
      box-shadow:0 8px 32px #02142b55;letter-spacing:-.55px;font-size:30px;line-height:1.25;
      padding:18px 29px 21px;font-weight:540;color:#fff}
    #caption span{display:block;font:500 17px var(--mono);letter-spacing:1px;margin-bottom:7px;color:var(--cyan)}
    #caption small{display:block;color:#86e9ff;font:500 22px var(--mono);margin-top:7px}
    #caption[data-act^="FIX"]{border-left-color:var(--green)}
    #caption[data-act^="FIX"] span{color:var(--green)}
    body:has(dialog[open]) #caption{display:none}
    #dialog[open]{width:640px;max-height:850px;top:-100px;margin:auto}
    #dialog[open] p,#dialog[open] .pair,#dialog[open] .pair strong{font-size:18px}
    #dialog[open] .pair{min-height:43px}
    #dialog[open] .dialog-bar h2{font-size:24px}
    #dialog .video-note{background:#122b38;border-top:1px solid #305268;padding:15px 24px;font-size:21px;line-height:1.4}
   `,
    })
    await page.evaluate(() => {
      const c = document.createElement('div')
      c.id = 'caption'
      document.body.append(c)
    })
    for (const s of shots) {
      await s.enter?.(page)
      await page.evaluate(
        ({ act, line, url }) => {
          const c = document.getElementById('caption')!
          c.dataset.act = act
          c.replaceChildren()
          const label = document.createElement('span')
          label.textContent = act
          c.append(label, line)
          if (url) {
            const a = document.createElement('small')
            a.textContent = url
            c.append(a)
          }
          const d = document.querySelector('dialog[open]')
          if (d) {
            const note = document.createElement('div')
            note.className = 'video-note'
            note.textContent = line
            d.append(note)
          }
        },
        { act: s.act, line: s.line, url: s === shots.at(-1) ? live : '' },
      )
      const n = s.duration * fps
      let previous: Buffer | undefined
      for (let i = 0; i < n; i++) {
        if (!previous || s.move || s.from !== s.to) {
          const f = i / (n - 1)
          const m = s.from + (s.to - s.from) * f
          await page.evaluate(async (m) => {
            const bar = document.querySelector<HTMLInputElement>('#scrub')!
            bar.value = String(m)
            bar.dispatchEvent(new Event('input', { bubbles: true }))
            await new Promise<void>((r) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => requestAnimationFrame(() => r())),
              ),
            )
          }, m)
          await s.move?.(page, f)
          previous = await page.screenshot({ type: 'jpeg', quality: 95 })
        }
        writeFileSync(dir + String(s.start * fps + i).padStart(5, '0') + '.jpg', previous)
        if (errors.length) throw new Error(errors.join('; '))
      }
      console.log(
        timecode(s.start + s.duration),
        s.act,
        Math.round(performance.now() / 1000) + ' s elapsed',
      )
    }
  } finally {
    await browser.close()
    await server.close()
  }
}
if (!encoding) await capture()
const result = spawnSync(
  'node',
  [
    'scripts/python.ts',
    'scripts/encode.py',
    dir,
    String(fps),
    String(seconds),
    src + 'rainprint_demo.mp4',
  ],
  { stdio: 'inherit' },
)
if (result.status) throw new Error('Encoding failed')
console.log('MP4', readFileSync(src + 'rainprint_demo.mp4').length, 'bytes')
