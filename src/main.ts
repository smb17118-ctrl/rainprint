import { opening } from './view/opening.ts'
import { changeKey } from './view/depth-change.ts'
import type { FilmClock } from './view/film.ts'
import './style.css'
import './evidence.css'
import './trace.css'
import './design.css'
import './view/workbook.css'
import './view/compact.css'
import { Designer } from './designer.ts'
import { installTips } from './view/terms.ts'
import { Explorer } from './explorer.ts'
import { eventWindow } from './model/event-time.ts'
import { observationFile } from './model/observation-files.ts'
import { downloadText } from './view/download.ts'
import { chartRun, evidencePanel, evidenceDetails, type Comparison } from './view/evidence.ts'
import { getAssets, featured, available, repo, getReplay, type Assets, type Replay } from './data.ts'
import { icon, esc } from './view/icons.ts'
import { shell, tabs, type Tab } from './view/shell.ts'
import { tracePanel, fixPanel, provePanel, impactHelp, help, scorecard } from './view/details.ts'
import { markers, readings, overlays } from './view/overlays.ts'
import { dateName, timeName, Units, modelDepth, depthKey } from './view/format.ts'
import { timeline, graphCursor } from './view/charts.ts'
import {
  View,
  paintMap,
  topDown,
  startRenderer,
  bindCamera,
  clamp,
  type Layer,
  type Point,
} from './view/map.ts'
import { displayDepth } from './model/frames.ts'
import { evaluate, type TrialResult } from './live.ts'
import { tour, tourText } from './view/tour.ts'

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const params = new URLSearchParams(location.search)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
// A short phone in landscape needs the side panel to leave room for the map.
const compact = matchMedia('(max-width: 559px), (max-width: 760px) and (min-height: 560px)')
const app = byId('app')
app.innerHTML = shell()
performance.mark('shell')
const u = new Units()
const preview = opening(app, u, params.get('show'))
const assetsPromise = getAssets(preview.show)
let earlyRenderer = startRenderer(byId<HTMLCanvasElement>('scene'), params.has('flat'))
performance.mark('context')
async function start(assets: Assets) {
  const { grid, site, storms, study } = assets
  const view = new View(grid)
  const region = byId('map-region')
  const detail = byId('detail'),
    dialog = byId<HTMLDialogElement>('dialog')
  installTips(dialog)
  let { canvas, painter, mode } = await paintMap(
    byId<HTMLCanvasElement>('scene'),
    assets,
    view,
    earlyRenderer,
  )
  const missedScene = !!earlyRenderer && mode === 'flat'
  earlyRenderer = null
  if (params.has('worker') && mode === 'gpu') mode = 'worker'
  const entry = preview.finish()
  performance.mark('scene')
  let tab: Tab = 'trace',
    k = 0
  let storm = storms.find((s) => s.id === featured)!
  let replay = assets.replay
  let graphSource = replay.run
  let comparison: Comparison = 'withheld'
  let trialLevel: 'L0' | 'L1' = replay.run.candidate.level === 'L1' ? 'L1' : 'L0'
  const hasStudy = () => study?.folds.some((f) => f.heldOut === storm.id) ?? false
  let minute = storm.observations[k]!.peakSec / 60 - 4
  let playing = !reduced.matches && !params.has('still')
  let speed = 1,
    split = 0.5,
    dirty = true
  let before: TrialResult | null = null,
    after: TrialResult | null = null,
    rate = 36
  let trial: AbortController | undefined
  const cache = new Map<string, Replay>([[featured, replay]])
  const layer: Layer = {
    frames: replay.frames,
    minute,
    after: null,
    split,
    difference: false,
    time: 0,
    rain: 0,
    heat: new Uint8Array(grid.ground.length),
    edits: new Uint8Array(grid.ground.length),
    revision: 0,
  }
  const mobile = () => compact.matches
  const origins = new Explorer(view, layer, u, {
    state: () => ({ storm, run: replay.run, minute, k }),
    refresh: (reset) => {
      const visible = origins.active && tab === 'trace'
      app.classList.toggle('tracing', visible)
      byId('sensors').hidden = visible || !!layer.after
      byId('map-hint').hidden = true
      panel(reset)
      reposition()
      legend()
    },
    setTime: position,
    hint,
    dialog: showDialog,
    position: reposition,
    playStop: pause,
  })
  const designer = new Designer(assets, view, layer, u, {
    state: () => ({ storm, replay, k, visible: tab === 'fix' }),
    get gpu() {
      return mode === 'gpu'
    },
    refresh: (reset = true) => {
      if (tab === 'fix') syncDesign(reset)
    },
    position,
    redraw: reposition,
    hint,
    dialog: showDialog,
    pause,
    closeDrawer: () => drawer(false),
    stopDrainage: () => {
      trial?.abort()
      trial = undefined
    },
  })
  const focus = (width = mobile() ? 365 : 620) => {
    const s = site.sensors[k]
    view.focus(s.x + (mobile() ? 18 : 38), s.y + 14, width)
    reposition()
  }
  const planDivider = () => (mobile() ? 0.325 : 0.364)
  function frameShowcase() {
    // Keep proposed roofs and the pond at 183rd in view together.
    const sensor = site.sensors[0]
    split = planDivider()
    if (mobile()) view.focus(sensor.x - 195, sensor.y - 204, 690)
    else view.focus(sensor.x - 205, sensor.y - 160, 790)
    reposition()
  }
  function fit() {
    const xs = site.sensors.map((a) => a.x),
      ys = site.sensors.map((a) => a.y)
    view.focus(
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2,
      mobile() ? 1550 : 1800,
    )
    reposition()
  }
  const cursor = byId('paint-brush')
  let pointer: Point | undefined
  function showBrush() {
    const point = pointer ?? (document.activeElement === canvas ? { x: view.cx, y: view.cy } : null)
    cursor.hidden = !designer.painting || !point
    if (!point || cursor.hidden) return
    const d = designer.drawing.radius * 2 * view.scale
    cursor.style.left = point.x + 'px'
    cursor.style.top = point.y + 'px'
    cursor.style.width = d + 'px'
    cursor.style.height = d * Math.sin(view.pitch) + 'px'
    cursor.classList.toggle('erase', designer.drawing.brush === 'erase')
  }
  function bindSurface() {
    bindCamera(canvas, view, reposition, inspect, designer)
    if (!view.flat) canvas.addEventListener('webglcontextlost', recoverMap, { once: true })
    canvas.addEventListener('pointermove', (e) => {
      const box = canvas.getBoundingClientRect()
      pointer = { x: e.clientX - box.left, y: e.clientY - box.top }
      showBrush()
    })
    for (const event of ['pointerleave', 'pointercancel', 'keydown', 'blur', 'focus'])
      canvas.addEventListener(event, () => {
        pointer = undefined
        showBrush()
      })
  }
  function recoverMap() {
    if (view.flat) return
    const restoreFocus = document.activeElement === canvas
    const retired = painter
    designer.end()
    pointer = undefined
    const flat = topDown(canvas, assets, view, true)
    canvas = flat.canvas
    painter = flat.painter
    mode = flat.mode
    bindSurface()
    resize()
    app.dataset.mode = mode
    byId('info').setAttribute('title', 'How to read the map · ' + mode)
    if (tab === 'fix') panel(false)
    painter.render(view, layer)
    if (restoreFocus) canvas.focus({ preventScroll: true })
    hint('Switched to the overhead map. Your storm and selections are unchanged.')
    retired.dispose()
  }
  function reposition() {
    // The chapter card covers a large part of a short phone screen.
    // Frame the map above it while keeping the normal pan and zoom scale.
    if (view.h < 420) {
      view.cy = view.h * (mobile() ? 0.477 : 0.46)
      if (stage >= 0 && stage < 5) {
        const bottom =
          byId('tour-card').getBoundingClientRect().top - region.getBoundingClientRect().top
        const anchor =
          stage === 2 ? bottom * 0.4 : stage === 3 ? bottom * 0.76 : Math.max(72, bottom * 0.6)
        view.cy = Math.min(view.cy, anchor)
      }
      byId('keyboard-target').style.top = view.cy + 'px'
    }
    showBrush()
    dirty = true
    overlays(view, assets, k, mobile(), u)
    const p = split * view.width
    byId('comparison').style.width = view.width + 'px'
    byId('division').style.left = p + 'px'
    layer.split = p / view.w
    byId('split-handle').setAttribute('aria-valuenow', String(Math.round(split * 100)))
  }
  function resize() {
    const w = region.clientWidth,
      h = region.clientHeight
    const availableWidth = mobile() ? w : byId('panel').offsetLeft - 6
    view.layout(w, h, availableWidth * 0.5, h * (mobile() ? 0.477 : 0.46), availableWidth)
    const marker = byId('keyboard-target')
    marker.style.left = view.cx + 'px'
    marker.style.top = view.cy + 'px'
    painter.resize(w, h)
    reposition()
  }
  let hintTimer = 0
  let probing = false
  function hint(message: string, probe = false) {
    probing = probe
    const box = byId('map-hint')
    box.hidden = false
    box.textContent = message
    clearTimeout(hintTimer)
    hintTimer = window.setTimeout(() => (box.hidden = true), 4400)
  }
  function showDialog(title: string, html: string) {
    byId('dialog-title').textContent = title
    byId('dialog-body').innerHTML = html
    dialog.scrollTop = 0
    dialog.showModal()
  }
  async function openReport() {
    endTour()
    pause()
    const snapshot = storm,
      index = k
    const title = 'Engineering report and exports'
    showDialog(
      title,
      '<p role="status" id="preparing-report">Preparing the drawing and storm comparisons…</p>',
    )
    const spinner = document.getElementById('preparing-report')
    try {
      const [packet, pair] = await Promise.all([
        import('./view/workbook.ts'),
        designer.designForReport(),
      ])
      if (!dialog.open || !spinner?.isConnected || storm !== snapshot) return
      packet.mountReport(dialog, { assets, pair, storm: snapshot, k: index })
    } catch {
      if (spinner?.isConnected)
        spinner.textContent = 'Could not prepare the report. Reconnect or try another plan.'
    }
  }
  function updatePlayback() {
    byId('play').innerHTML = icon(playing ? 'pause' : 'play', 22)
    byId('play').setAttribute('aria-label', playing ? 'Pause replay' : 'Play replay')
  }
  function position(t: number) {
    if (probing) {
      byId('map-hint').hidden = true
      probing = false
    }
    minute = clamp(t, 0, storm.rain.length)
    layer.minute = minute
    layer.rain = (storm.rain[Math.min(Math.floor(minute), storm.rain.length - 1)] ?? 0) * 60
    const percent = (minute / storm.rain.length) * 100 + '%'
    byId('time').textContent = timeName(storm, minute)
    byId('intensity').textContent = u.intensity(layer.rain)
    byId('axis').style.setProperty('--progress', percent)
    byId('elapsed').setAttribute('offset', percent)
    byId('remaining').setAttribute('offset', percent)
    const bar = byId<HTMLInputElement>('scrub')
    bar.value = String(minute)
    bar.setAttribute('aria-valuetext', timeName(storm, minute))
    graphCursor(storm, graphSource, k, minute, u)
    readings(storm, replay.run, minute, k, u)
    if (layer.after) {
      const pair = designer.pair
      const a = pair?.before ?? before,
        b = pair?.after ?? after
      if (a && b) {
        byId('compare-name').textContent = site.sensors[k].name + ' · Model'
        const before = modelDepth(a, minute, k),
          after = modelDepth(b, minute, k)
        const left = byId('compare-a'),
          right = byId('compare-b')
        left.textContent = u.d(before, 2)
        right.textContent = u.d(after, 2)
        right.dataset.direction =
          left.textContent === right.textContent ? 'same' : after < before ? 'lower' : 'higher'
      }
    }
    dirty = true
  }
  function pause() {
    playing = false
    updatePlayback()
  }
  function go(t: number) {
    if (stage !== -1) endTour()
    pause()
    origins.seek(t)
    position(t)
  }
  function flip() {
    if (origins.active) change('trace')
    if (!playing && minute >= storm.rain.length) position(0)
    playing = !playing
    updatePlayback()
  }
  function setDifference(active: boolean) {
    layer.difference = active && !!layer.after
    byId('map-hint').hidden = true
    byId('division').hidden = layer.difference
    byId('depth-change').textContent = layer.difference ? 'Back to split view' : 'Highlight changes'
    byId('comparison').classList.toggle('change-mode', layer.difference)
    legend()
    dirty = true
  }
  function legend() {
    if (layer.difference && layer.after) {
      byId('legend').innerHTML =
        `<div>Change <span>≥ ${u.d(changeKey.thresholdCm / 100, 1)}</span></div><i class="difference-key"></i><div class="legend-ends"><span>Less water</span><span>More</span></div>`
      return
    }
    if (origins.active && origins.lens !== 'flow') {
      byId('legend').innerHTML =
        '<div>' +
        origins.label +
        '</div><i class="heat-key"></i><div class="legend-ends"><span>Low</span><span>High</span></div>'
      return
    }
    byId('legend').innerHTML =
      `<div>Water depth <span>(${u.height})</span></div><i></i><div class="legend-ends">${(u.metric ? depthKey.metric : depthKey.us).map((s) => '<span>' + s + '</span>').join('')}</div>`
  }
  function setWeather() {
    byId('weather').innerHTML = `<button id="storm-button" title="Storm details">${icon('rain', 24)}
    <span><span class="overline">STORM REPLAY</span><b>${dateName(storm)}</b></span>${icon('down', 16)}</button>`
    byId('axis').innerHTML = timeline(storm)
    byId<HTMLInputElement>('scrub').oninput = (e) => go(Number((e.target as HTMLInputElement).value))
  }
  function panel(reset = true) {
    for (const t of tabs) {
      const btn = byId('tab-' + t)
      btn.setAttribute('aria-selected', String(t === tab))
      btn.tabIndex = t === tab ? 0 : -1
    }
    detail.setAttribute('aria-labelledby', 'tab-' + tab)
    const old = detail.scrollTop
    graphSource = replay.run
    if (tab === 'trace')
      detail.innerHTML = origins.active
        ? origins.html()
        : tracePanel(site, storm, replay.run, k, u, origins.enabled, origins.indexed)
    else if (tab === 'fix')
      detail.innerHTML = designer.html(() =>
        fixPanel(storm, replay.run, k, u, before, after, rate, mode, trialLevel),
      )
    else if (study && hasStudy()) {
      graphSource = chartRun(study, storm, replay.run, comparison)
      detail.innerHTML = evidencePanel(study, site, storm, graphSource, k, u, comparison)
    } else detail.innerHTML = provePanel(site, storm, replay.run, k, u)
    if (tab === 'prove' && designer.canExport) {
      const text = designer.pair?.title ?? 'Surface & roof plan'
      const target = detail.querySelector('#scorecard')
      target?.insertAdjacentHTML(
        'afterend',
        `<button id="open-exports">${icon('file', 17)} Report and exports</button><p class="note">${esc(text)} · GeoJSON, DXF, CSV</p>`,
      )
    }
    detail.scrollTop = reset ? 0 : old
    const depth = byId<HTMLInputElement>('depth-scrub')
    if (depth) depth.oninput = () => go(Number(depth.value))
    const cap = byId<HTMLInputElement>('capacity')
    if (cap)
      cap.oninput = () => {
        rate = Number(cap.value)
        byId('trial-rate').textContent = u.intensity(rate)
      }
    if (tab === 'fix') designer.bind()
    if (trial && tab === 'fix' && byId('solve')) byId('solve').textContent = 'Stop comparison'
    graphCursor(storm, graphSource, k, minute, u)
  }
  function change(t: Tab) {
    origins.leave()
    app.classList.remove('tracing')
    legend()
    tab = t
    syncDesign(true)
  }
  function syncDesign(reset: boolean) {
    const show = tab === 'fix'
    const pair = show ? designer.pair : undefined
    const capacity = show && designer.page === 'drains' && before && after
    layer.frames = pair?.frameA ?? (capacity ? before!.frames : replay.frames)
    const next = pair?.frameB ?? (capacity ? after!.frames : null)
    const switched = next !== layer.after
    layer.after = next
    if (switched || !next) setDifference(false)
    designer.overlay()
    const painting = designer.painting
    byId('comparison').hidden = !layer.after
    byId('sensors').hidden = !!layer.after || painting
    app.classList.toggle('painting', painting)
    app.classList.toggle('comparing', !!layer.after)
    panel(reset)
    position(minute)
    reposition()
  }
  function choose(index: number) {
    k = index
    if (origins.active) change(tab)
    if (dialog.open) dialog.close()
    focus()
    panel()
    position(minute)
  }
  function switchSensor() {
    showDialog(
      'FloodNet sensors',
      site.sensors
        .map((s, i) => {
          const o = storm.observations[i]
          return `<button class="choice" data-site="${i}" aria-pressed="${k === i}"><b>${esc(s.name)}</b><span>${o ? u.d(o.peakIn * 0.0254, 2) + ' peak' : 'No profile'}</span></button>`
        })
        .join('') +
        '<p>Depth is relative to the pavement under each sensor. The model subtracts the surveyed offset from its estimate at the nearby street low point.</p>',
    )
  }
  function switchStorm() {
    showDialog(
      'Choose a storm',
      storms
        .filter(
          (s) =>
            available.includes(s.id) ||
            assets.suite?.stormIds.includes(s.id) ||
            study?.folds.some((f) => f.heldOut === s.id),
        )
        .map((s) => {
          const w = eventWindow(s)
          const text = w
            ? `<small><time datetime="${w.from}">${w.clock} NY</time> · <time datetime="${esc(w.key)}">UTC key ${esc(w.key)}</time></small>`
            : ''
          return `<button class="choice storm-option" data-storm="${s.id}" aria-pressed="${storm.id === s.id}"><b>${dateName(s)}${s.kind === 'check' ? ' · check' : ''}${text}</b><span>${s.kind === 'design' ? u.intensity(s.mm) : u.rain(s.mm)}</span></button>`
        })
        .join('') +
        '<p>Recorded storms use a NOAA radar estimate spread uniformly over Hollis. Dates and times are local to New York. File names use the UTC start date, which can be a day later. Design storms use a constant rate for one hour.</p>',
    )
  }
  let request = 0
  async function loadStorm(id: string) {
    if (dialog.open) dialog.close()
    const key = ++request
    pause()
    if (!cache.has(id)) hint('Opening the storm replay…')
    try {
      const result = cache.get(id) ?? (await getReplay(id))
      if (key !== request) return
      trial?.abort()
      trial = undefined
      before = after = null
      cache.set(id, result)
      replay = result
      if (cache.size > 3)
        for (const old of cache.keys()) {
          if (old !== featured && old !== id) {
            cache.delete(old)
            break
          }
        }
      byId('map-hint').hidden = true
      storm = storms.find((s) => s.id === id)!
      minute = storm.observations[k] ? storm.observations[k]!.peakSec / 60 : replay.run.peakMinute
      trialLevel = replay.run.candidate.level === 'L1' ? 'L1' : 'L0'
      setWeather()
      designer.changedStorm()
      change(tab)
      origins.preload()
    } catch {
      if (key === request) hint('Replay unavailable. Try again when connected.')
    }
  }
  async function runTrial() {
    if (trial) {
      trial.abort()
      trial = undefined
      panel(false)
      return
    }
    const ctrl = (trial = new AbortController())
    pause()
    const target = rate
    const progress = (p: number) => {
      if (tab === 'fix' && trial === ctrl)
        byId('progress').textContent = 'Solving both grids · ' + Math.round(p) + '%'
    }
    panel(false)
    progress(0)
    const input = {
      grid,
      buildings: assets.buildings,
      storm,
      factor: 8,
      edits: [],
      gpu: mode === 'gpu',
    }
    try {
      const baseline =
        before ??
        (await evaluate(
          { ...input, candidate: replay.run.candidate },
          (p) => progress(p / 2),
          ctrl.signal,
        ))
      const other = await evaluate(
        {
          ...input,
          candidate: {
            level: trialLevel,
            capacity: target,
            clog: trialLevel === 'L1' ? (replay.run.candidate.clog ?? 0.5) : undefined,
          },
        },
        (p) => progress(50 + p / 2),
        ctrl.signal,
      )
      if (trial !== ctrl) return
      trial = undefined
      before = baseline
      after = other
      rate = target
      if (tab === 'fix') {
        change('fix')
        position(replay.run.peakMinute)
        detail.scrollTop = detail.scrollHeight
      }
    } catch {
      if (trial === ctrl) {
        trial = undefined
        panel(false)
        hint('Preview stopped. The reference run is still available.')
      }
    }
  }
  function inspect(p: Point) {
    if (p.x < 0 || p.y < 0 || p.x >= site.nx * site.dx || p.y >= site.ny * site.dx)
      return hint('Outside the Hollis model')
    if (designer.begin(p)) {
      designer.end()
      return
    }
    if (tab === 'trace' && origins.enabled) {
      endTour()
      drawer(false)
      void origins.select(p)
      return
    }
    if (stage !== -1) endTour()
    pause()
    const sample = (f: typeof layer.frames) => {
      const width = (site.nx * site.dx) / f.nx
      const index = Math.floor(p.x / width) + Math.floor(p.y / width) * f.nx
      const h = displayDepth(f, minute, index)
      const label = h > 0 ? (h >= 2.55 ? '≥ ' : '') + u.d(h, 1) : ''
      return { width, label }
    }
    if (layer.difference && layer.after) {
      const left = sample(layer.frames).label,
        right = sample(layer.after).label
      hint(
        left || right
          ? 'Map estimate · ' +
              (left || 'none shown') +
              ' before → ' +
              (right || 'none shown') +
              ' with plan'
          : 'No water shown here on either map',
        true,
      )
      return
    }
    const f =
      layer.after && view.project(p.x, p.y).x > layer.split * view.w ? layer.after : layer.frames
    const { width, label } = sample(f)
    hint('Surface water · ' + (label || 'Below display threshold') + ' · ' + width + ' m grid', true)
  }
  function drawer(expanded: boolean) {
    byId('panel').classList.toggle('expanded', expanded)
    byId('drawer').setAttribute('aria-expanded', String(expanded))
  }
  let tourTime = 0,
    tourLast = 0,
    tourPaused = false,
    stage = -1
  function updateTourPause() {
    const control = byId('tour-pause')
    const label = tourPaused ? 'Resume' : 'Pause'
    control.textContent = label
    control.setAttribute('aria-label', label + ' tour')
  }
  function endTour() {
    const reset = stage !== -1 && view.h < 420
    const restore = byId('tour-card').contains(document.activeElement)
    stage = -1
    tourPaused = false
    if (restore) byId('tour').focus({ preventScroll: true })
    byId('tour-card').hidden = true
    byId('tour').setAttribute('aria-pressed', 'false')
    app.classList.remove('touring')
    app.removeAttribute('data-stage')
    byId('tour-drawing').hidden = true
    byId('tour-drawing').replaceChildren()
    if (reset) reposition()
  }
  function tourStage(index: number, now = performance.now()) {
    if (index < 0 || index >= tour.length) {
      endTour()
      return
    }
    if (dialog.open) dialog.close()
    if (index === 0) {
      // A slower storm requested before the tour must not replace May
      // underneath an explanation of the measured flood.
      ++request
      byId('map-hint').hidden = true
    }
    const focused = byId('tour-card').contains(document.activeElement)
      ? document.activeElement!.id
      : document.activeElement === byId('tour') && document.activeElement.matches(':focus-visible')
        ? 'tour-pause'
        : ''
    stage = index
    tourLast = now
    tourTime = tour[index].start * 1000
    drawer(false)
    byId('tour-card').hidden = false
    app.dataset.stage = String(index)
    byId('tour-drawing').hidden = true
    const plan = assets.suite?.models.find((r) => r.storm === storm.id && r.plan === 'showcase')
    const baseline = assets.suite?.models.find((r) => r.storm === storm.id && r.plan === 'base')
    byId('tour-card').innerHTML = tourText(index, {
      concentration: origins.concentration,
      savedShare:
        baseline?.kpi.harmful && plan ? 1 - plan.kpi.harmful / baseline.kpi.harmful : undefined,
      observed: u.d(storm.observations[0]!.peakIn * 0.0254, 2),
      modeled: u.d(replay.run.deepest[0], 2),
      trace: origins.indexed,
      plans: designer.available.includes('showcase'),
      evidence: study?.held.pooled,
    })
    updateTourPause()
    if (focused) {
      const next = document.getElementById(focused) as HTMLButtonElement | null
      ;(next && !next.disabled ? next : byId('next')).focus({ preventScroll: true })
    }
    byId('tour').setAttribute('aria-pressed', 'true')
    app.classList.add('touring')
    pause()
    if (index === 0) {
      k = 0
      change('trace')
      focus()
      position(tourBeginning())
      origins.preload()
      void designer.preload()
    }
    if (index === 1) {
      choose(0)
      change('trace')
      position(storm.observations[0]!.peakSec / 60)
    }
    if (index === 2) {
      change('trace')
      choose(0)
      if (origins.indexed) void origins.select()
      else fit()
    }
    if (index === 3) {
      choose(0)
      split = 0.5
      change('fix')
      if (designer.available.includes('showcase')) {
        frameShowcase()
        if (designer.pair?.key !== 'showcase') void designer.open('showcase')
        else position(replay.run.peakMinute)
      } else {
        designer.select('drains')
        if (!after) void runTrial()
      }
    }
    if (index === 4) {
      comparison = 'withheld'
      k = 0
      change('prove')
      focus()
      position(storm.observations[0]!.peakSec / 60)
    }
    if (index === 5) {
      change('prove')
      if (designer.canExport) {
        detail.scrollTop = detail.scrollHeight
        void showDrawing()
      } else focus()
    }
  }
  async function showDrawing() {
    try {
      const [sheet, data, pair] = await Promise.all([
        import('./view/plan-sheet.ts'),
        import('./model/deliverables.ts'),
        designer.designForReport(),
      ])
      if (stage !== 5) return
      const drawing = byId('tour-drawing')
      drawing.innerHTML = sheet.planSheet(assets, data.lots(grid, pair.plan), pair.title)
      drawing.hidden = false
    } catch {
      if (stage === 5) hint('Open the report to retry loading the drawing.')
    }
  }
  function tourBeginning() {
    return Math.max(0, storm.observations[0]!.peakSec / 60 - 38)
  }
  function tickTour(now: number) {
    if (tourPaused) return
    tourTime += Math.max(0, now - tourLast)
    tourLast = now
    const t = tourTime / 1000
    if (t >= tour[stage].end) {
      tourStage(stage + 1, now)
      return
    }
    byId('tour-card').querySelector('progress')!.value = t
    if (stage === 0) position(tourBeginning() + (t * 38) / tour[0].end)
    if (stage === 3 && layer.after && !reduced.matches) {
      const start = designer.pair?.key === 'showcase' ? planDivider() : 0.5
      const phase = (t - tour[3].start) / (tour[3].end - tour[3].start)
      split = start + (0.79 - start) * Math.sin(Math.PI * phase) ** 2
      reposition()
    }
  }
  const moveSplit = (x: number) => {
    split = clamp(x / view.width, 0.08, 0.92)
    reposition()
  }
  const handle = byId('split-handle')
  handle.onpointerdown = (e) => handle.setPointerCapture(e.pointerId)
  handle.onpointermove = (e) => {
    if (handle.hasPointerCapture(e.pointerId))
      moveSplit(e.clientX - region.getBoundingClientRect().left)
  }
  handle.onkeydown = (e) => {
    const value: Record<string, number> = {
      ArrowRight: split + 0.05,
      ArrowUp: split + 0.05,
      ArrowLeft: split - 0.05,
      ArrowDown: split - 0.05,
      Home: 0,
      End: 1,
    }
    if (Object.hasOwn(value, e.key)) {
      e.preventDefault()
      moveSplit(value[e.key] * view.width)
    }
  }
  document.addEventListener('click', (e) => {
    const el = (e.target as Element).closest('button')
    if (!el) return
    const { camera, tab: openTab, open, site, storm: id, help: topic } = el.dataset
    if (tab === 'trace') {
      if (el.id === 'start-trace' || el.id === 'leave-trace') {
        endTour()
        drawer(false)
      }
      origins.click(el)
    }
    if (tab === 'fix') {
      if (el.id === 'auto-design' && k === 0) frameShowcase()
      designer.click(el)
    }
    if (el.dataset.score) {
      comparison = el.dataset.score as Comparison
      panel(false)
      detail
        .querySelector<HTMLElement>('[data-score="' + comparison + '"]')
        ?.focus({ preventScroll: true })
    }
    if (study && el.dataset.evidence) {
      const sensor = el.dataset.evidenceSensor
      const info = evidenceDetails(
        study,
        storm,
        sensor === undefined ? k : Number(sensor),
        u,
        comparison,
        el.dataset.evidence,
        storms,
      )
      showDialog(info.title, info.body)
      if (sensor !== undefined)
        dialog
          .querySelector<HTMLElement>('[data-evidence-sensor="' + sensor + '"]')
          ?.focus({ preventScroll: true })
    }
    const file = el.dataset.verifyFile
    if (study && (file === 'peaks' || file === 'observations' || file === 'minutes')) {
      const csv = observationFile(study, storms, comparison, file)
      downloadText(csv.name, csv.text, 'text/csv')
    }
    if (el.dataset.level) {
      trial?.abort()
      trial = undefined
      trialLevel = el.dataset.level as 'L0' | 'L1'
      after = null
      change('fix')
    }
    if (camera === 'focus') focus()
    if (camera === 'expand') fit()
    if (camera === 'plus' || camera === 'minus') {
      view.magnify(camera === 'plus' ? 0.72 : 1 / 0.72)
      reposition()
    }
    if (openTab || open) {
      endTour()
      change((openTab ?? open) as Tab)
      if ((openTab ?? open) === 'prove' && mobile()) drawer(true)
    }
    if (el.dataset.profile && el.dataset.station !== undefined) {
      endTour()
      choose(Number(el.dataset.station))
      void loadStorm(el.dataset.profile)
      return
    }
    if (site !== undefined) choose(Number(site))
    if (id) {
      endTour()
      void loadStorm(id)
    }
    if (topic === 'impact') showDialog('How exposure is counted', impactHelp)
    switch (el.id) {
      case 'depth-change':
        endTour()
        setDifference(!layer.difference)
        break
      case 'play':
        endTour()
        flip()
        break
      case 'speed':
        speed = speed === 4 ? 0.5 : speed * 2
        el.textContent = speed + '×'
        break
      case 'units':
        u.metric = !u.metric
        app.classList.toggle('metric', u.metric)
        legend()
        panel(false)
        position(minute)
        reposition()
        break
      case 'compass':
        view.angle = 0
        reposition()
        break
      case 'switch-sensor':
        switchSensor()
        break
      case 'storm-button':
        switchStorm()
        break
      case 'close':
        dialog.close()
        break
      case 'info':
        showDialog('Reading the twin', help(mode))
        break
      case 'evidence':
        endTour()
        change('prove')
        if (mobile()) drawer(true)
        break
      case 'tour-export':
      case 'open-report':
      case 'open-exports':
        void openReport()
        break
      case 'scorecard':
        showDialog('Benchmark scorecard', scorecard())
        break
      case 'drawer':
        drawer(!byId('panel').classList.contains('expanded'))
        break
      case 'solve':
        void runTrial()
        break
      case 'clear':
        before = after = null
        change('fix')
        break
      case 'tour':
        if (stage === -1) {
          if (storm.id === featured) tourStage(0)
          else
            void loadStorm(featured).then(() => {
              if (storm.id === featured) tourStage(0)
            })
        } else endTour()
        break
      case 'tour-pause':
        tourPaused = !tourPaused
        tourLast = performance.now()
        updateTourPause()
        break
      case 'skip':
        endTour()
        byId('tour').focus({ preventScroll: true })
        break
      case 'next':
        tourStage(stage + 1)
        break
      case 'prev':
        tourStage(stage - 1)
        break
    }
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && stage !== -1) endTour()
    if (e.key === 'Escape' && mobile() && !dialog.open) drawer(false)
    if (
      (e.target as HTMLElement)?.role === 'tab' &&
      ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)
    ) {
      e.preventDefault()
      endTour()
      const next = (tabs.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length
      change(tabs[e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : next])
      byId('tab-' + tab).focus()
    }
  })
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close()
  }
  byId('sensors').innerHTML = markers(assets)
  if (study) byId('evidence-summary').textContent = 'Tested on ' + study.folds.length + ' storms'
  setWeather()
  legend()
  updatePlayback()
  bindSurface()
  resize()
  focus()
  panel()
  position(minute)
  new ResizeObserver(resize).observe(region)
  new ResizeObserver(([box]) => {
    const height = box.borderBoxSize[0]?.blockSize ?? byId('tour-card').offsetHeight
    byId('workspace').style.setProperty('--card-height', height + 'px')
  }).observe(byId('tour-card'))
  document.addEventListener('visibilitychange', () => {
    tourLast = performance.now()
  })
  let lastPaint = 0
  function animate(now: number) {
    if (!document.hidden && !dialog.open && now - lastPaint >= (view.flat ? 150 : 32)) {
      if (stage !== -1) tickTour(now)
      else if (playing) {
        const m = minute + Math.min(250, now - lastPaint) * 0.00155 * speed
        position(m > storm.rain.length ? 0 : m)
      }
      if (origins.active && (dirty || (!reduced.matches && !params.has('still'))))
        origins.draw(reduced.matches || params.has('still') ? 0 : now)
      if (dirty || (!view.flat && playing && !reduced.matches)) {
        layer.time = reduced.matches || params.has('still') ? 0 : now / 1000
        painter.render(view, layer)
        dirty = false
      }
      lastPaint = now
    } else if ((document.hidden || dialog.open) && stage !== -1) tourLast = now
    requestAnimationFrame(animate)
  }
  performance.mark('layout')
  painter.render(view, layer)
  performance.mark('rendered')
  app.dataset.mode = mode
  app.dataset.ready = 'true'
  if (missedScene) hint('The overhead map uses the same terrain and storm data.')
  setTimeout(() => origins.preload(), 600)
  setTimeout(() => void designer.preload(), 1600)
  byId('info').setAttribute('title', 'How to read the map · ' + mode)
  if (import.meta.env.MODE === 'cinema') {
    // The local capture build controls the clock. It uses the same map,
    // sampled paths, design layers and readings as the interactive site.
    const frame: FilmClock = (cmd) => {
      pause()
      const sensor = site.sensors[0]
      if (cmd.minute !== undefined) go(cmd.minute)
      if (cmd.angle !== undefined) view.angle = cmd.angle
      if (cmd.pitch !== undefined) view.pitch = cmd.pitch
      if (cmd.zoom !== undefined || cmd.east !== undefined || cmd.south !== undefined) {
        view.focus(
          cmd.east === undefined ? view.x : sensor.x + cmd.east,
          cmd.south === undefined ? view.y : sensor.y + cmd.south,
          cmd.zoom ?? view.zoom,
        )
      }
      if (cmd.split !== undefined) moveSplit(view.width * cmd.split)
      reposition()
      if (origins.active) origins.draw(cmd.ms)
      layer.time = (cmd.waterMs ?? cmd.ms) / 1000
      painter.render(view, layer)
      dirty = false
      const { left, top } = region.getBoundingClientRect()
      const p = view.project(sensor.x + (cmd.project?.[0] ?? 0), sensor.y + (cmd.project?.[1] ?? 0))
      return {
        minute,
        x: left + p.x,
        y: top + p.y,
        w: view.width,
        h: view.h,
        bearing: view.angle,
        pitch: view.pitch,
        east: view.x - sensor.x,
        south: view.y - sensor.y,
        zoom: view.zoom,
        sensor: { x: sensor.x, y: sensor.y },
        sample:
          origins.q && !origins.q.counted
            ? { minute: origins.q.minute, target: { x: origins.q.target.x, y: origins.q.target.y } }
            : undefined,
      }
    }
    window.rainprintFrame = frame
  } else {
    // Published links enter the same actions as the on-screen controls.
    // The plain URL always starts with the storm playing (unless reduced).
    switch (entry) {
      case 'tour':
        tourStage(0)
        break
      case 'trace':
        if (origins.enabled) void origins.select()
        break
      case 'plan':
      case 'compare':
        pause()
        change('fix')
        if (designer.available.includes('showcase')) {
          frameShowcase()
          void designer.open('showcase').then(() => {
            if (
              params.get('show') === 'compare' &&
              stage === -1 &&
              tab === 'fix' &&
              k === 0 &&
              storm.id === featured &&
              designer.pair?.key === 'showcase' &&
              !dialog.open
            )
              designer.comparison()
          })
        }
        break
      case 'prove':
      case 'report':
        pause()
        change('prove')
        position(storm.observations[0]!.peakSec / 60)
        if (params.get('show') === 'prove' && mobile()) drawer(true)
        if (params.get('show') === 'report' && designer.canExport) void openReport()
        break
    }
    requestAnimationFrame(animate)
  }
}
assetsPromise.then(start).catch((error) => {
  const prior = app.querySelector('#opening-view .reading')
  delete app.dataset.ready
  app.innerHTML = `<div id="boot" role="alert"><section class="recovery-card">
  <div class="overline">Rainprint · Hollis, Queens</div>
  <h1>The map couldn’t open</h1>
  <p>Some map or storm data could not load. Check your connection and try again.</p>
  <button type="button" id="retry-opening">Retry</button>
  <a href="${repo}/blob/main/docs/VALIDATION.md" target="_blank" rel="noreferrer">Read the validation report ↗</a></section></div>`
  const retry = byId('retry-opening')
  if (prior?.querySelector('.peaks')) retry.before(prior)
  retry.onclick = () => location.reload()
  retry.focus({ preventScroll: true })
  console.warn('Rainprint could not start', error)
})
