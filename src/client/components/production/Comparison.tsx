import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Crosshair, Download, Image as ImageIcon, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { ArtworkState, Job, JobArtifact } from '../../../shared/types.ts';
import { isBusy, jobLabel, thumbnail } from '../crew/collaboration.ts';
import { coreBox, isSample, lead, limit, queued } from './production.ts';

function Divider({
  vertical,
  value,
  change,
  reset,
}: {
  vertical: boolean;
  value: number;
  change: (value: number) => void;
  reset: () => void;
}) {
  const apply = (percent: number) => change(limit(percent, 28, 72));
  return (
    <div
      className={vertical ? 'pd-col-divider' : 'pd-row-divider'}
      role="separator"
      aria-label={vertical ? '调整并排宽度' : '调整并排高度'}
      tabIndex={0}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(value)}
      aria-valuemin={28}
      aria-valuemax={72}
      title="拖动调整大小，双击还原"
      onPointerDown={(e) => {
        if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        apply(100 * (vertical ? (e.clientX - box.left) / box.width : (e.clientY - box.top) / box.height));
      }}
      onKeyDown={(e) => {
        const keys = vertical ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
        if (!keys.includes(e.key)) return;
        e.preventDefault();
        apply(value + (keys.indexOf(e.key) ? 2 : -2));
      }}
      onDoubleClick={reset}
    />
  );
}

function Sequence({ media, title }: { media: JobArtifact; title: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, play] = useState(false);
  const [error, fail] = useState(false);
  const [shot, frame] = useState(-1);
  const shots = media.shots ?? [];
  const movie = media.type === 'video';
  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    frame(-1);
    void el.play().catch(() => fail(true));
  };
  return (
    <div className="pd-sequence">
      <div className="pd-monitor">
        {movie && (
          <video
            ref={video}
            muted
            playsInline
            preload="metadata"
            hidden={shot >= 0}
            src={media.url}
            poster={media.posterUrl}
            aria-label={title}
            onPlay={() => play(true)}
            onPause={() => play(false)}
            onError={() => fail(true)}
          />
        )}
        {(!movie || shot >= 0) && <img src={shots[shot] ?? media.url} alt={title} />}
        {movie &&
          (!error ? (
            <button className="pd-playback" aria-label={playing ? '暂停成片' : '播放成片'} onClick={toggle}>
              {playing ? <Pause /> : <Play fill="currentColor" />}
            </button>
          ) : (
            <small>成片读取失败</small>
          ))}
      </div>
      {shots.length > 0 && (
        <div className="pd-frames">
          {shots.map((src, i) => (
            <button
              key={i}
              aria-label={'查看镜头 ' + (i + 1)}
              aria-pressed={shot === i}
              onClick={() => {
                video.current?.pause();
                frame(i);
              }}
            >
              <img alt="" src={src} />
              <code>{String(i + 1).padStart(2, '0')}</code>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Props = {
  focus: Job;
  panes: Job[];
  artwork: ArtworkState;
  select: (id: number) => void;
  remove: (id: number) => void;
};
export function Comparison({ focus, panes, artwork, select, remove }: Props) {
  const [width, resize] = useState<number>();
  const [height, change] = useState(50);
  const [factor, zoom] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const split = width ?? (panes.length === 3 ? 58 : 50);
  const aligned = panes.filter((j) => coreBox(j, artwork)).length;
  const sync = aligned >= 2 ? factor : 0;
  // Only move the common focal point. The video and task list need no React updates on hover.
  function aim(e: PointerEvent) {
    const box = e.currentTarget.getBoundingClientRect();
    const x = limit((e.clientX - box.left) / box.width, 0, 1);
    const y = limit((e.clientY - box.top) / box.height, 0, 1);
    grid.current?.style.setProperty('--aim-x', x * 100 + '%');
    grid.current?.style.setProperty('--aim-y', y * 100 + '%');
  }
  return (
    <>
      <div className="pd-tools pd-peer-tools">
        <div className="pd-modes">
          <button aria-pressed={!sync} onClick={() => zoom(0)}>
            全图
          </button>
          <button
            aria-pressed={!!sync}
            disabled={aligned < 2}
            onClick={() => zoom(1)}
            title={
              aligned < 2
                ? '至少需要两张有画芯坐标的成品'
                : '对齐 ' + aligned + ' 张成品中的画芯，移动指针联查同一点'
            }
          >
            <Crosshair />
            同步画芯
          </button>
          {!!sync &&
            [1, 2, 4].map((n) => (
              <button key={n} aria-pressed={factor === n} onClick={() => zoom(n)}>
                {n}×
              </button>
            ))}
        </div>
        <div className="pd-toolgroup">
          <span>
            {sync
              ? '移动指针联查细节'
              : panes.length === 4
                ? '点击下方文件替换当前窗口'
                : '点击下方文件加入并排'}
          </span>
          <button
            aria-label="还原并排布局"
            title="还原并排布局"
            onClick={() => {
              resize(undefined);
              change(50);
            }}
          >
            <RotateCcw />
          </button>
          {focus.artifact && (
            <a
              aria-label="下载选中文件"
              title={'下载 ' + focus.title}
              href={focus.artifact.url}
              download={focus.artifact.filename}
            >
              <Download />
            </a>
          )}
        </div>
      </div>
      <div
        ref={grid}
        className="pd-matrix"
        data-count={panes.length}
        style={{ '--split': split + '%', '--stack': height + '%', '--magnify': sync } as CSSProperties}
      >
        {panes.map((j) => {
          const a = j.artifact,
            roi = sync ? coreBox(j, artwork) : null;
          const active = j.id === focus.id;
          const busy = isBusy(j) || queued(j);
          const src = thumbnail(j);
          const status = (isSample(j) ? '样例 · ' : '') + (a && j.lane < 2 ? '上一版 · ' : '') + jobLabel(j);
          return (
            <section key={j.id} className="pd-pane" data-active={active} onClick={() => select(j.id)}>
              <div className="pd-label">
                <button
                  title={lead(j) + ' · #' + j.id + ' ' + j.title + ' · ' + status}
                  aria-label={'选中 ' + j.title}
                  aria-pressed={active}
                >
                  <b>{j.title}</b>
                  <small>{lead(j)}</small>
                </button>
                <button
                  aria-label={'移出 ' + j.title}
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(j.id);
                  }}
                >
                  <X />
                </button>
              </div>
              <div className="pd-pane-media">
                {a && a.type !== 'image' ? (
                  <Sequence key={a.filename + '-' + j.runCount} media={a} title={j.title} />
                ) : roi && a && j.coreRoi ? (
                  <div
                    className="pd-aligned"
                    onPointerMove={aim}
                    onPointerDown={aim}
                    style={{ '--ratio': j.coreRoi.width / j.coreRoi.height } as CSSProperties}
                  >
                    <div>
                      <img
                        alt={j.title}
                        draggable={false}
                        src={a.url}
                        style={{
                          width: 100 / roi.w + '%',
                          height: 100 / roi.h + '%',
                          left: (-100 * roi.x) / roi.w + '%',
                          top: (-100 * roi.y) / roi.h + '%',
                        }}
                      />
                    </div>
                    <i />
                  </div>
                ) : src ? (
                  <img src={src} draggable={false} alt={j.title} />
                ) : (
                  <div className="pd-no-file">
                    <ImageIcon />
                    {busy ? '等待首份输出' : '尚无成品'}
                  </div>
                )}
              </div>
              <div className="pd-caption">
                {busy && <i className="pd-busy" />}
                <small data-lane={j.lane} title={status}>
                  {status}
                </small>
                <code>
                  {isBusy(j) && j.progress > 0
                    ? Math.round(j.progress) + '%'
                    : roi && j.coreRoi
                      ? j.coreRoi.width + ' px'
                      : '#' + j.id}
                </code>
              </div>
            </section>
          );
        })}
        <Divider vertical value={split} change={resize} reset={() => resize(undefined)} />
        {panes.length > 2 && (
          <Divider vertical={false} value={height} change={change} reset={() => change(50)} />
        )}
      </div>
    </>
  );
}
