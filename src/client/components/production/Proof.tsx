import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import {
  ArrowLeftRight,
  Crosshair,
  Download,
  Focus,
  Image as ImageIcon,
  Minus,
  Plus,
  ScanLine,
  X,
} from 'lucide-react';
import type { ArtworkState, Job } from '../../../shared/types.ts';
import { changedPixels, coreBox, isSample, lastReview, limit, type Point } from './production.ts';
import { thumbnail } from '../crew/collaboration.ts';

type Props = {
  job: Job;
  artwork: ArtworkState;
  comparing: boolean;
  compare: (value: boolean) => void;
  revising: boolean;
  revise: (value: boolean) => void;
  marking: boolean;
  pin?: Point;
  mark: (pin?: Point) => void;
};
const center = { x: 0, y: 0 };
const percent = (v: number) => v * 100 + '%';
function atPointer(e: PointerEvent, rect: DOMRect): Point {
  return {
    x: limit((e.clientX - rect.left) / rect.width, 0, 1),
    y: limit((e.clientY - rect.top) / rect.height, 0, 1),
  };
}

function RevisionReport({ before, after }: { before: string; after: string }) {
  const [report, show] = useState('正在核对原尺寸像素…');
  useEffect(() => {
    let current = true;
    async function inspect() {
      const images = [before, after].map((src) => {
        const image = new Image();
        image.src = src;
        return image;
      });
      await Promise.all(images.map((image) => image.decode()));
      if (!current) return;
      const { naturalWidth: w, naturalHeight: h } = images[0];
      if (w !== images[1].naturalWidth || h !== images[1].naturalHeight || w * h > 16000000) {
        show('图片尺寸不支持逐像素比对');
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error();
      const [a, b] = images.map((img) => {
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, w, h).data;
      });
      const n = changedPixels(a, b);
      const rate = (n / (w * h)) * 100;
      show(
        n
          ? `${n.toLocaleString('zh-CN')} 个像素变化 · ${rate < 0.01 ? '<0.01' : rate.toFixed(2)}%`
          : '与上一版逐像素一致',
      );
    }
    void inspect().catch(() => {
      if (current) show('无法读取上一版像素');
    });
    return () => {
      current = false;
    };
  }, [before, after]);
  return (
    <small className="pd-badge pd-report" role="status">
      {report}
    </small>
  );
}

export function Proof({ job, artwork, comparing, compare, revising, revise, marking, pin, mark }: Props) {
  const { artifact: a } = job;
  const roi = coreBox(job, artwork);
  const [zoom, scale] = useState(1);
  const [shift, move] = useState(center);
  const [split, slide] = useState(50);
  const [diff, difference] = useState(false);
  const [shot, choose] = useState(a?.type === 'storyboard' && a.shots?.length ? 0 : -1);
  const [dimensions, measure] = useState('');
  const [natural, resize] = useState(1);
  const [error, report] = useState('');
  const [track, hover] = useState<Point>();
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; origin: Point; start: Point } | null>(null);
  const prior = revising ? job.previousProof : null;
  const original = prior?.url ?? artwork.previewUrl;
  const previous = job.status === 'rework' ? lastReview(job.note) : null;
  const marker = marking ? pin : previous?.pin;
  const source = a?.shots?.[shot] ?? thumbnail(job) ?? artwork.previewUrl;
  const aligned = Boolean(comparing && roi && a);
  const reveal = aligned || !!prior;
  const video = a?.type === 'video' && shot < 0;
  const ratio = aligned && job.coreRoi ? job.coreRoi.width / job.coreRoi.height : natural;
  const reset = () => {
    scale(1);
    move(center);
    hover(undefined);
  };
  useEffect(() => {
    reset();
    difference(false);
    slide(50);
  }, [comparing, marking, shot, revising]);
  const magnify = (factor: number) => {
    const next = limit(zoom * factor, 1, 6);
    if (next === 1) {
      reset();
      return;
    }
    const box = ref.current?.getBoundingClientRect();
    const x = (((box?.width ?? 0) / zoom) * (next - 1)) / 2,
      y = (((box?.height ?? 0) / zoom) * (next - 1)) / 2;
    move({ x: limit((shift.x * next) / zoom, -x, x), y: limit((shift.y * next) / zoom, -y, y) });
    scale(next);
  };
  const pan = (e: PointerEvent) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    const rect = ref.current!.getBoundingClientRect();
    const x = (rect.width * (1 - 1 / zoom)) / 2,
      y = (rect.height * (1 - 1 / zoom)) / 2;
    move({
      x: limit(g.origin.x + e.clientX - g.start.x, -x, x),
      y: limit(g.origin.y + e.clientY - g.start.y, -y, y),
    });
  };
  const canPin = marking && a?.type === 'image';
  const underlay: CSSProperties = roi
    ? {
        width: percent(1 / roi.w),
        height: percent(1 / roi.h),
        left: percent(-roi.x / roi.w),
        top: percent(-roi.y / roi.h),
      }
    : {};
  const outputSize = shot >= 0 ? dimensions : a?.width && a.height ? `${a.width} × ${a.height}` : '';
  const type =
    shot >= 0
      ? '镜头 ' + (shot + 1)
      : !a
        ? '原作参考'
        : a.type === 'storyboard'
          ? '分镜图'
          : a.type === 'video'
            ? 'MP4'
            : a.filename.split('.').at(-1)?.toUpperCase();
  const old = a && job.lane < 2;
  return (
    <>
      <div className="pd-tools">
        {reveal ? (
          <div className="pd-modes">
            <button onClick={() => difference(false)} aria-pressed={!diff}>
              <ArrowLeftRight />
              滑动比对
            </button>
            <button onClick={() => difference(true)} aria-pressed={diff}>
              <ScanLine />
              差异 × 6
            </button>
            <button
              onClick={() => (prior ? revise(false) : compare(false))}
              aria-label={prior ? '关闭版本比对' : '关闭画芯比对'}
            >
              <X />
            </button>
          </div>
        ) : (
          <div className="pd-toolgroup">
            <span>{old ? '上一版' : type}</span>
            <code>{outputSize}</code>
            {a?.duration && video && <code>{a.duration} s</code>}
            {roi && !marking && (
              <button onClick={() => compare(true)}>
                <ArrowLeftRight />
                画芯比对
              </button>
            )}
          </div>
        )}
        <div className="pd-toolgroup">
          {!video && (
            <>
              <button aria-label="缩小画面" disabled={zoom <= 1} onClick={() => magnify(1 / 1.5)}>
                <Minus />
              </button>
              <button title="适应窗口" onClick={reset} aria-label="适应画面">
                <code>{Math.round(zoom * 100)}%</code>
              </button>
              <button aria-label="放大画面" disabled={zoom >= 6} onClick={() => magnify(1.5)}>
                <Plus />
              </button>
              <button className="pd-fit" title="恢复全图" aria-label="恢复全图" onClick={reset}>
                <Focus />
              </button>
            </>
          )}
          {a?.url && (
            <a
              aria-label={shot >= 0 ? '下载当前镜头' : '下载当前文件'}
              title={shot >= 0 ? '下载当前镜头' : '下载当前文件'}
              href={shot >= 0 ? source : a.url}
              download={shot >= 0 ? `${job.title}-镜头${shot + 1}` : a.filename}
            >
              <Download />
            </a>
          )}
        </div>
      </div>
      <div className="pd-stage">
        {video ? (
          <video
            key={a.url}
            poster={a.posterUrl}
            src={a.url}
            controls
            playsInline
            preload="metadata"
            aria-label={job.title}
          />
        ) : error === source ? (
          <span className="pd-media-error">
            <ImageIcon />
            无法读取文件 <button onClick={() => report('')}>重试</button>
          </span>
        ) : (
          <div
            ref={ref}
            className="pd-image"
            data-mark={canPin}
            data-zoom={zoom > 1}
            style={
              {
                width: `min(100cqw, ${100 * ratio}cqh)`,
                aspectRatio: ratio,
                transform: `translate(${shift.x}px,${shift.y}px) scale(${zoom})`,
                '--inv': 1 / zoom,
              } as CSSProperties
            }
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return;
              if (canPin) {
                mark(atPointer(e, e.currentTarget.getBoundingClientRect()));
                return;
              }
              if (zoom <= 1) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, origin: shift, start: { x: e.clientX, y: e.clientY } };
            }}
            onPointerMove={(e) => {
              pan(e);
              if (!drag.current && e.pointerType === 'mouse' && (canPin || reveal))
                hover(atPointer(e, e.currentTarget.getBoundingClientRect()));
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onPointerLeave={() => hover(undefined)}
            onDoubleClick={() => {
              if (!canPin) magnify(zoom > 1 ? 0 : 2);
            }}
          >
            <img
              alt={a ? job.title : '原作 ' + artwork.title}
              draggable={false}
              src={source}
              onError={() => report(source)}
              style={aligned ? underlay : undefined}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                resize(w / h);
                measure(`${w} × ${h}`);
              }}
            />
            {reveal && (
              <>
                <img
                  alt={prior ? '上一版' : '原作画芯'}
                  draggable={false}
                  className="pd-original"
                  src={original}
                  style={diff ? { mixBlendMode: 'difference' } : { clipPath: `inset(0 ${100 - split}% 0 0)` }}
                />
                {diff ? (
                  <div className="pd-difference" />
                ) : (
                  <div
                    className="pd-cut"
                    style={{ left: split + '%' }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      slide(50);
                    }}
                    onPointerMove={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                      e.stopPropagation();
                      slide(limit(100 * atPointer(e, ref.current!.getBoundingClientRect()).x, 1, 99));
                    }}
                  >
                    <button
                      role="slider"
                      aria-label={prior ? '上一版与本版分界线' : '原作与成品分界线'}
                      aria-valuemin={1}
                      aria-valuemax={99}
                      aria-valuenow={Math.round(split)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                          e.preventDefault();
                          slide(limit(split + (e.key === 'ArrowLeft' ? -2 : 2), 1, 99));
                        }
                      }}
                    >
                      <ArrowLeftRight />
                    </button>
                  </div>
                )}
              </>
            )}
            {marker && !reveal && (
              <span className="pd-pin" style={{ left: percent(marker.x), top: percent(marker.y) }}>
                <Crosshair />
              </span>
            )}
          </div>
        )}
        {reveal && !diff && (
          <>
            <small className="pd-badge">{prior ? '上一版 v' + prior.runCount : '原作'}</small>
            <small className="pd-badge pd-right">{prior ? '本版 v' + job.runCount : '成品画芯'}</small>
          </>
        )}
        {reveal && diff && <small className="pd-badge">RGB 差异 · 亮度放大 6 倍</small>}
        {!a && <small className="pd-badge">原作参考 · 尚无成品</small>}
        {prior && <RevisionReport before={prior.url} after={source} />}
        {old && !reveal && <small className="pd-badge">上一版成品</small>}
        {isSample(job) && !reveal && !marking && !old && <small className="pd-badge">内置样例</small>}
        {canPin && <small className="pd-badge">{pin ? '再次点选可移动标记' : '点击画面标记返工位置'}</small>}
        {track && !prior && (canPin || reveal) && (
          <small className="pd-readout">
            X {Math.round(track.x * 100)}%　Y {Math.round(track.y * 100)}%
          </small>
        )}
      </div>
      {!!a?.shots?.length && (
        <div className="pd-shots">
          {a.type === 'video' && (
            <button aria-pressed={shot < 0} onClick={() => choose(-1)}>
              成片
            </button>
          )}
          {a.shots.map((url, i) => (
            <button
              key={i}
              aria-pressed={shot === i || (a.type !== 'video' && shot === -1 && i === 0)}
              onClick={() => {
                if (i !== shot) measure('');
                choose(i);
              }}
            >
              <img alt="" src={url} />
              镜头 {i + 1}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
