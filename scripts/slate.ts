import type { Page } from 'playwright'
import type { Cue } from './film.ts'
import { live } from '../src/data.ts'

/** Built directly into the captured pixels. All numeric copy is from the
 * checked caption manifest. UI readouts belong to the running application. */
export async function slate(page: Page, cue: Cue) {
  await page.evaluate(
    ({ cue, live }) => {
      const { scene, label, line } = cue
      const dialog = document.querySelector('dialog[open]')
      const lead = ['title', 'ida', 'world', 'sewers', 'end'].includes(scene)
      const title = scene === 'title' || scene === 'end'
      document.body.dataset.shot = scene
      document.body.toggleAttribute('data-lead', lead)
      const box = (parent: Element, id: string, text = '') => {
        const div = document.createElement('div')
        div.id = 'film-' + id
        div.textContent = text
        parent.append(div)
        return div
      }
      const root = box(dialog ?? document.body, 'slate')
      if (dialog) root.classList.add('is-wide')
      if (lead) root.classList.add('is-lead')
      if (title) root.classList.add('is-title')
      if (label.startsWith('FIX')) root.classList.add('is-fix')
      else if (label.startsWith('TRACE')) root.classList.add('is-trace')
      const text = box(root, 'copy')
      function brand(parent: HTMLElement, id: string) {
        const mark = box(parent, id, 'Rainprint')
        const image = document.createElement('img')
        image.src = './rainprint.svg'
        image.alt = ''
        mark.prepend(image)
      }
      if (title) brand(text, 'brand')
      else if (lead) brand(root, 'logo')
      if (scene === 'report') {
        const frame = document.querySelector<HTMLIFrameElement>('#print-page')!
        const doc = frame.contentDocument!
        const sheet = doc.querySelector<HTMLElement>('.sheet.p3')!
        const headings = sheet.querySelectorAll('h2')
        const first = headings[0],
          last = headings[2]?.previousElementSibling
        if (
          !last ||
          !first?.textContent?.includes('Capital cost') ||
          !headings[1].textContent?.includes('Storage')
        )
          throw Error('Missing quantities in the actual report')
        // Frame the real cost and drawdown tables at a readable size.
        const span = last.getBoundingClientRect().bottom - first.getBoundingClientRect().top
        // Scale the sheet container too so its fixed A4 width stays centered.
        sheet.closest('main')!.style.zoom = String(
          Math.min((frame.clientWidth - 20) / sheet.offsetWidth, (frame.clientHeight - 28) / span),
        )
        // Crop in the blank space around the excerpt. At fractional zoom a
        // little of the next heading may otherwise enter the frame.
        const bounds = sheet.getBoundingClientRect()
        const top = first.getBoundingClientRect().top
        const bottom = last.getBoundingClientRect().bottom
        const inset = (n: number) => (100 * (n - 5)) / bounds.height + '%'
        sheet.style.clipPath =
          'inset(' + inset(top - bounds.top) + ' 0 ' + inset(bounds.bottom - bottom) + ' 0)'
        const center = (top + bottom) / 2
        doc.scrollingElement!.scrollBy({ top: center - frame.clientHeight / 2, behavior: 'instant' })
        if (
          first.getBoundingClientRect().top < 4 ||
          last.getBoundingClientRect().bottom > frame.clientHeight - 4 ||
          !sheet.style.clipPath ||
          first.getBoundingClientRect().right > frame.clientWidth ||
          first.getBoundingClientRect().left < 0
        )
          throw Error(
            'Quantity close-up cropped. Viewport ' +
              frame.clientHeight +
              ' headings ' +
              JSON.stringify(Array.from(headings, (h) => h.getBoundingClientRect())),
          )
      }
      if (scene === 'sheet') {
        const report = document.querySelector<HTMLIFrameElement>('#print-page')?.contentDocument
        const graphic = report?.querySelector<SVGSVGElement>(
          '.p2 svg[aria-label="Hollis stormwater concept plan"]',
        )
        if (!graphic) throw Error('Missing original plan drawing')
        const plan = box(root, 'plan')
        for (const [name, window] of [
          ['extent', '0 0 708 540'],
          ['detail', '0 544 339 219'],
          ['legend', '355 544 353 219'],
        ]) {
          const artwork = graphic.cloneNode(true) as SVGSVGElement
          artwork.setAttribute('viewBox', window)
          artwork.removeAttribute('width')
          artwork.removeAttribute('height')
          artwork.removeAttribute('class')
          const image = document.createElement('img')
          image.src = URL.createObjectURL(new Blob([artwork.outerHTML], { type: 'image/svg+xml' }))
          image.alt = name
          image.className = name
          plan.append(image)
        }
      }
      if (!title) box(text, 'kicker', label)
      if (['concentration', 'fates', 'predicted', 'performance'].includes(scene)) {
        root.classList.add('is-zoom')
        const detail = document.querySelector('#detail')
        if (detail) detail.scrollTop = 0
      }
      if (scene === 'prove') {
        // Use the actual equal-cost comparison and its baseline warning.
        const d = document.querySelector('#dialog-body')!
        const answer = d.querySelector('.budget-choice')
        const head = answer?.nextElementSibling
        const volume = head?.nextElementSibling
        const peak = volume?.nextElementSibling
        const warning = d.querySelector('.margin-check')
        if (
          !dialog ||
          !answer ||
          !head ||
          !volume ||
          !peak ||
          !warning ||
          !peak.textContent?.includes('Sensor peak')
        )
          throw Error('Incomplete May budget comparison')
        const used = new Set([answer.previousElementSibling, answer, head, volume, peak, warning])
        for (const item of Array.from(d.children)) item.toggleAttribute('data-window', used.has(item))
        dialog.scrollTop = 0
      }
      if (scene === 'curve' || scene === 'random') {
        const chart = document.querySelector(scene === 'curve' ? '.invest-curve' : '.placement-plot')
        const d = document.querySelector('#dialog-body')!
        if (chart) {
          let h = chart.previousElementSibling
          while (h && h.tagName !== 'H3') h = h.previousElementSibling
          if (!h) throw Error('Missing chart heading')
          for (const el of Array.from(d.children)) el.toggleAttribute('data-window', false)
          h.setAttribute('data-window', '')
          h.nextElementSibling?.setAttribute('data-window', '')
          chart.setAttribute('data-window', '')
          if (scene === 'random') chart.nextElementSibling?.setAttribute('data-window', '')
          if (dialog) dialog.scrollTop = 0
        }
      }
      const script = box(text, 'line')
      if (title) {
        const [sentence, ...verbs] = line.match(/[^.]+\./g) ?? []
        if (!sentence || verbs.length !== 3) throw Error('Expected the signature and its three verbs')
        script.textContent = sentence
        const steps = box(text, 'steps')
        for (const verb of verbs) {
          const s = document.createElement('span')
          s.textContent = verb.trim()
          steps.append(s)
        }
        if (scene === 'end') {
          box(text, 'link', live)
          const end = box(root, 'disclosure')
          end.append(
            'Student-directed project   ·   AI developed the concept and specification. Claude wrote the prototype.',
          )
          end.append(
            document.createElement('br'),
            'OpenAI Codex built the app, data pipeline, analysis, docs and film. Piper synthesized the voice.',
          )
        }
      } else {
        for (const word of line.split(/(\$?\d[0-9,]*(?:\.\d+)?(?:rd|th|%)?)/g)) {
          if (/[0-9]/.test(word)) {
            const mark = document.createElement('em')
            mark.textContent = word
            script.append(mark)
          } else script.append(word)
        }
      }
      for (const child of ['cursor', 'tap', 'focus']) {
        const div = box(root, child)
        div.hidden = true
        if (child === 'cursor')
          div.innerHTML =
            '<svg viewBox="0 0 28 34"><path d="M2 2 25 18 15 19 21 30 15 33 10 21 2 28Z" fill="#fff" stroke="#0c1723" stroke-width="2" stroke-linejoin="round"/></svg>'
      }
    },
    { cue, live },
  )
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      [...document.querySelectorAll<HTMLImageElement>('#film-slate img')].map((img) => img.decode()),
    )
  })
}

export type Rect = { x: number; y: number; width: number; height: number }
export type Gesture = { pointer?: { x: number; y: number }; pulse?: number; outline?: Rect }
export function gesture({ pointer, pulse, outline }: Gesture) {
  const el = (id: string) => document.getElementById('film-' + id)!
  const cursor = el('cursor'),
    tap = el('tap'),
    focus = el('focus')
  const px = (n: number) => n + 'px'
  cursor.hidden = !pointer
  tap.hidden = !pointer || pulse === undefined || pulse > 1 || pulse < 0
  focus.hidden = !outline
  if (pointer) {
    tap.style.left = cursor.style.left = px(pointer.x)
    tap.style.top = cursor.style.top = px(pointer.y)
    if (pulse !== undefined && !tap.hidden) {
      tap.style.width = tap.style.height = px(8 + 64 * pulse)
      tap.style.opacity = String(Math.min(1, 1.7 - 1.7 * pulse))
    }
  }
  if (outline) {
    focus.style.left = px(outline.x - 5)
    focus.style.top = px(outline.y - 5)
    focus.style.width = px(outline.width + 10)
    focus.style.height = px(outline.height + 10)
  }
}
export async function bounds(page: Page, selector: string) {
  const rect = await page.locator(selector).first().boundingBox()
  if (!rect) throw Error('Off screen ' + selector)
  return rect
}

export async function layoutAudit(page: Page, cue: Cue) {
  return page.evaluate((scene) => {
    const items: Record<string, number[]> = {}
    for (const el of document.querySelectorAll<HTMLElement>('#film-slate [id]')) {
      if (el.hidden) continue
      const { left, right, top, bottom } = el.getBoundingClientRect()
      if (
        left < -1 ||
        top < -1 ||
        right > innerWidth + 1 ||
        bottom > innerHeight + 1 ||
        el.scrollWidth > el.clientWidth + 2
      )
        throw Error(
          'Clipped ' +
            scene +
            ' ' +
            el.id +
            ' ' +
            JSON.stringify({ left, top, right, bottom, content: el.scrollWidth, box: el.clientWidth }),
        )
      items[el.id] = [left, top, right, bottom]
    }
    const d = document.querySelector('dialog[open]')
    if (d && scene === 'prove' && d.scrollHeight > d.clientHeight + 1)
      throw Error('Equal-cost comparison cropped at ' + d.clientHeight + ' of ' + d.scrollHeight)
    if (d && items['film-kicker'][1] < d.getBoundingClientRect().bottom - 1)
      throw Error('Caption covers a dialog, ' + scene)
    return items
  }, cue.scene)
}
