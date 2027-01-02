import { Minus, MousePointer2, Plus, Scan } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Media } from './Media.tsx';
import { tone } from './Station.tsx';
import { nameOf, samples, type Desk } from './collaboration.ts';
import { panBounds } from './direction.ts';

interface CloseUpProps {
  image: string;
  label: string;
  video?: string;
  overlay?: ReactNode;
  onInspect: () => void;
  reduced: boolean;
}

// Keep the tool overlay and media in the same coordinate system even when
// a portrait clip replaces a square poster, or the panel is resized mid-drag.
export function CloseUp({ image, label, video, overlay, onInspect, reduced }: CloseUpProps) {
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const [ratio, aspect] = useState(video ? 9/16 : 1);
  const [scale, setScale] = useState(1);
  const [pan, move] = useState({ x: 0, y: 0 });
  const [fallback, showPoster] = useState(false);
  const bound = (x: number, y: number, zoom: number) => {
    const view = stage.current;
    const paper = frame.current;
    return view && paper
      ? panBounds(x,y,zoom,paper.offsetWidth,paper.offsetHeight,view.clientWidth,view.clientHeight)
      : { x: 0, y: 0 };
  };

  useEffect(() => {
    const observer = new ResizeObserver(() => move(p => bound(p.x,p.y,scale)));
    observer.observe(stage.current!);
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, [scale]);

  const zoom = (n: number) => {
    onInspect();
    setScale(n);
    move(bound(pan.x * n/scale, pan.y * n/scale, n));
  };
  const showVideo = video && !fallback && !reduced;
  return (
    <div className="lens-proof">
      <div ref={stage} className="lens-port" data-zoom={scale > 1}
        onDoubleClick={() => zoom(scale > 1 ? 1 : 2)}
        onPointerDown={e => {
          if (scale === 1 || !e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { pointer: e.pointerId, x: e.clientX-pan.x, y: e.clientY-pan.y };
        }}
        onPointerMove={e => {
          if (drag.current?.pointer === e.pointerId) {
            move(bound(e.clientX-drag.current.x, e.clientY-drag.current.y, scale));
          }
        }}
        onLostPointerCapture={() => { drag.current = null; }}
      >
        <div className="lens-paper" ref={frame} style={{
          aspectRatio: String(ratio), width: `min(100cqw, ${ratio*100}cqh)`,
          transform: `translate3d(${pan.x}px,${pan.y}px,0) scale(${scale})`,
        }}>
          {showVideo ? (
            <video autoPlay muted playsInline loop poster={image} src={video} aria-label={label}
              onLoadedMetadata={e => { const v = e.currentTarget; if (v.videoHeight) aspect(v.videoWidth/v.videoHeight); }}
              onError={() => showPoster(true)}/>
          ) : image === samples[0] ? <Media src={image} alt={label}/> : (
            <img src={image} draggable={false} alt={label} onLoad={e => {
              const im = e.currentTarget;
              if (im.naturalHeight) aspect(im.naturalWidth / im.naturalHeight);
            }}/>
          )}
          {scale === 1 && overlay}
        </div>
      </div>
      <div className="lens-zoom" role="group" aria-label={label+'缩放'}>
        <button aria-label={'缩小'+label} disabled={scale <= 1} onClick={() => zoom(scale-.5)}><Minus size={14}/></button>
        <button aria-label={'还原'+label} title="适合窗口" onClick={() => zoom(1)}>{scale === 1 ? <Scan size={14}/> : scale+'×'}</button>
        <button aria-label={'放大'+label} disabled={scale >= 4} onClick={() => zoom(scale+.5)}><Plus size={14}/></button>
      </div>
    </div>
  );
}

export function Editing({ desk, guest, demo }: { desk: Desk; guest?: number; demo: boolean }) {
  const { id, busy, progress, image } = desk;
  if (!busy && guest == null) return null;
  const p = progress/100;
  const x = 47 + 28*Math.sin(9*p+id);
  const y = 42 + 23*Math.cos(10*p+id);
  const leadX = id === 2 ? 10 + p*72 : x;
  const guestX = 82-x*.88;
  return (
    <div className="lens-edit" style={tone(id)} aria-hidden="true">
      {busy && id === 1 && <div className="lens-trim" style={{inset: (4 + (1-p)*10)+'%'}}>
        <i/><i/><i/><i/>
      </div>}
      {busy && id === 2 && <div className="lens-light" style={{left: (10+p*80)+'%'}}/>}
      {busy && id === 3 && demo && <div className="lens-loupe" style={{
        left: x+'%', top: y+'%', backgroundImage: `url("${image}")`,
        backgroundPosition: `${x}% ${y}%`,
      }}/>}
      {busy && id === 4 && <span className="lens-safe"><i/><i/><i/><i/></span>}
      {busy && <span className="lens-pointer" data-left={leadX > 61} style={{left: leadX+'%', top:y+'%'}}>
        <MousePointer2 size={22} fill="currentColor" stroke="white"/>
        <b>{['','构图','光影','排版','剪辑'][id]}</b>
      </span>}
      {guest != null && <span className="lens-pointer" data-left={guestX > 49} style={{...tone(guest), left:guestX+'%', top:(84-y*.69)+'%'}}>
        <MousePointer2 size={20} fill="currentColor" stroke="white"/>
        <b>{nameOf(guest)}</b>
      </span>}
    </div>
  );
}
