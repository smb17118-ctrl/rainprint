/** Capture stills and a silent click-to-trace loop from the running twin.
 * A private rehearsal cannot install assets in the public tree. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import { build, preview } from 'vite'
import type { Page } from 'playwright'
import { launch } from './browser.ts'
import { featured } from '../src/data.ts'
import { reproduceClick, queryFile, type Click } from './loop-proof.ts'
import { folder, json } from './local-site.ts'
import type { Storm } from '../src/model/site.ts'
import type { FrameCommand } from '../src/view/film.ts'

const flag = (name: string) => process.argv.includes('--' + name)
const draft = flag('rehearse')
const outDir = draft ? '.agent/film-preview' : '.cache/media/art-build'
const root = draft ? '.agent/graphics/' : '.cache/media/showcase/'
const images = root + 'gallery/'
const loop = root + 'loop/'
const frames = 100
const may = json<Storm[]>(folder + 'storms.json').find((s) => s.id === featured)!
const peak = may.observations[0]!.peakSec / 60
const colors = {
  Replay: '#72deff',
  Trace: '#ffc16c',
  Fix: '#75e9ad',
  Prove: '#72deff',
  Export: '#75e9ad',
}
type Caption = [keyof typeof colors, string, string]
const notes: Record<string, Caption> = {
  hero: [
    'Replay',
    'A street sensor caught the flood.',
    'White shows measured depth. Blue shows the simulation at the same sensor in Hollis, Queens.',
  ],
  origins: [
    'Trace',
    'Where did this water fall?',
    'Amber paths link a flooded spot to the blocks where the modeled rain began.',
  ],
  blocks: [
    'Trace',
    'Some blocks contribute more than others.',
    'Rank blocks by their contribution per unit area to deep water beside buildings at peak exposure.',
  ],
  fates: [
    'Trace',
    'Follow the rain to the end of the storm.',
    'Band width shows tagged volume from a surface to a destination. Inlet flow is one-way.',
  ],
  compare: [
    'Fix',
    'Put roofs and rain gardens to the test.',
    'The divider compares the same storm before and after a plan. The numbers show the change at the sensor.',
  ],
  validation: [
    'Prove',
    'Each storm took a turn as the unseen test.',
    'Compare the heights and timing of the curves. A missing profile receives no score.',
  ],
  sheet: [
    'Export',
    'From model cells to a concept drawing.',
    'The drawing, quantities, GeoJSON and DXF share the same sites. Field checks must come next.',
  ],
  benchmarks: [
    'Prove',
    'Can the solver keep track of the water?',
    'Conservation, analytical solutions, rain tags and GPU agreement are checked separately from sensor fit.',
  ],
}
const names = Object.keys(notes)
const file = (k: string) => images + String(names.indexOf(k) + 1).padStart(2, '0') + '-' + k + '.jpg'
for (const dir of [root, images, loop]) mkdirSync(dir, { recursive: true })
if (draft && flag('install')) throw Error('Rehearsals are private')
if (!draft && !flag('install')) {
  assert(json<{ dx: number }>('results/trace-' + featured + '.json').dx === 4)
  assert(
    json<{ models: { storm: string; plan: string; dx: number }[] }>('results/suite.json').models.some(
      (r) => r.storm === featured && r.plan === 'showcase' && r.dx === 4,
    ),
  )
  assert(json<{ folds: unknown[] }>('results/validation.json').folds.length === 4)
  await build({ mode: 'cinema', build: { outDir, emptyOutDir: true } })
}
const install = () => {
  for (const path of [root + 'thumbnail.jpg', root + 'trace.gif', ...names.map(file)]) {
    const size = statSync(path).size
    assert(size > 20000 && size < 5000000, path + ' file size')
  }
  const query = reproduceClick(json<Click>(root + 'sample.json'), root + 'trace.gif')
  mkdirSync('submission/gallery', { recursive: true })
  for (const k of names) copyFileSync(file(k), file(k).replace(images, 'submission/gallery/'))
  copyFileSync(root + 'thumbnail.jpg', 'submission/thumbnail.jpg')
  copyFileSync(root + 'trace.gif', 'submission/gallery/00-trace.gif')
  copyFileSync(root + 'trace.gif', 'docs/media/trace.gif')
  writeFileSync(queryFile, JSON.stringify(query, null, 2) + '\n')
  copyFileSync(root + 'captions.md', 'submission/gallery/CAPTIONS.md')
  for (const k of ['compare', 'validation', 'sheet']) copyFileSync(file(k), 'docs/media/' + k + '.jpg')
  console.log('Installed', names.length, 'captioned views, thumbnail and silent loop')
}
const errors: string[] = []
function watch(page: Page) {
  page.setDefaultTimeout(90000)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
}
const frame = (page: Page, cmd: FrameCommand) => page.evaluate((c) => window.rainprintFrame!(c), cmd)
const imageURL = (raw: Buffer, type = 'jpeg') =>
  'data:image/' + type + ';base64,' + raw.toString('base64')
async function prepare(page: Page, url: string) {
  watch(page)
  await page.goto(url + '?still=1')
  await page.waitForSelector('#app[data-ready]')
  await page.evaluate(() => document.fonts.ready)
  await page.addStyleTag({
    content:
      '*,::before,::after {transition:none!important; animation:none!important;scroll-behavior:auto!important;scrollbar-width:none!important}:focus{outline:none!important}#map-hint{visibility:hidden}',
  })
  assert.equal(await page.evaluate(() => typeof window.rainprintFrame), 'function')
}
async function artwork(page: Page, plate: Page, url: string) {
  await prepare(page, url)
  // Fit the visible sections to the plate without truncating a row or button.
  await page.addStyleTag({
    content: `
    #detail .trace-result:has(.fates) + .trace-controls,
    #detail .trace-end, #detail .trace-controls:has(#live-trace),
    #detail .trace-controls:has(.ranked) #source-table {display:none}
    #detail .trace-result:has(.curve){padding-block:10px}
    #detail .trace-result:has(.curve) .curve{width:94%;margin:3px auto 0}
    #detail .trace-result:has(.curve) h2{margin-block:5px}
    #detail .trace-result:has(.curve) .note{margin-top:4px}
    #detail .trace-controls:has(.ranked){padding-block:8px}
    #detail .trace-controls:has(.ranked) .rank{min-height:25px;padding-block:3px}
  `,
  })
  const click = async (s: string) => page.locator(s).first().click()
  const wait = async (s: string) => page.locator(s).first().waitFor()
  const shoot = (cfg: FrameCommand) => frame(page, { waterMs: 1500, ...cfg })
  const pictures: Record<string, string> = {}
  const grab = async (key: string) => {
    await page.mouse.move(2, 2)
    await page.evaluate(() => document.fonts.ready)
    const clipped = await page.locator('#detail').evaluate((el) => {
      if (document.querySelector('dialog[open]')) return []
      const { bottom } = el.getBoundingClientRect()
      const reader = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const range = new Range()
      const partial = []
      while (reader.nextNode()) {
        const n = reader.currentNode
        if (!n.textContent?.trim()) continue
        range.selectNodeContents(n)
        for (const r of range.getClientRects())
          if (r.top < bottom - 1 && r.bottom > bottom + 1)
            partial.push([n.textContent.trim().slice(0, 50), Math.round(r.bottom - bottom)])
      }
      return partial
    })
    assert.deepEqual(clipped, [], 'Cut-off text in ' + key + ' ' + JSON.stringify(clipped))
    pictures[key] = imageURL(await page.screenshot({ type: 'jpeg', quality: 97 }))
    console.log('Captured', key)
  }
  await shoot({ ms: 1000, minute: peak, angle: -0.455, pitch: 0.76, east: 32, south: 14, zoom: 548 })
  await grab('hero')
  await click('#start-trace')
  await wait('[data-lens=point]')
  await wait('.mix-keys strong')
  const focus = await shoot({ ms: 2500, angle: -0.42, pitch: 0.78 })
  await shoot({ ms: 4850, zoom: Math.max(681, Math.min(1280, focus.zoom)) })
  await grab('origins')
  await click('[data-lens=blocks]')
  await wait('.curve')
  await shoot({ ms: 5200, angle: -0.13, pitch: 1.023 })
  await grab('blocks')
  await click('[data-lens=flow]')
  await wait('.fates')
  await shoot({ ms: 5400, angle: -0.28, pitch: 0.78, east: 330, south: 150, zoom: 1970 })
  await grab('fates')
  await click('#tab-fix')
  await click('#auto-design')
  await wait('.pair-summary')
  await wait('#comparison:visible')
  await shoot({
    ms: 6850,
    minute: json<{ peakMinute: number }>(folder + 'base-' + featured + '.json').peakMinute,
    angle: -0.4,
    pitch: 0.77,
    east: -190,
    south: -125,
    zoom: 870,
    split: 0.43,
  })
  await grab('compare')
  await click('#tab-prove')
  await wait('[data-score=withheld]')
  await shoot({ ms: 7000, minute: peak, angle: -0.405, pitch: 0.76, east: 34, south: 16, zoom: 580 })
  await click('[data-score=withheld]')
  await click('[data-evidence=folds]')
  await wait('.profile-grid')
  const css = await page.addStyleTag({
    content: `
    #dialog:has(.profile-grid){width:1198px;max-height:772px;}
    .profile-row{margin-block:6px}
    #dialog-body .profile-grid ~ * {display:none}
    #dialog-body .profile-key {margin:6px 0 12px}
    #dialog-body .profile-head {margin:12px 0 6px}
    #dialog:has(.profile-grid) .dialog-bar{padding-block:10px}
    #dialog-body>p{margin-block:9px}
    #dialog:not(:has(.profile-grid)):not(.paper-preview){margin-right:5%;width:550px;max-height:765px}
    #dialog:not(:has(.profile-grid))::backdrop{backdrop-filter:none;background:#03101f31}
    #dialog:not(:has(.profile-grid)) .pair{min-height:39px}
  `,
  })
  const dialogFits = () =>
    page
      .locator('dialog')
      .evaluate((el) => ({ extra: el.scrollHeight - el.clientHeight, y: el.getBoundingClientRect().y }))
  const matrix = await dialogFits()
  assert(matrix.extra < 2, JSON.stringify(matrix))
  await grab('validation')
  await click('#close')
  await click('#scorecard')
  await wait('dialog[open]')
  const card = await dialogFits()
  assert(card.extra < 2, JSON.stringify(card))
  await grab('benchmarks')
  await click('#close')
  await css.evaluate((el) => el.parentNode?.removeChild(el))
  await click('#open-exports')
  await wait('#print-report:enabled')
  const sheet = await page
    .frameLocator('#print-page')
    .locator('.p2 svg[aria-label="Hollis stormwater concept plan"]')
    .evaluate((el) => el.outerHTML)
  assert(sheet.includes('708 844'))
  await click('#close')
  await click('#tab-trace')
  await page.addStyleTag({
    content: 'header,footer,#panel,#map-region>:not(#scene,#origins){visibility:hidden!important}',
  })
  const pose = { angle: -0.505, pitch: 0.805, zoom: 635, east: -58, south: 23, waterMs: 1000 }
  const v = await shoot({ ...pose, ms: 8000, minute: peak })
  const top = (await page.locator('#scene').boundingBox())!.y
  const crop = {
    x: 0,
    y: Math.round(top),
    width: Math.floor(Math.min(v.w, v.h * 1.5)),
    height: Math.floor(Math.min(v.w / 1.5, v.h)),
  }
  const photo = async () => imageURL(await page.screenshot({ type: 'jpeg', quality: 99, clip: crop }))
  const blue = await photo()
  await page.locator('#start-trace').evaluate((el) => (el as HTMLButtonElement).click())
  await page.waitForSelector('.trace-result', { state: 'attached' })
  await shoot({ ...pose, ms: 9000 })
  await shoot({ ...pose, ms: 11100 })
  const amber = await photo()
  const cssURL = await page.evaluate(
    () => Array.from(document.styleSheets).find((s) => !!s.href)!.href!,
  )
  await page.close()
  watch(plate)
  const stage = url + 'compose-graphics.html'
  await plate.route(stage, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body:
        '<html><head><meta charset="utf-8"><base href="' +
        url +
        '"><link rel="stylesheet" href="' +
        cssURL +
        '"></head><body><div id="still"></div></body></html>',
    }),
  )
  await plate.goto(stage)
  await plate.addStyleTag({ path: 'scripts/gallery.css' })
  const ready = () =>
    plate.evaluate(async () => {
      await Promise.all([...document.images].map((img) => img.decode()))
      await document.fonts.ready
      const body = document.querySelector<HTMLElement>('#still .body')
      if (body && body.offsetHeight > 174) throw Error('Caption overlaps the screen')
      if (!document.fonts.check('600 24px Inter')) throw Error('Font unavailable')
    })
  for (const key of names) {
    const [act, title, line] = notes[key]
    await plate.evaluate(
      ({ shot, act, title, line, accent, sheet }) => {
        const area = document.getElementById('still')!
        area.style.setProperty('--accent', accent)
        area.innerHTML =
          '<div class="caption"><div class="label"><div class="brand"><img src="rainprint.svg"/>Rainprint</div><div class="chapter"></div></div><div class="body"><div class="headline"></div><div class="description"></div></div></div>'
        const text = (selector: string, value: string) => {
          area.querySelector(selector)!.textContent = value
        }
        text('.chapter', act)
        text('.headline', title)
        text('.description', line)
        if (shot) {
          const image = document.createElement('img')
          image.className = 'capture'
          image.src = shot
          area.prepend(image)
        } else {
          const artwork = document.createElement('div')
          artwork.className = 'sheet-area'
          const detail = document.createElement('div')
          detail.className = 'detail-box'
          for (const [k, view] of [
            '0 0 708 844',
            '0 544 339 219',
            '355 544 353 96',
            '0 765 708 79',
          ].entries()) {
            const svg = new DOMParser().parseFromString(sheet, 'image/svg+xml').documentElement
            if (svg.nodeName !== 'svg') throw Error('Invalid report drawing')
            svg.setAttribute('viewBox', view)
            svg.removeAttribute('width')
            svg.removeAttribute('height')
            const im = document.createElement('img')
            im.src = URL.createObjectURL(new Blob([svg.outerHTML], { type: 'image/svg+xml' }))
            im.className = k ? 'inset' : 'drawing'
            if (!k) artwork.append(im)
            else detail.append(im)
          }
          artwork.append(detail)
          area.prepend(artwork)
        }
      },
      {
        shot: pictures[key],
        act,
        title,
        line,
        accent: colors[act],
        sheet: key === 'sheet' ? sheet : '',
      },
    )
    await ready()
    await plate.screenshot({ type: 'jpeg', quality: 95, path: file(key) })
  }
  await plate.setViewportSize({ width: 1500, height: 1000 })
  await plate.evaluate(
    ({ blue, amber }) => {
      const area = document.getElementById('still')!
      area.className = 'cover'
      area.innerHTML =
        '<img class="photo flood"/><img class="photo warm"/><div class="seam"></div><div class="veil"></div><div class="address">HOLLIS, QUEENS</div><div class="lockup"><div class="name"><img src="rainprint.svg">Rainprint</div><div class="strap"><span>Trace it.</span><span>Fix it.</span><span>Prove it.</span></div></div>'
      area.querySelector<HTMLImageElement>('.flood')!.src = blue
      area.querySelector<HTMLImageElement>('.warm')!.src = amber
    },
    { blue, amber },
  )
  await ready()
  await plate.screenshot({ type: 'jpeg', quality: 96, path: root + 'thumbnail.jpg' })
  await plate.close()
  writeFileSync(
    root + 'captions.md',
    '# Gallery captions\n\n- 00-trace.gif · Select a flooded street and follow modeled water to its origins. Shares use sampled paths at the clicked point. The sensor view uses all tags at the sensor.\n' +
      names
        .map((k) => '- ' + file(k).split('/').pop() + ' · ' + notes[k].slice(1).join(' '))
        .join('\n') +
      '\n',
  )
}

/** Keep water and camera fixed so a GIF only has to encode the expanding
 * paths, pointer and moving beads. The first click goes to the pavement. */
async function captureLoop(page: Page, url: string) {
  await prepare(page, url)
  await page.addStyleTag({ path: 'scripts/gallery.css' })
  await page.addStyleTag({
    content: '#panel,#map-region>:not(#scene,#origins){visibility:hidden!important}',
  })
  const pose = { angle: -0.45, pitch: 0.81, east: -126, south: -83, zoom: 865, waterMs: 1000 }
  const render = (ms: number) => frame(page, { ms, ...pose, project: [-10, 4] })
  const c = await frame(page, { ...pose, minute: peak, ms: 1000 })
  const target = await render(1000)
  const rect = (await page.locator('#scene').boundingBox())!
  const x = Math.round(c.w / 2 - 480),
    y = Math.round(rect.y + rect.height * 0.46 - 270)
  assert(x >= 0 && y >= rect.y && y + 540 <= rect.y + rect.height)
  const clip = { x, y, width: 960, height: 540 }
  assert.equal(await page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.id, target), 'scene')
  await page.evaluate(({ x, y }) => {
    const v = document.createElement('div')
    v.id = 'take'
    v.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:960px;height:540px'
    v.innerHTML = `<div class="mini"><img src="rainprint.svg">Rainprint</div>
      <div class="place-name">HOLLIS, QUEENS</div>
      <div class="main-line"><div class="lead">Flood replay</div><div class="words">Where did this water fall?</div></div>
      <svg class="pointer" width="36" height="42" viewBox="0 0 36 42" fill="#fff" stroke="#001621" stroke-width="2.1" stroke-linejoin="round"><path d="M2 2L4 33 12 25 19 39 26 35 18 22 30 21Z"/></svg>
      <div class="pulse"></div>`
    document.body.append(v)
  }, clip)
  const tx = target.x - x,
    ty = target.y - y
  const selected = 24
  let labels: string[] = []
  const captureN = flag('proofs')
    ? [0, 18, 24, 31, 42, 64, 82, 99]
    : Array.from({ length: frames }, (_, i) => i)
  for (const i of captureN) {
    if (i === selected) {
      await page.mouse.click(target.x, target.y)
      await page.waitForSelector('.mix-keys strong', { state: 'attached' })
      labels = await page.locator('.mix-keys strong').allTextContents()
      assert.equal(labels.length, 3)
      const { sample } = await render(1000)
      assert(sample, 'Loop must use a sample at a clicked point')
      if (!flag('proofs'))
        writeFileSync(root + 'sample.json', JSON.stringify({ ...sample, labels }, null, 2) + '\n')
      assert(Math.abs(100 - labels.reduce((s, f) => s + parseFloat(f), 0)) < 0.2)
      await page.mouse.move(0, 0)
    }
    if (i >= selected) await render(1000 + (i - selected) * 80)
    await page.evaluate(
      ({ i, selected, tx, ty, labels }) => {
        const q = (s: string) => document.querySelector<HTMLElement>('#take ' + s)!
        const pulse = q('.pulse'),
          arrow = q('.pointer')
        const t = Math.max(0, Math.min(1, (i - 2) / (selected - 5)))
        const eased = t * t * (3 - 2 * t)
        arrow.style.left = tx + 228 * (1 - eased) - 2 + 'px'
        arrow.style.top = ty + 118 * (1 - eased) - 2 + 'px'
        arrow.style.opacity = String(Math.min(1, i / 5, Math.max(0, 1 - (i - selected) / 4)))
        const d = (i - selected + 3) / 11,
          r = 8 + 36 * d
        pulse.style.cssText =
          'left:' +
          (tx - r) +
          'px;top:' +
          (ty - r) +
          'px;width:' +
          r * 2 +
          'px;height:' +
          r * 2 +
          'px;opacity:' +
          (d > 0 && d <= 1 ? 1 - d : 0)
        if (i >= selected) {
          q('.lead').style.color = '#ffcd80'
          q('.lead').textContent = i < 58 ? 'Trace · Simulated paths' : 'Origin of sampled rain tags'
          if (i >= 58) q('.words').style.fontSize = '30px'
          q('.words').textContent =
            i < 58
              ? 'Follow the water back to its source blocks.'
              : 'Roofs ' +
                labels[0] +
                '    ·    Paving ' +
                labels[1] +
                '    ·    Pervious & rail ' +
                labels[2]
        }
      },
      { i, selected, tx, ty, labels },
    )
    await page.screenshot({ path: loop + String(i).padStart(3, '0') + '.png', clip })
    if (i % 20 === 0) console.log('Loop', i)
  }
  console.log('Spot samples', labels.join(' / '))
  await page.close()
}
if (flag('install')) {
  install()
} else {
  const server = await preview({ build: { outDir }, preview: { port: 0, host: '127.0.0.1' } })
  const browser = await launch()
  try {
    const url = server.resolvedUrls!.local[0]
    if (!flag('loop-only'))
      await artwork(
        await browser.newPage({
          viewport: { width: 1440, height: 810 },
          deviceScaleFactor: 4 / 3,
          reducedMotion: 'reduce',
        }),
        await browser.newPage({ viewport: { width: 1920, height: 1280 }, reducedMotion: 'reduce' }),
        url,
      )
    if (!flag('stills-only'))
      await captureLoop(
        await browser.newPage({ viewport: { width: 1440, height: 850 }, reducedMotion: 'reduce' }),
        url,
      )
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
    await server.close()
  }
  if (!flag('stills-only') && !flag('proofs')) {
    const py = spawnSync(process.execPath, ['scripts/python.ts', 'scripts/loop.py', root], {
      stdio: 'inherit',
    })
    if (py.status !== 0) throw Error('Loop encoding failed')
  }
  console.log('Review assets under', root)
}
