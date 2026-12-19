import type { Assets } from '../data.ts'
import type { Storm } from '../model/site.ts'
import type { Run } from '../model/simulate.ts'
import { measured, modelDepth, type Units } from './format.ts'
import { esc } from './icons.ts'
import type { View } from './map.ts'

export function markers(assets: Assets) {
  return assets.site.sensors
    .map(
      (
        s,
        i,
      ) => `<button class="marker" data-site="${i}" aria-label="Inspect FloodNet at ${esc(s.name)}">
   <span class="beacon"><span></span></span>
   <span class="stem"></span><span class="flag"><b>${esc(s.name)}</b><span class="values"><span class="observed"></span><span class="predicted"></span></span></span></button>`,
    )
    .join('')
}
export function readings(storm: Storm, run: Run, minute: number, k: number, u: Units) {
  document.querySelectorAll<HTMLElement>('.marker').forEach((el, i) => {
    const d = measured(storm.observations[i], minute)
    const model = modelDepth(run, minute, i)
    const measuredText = d === null ? '—' : u.d(d)
    el.querySelector('.observed')!.textContent = measuredText
    el.querySelector('.predicted')!.textContent = u.d(model)
    el.title = 'FloodNet ' + measuredText + ' · Model ' + u.d(model)
    el.classList.toggle('selected', k === i)
  })
}
export function overlays(view: View, assets: Assets, k: number, mobile: boolean, u: Units) {
  const w = view.width,
    h = view.h
  const short = h < 490
  const markers = assets.site.sensors.map((s) => view.project(s.x, s.y))
  document.querySelectorAll<HTMLElement>('.marker').forEach((el, i) => {
    const { x, y } = markers[i]
    el.style.transform = 'translate(' + x + 'px,' + y + 'px)'
    el.hidden = x < 14 || x > w - 12 || y < 16 || y > h - (mobile || short ? 66 : 112)
    el.classList.toggle('selected', k === i)
    const check = markers[k]
    el.classList.toggle(
      'compact',
      i !== k && (mobile || short || Math.hypot(x - check.x, y - check.y) < 196 || view.zoom > 1050),
    )
    el.classList.toggle(
      'downward',
      y < (short ? 68 : mobile ? 125 : 148) ||
        (i !== k && x > check.x && y > check.y - 58 && y < h - 240),
    )
    el.style.setProperty('--offset', Math.min(0, w - x - 95) + Math.max(0, 95 - x) + 'px')
  })
  const labelNode = document.getElementById('labels')!
  const names: string[] = [],
    labels: string[] = []
  const locations: { x: number; y: number }[] = []
  const long = view.zoom > 950
  for (const [name, x, y, angle, len] of assets.streets) {
    if (len * view.scale < (long ? 34 : 75) || names.includes(name)) continue
    if (long && !/AVE|BLVD|JAMAICA|HILLSIDE|LIBERTY/.test(name)) continue
    const p = view.project(x, y)
    if (p.x < 55 || p.x > w - 80 || p.y < (mobile ? 56 : 78) || p.y > h - (mobile ? 100 : 174)) continue
    if (p.x < (mobile ? 180 : 250) && p.y < (mobile ? 83 : 130)) continue
    if (markers.some((m) => Math.hypot(m.x - p.x, m.y - p.y - 30) < 110)) continue
    if (locations.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < (mobile ? 115 : 152))) continue
    const a = (angle * Math.PI) / 180 + view.angle
    let r = (Math.atan2(Math.sin(a) * Math.sin(view.pitch), Math.cos(a)) * 180) / Math.PI
    if (r > 90) r -= 180
    if (r < -90) r += 180
    names.push(name)
    locations.push(p)
    labels.push(
      `<span style="left:${p.x}px;top:${p.y}px;transform:translate(-50%,-50%) rotate(${r}deg)">${esc(name)}</span>`,
    )
    if (names.length >= (mobile ? 3 : 11)) break
  }
  labelNode.innerHTML = labels.join('')
  const compass = document.getElementById('compass')!
  compass.style.setProperty(
    '--angle',
    Math.atan2(Math.sin(view.angle), Math.cos(view.angle) * Math.sin(view.pitch)) + 'rad',
  )
  const mPerUnit = u.metric ? 1 : 0.3048,
    target = (mobile ? 51 : 88) / view.scale / mPerUnit
  const scale =
    [1, 2, 5, 10, 20, 25, 50, 100, 150, 200, 250, 500, 1000, 2000].filter((v) => v <= target).at(-1) ??
    1
  const scaleBar = document.getElementById('scale')!
  scaleBar.innerHTML = `${scale} ${u.metric ? 'm' : 'ft'}<span style="width:${(scale * mPerUnit * view.scale).toFixed(1)}px"></span>`
}
