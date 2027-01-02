import type { ArtworkState, Job } from '../../../shared/types.ts';
import { canAutoSchedule, computeDepStatus } from '../../../shared/dag.ts';
import { MEMBERS, CATEGORY_LEADS, FRAME_STYLES, MAIN_PRESETS, ROOMS } from '../../../shared/constants.ts';
import { isBusy } from '../crew/collaboration.ts';

export type Point = { x: number; y: number };
export const lead = (job: Job) => MEMBERS[CATEGORY_LEADS[job.kind]].name;
export const queued = (job: Job) => job.queued || job.status === 'queued';
export function bucket(job: Job) {
  if (isBusy(job) || queued(job)) return '执行中';
  if (job.lane === 3) return '待审核';
  if (job.lane === 4) return '已采用';
  return '待制作';
}
export const groups = ['执行中', '待审核', '待制作', '已采用'] as const;
export function blockers(jobs: Job[], job: Job) {
  return computeDepStatus(jobs, job.id).blockedBy;
}
export function ready(jobs: Job[], job: Job) {
  return canAutoSchedule(job) && blockers(jobs, job).length === 0;
}
export function preferred(jobs: Job[]) {
  return (
    jobs.find(isBusy) ??
    jobs.find((j) => j.lane === 3 && j.qa && !j.qa.passed) ??
    jobs.find((j) => j.lane === 3 && j.artifact) ??
    jobs.find((j) => j.lane === 4 && j.artifact) ??
    jobs.find((j) => ready(jobs, j)) ??
    jobs[0]
  );
}

export function parameters(job: Job) {
  const frame = FRAME_STYLES.find((f) => f.id === job.frameStyle)?.label;
  switch (job.kind) {
    case 0:
      return [MAIN_PRESETS.find((f) => f.id === job.preset)?.label, job.preset === 'studio' ? frame : ''];
    case 1:
      return [ROOMS[job.room], frame, `挂画宽度 ${job.size}%`];
    case 2:
      return ['详情页', job.callout];
    case 3:
      return [ROOMS[job.room], job.duration + ' 秒', '9∶16'];
    case 4:
      return ['原作与成品比对'];
  }
}

export function relations(jobs: Job[], focus: Job) {
  const parents = jobs.filter((job) => focus.dependsOn.includes(job.id));
  const children = jobs.filter((job) => job.dependsOn.includes(focus.id));
  const impacted = new Set<number>();
  const queue = [focus.id];
  for (const id of queue) {
    for (const job of jobs) {
      if (job.id === focus.id || impacted.has(job.id) || !job.dependsOn.includes(id)) continue;
      impacted.add(job.id);
      queue.push(job.id);
    }
  }
  return { parents, children, impacted };
}

// An upstream rerun changes the dependency without automatically rebuilding its children.
function generatedAt(job: Job) {
  const value = job.lastRun?.finishedAt ?? job.qa?.checkedAt;
  return value ? Date.parse(value) : NaN;
}
export function changesSinceRun(jobs: Job[], job: Job, artwork: ArtworkState) {
  if (!job.artifact || job.lane < 3) return [];
  const time = generatedAt(job);
  const updates: string[] = [];
  if (Date.parse(artwork.updatedAt) > time) updates.push('原作已更换');
  if (job.status === 'modified_needs_review') updates.push('任务已修改');
  for (const j of jobs) {
    if (!job.dependsOn.includes(j.id)) continue;
    if (j.lane < 3) updates.push(`#${j.id} 未就绪`);
    else if (generatedAt(j) > time) updates.push(`#${j.id} 已重新生成`);
  }
  return updates;
}

export function coreBox(job: Job, art: ArtworkState) {
  const { artifact: a, coreRoi: r } = job;
  if (
    !r ||
    a?.type !== 'image' ||
    !a.width ||
    !a.height ||
    job.kind > 2 ||
    (job.kind === 0 && (a.preset ?? job.preset) === 'macro') ||
    Date.parse(art.updatedAt) > generatedAt(job)
  )
    return null;
  if (
    ![r.left, r.top, r.width, r.height, a.width, a.height].every(Number.isFinite) ||
    r.left < 0 ||
    r.top < 0 ||
    r.width <= 0 ||
    r.height <= 0 ||
    r.left + r.width > a.width ||
    r.top + r.height > a.height
  )
    return null;
  return { x: r.left / a.width, y: r.top / a.height, w: r.width / a.width, h: r.height / a.height };
}
export function reviewText(message: string, pin?: Point) {
  const prefix = pin ? `[位置 ${Math.round(pin.x * 100)}%,${Math.round(pin.y * 100)}%] ` : '';
  return prefix + message.trim();
}
export function lastReview(note: string) {
  const review = note.split('[审核意见] ').slice(1).at(-1)?.trim();
  if (!review) return null;
  const match = review.match(/^\[位置 (\d{1,3})%,(\d{1,3})%\] /);
  if (!match || +match[1] > 100 || +match[2] > 100) return { message: review };
  return { message: review.slice(match[0].length), pin: { x: +match[1] / 100, y: +match[2] / 100 } };
}
export const limit = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const elapsed = (ms: number) => (ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(2) + ' s');

export const isSample = (job: Job) => job.artifact?.url.startsWith('/assets/samples/') ?? false;
export const canPreview = (job: Job) => Boolean(job.artifact || isBusy(job) || queued(job));

// Keep a direct relationship visible even before the downstream render finishes.
export function relatedIds(jobs: Job[], focus: Job): number[] {
  const { parents, children } = relations(jobs, focus);
  const adjacent = [...parents, ...children];
  const available = adjacent.filter(canPreview);
  const others = jobs.filter((j) => j.id !== focus.id && canPreview(j));
  const extras = available.length
    ? available
    : adjacent.length
      ? adjacent
      : [...others.filter((j) => j.kind === focus.kind), ...others];
  const candidates = extras.length ? extras : jobs.filter((j) => j.id !== focus.id).slice(0, 1);
  return [...new Set([focus.id, ...candidates.map((j) => j.id)])].slice(0, 4);
}

export function readSelection(jobs: Job[], search: string) {
  const params = new URLSearchParams(search);
  const existing = new Set(jobs.map((j) => j.id));
  const requested = Number(params.get('job'));
  const id = existing.has(requested) ? requested : preferred(jobs)?.id;
  const others = (params.get('peers') ?? '')
    .split(',')
    .map(Number)
    .filter((n) => n !== id && existing.has(n));
  return { id, panes: id && others.length ? [id, ...new Set(others)].slice(0, 4) : [] };
}

// Comparison uses decoded original-size pixels, independently of screen zoom.
export function changedPixels(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (!a.length || a.length !== b.length || a.length % 4 !== 0) throw new Error('像素尺寸不一致');
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) changed++;
  }
  return changed;
}
