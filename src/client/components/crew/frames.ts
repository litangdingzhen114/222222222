import { editors, REVIEW } from './collaboration.ts';

export type Box = [number, number, number, number]; // center x, center y, width, height in % of the stage
export const SOURCE = 8;
export const frames = [SOURCE, 0, ...editors, 5, 6];

export interface Size { width: number; height: number }
export interface Edit { id: number; w?: number; h?: number; west?: boolean; north?: boolean }

function initial(small: boolean): Box[] {
  return small ? [
    [70, 8, 53, 12], [26, 30, 43, 24], [74, 30, 43, 24],
    [26, 60, 43, 24], [74, 60, 43, 24], [19, 89, 32, 14],
    [81, 89, 32, 14], [50, 89, 22, 12], [21, 8, 35, 12],
  ] : [
    [50, 12.5, 31, 16], [14, 50, 22, 39], [38, 50, 22, 39],
    [62, 50, 22, 39], [86, 50, 22, 39], [19, 87.5, 32, 16],
    [81, 87.5, 32, 16], [50, 87.5, 17, 12], [14, 12.5, 22, 14],
  ];
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
type Span = { start: number; length: number; min: number };

// One dimension of the layout. Keep the opposite edge anchored while there
// is room. Consume free space first, then share compression among neighbors.
function fit(spans: Span[], index: number, length: number, reverse: boolean, lo: number, hi: number, gap: number) {
  const left = spans.slice(0, index).reverse();
  const right = spans.slice(index + 1);
  const minimum = (part: Span[]) => part.reduce((s, i) => s + i.min + gap, 0);
  const a = lo + minimum(left);
  const b = hi - minimum(right);
  const self = spans[index];
  const target = clamp(length, self.min, b - a);
  self.start = clamp(self.start + (reverse ? self.length - target : 0), a, b - target);
  self.length = target;
  function push(part: Span[], edge: number, room: number, before: boolean) {
    const extra = part.reduce((s, i) => s + i.length - i.min, 0);
    const ratio = extra > 0 ? clamp((room - minimum(part)) / extra, 0, 1) : 1;
    for (const i of part) {
      i.length = i.min + (i.length - i.min) * ratio;
      i.start = before ? Math.min(i.start, edge - gap - i.length) : Math.max(i.start, edge + gap);
      edge = before ? i.start : i.start + i.length;
    }
  }
  push(left, self.start, self.start - lo, true);
  push(right, self.start + target, hi - self.start - target, false);
}

// Store the user's requests, never the temporary compression of another
// workstation. Replaying the requests adapts the same board to a new viewport.
export function layout({ width, height }: Size, edits: Edit[] = []): Box[] {
  const small = width < 730;
  const boxes = initial(small);
  if (!edits.length || !width || !height) return boxes;
  const rows = [[SOURCE, 0], ...(small ? [[1, 2], [3, 4]] : [editors]), [5, REVIEW, 6]];
  const bands = rows.map(ids => {
    const [, y] = boxes[ids[0]];
    const h = Math.max(...ids.map(id => boxes[id][3]));
    const min = editors.includes(ids[0]) ? (small ? 86 : 124) : (small ? 44 : 54);
    return { start: y - h/2, length: h, min: Math.min(h, min * 100/height) };
  });
  const heights = boxes.map(b => b[3]);
  for (const { id, w, h, west, north } of edits) {
    const row = rows.findIndex(ids => ids.includes(id));
    const ids = rows[row];
    if (w != null) {
      const spans = ids.map(i => {
        const [x,, length] = boxes[i];
        const min = i === REVIEW ? (small ? 78 : 114) : editors.includes(i) ? (small ? 112 : 132) : (small ? 104 : 155);
        return { start: x - length/2, length, min: Math.min(length, min * 100/width) };
      });
      // Reserve space for the task counter on the wide top row.
      const counterSpace = Math.max(18, 151 * 100/width);
      fit(spans, ids.indexOf(id), w, !!west, row === 0 ? 2 : 3,
        !small && row === 0 ? 98 - counterSpace : 97, small ? 3 : 2);
      ids.forEach((i, j) => {
        boxes[i][0] = spans[j].start + spans[j].length/2;
        boxes[i][2] = spans[j].length;
      });
    }
    if (h != null) {
      heights[id] = Math.max(h, bands[row].min);
      const length = Math.max(...ids.map(i => heights[i]));
      fit(bands, row, length, !!north, 2, 98, small ? 3.8 : 5);
    }
  }
  rows.forEach((ids, j) => {
    const band = bands[j];
    ids.forEach(i => {
      boxes[i][1] = band.start + band.length/2;
      boxes[i][3] = Math.min(band.length, heights[i]);
    });
  });
  return boxes;
}

export function amend(edits: Edit[], change: Edit): Edit[] {
  // Keep each axis in its own edit order. A width-only drag must not give
  // that desk priority over a height that the user adjusted more recently.
  const next: Edit[] = [];
  for (const e of edits) {
    if (e.id !== change.id) next.push(e);
    else if (change.w == null && e.w != null) next.push({id: e.id, w: e.w, west: e.west});
    else if (change.h == null && e.h != null) next.push({id: e.id, h: e.h, north: e.north});
  }
  return [...next, change];
}

export function readEdits(raw: string | null): Edit[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (Array.isArray(data) && data.length <= 2 * frames.length && data.every(e =>
      e && frames.includes(e.id) && (e.w != null || e.h != null) &&
      [e.w, e.h].every(n => n === undefined || (Number.isFinite(n) && n > 0 && n <= 100)) &&
      [e.west, e.north].every(v => v === undefined || typeof v === 'boolean')
    )) return data;
  } catch { /* Invalid persisted layout. */ }
  return [];
}
