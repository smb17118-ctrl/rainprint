import { rate, type Cases } from './recession-results.ts'

/** Separate absolute exposure and paired differences. A single axis would
 * hide the changes brought about by the three plans. */
export function figure(cases: Cases) {
  const W = 1140,
    x1 = 100,
    x2 = 655,
    w = 438,
    h = 132,
    pitch = 214,
    top = 192
  const H = top + cases.length * pitch + 37
  const navy = '#112f45',
    mid = '#425e6c',
    rule = '#d1dfdf',
    blue = '#14619b',
    mint = '#00765f',
    ochre = '#aa481b',
    fog = '#605878'
  const ink = [fog, mint, ochre],
    patterns = ['2 6', 'none', '8 4']
  const extent = (n: number, quantum: number) => Math.ceil(n / quantum) * quantum
  const max = extent(Math.max(...cases.map((c) => c.base.all.peak)), 5000)
  const effects = cases.map(({ base, starter, showcase, grey }) =>
    [starter, showcase, grey].map((plan) =>
      base.run.samples.map(([v], i) => v - plan.run.samples[i][0]),
    ),
  )
  const total = effects.flat(2)
  const hi = extent(Math.max(...total), 200)
  const lo = Math.min(0, -extent(-Math.min(...total), 100))
  const n = (v: number) => v.toLocaleString('en-US')
  const parts: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial, sans-serif" role="img" aria-labelledby="t d" xmlns="http://www.w3.org/2000/svg">
  <title id="t">Deep water beside buildings after the rain stops</title>
  <desc id="d">Four one-hour design storms and two hours without rain. The left plots show the baseline and mark its maximum. The right plots show baseline minus plan at each minute for three interventions, with separate scales for each column.</desc>
  <rect width="100%" height="100%" fill="#fff"/>`,
  ]
  const text = (
    x: number,
    y: number,
    s: string,
    size = 15,
    color = mid,
    weight = 400,
    align = 'start',
  ) =>
    parts.push(
      `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}" text-anchor="${align}">${s}</text>`,
    )
  const line = (a: number, b: number, c: number, d: number, stroke: string, width = 1, dash = 'none') =>
    parts.push(
      `<path d="M${a} ${b}L${c} ${d}" stroke="${stroke}" stroke-width="${width}" stroke-dasharray="${dash}"/>`,
    )
  text(30, 40, 'Where the one-hour comparison ends', 30, navy, 700)
  text(30, 72, 'Deep water beside buildings  /  4 m grid  /  Common simulation clock', 17)
  line(30, 93, W - 30, 93, rule)
  text(30, 125, 'Baseline exposure, m³', 21, navy, 700)
  text(605, 125, 'Reduction at the same minute, m³', 21, navy, 700)
  parts.push('<rect x="31" y="143" width="24" height="15" fill="#dbebf1"/>')
  text(65, 157, 'Rain')
  line(138, 150, 174, 150, blue, 3)
  parts.push(`<circle cx="156" cy="150" r="5" fill="${blue}"/>`)
  text(185, 157, 'Baseline peak')
  text(347, 157, 'Dry follow-up begins at 60 min')
  for (const [i, name] of ['Starter', 'Surface', 'Sewer'].entries()) {
    const x = 609 + i * 154
    line(x, 150, x + 38, 150, ink[i], 3, patterns[i])
    text(x + 50, 157, name, 16, navy, 600)
  }
  cases.forEach(({ storm, rain, minutes, base }, i) => {
    const start = top + i * pitch,
      y0 = start + 37
    const crest = base.all
    line(30, start - 10, W - 30, start - 10, rule)
    const label = storm.id === 'ida' ? 'Ida sensitivity' : storm.id[0].toUpperCase() + storm.id.slice(1)
    text(30, start + 14, label + '  ·  ' + rate(cases[i]) + ' in/h', 17, navy, 700)
    text(x1 + w, start + 14, 'Peak at ' + crest.minute + ' min', 16, blue, 600, 'end')
    text(
      x2 + w,
      start + 14,
      'At ' +
        minutes +
        ' min, ' +
        ((crest.end / crest.peak) * 100).toFixed(1) +
        '% of the baseline peak remains',
      16,
      mid,
      400,
      'end',
    )
    for (const left of [true, false]) {
      const x0 = left ? x1 : x2
      const x = (m: number) => x0 + (m / minutes) * w
      const a = left ? 0 : lo,
        b = left ? max : hi
      const y = (v: number) => y0 + ((b - v) * h) / (b - a)
      parts.push(`<rect x="${x0}" y="${y0}" width="${x(rain) - x0}" height="${h}" fill="#e5f0f5"/>`)
      for (const v of left ? [0, b / 2, b] : [a, 0, b / 2, b].filter((v, i, l) => l.indexOf(v) === i)) {
        line(x0, y(v), x0 + w, y(v), v === 0 ? mid : rule)
        if (v >= 0 || Math.abs(y(v) - y(0)) > 17) text(x0 - 10, y(v) + 5, n(v), 14, mid, 400, 'end')
      }
      for (let t = 0; t <= minutes; t += 30) {
        if (t === rain) line(x(t), y0, x(t), y0 + h, '#648293', 1.3, '5 4')
        text(
          x(t),
          y0 + h + 22,
          t === minutes ? t + ' min' : String(t),
          14,
          t === rain ? navy : mid,
          t === rain ? 700 : 400,
          'middle',
        )
      }
      const path = (series: number[]) =>
        series.map((v, m) => (m ? 'L' : 'M') + x(m).toFixed(2) + ' ' + y(v).toFixed(2)).join('')
      if (left) {
        const d = path(base.run.samples.map((s) => s[0]))
        parts.push(
          `<path d="${d}L${x(minutes)} ${y(0)}H${x0}Z" fill="${blue}" opacity=".10"/><path d="${d}" fill="none" stroke="${blue}" stroke-width="2.7"/><circle cx="${x(crest.minute)}" cy="${y(crest.peak)}" r="5.7" fill="${blue}" stroke="white" stroke-width="1.5"/>`,
        )
      } else
        for (const [index, values] of effects[i].entries()) {
          parts.push(
            `<path d="${path(values)}" fill="none" stroke="${ink[index]}" stroke-width="2.4" stroke-dasharray="${patterns[index]}" stroke-linejoin="round" stroke-linecap="round"/>`,
          )
        }
    }
  })
  text(
    30,
    H - 17,
    'Screening model  /  Positive values at right mean less exposure with the plan. Residual pools can outlast the simulation.',
    15,
  )
  parts.push('</svg>')
  return parts.join('\n') + '\n'
}
