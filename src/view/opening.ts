import type { FirstReading } from '../data.ts'
import { peakDisplay } from './details.ts'
import { dateName, type Units } from './format.ts'
import { esc, icon } from './icons.ts'

/** The sensor and run summaries arrive ahead of the large rasters. Keep
 * only working controls on the poster, even on a very slow connection. */
export function opening(app: HTMLElement, u: Units, requested: string | null) {
  const tour = app.querySelector<HTMLButtonElement>('#tour')!
  const units = app.querySelector<HTMLButtonElement>('#units')!
  const original = tour.innerHTML
  const preview = document.createElement('section')
  preview.id = 'opening-view'
  preview.className = 'section'
  preview.innerHTML = '<div class="reading"></div><div class="opening-status" role="status"></div>'
  app.querySelector('#workspace')!.append(preview)
  let queued = requested === 'tour'
  let reading: FirstReading | undefined
  function updateStatus() {
    tour.innerHTML = queued ? icon('close', 16) + 'Cancel tour' : original
    tour.setAttribute('aria-pressed', String(queued))
    preview.querySelector('.opening-status')!.textContent = queued
      ? 'Your tour will start when the map is ready.'
      : 'Loading the storm replay…'
  }
  function render() {
    if (!reading) return
    const { site, storm, run } = reading
    preview.querySelector('.reading')!.innerHTML = `
      <div class="overline"><i class="pulse"></i> FloodNet · ${esc(dateName(storm))}</div>
      <h2>${esc(site.sensors[0].name)}</h2>
      ${peakDisplay(storm, run, 0, u)}`
  }
  units.onclick = () => {
    u.metric = !u.metric
    app.classList.toggle('metric', u.metric)
    render()
  }
  tour.onclick = () => {
    queued = !queued
    updateStatus()
  }
  updateStatus()
  return {
    show(data: FirstReading) {
      reading = data
      render()
      performance.mark('reading')
    },
    finish() {
      units.onclick = tour.onclick = null
      tour.innerHTML = original
      tour.setAttribute('aria-pressed', 'false')
      preview.remove()
      return queued ? 'tour' : requested === 'tour' ? null : requested
    },
  }
}
