import { getDesign, getReplay, type Assets, type Replay, type DesignAssets } from './data.ts'
import type { Storm } from './model/site.ts'
import { evaluate, type TrialResult } from './live.ts'
import { estimate, validatePlan, inventory, physicalEdits, type Plan } from './model/practices.ts'
import { keys, type Key } from './model/portfolios.ts'
import { greedy } from './model/optimize.ts'
import { Drawing, type Brush } from './model/paint.ts'
import P from './model/parameters.json' with { type: 'json' }
import { shortMoney, type Units } from './view/format.ts'
import {
  type DesignMode,
  type Pair,
  chooser,
  working,
  designHome,
  drawingControls,
  costTable,
  pairPanel,
  allImpacts,
  designHelp,
  designComparison,
  costCurve,
} from './view/design.ts'
import { centerOf, clamp, type View, type Layer, type Point } from './view/map.ts'

type Controls = {
  state: () => { storm: Storm; replay: Replay; k: number; visible: boolean }
  gpu: boolean
  refresh: (reset?: boolean) => void
  position: (minute: number) => void
  redraw: () => void
  hint: (message: string) => void
  dialog: (title: string, body: string) => void
  pause: () => void
  closeDrawer: () => void
  stopDrainage: () => void
}

export class Designer {
  private assets: Assets
  private view: View
  private layer: Layer
  private u: Units
  private ui: Controls
  private pending?: Promise<DesignAssets>
  private loaded?: DesignAssets
  private error = false
  private draft?: Drawing
  private ctrl?: AbortController
  private progress = ''
  private budget = P.optimization.budgets.value[1]
  page: DesignMode
  pair?: Pair
  constructor(assets: Assets, view: View, layer: Layer, u: Units, ui: Controls) {
    this.assets = assets
    this.view = view
    this.layer = layer
    this.u = u
    this.ui = ui
    this.page = this.available.length ? 'auto' : 'paint'
  }
  get available() {
    const { storm } = this.ui.state()
    return keys.filter((key) =>
      this.assets.suite?.models.some((s) => s.storm === storm.id && s.plan === key),
    )
  }
  get drawing() {
    return (this.draft ??= new Drawing(inventory(this.assets.grid, this.assets.buildings)))
  }
  get painting() {
    return (
      this.ui.state().visible &&
      this.page === 'paint' &&
      !this.pair &&
      !this.ctrl &&
      this.drawing.brush !== 'pan'
    )
  }
  async preload() {
    if (!this.available.length) return
    if (!this.pending) {
      this.error = false
      this.pending = getDesign()
      try {
        this.loaded = await this.pending
      } catch {
        this.pending = undefined
        this.error = true
      }
      if (this.ui.state().visible && this.page === 'auto' && !this.ctrl) this.ui.refresh(false)
    }
  }
  html(drains: () => string) {
    const ids = this.available
    const top = chooser(this.page, !!ids.length)
    if (this.ctrl) return top + working(this.progress)
    if (this.pair) return top + pairPanel(this.pair, this.ui.state().k, this.u, this.loaded, ids)
    if (this.page === 'drains') return top + drains()
    if (this.page === 'paint')
      return (
        top + drawingControls(this.drawing, this.u, estimate(this.assets.grid, this.drawing.plan()))
      )
    if (!this.error && !this.pending) void this.preload()
    if (this.loaded) return top + designHome(this.loaded, ids, this.u, this.budget)
    return (
      top +
      '<div class="section"><p role="status">' +
      (this.error
        ? 'Saved plans unavailable. Try reconnecting, or use Paint.'
        : 'Loading saved plans…') +
      '</p>' +
      (this.error ? '<button class="secondary" id="retry-design">Retry</button>' : '') +
      '</div>'
    )
  }
  bind() {
    const brush = document.querySelector<HTMLSelectElement>('#brush')
    if (brush)
      brush.onchange = () => {
        this.drawing.brush = brush.value as Brush
        this.ui.refresh(false)
        document.getElementById('brush')?.focus({ preventScroll: true })
      }
    const slider = document.querySelector<HTMLInputElement>('#live-budget')
    if (slider)
      slider.oninput = () => {
        this.budget = Number(slider.value)
        slider.setAttribute('aria-valuetext', shortMoney(this.budget))
        document.getElementById('budget-output')!.textContent = shortMoney(this.budget)
      }
  }
  overlay() {
    const { edits } = this.layer
    edits.fill(0)
    if (this.ui.state().visible) {
      if (this.pair) {
        for (const group of this.pair.plan) for (const cell of group.cells) edits[cell] = 255
      } else if (this.page === 'paint') this.drawing.render(edits)
    }
    this.layer.revision++
  }
  begin(p: Point) {
    if (!this.painting) return false
    this.ui.pause()
    this.ui.closeDrawer()
    this.move(p)
    return true
  }
  move(p: Point) {
    if (!this.painting) return
    this.drawing.move(p, this.layer.edits)
    this.layer.revision++
    this.ui.redraw()
  }
  end() {
    if (!this.draft?.active) return
    const n = this.draft.finish()
    if (!this.painting) return
    this.ui.refresh(false)
    if (!n) this.ui.hint('No change here. Select a mint cell or try a wider brush.')
  }
  private setStatus(message: string, pct?: number) {
    this.progress = message
    if (!this.ui.state().visible) return
    const label = document.getElementById('design-progress')
    if (label) label.textContent = message
    const meter = document.querySelector<HTMLProgressElement>('#design-meter')
    if (meter && pct !== undefined) meter.value = pct
  }
  private start(status: string) {
    this.stop()
    this.ui.stopDrainage()
    const ctrl = (this.ctrl = new AbortController())
    this.progress = status
    this.ui.pause()
    this.ui.refresh()
    return ctrl
  }
  stop() {
    this.ctrl?.abort()
    this.ctrl = undefined
  }
  select(page: DesignMode) {
    this.stop()
    this.ui.stopDrainage()
    this.page = page
    this.pair = undefined
    if (page === 'paint') this.ui.pause()
    if (this.ui.state().visible) this.ui.refresh()
  }
  changedStorm() {
    const old = this.pair?.key
    this.stop()
    this.pair = undefined
    if (this.page === 'auto' && !this.available.length) this.page = 'paint'
    if (old && this.available.includes(old)) void this.open(old)
  }
  private finish(pair: Pair, ctrl: AbortController) {
    if (ctrl !== this.ctrl) return
    this.ctrl = undefined
    this.pair = pair
    if (this.ui.state().visible) {
      this.ui.closeDrawer()
      this.ui.refresh()
      const series = pair.before.series
      const best = series.reduce((a, b) => (b.harmful > a.harmful ? b : a))
      this.ui.position(series.indexOf(best))
    }
  }
  private fail(ctrl: AbortController, message: string) {
    if (this.ctrl !== ctrl) return
    this.ctrl = undefined
    if (!this.ui.state().visible) return
    this.ui.refresh(false)
    this.ui.hint(message)
  }
  get canExport() {
    return !!this.pair || this.available.includes('showcase')
  }
  async designForReport() {
    return this.pair ?? this.saved('showcase')
  }
  private async saved(key: Key): Promise<Pair> {
    const { storm, replay } = this.ui.state()
    const [data, other] = await Promise.all([
      (this.pending ??= getDesign()),
      getReplay(storm.id, key, replay.frames),
    ])
    this.loaded = data
    const o = data.plans.options.find((p) => p.id === key)!
    validatePlan(this.drawing.inv, o.plan)
    if (other.run.dx !== replay.run.dx || other.run.storm !== storm.id)
      throw new Error('Mismatched replay')
    // The replay JSON rounds large absolute dollar amounts for transfer.
    // Subtract the full-precision paired summaries when they are available.
    const rows = this.assets.suite?.models.filter((r) => r.storm === storm.id && r.dx === replay.run.dx)
    const before = rows?.find((r) => r.plan === 'base')
    const after = rows?.find((r) => r.plan === key)
    return {
      before: before && after ? { ...replay.run, impact: before.impact } : replay.run,
      after: before && after ? { ...other.run, impact: after.impact } : other.run,
      frameA: replay.frames,
      frameB: other.frames,
      plan: o.plan,
      cost: o.cost,
      title: o.label,
      mode: 'Reference',
      key,
      steps: o.steps,
    }
  }
  comparison() {
    if (!this.loaded) return
    const { storm, k } = this.ui.state()
    this.ui.dialog(
      'What the budget buys',
      designComparison(
        this.loaded,
        this.assets.suite,
        storm,
        this.u,
        k,
        this.assets.site.sensors[k].name,
      ),
    )
  }
  async open(key: Key) {
    if (!this.available.includes(key)) return
    this.page = 'auto'
    const ctrl = this.start('Opening the paired reference runs…')
    try {
      this.finish(await this.saved(key), ctrl)
    } catch {
      if (!this.loaded) {
        this.pending = undefined
        this.error = true
      }
      this.fail(ctrl, 'Could not open this comparison. Check your connection and retry.')
    }
  }
  private async test(quick: boolean) {
    const { grid, buildings } = this.assets
    const { storm, replay } = this.ui.state()
    const ctrl = this.start('Computing the baseline…')
    const { signal } = ctrl
    const setup = P.optimization
    const started = performance.now()
    const deadline = started + 1000 * setup.short.value
    const solve = async (plan: Plan, name: string) => {
      validatePlan(this.drawing.inv, plan)
      const input = {
        grid,
        buildings,
        storm,
        candidate: replay.run.candidate,
        factor: setup.factor.value,
        edits: physicalEdits(grid, plan),
        gpu: this.ui.gpu,
      }
      return evaluate(
        input,
        (v) => {
          const p = quick
            ? (100 * (performance.now() - started)) / (deadline - started)
            : ((plan.length ? 100 : 0) + v) / 2
          this.setStatus(name + ' · ' + Math.round(v) + '%', Math.min(100, p))
        },
        signal,
      )
    }
    try {
      const baseline = await solve([], 'Baseline')
      let plan: Plan, other: TrialResult, steps: Pair['steps']
      if (quick) {
        const store = new WeakMap<Plan, TrialResult>()
        let trial = 0
        const final = await greedy(
          grid,
          { plan: [], steps: [], harmful: baseline.kpi.harmful },
          this.loaded!.plans.shortlist,
          this.budget,
          async (p) => {
            const id = String(++trial)
            const result = await solve(p, 'Testing placement ' + id)
            store.set(p, result)
            return { id, harmful: result.kpi.harmful }
          },
          () => !signal.aborted && performance.now() < deadline,
        )
        if (!final.plan.length) {
          this.fail(
            ctrl,
            trial
              ? 'No tested placement reduced exposure within this search.'
              : 'Time elapsed during the baseline. Use the saved plans or Paint.',
          )
          return
        }
        plan = final.plan
        other = store.get(plan)!
        steps = final.steps
      } else {
        plan = this.drawing.plan()
        other = await solve(plan, 'Your plan')
      }
      if (other.mode !== baseline.mode) {
        this.fail(ctrl, 'The graphics context changed during the test. Run the pair again.')
        return
      }
      this.finish(
        {
          before: baseline,
          after: other,
          frameA: baseline.frames,
          frameB: other.frames,
          plan,
          cost: estimate(grid, plan),
          title: quick ? 'Quick search' : 'Your painted plan',
          mode: other.mode,
          steps,
        },
        ctrl,
      )
    } catch {
      this.fail(ctrl, 'Calculation stopped. Try a shorter storm or a saved plan.')
    }
  }
  locate() {
    if (!this.pair) return
    const points = this.pair.plan.flatMap((g) => g.cells.map((c) => centerOf(this.assets.grid, c)))
    if (!points.length) return
    const bounds = points.reduce(
      (a, p) => [Math.min(a[0], p.x), Math.min(a[1], p.y), Math.max(a[2], p.x), Math.max(a[3], p.y)],
      [Infinity, Infinity, -Infinity, -Infinity],
    )
    const [left, top, right, bottom] = bounds
    const z = clamp(Math.hypot(right - left, bottom - top) * 1.55, 265, 5400)
    this.view.focus(
      (left + right) / 2 - z * 0.14 * Math.cos(this.view.angle),
      (top + bottom) / 2 + z * 0.14 * Math.sin(this.view.angle),
      z,
    )
    this.ui.closeDrawer()
    this.ui.redraw()
  }
  click(el: HTMLButtonElement) {
    const { tool, plan, radius, brush } = el.dataset
    if (tool) {
      this.select(tool as DesignMode)
      document
        .querySelector<HTMLButtonElement>('[data-tool="' + tool + '"]')
        ?.focus({ preventScroll: true })
      return
    }
    if (plan) {
      void this.open(plan as Key)
      return
    }
    if (brush) this.drawing.brush = brush as Brush
    if (radius) this.drawing.radius = Number(radius)
    if (el.id === 'undo') this.drawing.undo()
    if (el.id === 'clear-paint') this.drawing.clear()
    if (brush || radius || el.id === 'undo' || el.id === 'clear-paint') {
      this.ui.refresh(false)
      document
        .querySelector<HTMLButtonElement>(
          brush
            ? '[data-brush="' + brush + '"]'
            : radius
              ? '[data-radius="' + radius + '"]'
              : '#' + el.id,
        )
        ?.focus({ preventScroll: true })
      return
    }
    const modal = this.ui.dialog
    switch (el.id) {
      case 'end-pair':
        this.select(this.page)
        break
      case 'retry-design':
        void this.preload()
        this.ui.refresh(false)
        break
      case 'stop-design':
        this.stop()
        this.ui.refresh()
        break
      case 'test-paint':
        void this.test(false)
        break
      case 'quick':
        void this.test(true)
        break
      case 'fit-plan':
        this.locate()
        break
      case 'what-design':
        modal('How sites are chosen', designHelp())
        break
      case 'paint-costs':
        modal(
          'Quantities and costs',
          costTable(this.pair?.cost ?? estimate(this.assets.grid, this.drawing.plan()), this.u),
        )
        break
      case 'impact-detail':
        modal('Exposure and direct loss', allImpacts(this.pair!, this.u))
        break
      case 'compare-design':
        this.comparison()
        break
      case 'quick-details':
        modal('Live search', costCurve(this.pair!.before.kpi.harmful, this.pair!.steps!, this.u))
        break
    }
  }
}
