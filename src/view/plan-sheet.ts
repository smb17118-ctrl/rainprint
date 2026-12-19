import type { Assets } from '../data.ts'
import { Surface } from '../model/site.ts'
import { drawingID, type Lot } from '../model/deliverables.ts'
import { names, kinds, type Kind } from '../model/practices.ts'
import P from '../model/parameters.json' with { type: 'json' }
import { esc } from './icons.ts'
import { count, shortMoney } from './format.ts'

const quantity = (n: number, noun: 'cell' | 'block') => count(n) + ' ' + noun + (n === 1 ? '' : 's')

const ink = '#112e3f',
  leaf = '#006553',
  gray = '#486476'
const colors: Record<Kind, string> = {
  green: '#217f54',
  blue: '#0576ce',
  garden: '#00a76c',
  permeable: '#ce6810',
  plaza: '#934aa6',
  tank: '#008a9d',
  sewer: '#b74635',
}
const fmt = (n: number) => Number(n.toFixed(2))
const label = (x: number, y: number, value: string, size = 11, fill = ink, bold = 500, end = 'start') =>
  `<text x="${fmt(x)}" y="${fmt(y)}" text-anchor="${end}" font-size="${size}" fill="${fill}" font-weight="${bold}">${esc(value)}</text>`
const box = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none') =>
  `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" fill="${fill}" stroke="${stroke}"/>`
const group = (x: number, y: number, body: string) =>
  `<g transform="translate(${fmt(x)} ${fmt(y)})">${body}</g>`
type Extent = { x: number; y: number; w: number; h: number }
type Paper = { w: number; h: number }
const buffer = (c: number, min: number, max: number) => Math.max(min, Math.min(c, max))
const moneyOf = (i: Lot) => P.practice[i.kind].capital.value[1] * i.quantity
function bounds(cells: Lot[], assets: Assets, paper: Paper, overview: boolean) {
  const { site } = assets,
    d = site.dx
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  function extend(x: number, y: number) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  for (const c of cells) {
    extend(c.x, c.y)
    extend(c.x + d, c.y + d)
  }
  if (overview) extend(site.sensors[0].x, site.sensors[0].y)
  const margin = overview ? 70 : 24
  const factor = Math.max(
    (maxX - minX + margin * 2) / paper.w,
    (maxY - minY + margin * 2) / paper.h,
    (overview ? 580 : 165) / paper.w,
  )
  const w = paper.w * factor,
    h = paper.h * factor
  const corner = (c: number, width: number, limit: number) =>
    width > limit ? (limit - width) / 2 : buffer(c - width / 2, 0, limit - width)
  return {
    x: corner((minX + maxX) * 0.5, w, site.nx * d),
    y: corner((minY + maxY) * 0.5, h, site.ny * d),
    w,
    h,
  }
}
function base(assets: Assets, ext: Extent) {
  const { buildings, grid } = assets
  const { nx, ny, dx } = grid.site
  // Runs of contiguous cover keep the entire drawing vector based.
  const paths = ['', '', '', '', '', '']
  const left = Math.max(0, Math.floor(ext.x / dx)),
    right = Math.min(nx, Math.ceil((ext.x + ext.w) / dx))
  const top = Math.max(0, Math.floor(ext.y / dx)),
    bottom = Math.min(ny, Math.ceil((ext.y + ext.h) / dx))
  for (let j = top; j < bottom; j++) {
    for (let i = left; i < right;) {
      const type = grid.cover[i + j * nx]
      const from = i++
      while (i < right && grid.cover[i + j * nx] === type) i++
      if (type === Surface.park || type === Surface.street || type === Surface.rail) {
        paths[type] +=
          'M' + from * dx + ' ' + j * dx + 'h' + (i - from) * dx + 'v' + dx + 'H' + from * dx + 'Z'
      }
    }
  }
  const ring = (r: number[]) => 'M' + r.join(' ') + 'Z'
  let blocks = ''
  for (const f of buildings) {
    const p = f[5],
      x = p[0] / 4,
      y = p[1] / 4
    if (x < ext.x - 180 || x > ext.x + ext.w + 180 || y < ext.y - 180 || y > ext.y + ext.h + 180)
      continue
    blocks += ring(p) + f[6].map(ring).join('')
  }
  return (
    box(0, 0, nx * dx, ny * dx, '#f1f3ef') +
    `<path d="${paths[Surface.park]}" fill="#dfebda"/><path d="${paths[Surface.street]}" fill="#ffffff"/><path d="${paths[Surface.rail]}" fill="#b5bfc1"/>
 <path d="${blocks}" transform="scale(.25)" fill="#bbc9cd" stroke="#9dafb6" stroke-width=".8" fill-rule="evenodd"/>`
  )
}

function chart(assets: Assets, items: Lot[], paper: Paper, ext: Extent, key: string, inset?: Extent) {
  const { site, streets } = assets
  const scale = paper.w / ext.w
  const px = (x: number) => (x - ext.x) * scale
  const py = (y: number) => (y - ext.y) * scale
  const d = site.dx
  const on = (x: number, y: number, pad = 0) =>
    x >= pad && y >= pad && x <= paper.w - pad && y <= paper.h - pad
  const used = items.filter((i) => on(px(i.x), py(i.y), -d * scale))
  const work = kinds
    .map((k) => {
      const path = used
        .filter((i) => i.kind === k)
        .map((i) => 'M' + i.x + ' ' + i.y + 'h' + d + 'v' + d + 'h-' + d + 'Z')
        .join('')
      return path
        ? `<path d="${path}" stroke="${colors[k]}" stroke-width="${Math.max(0.05, 0.85 / scale)}" fill="${colors[k]}"/>`
        : ''
    })
    .join('')
  const anchors = site.sensors.map((s) => ({ x: px(s.x), y: py(s.y) }))
  const stamps = anchors
    .map(({ x, y }, i) => {
      if (!on(x, y, 6)) return ''
      return group(
        x,
        y,
        `<circle r="8" fill="${ink}" stroke="white" stroke-width="2"/>` +
          label(0, 3.5, String(i + 1), 10, 'white', 700, 'middle'),
      )
    })
    .join('')
  const reserved = [...anchors]
  const labels: string[] = []
  const seen = new Set<string>()
  for (const [s, tx, ty, deg, len] of streets) {
    const x = px(tx),
      y = py(ty)
    if (!on(x, y, 32) || x < 45 || x > paper.w - 45 || seen.has(s) || len * scale < 21) continue
    if (reserved.some((a) => Math.abs(x - a.x) < 77 && Math.abs(y - a.y) < 48)) continue
    if (used.some((c) => Math.abs(px(c.x) - x) < 34 && Math.abs(py(c.y) - y) < 22)) continue
    const a = ((deg + 450) % 180) - 90
    labels.push(
      `<text transform="translate(${fmt(x)} ${fmt(y)}) rotate(${a})" text-anchor="middle" font-size="9.4" font-weight="600" stroke="white" stroke-width="3" paint-order="stroke" fill="#435e6d">${esc(s)}</text>`,
    )
    reserved.push({ x, y })
    seen.add(s)
    if (labels.length >= (inset ? 10 : 4)) break
  }
  const target = (inset ? 112 : 66) / scale
  const meters =
    [1, 2, 5, 10, 20, 25, 50, 100, 150, 200, 250, 500, 1000, 1500, 2000]
      .filter((v) => v <= target)
      .at(-1) ?? 1
  const size = meters * scale
  const bar = group(
    9,
    paper.h - 30,
    box(0, 0, size + 18, 24, '#fff') +
      box(9, 7, size, 4, 'white', ink) +
      box(9, 7, size / 2, 4, ink) +
      label(9, 21, '0', 9) +
      label(size + 9, 21, meters + ' m', 9, ink, 650, 'end'),
  )
  const north = inset
    ? group(
        paper.w - 42,
        9,
        box(0, 0, 33, 59, 'white') +
          label(16.5, 13, 'N', 11, ink, 700, 'middle') +
          `<path d="M16 18L6 44L16 39L26 44Z" fill="white" stroke="${ink}"/><path d="M16 18L6 44L16 39Z" fill="${ink}"/>` +
          label(16.5, 54, 'GRID', 8, ink, 600, 'middle'),
      )
    : ''
  const focus = inset
    ? `<g stroke-dasharray="5 3" stroke-width="1.5">${box(px(inset.x), py(inset.y), inset.w * scale, inset.h * scale, 'none', ink)}</g>
 ${group(buffer(px(inset.x), 0, paper.w - 49), buffer(py(inset.y) - 18, 0, paper.h - 18), box(0, 0, 47, 18, ink) + label(23, 12, 'DETAIL', 9, '#fff', 700, 'middle'))}`
    : ''
  const center =
    Math.round(site.bounds[0] + ext.x + ext.w * 0.5) +
    ' E   /   ' +
    Math.round(site.bounds[3] - ext.y - ext.h * 0.5) +
    ' N'
  const xy = inset
    ? group(
        paper.w - 194,
        paper.h - 26,
        box(0, 0, 185, 20, '#fff') + label(92, 14, 'Center   ' + center, 10, gray, 550, 'middle'),
      )
    : ''
  return `<defs><clipPath id="${key}">${box(0, 0, paper.w, paper.h, 'white')}</clipPath></defs>
 <g clip-path="url(#${key})">${box(0, 0, paper.w, paper.h, '#e5e9ea')}
 <g transform="scale(${scale}) translate(${-ext.x} ${-ext.y})">${base(assets, ext)}${work}</g>
 ${labels.join('')}${focus}${stamps}${north}${bar}${xy}</g>${box(0, 0, paper.w, paper.h, 'none', '#8399a1')}`
}

export function planSheet(assets: Assets, items: Lot[], title: string) {
  if (!items.length) throw new Error('No cells to display')
  const id = drawingID(items)
  const byBlock = new Map<number, number>()
  for (const i of items) byBlock.set(i.block, (byBlock.get(i.block) ?? 0) + moneyOf(i))
  const [block, amount] = [...byBlock].sort((a, b) => b[1] - a[1])[0]
  const large = { w: 704, h: 443 },
    small = { w: 332, h: 184 }
  const ext = bounds(items, assets, large, true)
  const zoom = bounds(
    items.filter((i) => i.block === block),
    assets,
    small,
    false,
  )
  const groups = kinds.filter((k) => items.some((i) => i.kind === k))
  const symbols = groups
    .map((k, j) =>
      group(
        0,
        23 + j * 20,
        box(0, 0, 13, 12, colors[k]) +
          label(23, 10, names[k], 12) +
          label(
            320,
            10,
            quantity(items.filter((i) => i.kind === k).length, 'cell'),
            11,
            gray,
            500,
            'end',
          ),
      ),
    )
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Hollis stormwater concept plan" viewBox="0 0 708 844" width="708" height="844" font-family="Arial, sans-serif">
 <title>Hollis · ${esc(title)} · ${id}</title>
 ${box(0, 0, 708, 844, 'white')}
 ${label(2, 19, 'RAINPRINT   /   HOLLIS, QUEENS', 12, leaf, 700)}
 ${label(2, 51, title, 25, ink, 700)}${label(706, 19, 'CONCEPT PLAN', 11, gray, 700, 'end')}${label(706, 51, 'C-01', 24, ink, 700, 'end')}
 ${group(2, 68, chart(assets, items, large, ext, 'map-' + id, zoom))}
 ${label(2, 531, 'Dark circles mark FloodNet sensors. Sensor 1 is on the 183rd Street block.', 11, gray)}
 ${label(706, 531, assets.site.crs + '   /   metres', 11, gray, 600, 'end')}
 ${label(2, 561, 'DETAIL    /    BLOCK ' + block, 12, ink, 700)}
 ${label(334, 561, shortMoney(amount), 12, leaf, 700, 'end')}
 ${group(2, 573, chart(assets, items, small, zoom, 'zoom-' + id))}
 ${group(363, 561, label(0, 0, 'PROPOSED WORKS', 12, ink, 700) + symbols + label(0, 195, 'Buildings and streets show existing conditions.', 11, gray))}
 ${label(2, 776, 'Detail covers the block with the highest typical cost. Cell symbols indicate a siting area. Quantities can be fractional.', 11, gray)}
 ${box(2, 791, 704, 51, '#fff', ink)}
 ${label(15, 811, id, 13, ink, 700)}${label(15, 829, quantity(items.length, 'cell') + '   /   ' + quantity(byBlock.size, 'block'), 11, gray)}
 ${box(190, 791, 1, 51, ink)}${label(204, 811, 'NAD83  /  UTM ZONE 18N', 11, ink, 700)}
 ${label(204, 829, 'Use graphic scales. Grid north up.', 11, gray)}
 ${box(438, 791, 1, 51, ink)}
 ${label(453, 811, 'PRELIMINARY', 11, gray, 650)}${label(453, 829, 'NOT FOR CONSTRUCTION', 13, '#934415', 700)}
 </svg>`
}
