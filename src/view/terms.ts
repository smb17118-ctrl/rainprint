/** Short definitions are shared by the reading guide and the numeric rows.
 * Touch, mouse and keyboard users can open the same explanation. */
import { esc } from './icons.ts'
const sections = {
  'Read the map': {
    FloodNet:
      'Ultrasonic sensors measure the depth of water above the pavement beneath each instrument.',
    'Peak depth':
      'The highest depth during the event, even if the measured and simulated peaks occur at different times.',
    'Rainfall rate': 'The bar height shows how much rain would accumulate in an hour at that rate.',
    Replay:
      'Stored snapshots of a completed simulation let you move through the storm without recalculating it.',
    Cell: 'One square of the terrain grid, with a ground height, water depth and flow in each horizontal direction.',
    'Drainage capacity':
      'The largest rate at which a modeled area can send water into its drainage system.',
    'Uniform loss':
      'The simpler drainage model removes water at a fixed rate from connected hard surfaces.',
    Inlet: 'A street opening that lets water enter a sewer and takes less water when clogged.',
    'Below-grade risk':
      'Deep exterior water coincides with a residential footprint whose lot records a basement below ground.',
    'Road exposure':
      'The length of mapped street above a depth threshold. Actual road closures are unknown.',
    Radar: 'A weather radar estimates rainfall over the neighborhood.',
    Gauge: 'An instrument that collects rain at a particular location.',
  },
  'Follow the water': {
    Rainprint: 'The original locations of rain that contributes to a selected flood.',
    Tag: 'A simulated sample of rainfall with a known volume and starting cell.',
    'Median origin distance':
      'Half the sampled tags started closer to the selected point and half farther away.',
    'Contributing blocks': 'Approximate tax blocks where at least one selected rain tag started.',
    'Traced volume':
      'Estimated deep water beside buildings at peak exposure, adding up the weights of the tags.',
    'Rain fates':
      'The bands show how rain on each surface ends up in storage, in drains, outside the map or on the ground.',
    'Largest balance gap':
      'The largest difference between the tagged and simulated amounts in each fate, divided by all rain.',
    'Concentration curve':
      'The share of harmful water from a growing area of blocks, starting with the largest contribution per area.',
    Pervious: 'A surface that can absorb rain, such as soil in a planted yard.',
  },
  'Design and cost': {
    'Auto-design':
      'Rank possible sites by traced water per dollar and test additions by replaying the whole storm.',
    'Blue roof': 'A roof that temporarily holds rain and releases it through a controlled outlet.',
    'Green roof': 'A roof with plants and soil that can hold part of a storm.',
    'Permeable pavement': 'A porous surface that drains into a stone layer under the paving.',
    'Curb rain garden': 'A planted area beside a street that collects runoff and lets it soak in.',
    'Cloudburst plaza': 'A low public space designed to hold water during intense rain.',
    'Subsurface storage': 'A buried reservoir that temporarily holds runoff.',
    'Sewer upgrade':
      'Extra capacity in a modeled drainage area. Inlets can still limit what reaches it.',
    'Typical capital': 'The central estimate of the up-front construction cost.',
    'Capital range': 'Low and high construction cost estimates for these quantities.',
    'Annual care': 'Expected yearly upkeep based on an assumed share of construction cost.',
    'Assumed drawdown':
      'Time for a full storage area to empty at the specified outlet rate without more inflow.',
    'Extra trunk flow':
      'Additional water the main sewer could carry each second if the inlets and downstream pipes allow it.',
    'Damage avoided':
      'Estimated direct loss without the plan minus loss with it. A negative value means an increase.',
    'Sensitivity range': 'How the paired result changes when a model assumption varies.',
    Hazard: 'A screening measure that combines water depth, current speed and a debris allowance.',
    GeoJSON: 'A file of mapped geometries and attributes for geographic information systems.',
    DXF: 'A drawing exchange file for drafting software. The plan uses projected coordinates in metres.',
    CSV: 'A table of quantities and prices that opens in a spreadsheet.',
  },
  'Check a prediction': {
    Calibration: 'Choose the drainage settings that best fit the observations used for training.',
    'Held out': 'Compare a storm with settings chosen using only the other storms.',
    Ensemble: 'Repeat the model with alternative rainfall inputs to see how much the result changes.',
    'Mean absolute peak error':
      'Average size of the peak depth miss, ignoring whether the model was high or low.',
    'Fit within profiles':
      'Compares errors with the spread of measured depths around each flood’s own mean at each sensor.',
    'Pooled curve fit':
      'Nash–Sutcliffe efficiency across all measured instants, compared with their overall mean.',
    NSE: 'Nash–Sutcliffe efficiency compares the model with simply using the mean measured depth.',
    'Water balance error':
      'How much rain remains unexplained after adding stored, absorbed, drained and exported water.',
    Benchmark: 'A controlled test with a known answer or a strict physical requirement.',
    'Reference run': 'A reproducible calculation using higher precision than a live graphics preview.',
    GPU: 'The graphics processor updates many parts of the flood map at once.',
    Worker: 'A background calculation that leaves the page free to respond to input.',
    WebGL: 'The browser graphics interface used for the perspective map and accelerated previews.',
  },
}
const terms = new Map(Object.values(sections).flatMap((rows) => Object.entries(rows)))
export function term(name: string, hint: string) {
  const tip = hint || terms.get(name)
  return tip
    ? `<button type="button" class="term" data-tip="${esc(tip)}" aria-description="${esc(tip)}">${esc(name)}</button>`
    : `<span>${esc(name)}</span>`
}
export function readingGuide() {
  return (
    '<h3 class="guide-title">Terms used in Rainprint</h3>' +
    Object.entries(sections)
      .map(
        ([topic, rows]) =>
          `<details class="terms"><summary>${esc(topic)}</summary><dl>${Object.entries(rows)
            .map(([name, description]) => '<dt>' + esc(name) + '</dt><dd>' + esc(description) + '</dd>')
            .join('')}</dl></details>`,
      )
      .join('')
  )
}
export function installTips(dialog: HTMLDialogElement) {
  let host: HTMLElement | null = null
  const tip = document.createElement('div')
  tip.id = 'key-note'
  tip.setAttribute('role', 'tooltip')
  tip.hidden = true
  let pinned = false
  let timer = 0
  const clear = () => {
    window.clearTimeout(timer)
    tip.hidden = true
    tip.remove()
    pinned = false
    host = null
  }
  const hideSoon = () => {
    window.clearTimeout(timer)
    if (!pinned) timer = window.setTimeout(clear, 140)
  }
  const show = (source: HTMLElement, lock = false) => {
    window.clearTimeout(timer)
    if (pinned && source === host && !lock) return
    host = source
    pinned = lock
    tip.textContent = source.dataset.tip!
    ;(dialog.open ? dialog : document.body).append(tip)
    tip.hidden = false
    const r = source.getBoundingClientRect(),
      w = tip.offsetWidth,
      h = tip.offsetHeight
    tip.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.x + r.width / 2 - w / 2)) + 'px'
    tip.style.top =
      (r.top >= h + 13 ? r.top - h - 7 : Math.min(r.bottom + 7, innerHeight - h - 9)) + 'px'
  }
  const label = (e: Event) =>
    e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null
  document.addEventListener('pointerover', (e) => {
    const el = label(e)
    if (el && e.pointerType !== 'touch' && !pinned) show(el)
  })
  document.addEventListener('pointerout', (e) => {
    if (label(e) === host && document.activeElement !== host) hideSoon()
  })
  tip.onpointerenter = () => window.clearTimeout(timer)
  tip.onpointerleave = () => {
    if (document.activeElement !== host) hideSoon()
  }
  document.addEventListener('focusin', (e) => {
    const el = label(e)
    if (el) show(el)
    else clear()
  })
  document.addEventListener('focusout', (e) => {
    if (label(e) === host) clear()
  })
  document.addEventListener(
    'click',
    (e) => {
      const el = label(e)
      if (el) {
        e.stopPropagation()
        if (el === host && pinned) clear()
        else show(el, true)
      } else clear()
    },
    true,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && host) {
        e.preventDefault()
        e.stopImmediatePropagation()
        clear()
      }
    },
    true,
  )
  document.addEventListener('scroll', clear, true)
  dialog.addEventListener('close', clear)
  window.addEventListener('resize', clear)
}
