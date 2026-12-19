import { icon } from './icons.ts'
import { repo } from '../data.ts'
import bench from '../../results/analytical.json' with { type: 'json' }
import gpu from '../../results/gpu.json' with { type: 'json' }
import budget from '../../results/budget.json' with { type: 'json' }
import particle from '../../results/tagging.json' with { type: 'json' }
import inletGpu from '../../results/gpu-l1.json' with { type: 'json' }
import fullGpu from '../../results/gpu-4m.json' with { type: 'json' }
export const gates = {
  ...bench,
  B1: budget,
  P1: particle,
  G1: { ...gpu, pass: gpu.pass && inletGpu.pass && fullGpu.pass },
}
export const gateLine =
  Object.values(gates).filter((g) => g.pass).length + '/' + Object.keys(gates).length + ' tests passed'
export const tabs = ['trace', 'fix', 'prove'] as const
export type Tab = (typeof tabs)[number]
const btn = (name: 'plus' | 'minus' | 'focus' | 'expand', label: string) =>
  `<button data-camera="${name}" aria-label="${label}" title="${label}">${icon(name, 18)}</button>`
export function shell() {
  return `<header>
  <div class="wordmark"><img src="./rainprint.svg" alt="" width="33" height="36"/>Rainprint</div>
  <div class="place">${icon('pin', 17)} Hollis, Queens <span>NYC</span></div>
  <div class="header-end">
    <button id="info" class="icon-btn" title="How to read the map" aria-label="How to read the map">${icon('info', 20)}</button>
    <button id="units" title="Switch units" aria-label="Switch between US and metric units"><span id="us">US</span><span id="metric">Metric</span></button>
    <button id="tour" class="tour-btn">${icon('play', 16)}<span>60<span class="tour-long">-second</span><span class="tour-short">s</span> tour</span></button>
  </div>
  </header>
  <main id="workspace">
   <div id="map-region">
    <canvas id="scene" tabindex="0" aria-label="Interactive flood map of Hollis. Drag to pan. Shift and drag to rotate. Use arrows or plus and minus to navigate. Enter selects the center."></canvas>
    <div class="vignette"></div>
    <span id="keyboard-target" aria-hidden="true"></span>
    <canvas id="origins" aria-hidden="true" hidden></canvas>
    <div id="labels" aria-hidden="true"></div>
    <div id="sensors"></div>
    <div id="paint-brush" aria-hidden="true" hidden></div>
    <div id="comparison" hidden>
     <div id="division"><button id="split-handle" role="slider" aria-valuemin="8" aria-valuemax="92" aria-label="Move the before and after divider">${icon('right', 16)}${icon('right', 16)}</button></div>
     <div id="compare-readout">
     <div id="compare-name"></div>
     <span>Before <b id="compare-a"></b></span><span>With plan <b id="compare-b"></b></span>
     <button id="depth-change" type="button" title="Compare the rounded map depths at this time. Cyan means less water with the plan. Orange means more.">Highlight changes</button>
     </div>
    </div>
    <div class="weather" id="weather"></div>
    <div class="map-tools">
     <button id="compass" title="Reset north" aria-label="Reset north"><b>N</b><svg width="20" height="23" viewBox="0 0 20 23" fill="none"><path d="M10 1 18.5 21 10 16Z" fill="#6adfff"/><path d="M10 1 1.5 21 10 16Z" fill="white"/></svg></button>
     <div class="map-buttons">${btn('plus', 'Zoom in')}${btn('minus', 'Zoom out')}${btn('focus', 'Center on sensor')}${btn('expand', 'Fit all sensors')}</div>
    </div>
    <div id="legend"></div>
    <div id="scale"></div>
    <div id="map-hint" role="status" hidden></div>
    <section id="playback" aria-label="Storm timeline">
     <button id="play" aria-label="Pause replay">${icon('pause', 22)}</button>
     <div class="now"><time id="time"></time><span id="intensity"></span></div>
     <div class="time-axis" id="axis"></div>
     <button id="speed" title="Change playback speed">1×</button>
    </section>
   </div>
   <aside id="panel" aria-label="Rainprint tools">
    <button class="drawer" id="drawer" aria-label="Expand or collapse details" aria-expanded="false"><span></span></button>
    <nav role="tablist" aria-label="Investigation steps">${tabs.map((t) => `<button role="tab" id="tab-${t}" aria-controls="detail" data-tab="${t}">${icon(t, 17)} ${t.toUpperCase()}</button>`).join('')}</nav>
    <section id="detail" role="tabpanel"></section>
   </aside>
   <div id="tour-drawing" aria-hidden="true" hidden></div>
   <section id="tour-card" aria-label="Guided tour" aria-live="polite" hidden></section>
  </main>
  <footer>
   <button id="evidence" aria-label="Open the evidence panel">${icon('verified', 16)}<span id="evidence-summary">4 sensors</span><i></i><span>${gateLine}</span><i class="desktop"></i><span class="desktop">Open data</span>${icon('right', 14)}</button>
   <span class="credit">FloodNet · NYC Open Data · USGS · NOAA</span>
   <a href="${repo}" target="_blank" rel="noopener">${icon('code', 16)} <span>Source</span>${icon('external', 13)}</a>
  </footer>
  <dialog id="dialog" aria-labelledby="dialog-title"><div class="dialog-bar"><h2 id="dialog-title"></h2><button class="icon-btn" id="close" aria-label="Close dialog">${icon('close', 21)}</button></div><div id="dialog-body"></div></dialog>`
}
