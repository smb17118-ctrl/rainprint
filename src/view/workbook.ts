import { downloadText } from './download.ts'
import { documentSet, type Packet } from './report.ts'
import { esc, icon } from './icons.ts'

const types = {
  html: 'text/html',
  geojson: 'application/geo+json',
  dxf: 'application/dxf',
  svg: 'image/svg+xml',
  csv: 'text/csv',
  sites: 'text/csv',
  runs: 'text/csv',
}
type Type = keyof typeof types
const labels: Record<Type, string> = {
  html: 'Report HTML',
  geojson: 'GeoJSON',
  dxf: 'DXF',
  svg: 'Plan SVG',
  csv: 'Costs CSV',
  sites: 'Sites CSV',
  runs: 'Runs CSV',
}

export function mountReport(dialog: HTMLDialogElement, c: Packet) {
  const { ref, files, stem } = documentSet(c)
  const div = dialog.querySelector<HTMLElement>('#dialog-body')!
  const btn = (k: Type) =>
    `<button data-save="${k}" title="Download ${labels[k]}">${icon('download', 14)}${labels[k]}</button>`
  dialog.classList.add('paper-preview')
  div.innerHTML = `<div id="filebar">
 <button id="print-report" disabled>${icon('file', 16)}Print / Save PDF</button>${btn('html')}${btn('svg')}${btn('dxf')}${btn('geojson')}${btn('csv')}${btn('sites')}${btn('runs')}
 </div>
 <div id="paper-nav"><p>${esc(c.pair.title)}<span> · ${ref}</span></p><div><button id="report-zoom" aria-pressed="false">Zoom</button><button id="go-plan">Plan sheet</button><button id="go-top">Summary</button></div></div>
 <iframe title="Preliminary engineering report" id="print-page" src="about:blank"></iframe>`
  const frame = div.querySelector<HTMLIFrameElement>('iframe')!
  const print = div.querySelector<HTMLButtonElement>('#print-report')!
  let wide = false
  const resize = () => {
    const doc = frame.contentDocument
    if (!doc) return
    const scale = wide ? 1 : Math.min(1, doc.documentElement.clientWidth / 795)
    if (scale > 0) doc.documentElement.style.setProperty('--page-scale', String(scale))
  }
  const zoom = div.querySelector<HTMLButtonElement>('#report-zoom')!
  zoom.onclick = () => {
    const doc = frame.contentDocument
    if (!doc) return
    const current = Array.from(doc.querySelectorAll('.sheet')).find(
      (s) => s.getBoundingClientRect().bottom > 45,
    )
    wide = !wide
    zoom.textContent = wide ? 'Fit' : 'Zoom'
    zoom.setAttribute('aria-pressed', String(wide))
    resize()
    current?.scrollIntoView({ block: 'start' })
    frame.contentWindow?.scrollTo({ left: 0 })
  }
  const resizeObserver = new ResizeObserver(resize)
  frame.onload = () => {
    if (!frame.contentDocument?.querySelector('.sheet')) return
    resize()
    resizeObserver.observe(frame)
    print.disabled = false
    print.onclick = () => {
      frame.contentWindow?.focus()
      frame.contentWindow?.print()
    }
  }
  frame.srcdoc = files.html()
  const go = (index: number) =>
    frame.contentDocument?.querySelectorAll('.sheet')[index]?.scrollIntoView({ block: 'start' })
  div.querySelector<HTMLButtonElement>('#go-plan')!.onclick = () => go(1)
  div.querySelector<HTMLButtonElement>('#go-top')!.onclick = () => go(0)
  for (const el of div.querySelectorAll<HTMLButtonElement>('[data-save]')) {
    const k = el.dataset.save as Type
    const suffix = k === 'sites' || k === 'runs' ? k + '.csv' : k
    el.onclick = () => downloadText(stem + '.' + suffix, files[k](), types[k])
  }
  dialog.addEventListener(
    'close',
    () => {
      resizeObserver.disconnect()
      dialog.classList.remove('paper-preview')
      if (frame.isConnected) div.replaceChildren()
    },
    { once: true },
  )
}
