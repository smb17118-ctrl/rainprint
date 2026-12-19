import { mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { launch } from '../scripts/browser.ts'
import { json, localSite } from '../scripts/local-site.ts'
import type { Study } from '../scripts/observational.ts'
import { observationFile } from '../src/model/observation-files.ts'
import { live } from '../src/data.ts'

const remote = process.argv.includes('--live')
const server = remote
  ? undefined
  : await preview({ build: { outDir: 'dist' }, preview: { port: 0, host: '127.0.0.1', open: false } })
const url = remote ? live : server!.resolvedUrls!.local[0]
const root = 'test-results/' + (remote ? 'live-' : '') + 'sensor-files/'
mkdirSync(root, { recursive: true })
const study = json<Study>('results/validation.json')
const { storms } = localSite()
const browser = await launch()
try {
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [1440, 900],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      reducedMotion: 'reduce',
      acceptDownloads: true,
    })
    p.setDefaultTimeout(60000)
    const faults: string[] = []
    p.on('pageerror', (e) => faults.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') faults.push(m.text())
    })
    p.on('response', (r) => {
      if (r.status() >= 400) faults.push(String(r.status()) + ' ' + r.url())
    })
    const at = (q: string) => p.locator(q)
    const shot = async (name: string) => {
      await p.screenshot({ path: root + width + '-' + name + '.png' })
      for (const q of [
        '#detail',
        'dialog[open]',
        'dialog[open] #dialog-body',
        '.sensor-record',
        '.sensor-record table',
      ]) {
        const excess = await at(q).evaluateAll((els) =>
          els.map((el) => el.scrollWidth - el.clientWidth),
        )
        assert(
          excess.every((e) => e <= 1),
          q + ' ' + name + ' overflow ' + excess,
        )
      }
      assert.deepEqual(faults, [])
    }
    await p.goto(url + '?show=prove' + (width === 320 ? '&flat=1' : ''))
    await at('#app[data-ready]').waitFor()
    await at('.by-sensor').waitFor()
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(350)
    await shot('landing')
    if (width >= 390) {
      for (const q of ['.study svg[role=img]', '.by-sensor']) {
        assert(
          await at(q).evaluate((el) => {
            const rect = el.getBoundingClientRect()
            const host = el.closest('#detail')!.getBoundingClientRect()
            return rect.top >= host.top && rect.bottom <= Math.min(host.bottom, window.innerHeight)
          }),
          'Open Prove must show ' + q + ' on ' + width,
        )
      }
    }
    const weak = study.held.sensors.toSorted((a, b) => a.depthFraction - b.depthFraction)[0]
    assert(weak.depthFraction < study.held.sensors[0].depthFraction)
    const lowest = await at('.lowest-rate').innerText()
    assert(lowest.includes(study.sensors[weak.sensor].split(' / ')[0]))
    assert(lowest.includes(weak.depthHits + '/' + weak.count))
    const absent = study.folds.find(
      (f) => !study.held.pairs.some((pair) => pair.storm === f.heldOut && pair.sensor === weak.sensor),
    )!.heldOut
    for (const mode of ['withheld', 'calibrated'] as const) {
      const held = mode === 'withheld'
      if (!held) {
        await at('#units').click()
        await at('[data-score=calibrated]').click()
      }
      await at('.by-sensor').click()
      assert.equal(await at('.sensor-record [data-evidence-sensor]').count(), study.sensors.length)
      await at('[data-evidence-sensor="' + weak.sensor + '"]').click()
      const card = at('.sensor-record')
      assert.equal(await card.locator('h3').innerText(), study.sensors[weak.sensor])
      assert(
        (await card.innerText()).includes(
          held ? 'Held out · peaks in inches' : 'Calibration · peaks in centimeters',
        ),
      )
      const missing = card.locator('tr').filter({ hasText: absent })
      assert.equal(await missing.locator('td').count(), 1)
      assert.match(await missing.innerText(), /No profile · excluded/)
      await shot(mode)
      for (const kind of ['peaks', 'observations', 'minutes'] as const) {
        const [download] = await Promise.all([
          p.waitForEvent('download'),
          at('[data-verify-file=' + kind + ']').click(),
        ])
        const expected = observationFile(study, storms, mode, kind)
        assert.equal(download.suggestedFilename(), expected.name)
        const out = root + width + '-' + expected.name
        await download.saveAs(out)
        assert(
          readFileSync(out, 'utf8') === expected.text,
          expected.name + ' must preserve the protocol, all rows and full precision',
        )
      }
      await shot(mode + '-files')
      await missing.locator('button').click()
      await at('#detail [data-storm="' + absent + '"][aria-pressed=true]').waitFor()
      assert((await at('#detail').innerText()).includes('Missing readings'))
      assert((await at('.by-sensor').innerText()).includes(weak.depthHits + '/' + weak.count))
      await shot(mode + '-excluded')
      await at('[data-evidence=folds]').click()
      assert.equal(await at('dialog [data-verify-file]').count(), 3)
      await at('#close').click()
    }
    assert.deepEqual(faults, [])
    console.log(width, 'Prove on arrival, weakest sensor, exclusion and six byte-identical CSVs passed')
    await p.close()
  }
} finally {
  await browser.close()
  await server?.close()
}
