import { esc, icon } from './icons.ts'
import { shortMoney, percent } from './format.ts'
import P from '../model/parameters.json' with { type: 'json' }
export const tour = [
  { start: 0, end: 9 },
  { start: 9, end: 17 },
  { start: 17, end: 29 },
  { start: 29, end: 42 },
  { start: 42, end: 53 },
  { start: 53, end: 60 },
]
export type Guide = {
  observed: string
  modeled: string
  trace: boolean
  plans: boolean
  concentration?: { area: number; amount: number } | null
  savedShare?: number
  evidence?: { count: number; depthHits: number }
}
export function tourText(index: number, q: Guide) {
  const budget = shortMoney(P.optimization.budgets.value[1])
  const scenes = [
    [
      'A cloudburst in Hollis',
      'Watch rain collect along 183rd Street in Queens. Brighter blue means deeper water.',
    ],
    [
      'Water at the curb',
      'FloodNet measured ' +
        q.observed +
        ' here. Our model peaked at ' +
        q.modeled +
        '. The two peaks can occur at different times.',
    ],
    q.trace
      ? [
          'Where did that water fall?',
          q.concentration
            ? 'Amber traces this block’s water. Across Hollis at peak exposure, ' +
              percent(q.concentration.area, 1) +
              ' of the area supplied ' +
              percent(q.concentration.amount, 1) +
              ' of the deep water beside buildings.'
            : 'Follow the amber paths back from this flooded block to the roofs and streets where the rain fell.',
        ]
      : [
          'Flooding across the neighborhood',
          'The sensors show different depths even a few blocks apart.',
        ],
    q.plans
      ? [
          'Test a ' + budget + ' plan',
          q.savedShare && Math.abs(q.savedShare) >= 0.0001
            ? 'Green marks roof storage and rain gardens. In May, the plan ' +
              (q.savedShare > 0 ? 'cut' : 'raised') +
              ' the peak volume of deep water beside buildings by ' +
              percent(Math.abs(q.savedShare), 2) +
              '.'
            : 'Green marks roof storage and rain gardens. The divider compares the same storm with and without those changes.',
        ]
      : [
          'Test a drainage change',
          'A separate browser run screens the effect of changing the available drainage capacity.',
        ],
    [
      'Test an unseen storm',
      q.evidence
        ? 'Across withheld storms, ' +
          q.evidence.depthHits +
          ' of ' +
          q.evidence.count +
          ' peaks were within ±30%. The measured line shows where the model misses.'
        : 'Solver tests check the equations. Compare the model with street measurements too.',
    ],
    q.plans
      ? [
          'Take the evidence with you',
          'Open the plan, quantities and costs. Export the proposed sites for GIS or CAD and review the assumptions before a survey.',
        ]
      : [
          'Explore the evidence',
          'Choose a sensor, replay a different storm or open the solver checks.',
        ],
  ]
  const [title, copy] = scenes[index]
  return `<div class="tour-top"><span class="overline">${['TRACE', 'TRACE', 'TRACE', 'FIX', 'PROVE', 'PROVE'][index]} &nbsp; / &nbsp; ${index + 1} OF ${tour.length}</span><button id="tour-pause" aria-label="Pause tour">Pause</button><button id="skip">End tour</button></div>
 <h3>${esc(title)}</h3><p>${esc(copy)}</p>
 ${index === 5 && q.plans ? `<button id="tour-export">${icon('file', 14)} Open report and exports</button>` : ''}
 <div class="tour-bottom"><button id="prev" ${index === 0 ? 'disabled' : ''}>Back</button><progress aria-label="Tour progress" max="${tour.at(-1)!.end}" value="${tour[index].start}"></progress><button id="next">${index === tour.length - 1 ? 'Finish' : 'Next'}</button></div>`
}
