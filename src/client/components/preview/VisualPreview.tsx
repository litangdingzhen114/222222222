import { ROOMS } from '../../../shared/constants.ts';
import type { ArtworkState, FrameStyleId, Job } from '../../../shared/types.ts';

function frameBorderClasses(style: FrameStyleId): string {
  switch (style) {
    case 'gold':
      return 'border-[5px] border-[#f0dfbf] outline outline-2 outline-[#c79e54] shadow-[0_8px_22px_rgba(35,12,0,0.62)]';
    case 'ebony':
      return 'border-[5px] border-[#e8decb] outline outline-2 outline-[#1c1a19] shadow-[0_8px_22px_rgba(0,0,0,0.7)]';
    case 'none':
      return 'border-0 outline-none shadow-[0_6px_18px_rgba(0,0,0,0.5)]';
    default:
      return 'border-[5px] border-[#f0dfbf] outline outline-2 outline-[#563721] shadow-[0_8px_22px_rgba(35,12,0,0.62)]';
  }
}

export interface VisualPreviewProps {
  job: Job;
  artwork: ArtworkState;
  preferReal?: boolean;
  interactiveVideo?: boolean;
  showBadge?: boolean;
  className?: string;
}

export function VisualPreview({
  job,
  artwork,
  preferReal = true,
  interactiveVideo = false,
  showBadge = true,
  className = '',
}: VisualPreviewProps) {
  const isScanning = job.lane === 1 || job.lane === 2 || job.kind === 4;
  const customPaintingStyle = artwork.custom
    ? {
        backgroundImage: `url("${artwork.previewUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : undefined;

  const badgeTone = job.artifact
    ? job.artifact.type === 'video' || job.artifact.type === 'storyboard'
      ? 'bg-[#9e87ff]'
      : 'bg-[#82d1af]'
    : 'bg-[#f2b476]';

  const badgeText = job.artifact
    ? job.qa
      ? `保真 ${job.qa.fidelityScore} 分`
      : job.artifact.type === 'video'
        ? `${job.duration}s 成片`
        : job.artifact.type === 'storyboard'
          ? '3 镜头分镜'
          : '已出图'
    : '参数草图';

  // 1. Real generated media
  if (preferReal && job.artifact) {
    if (job.artifact.type === 'video') {
      return (
        <div className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0c0e10] ${className}`}>
          <video
            src={job.artifact.url}
            poster={job.artifact.posterUrl}
            controls={interactiveVideo}
            muted={!interactiveVideo}
            loop={!interactiveVideo}
            autoPlay={!interactiveVideo}
            playsInline
            preload="metadata"
            className="h-full w-full object-contain"
          />
          {isScanning && <div className="straw-laser-scan" />}
          {showBadge && (
            <span className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0d1111]/85 px-2 py-1 text-[11px] font-medium text-[#ecece8] backdrop-blur-sm">
              <span className={`h-1.5 w-1.5 rounded-full ${badgeTone}`} />
              {badgeText}
            </span>
          )}
        </div>
      );
    }

    if (job.artifact.type === 'storyboard' && job.artifact.shots && job.artifact.shots.length > 0) {
      return (
        <div className={`relative flex h-full w-full flex-col justify-center overflow-hidden bg-[#0c1213] p-2.5 ${className}`}>
          <div className="grid min-h-0 flex-1 grid-cols-3 gap-1.5">
            {job.artifact.shots.slice(0, 3).map((shot, i) => (
              <div key={i} className="relative overflow-hidden rounded-md border border-[#2d383a] bg-[#080b0c]">
                <img
                  src={shot}
                  alt={`分镜 ${i + 1}`}
                  loading="lazy"
                  className="h-full w-full object-contain"
                />
                <span className="absolute left-1 top-1 rounded bg-black/70 px-1 py-0.5 text-[10px] text-[#e8d5b3]">
                  镜 {i + 1}
                </span>
              </div>
            ))}
          </div>
          <div className="relative mt-2 flex h-2.5 w-full gap-1.5 px-1">
            <span className="h-full flex-1 rounded bg-[#b88155]" />
            <span className="h-full flex-1 rounded bg-[#549975]" />
            <span className="h-full flex-1 rounded bg-[#657fbb]" />
            <span
              className="straw-playhead absolute -top-1 bottom-[-4px] w-0.5 rounded-full bg-white shadow-[0_0_8px_#fff]"
              style={{ ['--playhead-duration' as string]: `${Math.max(8, job.duration)}s` }}
            />
          </div>
          {showBadge && (
            <span className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0d1111]/85 px-2 py-1 text-[11px] font-medium text-[#ecece8]">
              <span className={`h-1.5 w-1.5 rounded-full ${badgeTone}`} />
              {badgeText}
            </span>
          )}
        </div>
      );
    }

    return (
      <div className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0c0e10] ${className}`}>
        <img
          src={job.artifact.url}
          alt={job.title}
          loading="lazy"
          className="h-full w-full object-contain"
        />
        {isScanning && <div className="straw-laser-scan" />}
        {showBadge && (
          <span className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0d1111]/85 px-2 py-1 text-[11px] font-medium text-[#ecece8] backdrop-blur-sm">
            <span className={`h-1.5 w-1.5 rounded-full ${badgeTone}`} />
            {badgeText}
          </span>
        )}
      </div>
    );
  }

  // 2. Live CSS parameter draft preview (reflects live slider/preset changes immediately)
  return (
    <div
      className={`relative flex h-full w-full items-center justify-center overflow-hidden ${
        job.kind === 2 ? 'bg-[#0b2526]' : 'bg-[#121416]'
      } ${className}`}
    >
      {job.kind === 0 && (
        <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_center,#2d2721_0%,#141210_100%)] p-4">
          <div
            className={`straw-sprite-painting aspect-square h-[82%] max-h-full transition-all duration-300 ${
              job.preset === 'clean' ? 'h-[92%]' : frameBorderClasses(job.frameStyle)
            }`}
            style={
              customPaintingStyle
                ? job.preset === 'macro'
                  ? { ...customPaintingStyle, transform: 'scale(1.22)' }
                  : customPaintingStyle
                : job.preset === 'macro'
                  ? { backgroundSize: '310% 310%', backgroundPosition: '18% 16%' }
                  : undefined
            }
          />
        </div>
      )}

      {job.kind === 1 && (
        <div className={`straw-sprite-room straw-sprite-room-${job.room} relative aspect-square h-full max-w-full`}>
          <div
            className={`straw-sprite-painting absolute left-1/2 top-[44%] aspect-square -translate-x-1/2 -translate-y-1/2 transition-all duration-200 ${frameBorderClasses(
              job.frameStyle,
            )}`}
            style={{
              width: `${job.size}%`,
              ...(customPaintingStyle ?? {}),
            }}
          />
        </div>
      )}

      {job.kind === 2 && (
        <div className="flex h-full w-full items-center justify-center gap-3 px-4 py-3">
          <div
            className="straw-sprite-painting aspect-square h-[84%] shrink-0 rounded-sm border border-[#d6bc90]/50 shadow-lg"
            style={customPaintingStyle}
          />
          <div className="min-w-0 text-center">
            <div className="font-serif text-base font-semibold tracking-[0.14em] text-[#efd5a4] sm:text-lg">
              {job.callout || '非遗麦秆画'}
            </div>
            <div className="mt-1 text-[10px] tracking-[0.22em] text-[#e6d3b4]/60">
              {artwork.title} · 手工剪贴
            </div>
          </div>
        </div>
      )}

      {job.kind === 3 && (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-3 py-2">
          <div className="flex h-[54%] w-full items-center justify-center gap-2">
            <div className="straw-sprite-painting aspect-square h-full rounded border border-white/15" style={customPaintingStyle} />
            <div
              className="straw-sprite-painting aspect-square h-full rounded border border-white/15"
              style={
                customPaintingStyle
                  ? { ...customPaintingStyle, backgroundSize: '150%' }
                  : { backgroundSize: '280% 280%', backgroundPosition: '15% 15%' }
              }
            />
            <div className={`straw-sprite-room straw-sprite-room-${job.room} relative aspect-square h-full rounded border border-white/15`}>
              <div
                className="straw-sprite-painting absolute left-1/2 top-[44%] aspect-square w-[46%] -translate-x-1/2 -translate-y-1/2 border-2 border-[#f0dfbf]"
                style={customPaintingStyle}
              />
            </div>
          </div>
          <div className="relative flex h-2.5 w-[90%] gap-1.5">
            <span className="h-full flex-1 rounded bg-[#b88155]" />
            <span className="h-full flex-1 rounded bg-[#549975]" />
            <span className="h-full flex-1 rounded bg-[#657fbb]" />
            <span
              className="straw-playhead absolute -top-1 bottom-[-4px] w-0.5 rounded-full bg-white shadow-[0_0_8px_#fff]"
              style={{ ['--playhead-duration' as string]: `${Math.max(8, job.duration)}s` }}
            />
          </div>
        </div>
      )}

      {job.kind === 4 && (
        <div className="flex h-full w-full items-center justify-center p-3">
          <div
            className="straw-sprite-painting aspect-square h-[84%] rounded border border-[#82d1af]/45 shadow-lg"
            style={customPaintingStyle}
          />
        </div>
      )}

      {isScanning && <div className="straw-laser-scan" />}

      {showBadge && (
        <span className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0d1111]/85 px-2 py-1 text-[11px] font-medium text-[#ecece8]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#f2b476]" />
          {job.kind === 1 ? `${ROOMS[job.room]} · ${job.size}% 草图` : '实时参数草图'}
        </span>
      )}
    </div>
  );
}
