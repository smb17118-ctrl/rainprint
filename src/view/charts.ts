import type { Storm, Profile } from '../model/site.ts'
import type { Run } from '../model/simulate.ts'
import { INCH } from '../model/hydrology.ts'
import { timeName, Units, measured, modelDepth } from './format.ts'

export function timeline(storm: Storm) {
  const length = storm.rain.length
  const bins = Math.min(144, length)
  const max = Math.max(1e-10, ...storm.rain)
  const bars = Array.from({ length: bins }, (_, i) => {
    const v = Math.max(
      ...storm.rain.slice(Math.floor((i * length) / bins), Math.floor(((i + 1) * length) / bins)),
    )
    return `<rect x="${i * 5}" y="${Math.round(44 - (v * 40) / max)}" width="3.7" height="${Math.max(1, Math.round((v * 40) / max))}" rx=".7"/>`
  }).join('')
  const ticks = Array.from(
    { length: 5 },
    (_, i) => `<span>${timeName(storm, (length * i) / 4).replace(':00', '')}</span>`,
  ).join('')
  return `<svg class="hyeto" viewBox="0 0 ${bins * 5} 46" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="rain-color"><stop stop-color="var(--cyan)" offset="0%" id="elapsed"/><stop stop-color="#4c6477" offset="0%" id="remaining"/></linearGradient></defs><g fill="url(#rain-color)" id="rain-bars">${bars}</g></svg>
  <div class="ticks">${ticks}</div><div class="rain-cursor"></div>
  <input id="scrub" type="range" min="0" max="${length}" value="0" step=".1" aria-label="Replay time" />`.replace(
    '<linearGradient id="rain-color"',
    '<linearGradient gradientUnits="userSpaceOnUse" x1="0" x2="' + bins * 5 + '" id="rain-color"',
  )
}
const X = 34,
  Y = 10,
  W = 272,
  H = 108
const pt = (x: number, y: number) => x.toFixed(2) + ' ' + y.toFixed(2)
export function graph(storm: Storm, run: Run, k: number, u: Units, alternate?: Run | null) {
  const obs = storm.observations[k]
  const total = storm.rain.length
  const high = Math.max(run.deepest[k], (obs?.peakIn ?? 0) * INCH, alternate?.deepest[k] ?? 0, 0.05)
  const minTick = 10 ** Math.floor(Math.log10(u.depth(high) / 3))
  const step = [1, 2, 2.5, 5, 10].map((v) => v * minTick).find((v) => v >= u.depth(high) / 3)!
  const max = step * 3
  const x = (m: number) => X + (W * m) / total
  const y = (d: number) => Y + H * (1 - u.depth(d) / max)
  const lines = Array.from({ length: 4 }, (_, i) => {
    const top = Y + (H * i) / 3
    return `<path d="M${X} ${top}h${W}" stroke="#324150" stroke-dasharray="${i === 3 ? '0' : '2 3'}"/><text x="${X - 7}" y="${top + 3.5}" text-anchor="end">${+(max - step * i).toFixed(2)}</text>`
  }).join('')
  const tick = Array.from(
    { length: 5 },
    (_, i) =>
      `<text x="${x((total * i) / 4)}" y="138" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}">${timeName(storm, (total * i) / 4).replace(':00', '')}</text>`,
  ).join('')
  const curve = (run: Run) =>
    run.series.map((v, i) => (i ? 'L' : 'M') + pt(x(i), y(v.sensor[k]))).join('')
  const observed = (o: Profile) =>
    o.depthIn
      .map(
        (d, i) =>
          (!i || o.seconds[i] - o.seconds[i - 1] > 300 ? 'M' : 'L') +
          pt(x(o.seconds[i] / 60), y(d * INCH)),
      )
      .join('')
  const model = curve(run)
  return `<div class="graph" data-axis="${max}">
  <svg viewBox="0 0 320 146" preserveAspectRatio="none" role="img" aria-label="Water depth in ${u.height} at ${run.dx} metre simulation resolution. ${obs ? 'Measured peak ' + u.d(obs.peakIn * INCH, 2) : 'No recorded profile'}. Model peak ${u.d(run.deepest[k], 2)}.">
   <defs><linearGradient id="under-curve" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#24bcff" stop-opacity=".3"/><stop offset="1" stop-color="#24bcff" stop-opacity=".015"/></linearGradient></defs>
   ${lines}${tick}
   <path d="${model}L${X + W} ${Y + H}L${X} ${Y + H}Z" fill="url(#under-curve)"/>
   <g fill="none" stroke-linecap="round" stroke-linejoin="round">
     <path d="${model}" stroke="#48c9ff" stroke-width="2.25"/>
     ${alternate ? '<path d="' + curve(alternate) + '" stroke="#70e8ae" stroke-width="2"/>' : ''}
     ${obs ? '<path d="' + observed(obs) + '" stroke="#f3f8ff" stroke-width="2" stroke-dasharray="4 3"/>' : ''}
   </g>
   <g id="graph-cursor"><path d="M0 5v113" stroke="#a2b8c8" stroke-width="1" stroke-dasharray="3 3"/><circle id="model-dot" cy="118" r="3.6" fill="#48c9ff" stroke="#0d1824" stroke-width="1.4"/><circle id="obs-dot" cy="118" r="3.6" fill="white" stroke="#0d1824" stroke-width="1.4"/></g>
  </svg>
  <input aria-label="Inspect depth over time" id="depth-scrub" type="range" min="0" max="${total}" step=".1"/>
  </div>
  <div class="graph-key">${obs ? '<span class="obs-key">FloodNet</span>' : ''}<span class="model-key">Model</span>${alternate ? '<span class="plan-key">Plan</span>' : ''}<span class="unit-key">Depth (${u.height})</span></div>`
}
export function graphCursor(storm: Storm, run: Run, k: number, minute: number, u: Units) {
  const cursor = document.getElementById('graph-cursor')
  if (!cursor) return
  const axis = Number(document.querySelector<HTMLElement>('.graph')!.dataset.axis)
  const height = (m: number) => String(Y + H * (1 - u.depth(m) / axis))
  const stage = measured(storm.observations[k], minute)
  const model = modelDepth(run, minute, k)
  cursor.setAttribute('transform', 'translate(' + (X + (W * minute) / storm.rain.length) + ' 0)')
  document.getElementById('model-dot')!.setAttribute('cy', height(model))
  const dot = document.getElementById('obs-dot')!
  dot.setAttribute('visibility', stage === null ? 'hidden' : 'visible')
  if (stage !== null) dot.setAttribute('cy', height(stage))
  const range = document.querySelector<HTMLInputElement>('#depth-scrub')!
  range.value = String(minute)
  range.setAttribute(
    'aria-valuetext',
    timeName(storm, minute) +
      ', model ' +
      u.d(model) +
      ', measured ' +
      (stage === null ? 'unavailable' : u.d(stage)),
  )
}
