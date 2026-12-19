import { priceCases, millionDollars } from '../model/price-cases.ts'
import type { Estimate } from '../model/practices.ts'
import { foot } from './details.ts'
import { percent, shortMoney, usGallonsPerM3, type Units } from './format.ts'

export function priceStudy(surface: number, sewer: number, a: Estimate, b: Estimate, u: Units) {
  const { pair, ratio } = priceCases(surface, sewer, a, b)
  const unit = shortMoney(millionDollars)
  const rate = (n: number) => {
    const x = n * (u.metric ? 1 : usGallonsPerM3)
    const sign = x < 0 ? '−' : ''
    if (Math.abs(x) < 0.05) return String(0)
    return (
      sign + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 })
    )
  }
  const inside =
    ratio !== null && ratio >= a.capital[0] / b.capital[2] && ratio <= a.capital[2] / b.capital[0]
  const condition =
    ratio === null
      ? 'A price crossover needs a positive reduction from both plans.'
      : !inside
        ? 'The price ratio needed to tie falls outside these ranges. A very small modeled reduction can make this ratio unstable.'
        : 'The two plans deliver the same peak reduction per dollar if the surface plan costs ' +
          percent(ratio, 1) +
          ' of the sewer bid. Below that price the surface plan delivers more per dollar.'
  const heading = `<thead><tr><th>Rates</th><th>Surface</th><th>Sewer</th></tr></thead>`
  const leaders = pair.map((r) => {
    const x = r.surface.perMillion,
      y = r.sewer.perMillion
    if (Math.max(x, y) <= 0) return 'Neither'
    if (rate(x) === rate(y)) return 'Tie'
    return x > y ? 'Surface' : 'Sewer'
  })
  const flip = leaders.includes('Surface') && leaders.includes('Sewer')
  return `<details class="price-study">
 <summary>${flip ? 'The better value changes with prices' : 'How do prices change the value?'}</summary>
 <p>The sites and modeled reductions stay fixed. Only the middle prices give both plans the same capital cost. Actual bids could vary independently.</p>
 <h4>Capital and annual care</h4>
 <table class="readings" aria-label="Capital and annual maintenance in US dollars">${heading}<tbody>
 ${pair.map((r) => `<tr><th scope="row">${r.name}</th>${[r.surface, r.sewer].map((s) => `<td>${shortMoney(s.capital)}<small>${shortMoney(s.annual)}/yr</small></td>`).join('')}</tr>`).join('')}
 </tbody></table>
 <h4>Peak cut per ${unit} of capital (${u.volume})</h4>
 <table class="readings" aria-label="Volume reduction per million dollars">${heading}<tbody>
 ${pair
   .map(
     (r, i) => `<tr><th scope="row">${r.name}</th>
 <td class="${leaders[i] === 'Surface' ? 'good' : ''}">${rate(r.surface.perMillion)}</td>
 <td class="${leaders[i] === 'Sewer' ? 'good' : ''}">${rate(r.sewer.perMillion)}</td></tr>`,
   )
   .join('')}
 </tbody></table>
 <p>${condition}</p><p>${unit} is a reporting unit. The calculation excludes annual care and does not resize or reoptimize the plans. All dollar amounts are planning-level, order of magnitude.</p>
 ${foot('Check the price cases', 'docs/DESIGN_RESULTS.md#how-do-prices-affect-the-choice')}
 </details>`
}
