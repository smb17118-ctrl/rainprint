export type Scene = { title: string; copy: string; start: number; end: number }
export const tour: Scene[] = [
  {
    title: 'A street under water',
    copy: 'Replay a cloudburst over Hollis, Queens. The bars below show how hard it rained.',
    start: 0,
    end: 11,
  },
  {
    title: 'A measurement at the curb',
    copy: 'The white line is a street sensor. The blue line is the model. Gaps mean no reported reading.',
    start: 11,
    end: 23,
  },
  {
    title: 'Follow the flood',
    copy: 'Each marker is another street measurement. Compare peaks even a few blocks apart.',
    start: 23,
    end: 34,
  },
  {
    title: 'Change the drainage',
    copy: 'Try a different capacity. The browser solves both cases on the same coarse grid.',
    start: 34,
    end: 46,
  },
  {
    title: 'Check the evidence',
    copy: 'A model can pass physics tests and still miss the depth at a sensor. Inspect both.',
    start: 46,
    end: 56,
  },
  {
    title: 'Explore Hollis',
    copy: 'Choose a sensor or drag the timeline to inspect the storm.',
    start: 56,
    end: 60,
  },
]
export function tourText(index: number) {
  const scene = tour[index]
  return `<div class="tour-top"><span class="overline">TOUR · ${index + 1} / ${tour.length}</span><button id="skip">End tour</button></div>
 <h3>${scene.title}</h3><p>${scene.copy}</p>
 <div class="tour-bottom"><button id="prev" ${index === 0 ? 'disabled' : ''}>Back</button><progress max="60" value="${scene.start}"></progress><button id="next">${index === tour.length - 1 ? 'Finish' : 'Next'}</button></div>`
}
