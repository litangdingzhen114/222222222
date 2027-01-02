// The glyphs use a 24-unit grid. Each worker has a persistent colour and shape.
const shapes = {
  bot: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4H8M2 13h2m16 0h2M10 12v4m4-4v4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  search: '<circle cx="10" cy="10" r="7.5"/><path d="m16 16 5 5"/>',
  brain:
    '<path d="M12 6a3 3 0 0 0-6-.6 4 4 0 0 0-2.2 6.3 4 4 0 0 0 1.4 6.8A3.5 3.5 0 0 0 12 18V6a3 3 0 0 1 6-.6 4 4 0 0 1 2.2 6.3 4 4 0 0 1-1.4 6.8A3.5 3.5 0 0 1 12 18M6 5.5v2m12-2v2M4 12l2 1m14-1-2 1M12 9q0 3-3 4m3-4q0 3 3 4"/>',
  library: '<path d="M4 4v16M8 5v15m4-13v13m3-15 5 15"/>',
  branch: '<circle cx="6" cy="5" r="3"/><circle cx="18" cy="18" r="3"/><path d="M6 8v13M6 9a9 9 0 0 0 9 9"/>',
  bug: '<rect x="6" y="7" width="12" height="14" rx="6"/><path d="M9 7a3 3 0 1 1 6 0M12 21v-8M7 10C4 10 3 9 3 6m14 4c3 0 4-1 4-4M3 13h3m12 0h3M7 17c-3 0-4 2-4 4m14-4c3 0 4 2 4 4M9 4 7 2m8 2 2-2"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="m10 2-.7 2.6-2.5 1.5-2.5-.7-2 3.5 2 2v2.2l-2 2 2 3.5 2.5-.7 2.5 1.5L10 22h4l.7-2.6 2.5-1.5 2.5.7 2-3.5-2-2v-2.2l2-2-2-3.5-2.5.7-2.5-1.5L14 2Z"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  plus: '<path d="M4 12h16m-8-8v16"/>',
  go: '<path d="M6 18 18 6M6 6h12v12"/>',
  check: '<path d="m4 13 5 5L21 6"/>',
  send: '<path d="M12 20V4m-8 8 8-8 8 8"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-4 0h8"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  roles:
    '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2m6 0v-2a4 4 0 0 0-3-4m-2-12a4 4 0 0 1 0 8"/>',
  shield: '<path d="M12 2 4 5v7q0 6 8 10 8-4 8-10V5Z"/>',
  lock: '<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>',
  grok: '<circle cx="12" cy="12" r="11.3" fill="currentColor" stroke="none"/><path stroke="#101211" stroke-width="2.6" d="m12 7 2 2.8"/><path stroke="#101211" stroke-width="1.65" d="M16 3.8q2.2 2 3 4"/>',
  github:
    '<path fill="currentColor" stroke="none" d="M12 .8a11.4 11.4 0 0 0-3.6 22.2c.55.1.75-.25.75-.54v-2.13c-3.12.66-3.78-1.3-3.78-1.3-.52-1.33-1.27-1.7-1.27-1.7-1.04-.7.08-.7.08-.7 1.15.08 1.75 1.17 1.75 1.17 1.02 1.74 2.68 1.24 3.3.95.1-.73.4-1.23.73-1.52-2.5-.28-5.16-1.25-5.16-5.6 0-1.25.45-2.27 1.17-3.08-.12-.3-.5-1.44.11-3.01 0 0 .95-.3 3.12 1.18a11.6 11.6 0 0 1 5.75 0c2.17-1.48 3.12-1.18 3.12-1.18.6 1.57.23 2.71.1 3.01a4.5 4.5 0 0 1 1.18 3.08c0 4.35-2.67 5.31-5.2 5.59.41.36.77 1.03.77 2.1v3.14c0 .3.21.64.77.54A11.4 11.4 0 0 0 12 .8"/>',
  replay: '<path d="M3 5v6h6m-6 0a9 9 0 1 1 2 7"/>',
  play: '<path d="m6 4 14 8-14 8Z" fill="currentColor"/>',
  pause: '<path d="M7 5v14m10-14v14" stroke-width="4"/>',
  zoom: '<circle cx="10" cy="10" r="7"/><path d="M16 16l6 6M7 10h6m-3-3v6"/>',
  full: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
};
function icon(name, size = 22) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;
}
const colors = [
  '#248dff',
  '#ff7412',
  '#17b475',
  '#ffae17',
  '#945dff',
  '#44b4fc',
  '#00c6b1',
  '#ff4197',
  '#88d344',
  '#f6bf00',
  '#a88064',
  '#fa5254',
];
const bodies = [
  '<circle cx="20" cy="20" r="19.1"/>',
  '<path d="M20 0C23 3 37 15 37 24a17 17 0 1 1-34 0C3 15 17 3 20 0Z"/>',
  '<path d="M10 11C11-2 29-2 30 11c13-1 13 15 5 18-1 9-10 10-15 6-6 4-15 3-15-6-9-3-7-18 5-18Z"/>',
  '<path d="M17 2Q20 1 23 2L36 7Q39 8 39 11V30Q39 33 36 34L23 38Q20 39 17 38L4 34Q1 33 1 30V11Q1 8 4 7Z"/>',
  '<path d="M14 5Q20-5 26 5L38 28Q44 39 20 39T2 28Z"/>',
];
function bot(id, size = 22, box = 0) {
  const sym = [0, 1, 2, 3, 1, 3, 2, 4, 0, 3, 0, 4][id];
  const svg = `<svg class="bot" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true"><g fill="${colors[id]}">${bodies[sym]}</g><g stroke="white" stroke-width="5.1" stroke-linecap="round"><path d="M15.5 17v6M24.5 17v6"/></g></svg>`;
  return box
    ? `<span class="tile" style="width:${box}px;height:${box}px;border-radius:${box * 0.21}px">${svg}</span>`
    : svg;
}
