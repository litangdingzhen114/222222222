import { Face, tone } from './Station.tsx';
import { handoffNote } from './direction.ts';
import { Media } from './Media.tsx';
import { useMemo, type CSSProperties } from 'react';
import { colorOf, editors, REVIEW, type Exchange } from './collaboration.ts';
import { SOURCE, type Box } from './frames.ts';
import type { MaterialLink } from './execution.ts';

type Point = [number, number];

export function place([x, y, w, h]: Box): CSSProperties {
  return { left: (x - w / 2) + '%', top: (y - h / 2) + '%', width: w + '%', height: h + '%' };
}

export const FLIGHT = 1440;

// The SVG, ports and HTML thumbnails share one pixel path, including after
// a resize. On narrow screens the long connections go around both desks.
function route(from: number, to: number, boxes: Box[], small: boolean, links?: MaterialLink[], reverse = false): Point[] {
  const [x, y, w, h] = boxes[from];
  const [u, v, a, b] = boxes[to];
  if (from === SOURCE || (from === 5 && to === REVIEW) || (from === REVIEW && to === 6)) {
    return [[x + w / 2, y], [u - a / 2, v]];
  }
  const top = (id: number) => boxes[id][1] - boxes[id][3]/2;
  const bottom = (id: number) => boxes[id][1] + boxes[id][3]/2;
  const first = Math.min(...editors.map(top));
  const last = Math.max(...editors.map(bottom));
  const header = Math.max(bottom(0), bottom(SOURCE));
  const footer = Math.min(top(5), top(REVIEW), top(6));
  if (from === 0 && editors.includes(to)) {
    const out = x + (to - 2.5) * w * .19;
    const bus = header + (first - header) * (small ? .5 : to % 2 ? .68 : .35);
    if (small && to > 2) {
      const side = to === 3 ? 1.5 : 98.5;
      return [[out, y+h/2], [out,bus], [side,bus], [side, v], [u + (to === 3 ? -1 : 1)*a/2, v]];
    }
    return [[out, y+h/2], [out,bus], [u,bus], [u,v-b/2]];
  }
  if (editors.includes(from) && (to === 5 || to === REVIEW)) {
    const port = u + (from - 2.5) * a * .17;
    const bus = last + (footer - last) * (.18 + from * .16);
    if (small && from < 3) {
      const dir = from === 1 ? -1 : 1;
      const side = dir === -1 ? 1.5 : 98.5;
      return [[x + dir*w/2,y], [side,y], [side,bus], [port,bus], [port,v-b/2]];
    }
    return [[x,y+h/2], [x,bus], [port,bus], [port,v-b/2]];
  }
  if (editors.includes(from) && editors.includes(to)) {
    // Fan out concurrent transfers, including pairs sharing an input or output.
    const group = links?.filter(l => editors.includes(l.source) && editors.includes(l.target)) ?? [];
    const pair = group.find(l => l.source === from && l.target === to);
    const fraction = (set: MaterialLink[]) => pair ? (set.indexOf(pair)+1)/(set.length+1) : .5;
    const topY = small ? Math.max(bottom(1), bottom(2)) : header;
    const bottomY = small ? Math.min(top(3), top(4)) : first;
    const bus = topY + (bottomY - topY) * (pair ? fraction(group) : small ? .5 : .78);
    const dir = small && y < bus ? 1 : -1;
    const endDir = small && v < bus ? 1 : -1;
    const start = x + (x <= u ? 1 : -1) * w * (.04 + .32 * fraction(group.filter(l => l.source === from)));
    const end = u + (x <= u ? -1 : 1) * a * (.04 + .32 * fraction(group.filter(l => l.target === to)));
    return [[start,y+dir*h/2], [start,bus], [end,bus], [end,v+endDir*b/2]];
  }
  if (from === 0 && to === 5) {
    const bus = (first + header) / 2;
    return [[x,y+h/2], [x,bus], [1.5,bus], [1.5,v], [u-a/2,v]];
  }
  if (reverse) return [[x,y], [u,v]];
  return route(to, from, boxes, small, links, true).reverse();
}

function roundPath(points: Point[], w: number, h: number) {
  const pts = points.map(([x, y]) => [x*w/100, y*h/100] as Point);
  const trim = ([x,y]: Point, [u,v]: Point) => {
    const ratio = Math.min(.45, 13 / (Math.hypot(u-x, v-y) || 1));
    return [x+(u-x)*ratio, y+(v-y)*ratio];
  };
  let d = 'M' + pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    d += ' L' + trim(p, pts[i-1]) + ' Q' + p + ' ' + trim(p, pts[i+1]);
  }
  return d + ' L' + pts[pts.length-1];
}

const rails = [
  [SOURCE, 0], ...editors.map(i => [0, i]), ...editors.map(i => [i, 5]), [5, REVIEW], [REVIEW, 6],
];

interface CircuitProps {
  links?: MaterialLink[];
  boxes: Box[];
  width: number;
  height: number;
  small: boolean;
  demo: boolean;
  events: Exchange[];
  time: number;
  focused: number | null;
  busy: number[];
  checking: number[];
  reduced: boolean;
}

export function Circuit({ boxes, links, width, height, small, demo, events, time, focused, busy, checking, reduced }: CircuitProps) {
  const paths = useMemo(() => {
    const draw = (from: number, to: number) => roundPath(route(from, to, boxes, small, links), width, height);
    return { boxes, draw, rails: rails.map(([a,b]) => ({ a, b, path: draw(a,b) })) };
  }, [width, height, small, boxes, links]);

  const flights = events.filter(e => e.to != null && e.at <= time && time - e.at < FLIGHT).slice(0, 10).map(e => ({
    id: [e.at, e.from, e.to, e.jobId, e.text].join('-'),
    from: e.from,
    color: colorOf(e.from === 0 ? e.to! : e.from),
    path: paths.draw(e.from, e.to!),
    progress: (time - e.at) / FLIGHT, media: e.media,
  }));

  const handoff = !reduced && events.find(e => e.to != null && time - e.at >= 860 && time - e.at < 2400);
  const target = handoff && handoff.to != null ? paths.boxes[handoff.to] : undefined;

  return (
    <div className="crew-circuit" aria-hidden="true">
      <svg width="100%" height="100%" className="crew-wires">
        <g opacity={links ? .24 : 1}>{paths.rails.map(({ a,b,path }) => {
          const highlight = focused === a || focused === b;
          const active = b === 5 ? checking.includes(a) : busy.includes(b);
          const ink = colorOf(highlight ? focused : a === 0 || a === SOURCE ? b : a);
          return (
            <g key={a + '-' + b}>
              <path d={path} stroke={highlight ? ink : '#454a53'} strokeOpacity={highlight ? .86 : .72} strokeWidth={1.5} />
              {(active || highlight) && <path d={path} stroke={ink} className="crew-signal" strokeWidth="2" strokeDasharray="5 13" />}
              {[0,100].map(n => <path d={path} key={n} pathLength={100} stroke={active || highlight ? ink : '#777e89'}
                strokeWidth="6" strokeLinecap="round" strokeDasharray="0 200" strokeDashoffset={-n} />)}
            </g>
          );
        })}</g>
        {links?.map(({source,target,state,count}) => {
          const d = paths.draw(source,target);
          const ink = state === 'blocked' ? '#ff9665' : state === 'pending' ? '#9199a7' : colorOf(source);
          const key = 'wire-'+source+'-'+target;
          return <g key={key} stroke={ink} className="wire-layer" data-state={state}>
            <title>{count} 条素材依赖</title>
            <path d={d} strokeWidth={5} strokeOpacity=".13"/>
            <defs><marker id={key} refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M0 0 L8 4 L0 8 Z" fill={ink} stroke="none"/>
            </marker></defs>
            <path d={d} strokeWidth={state === 'blocked' ? 2.5 : 1.7} markerEnd={'url(#'+key+')'}
              strokeDasharray={state === 'ready' ? undefined : '4 4'}/>
            <path d={d} strokeWidth={7} strokeLinecap="round" strokeDasharray="0 200" pathLength={100}/>
            {state === 'ready' && !reduced && <path d={d} strokeWidth={2.5} stroke="#fff" strokeLinecap="round"
              pathLength={100} strokeDasharray="3 97" className="wire-flow"/>}
          </g>;
        })}
        {flights.map(f => (
          <g key={f.id} opacity={Math.min(1, (1-f.progress)*6)}>
            <path d={f.path} stroke={f.color} strokeWidth={2} opacity=".45" />
            <path d={f.path} stroke={f.color} strokeWidth={3} strokeLinecap="round" pathLength={100}
              strokeDasharray="23 120" strokeDashoffset={reduced ? 0 : 23 - f.progress*122}
              style={{ filter: `drop-shadow(0 0 4px ${f.color})` }} />
          </g>
        ))}
      </svg>
      {!reduced && flights.map(f => (
        <div key={f.id} className="crew-packet" style={{
          offsetPath: `path("${f.path}")`, offsetDistance: f.progress * 100 + '%',
          color: f.color, transform: `scale(${Math.min(1, Math.sin(Math.PI * f.progress) * 3)})`,
        }}>
          {f.media ? <Media src={f.media} /> : <span className="crew-ping" />}
          {f.media && <Face id={f.from} size={14}/>}
        </div>
      ))}
      {handoff && target && <div key={handoff.at+'-'+handoff.to} className="crew-callout" style={{
        ...tone(handoff.from), left: Math.max(46, Math.min(width-46, width*target[0]/100)), top: (target[1]-target[3]/2)+'%',
      }}>
        <Face id={handoff.from} size={15}/>{handoffNote(handoff, demo)}
      </div>}
    </div>
  );
}
