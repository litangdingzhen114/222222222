import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { nameOf } from './collaboration.ts';
import { amend, frames, layout, readEdits, SOURCE, type Edit, type Size } from './frames.ts';
import { place } from './Circuit.tsx';

const storageKey = (small: boolean) => 'crew.layout.v1.' + (small ? 'two' : 'four');
function read(small: boolean) {
  try { return readEdits(localStorage.getItem(storageKey(small))); }
  catch { return []; }
}

const directions = ['se','s','e','sw','nw','ne','n','w'];
type Drag = {
  pointer: number; id: number; side: string; x: number; y: number;
  w: number; h: number; base: Edit[]; size: Size;
};

function edited(drag: Drag, dx: number, dy: number) {
  const { side, id, w, h, size, base } = drag;
  const west = side.includes('w');
  const north = side.includes('n');
  const delta: Edit = { id };
  const limit = (n: number) => Math.min(100, Math.max(1, n));
  if (dx && (west || side.includes('e'))) {
    delta.w = limit(w + 100 * (west ? -dx : dx) / size.width);
    delta.west = west;
  }
  if (dy && (north || side.includes('s'))) {
    delta.h = limit(h + 100 * (north ? -dy : dy) / size.height);
    delta.north = north;
  }
  return delta.w || delta.h ? amend(base, delta) : base;
}

export function useFrames(size: Size) {
  const small = size.width < 730;
  const [saved, setSaved] = useState(() => ({ two: read(true), four: read(false) }));
  const current = saved[small ? 'two' : 'four'];
  const dragging = useRef<Drag | null>(null);
  const [draft, preview] = useState<Edit[] | null>(null);
  const edits = draft ?? current;
  const boxes = useMemo(() => layout(size, edits), [size, edits]);

  const cancel = () => {
    dragging.current = null;
    preview(null);
  };
  useEffect(cancel, [size.width, size.height]);
  const commit = (next: Edit[]) => {
    cancel();
    setSaved(prev => ({ ...prev, [small ? 'two' : 'four']: next }));
    try {
      if (next.length) localStorage.setItem(storageKey(small), JSON.stringify(next));
      else localStorage.removeItem(storageKey(small));
    } catch { /* Still usable when browser storage is disabled. */ }
  };

  const start = (e: PointerEvent, id: number, side: string) => {
    if (!e.isPrimary || e.button !== 0 || dragging.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const [,,w,h] = boxes[id];
    dragging.current = { id, side, w, h, size, pointer: e.pointerId, base: current, x: e.clientX, y: e.clientY };
    preview(current);
  };
  const resize = (e: PointerEvent) => {
    const drag = dragging.current;
    if (!drag || drag.pointer !== e.pointerId) return;
    const next = edited(drag, e.clientX - drag.x, e.clientY - drag.y);
    if (e.type === 'pointerup') commit(next);
    else preview(next);
  };

  const handles = frames.map(id => {
    const box = boxes[id];
    const name = id === SOURCE ? '原作画芯' : nameOf(id);
    const active = dragging.current?.id === id;
    const begin = (side: string) => ({
      className: 'frame-edge edge-' + side,
      onPointerDown: (e: PointerEvent) => start(e,id,side),
      onPointerMove: resize, onPointerUp: resize, onPointerCancel: cancel,
      onLostPointerCapture: cancel,
      onDoubleClick: () => commit(current.filter(e => e.id !== id)),
    });
    return <div key={id} className="frame-grips" data-sizing={active} style={place(box)}>
      <button {...begin('se')} aria-label={'调整'+name+'大小'} title="拖动调整大小，双击还原。也可用方向键微调"
        onKeyDown={e => {
          const x = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
          const y = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
          if (!x && !y) return;
          e.preventDefault();
          e.stopPropagation();
          const step = e.shiftKey ? 32 : 8;
          commit(edited({id, side: 'se', w: box[2], h: box[3], size, base: current, x: 0, y: 0, pointer: -1}, x * step, y * step));
        }}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 11 11 3M8 11 11 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        </svg>
      </button>
      {directions.slice(1).map(side => <span key={side} {...begin(side)} aria-hidden="true"/>)}
      {active && <span className="frame-readout">{Math.round(box[2]*size.width/100)} × {Math.round(box[3]*size.height/100)}</span>}
    </div>;
  });
  return { boxes, handles, resizing: draft !== null, reset: () => commit([]), changed: current.length > 0 };
}
