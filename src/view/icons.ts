const paths = {
  play: '<path d="M6 4.6v14.8a1 1 0 0 0 1.5.9l12-7.4a1 1 0 0 0 0-1.8l-12-7.4A1 1 0 0 0 6 4.6Z" fill="currentColor" stroke="none"/>',
  pause:
    '<rect x="5" y="4" width="5" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="5" height="16" rx="1" fill="currentColor" stroke="none"/>',
  pin: '<path d="M19.5 9c0 6-7.5 12.5-7.5 12.5S4.5 15 4.5 9a7.5 7.5 0 0 1 15 0Z"/><circle cx="12" cy="9" r="2.6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  arrow: '<path d="M3 12h17m-7-7 7 7-7 7"/>',
  external: '<path d="M5 19 19 5M7 5h12v12"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  reset: '<path d="M4 9a8.5 8.5 0 1 1 .4 7M4 3v6h6"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  expand: '<path d="M3 9V3h6M21 9V3h-6M21 15v6h-6M3 15v6h6"/>',
  rain: '<path d="M5 15a4.6 4.6 0 1 1 1.8-8.9 6.5 6.5 0 0 1 12 2A3.6 3.6 0 0 1 19 15M10 13l-2 5m7-5-3 8m6-4-1.3 3"/>',
  focus:
    '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3m10-10h-3M5 12H2"/>',
  trace:
    '<path d="m7.5 6 9 5-9 7M6 8v8"/><circle cx="5.5" cy="5.5" r="2.5"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="12" r="2.5"/>',
  fix: '<path d="M4 14C2 4 15 7 20 3c1 4 1.5 17-10 16a6 6 0 0 1-6-5ZM3 22 15 10"/>',
  prove: '<path d="M3 4v16h18M7 16v-4m5 4V6m5 10V9"/>',
  graph: '<path d="M2 12h4l3-8 5 16 3-8h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
  check: '<path d="m4.5 12.5 5 5L20 7"/>',
  verified: '<path d="M12 2 4 5v7q.3 6 8 10 7.7-4 8-10V5ZM8.5 12l2.5 2.5L16 9"/>',
  code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  house: '<path d="m2 11 10-8 10 8m-17-2v12h14V9M9 21v-7h6v7"/>',
  gauge: '<path d="M4 19a10 10 0 1 1 16 0ZM12 13l4-5"/><circle cx="12" cy="13" r="1.5"/>',
  drop: '<path d="M12 2c4 5 7 9 7 12a7 7 0 0 1-14 0c0-3 3-7 7-12Z"/>',
  download: '<path d="M12 2v13m-5-5 5 5 5-5M3 15v5h18v-5"/>',
  file: '<path d="M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h6"/>',
  auto: '<path d="m4 19 11-11 2 2L6 21zM5 3v5M2.5 5.5h5M19 2v4M17 4h4M18 14v6m-3-3h6"/>',
  settings:
    '<path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2.3"/><circle cx="15" cy="17" r="2.3"/>',
  location: '<path d="M4 11 21 3l-7 18-3-8Z"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/>',
}
export type Icon = keyof typeof paths
export const icon = (key: Icon, px = 18) =>
  `<svg aria-hidden="true" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[key]}</svg>`
export function esc(v: unknown) {
  return String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
