import type { Job } from '../../../shared/types.ts';
import { editors, isBusy, owner, REVIEW, type Exchange } from './collaboration.ts';

// Highlight one desk long enough to read it. The whole team stays on screen.
export function sampleCamera(t: number): number | null {
  if (t < 3350) return null;
  if (t < 6200) return 1;
  if (t < 9550) return 2;
  if (t < 13100) return 4;
  if (t < 16300) return 5;
  if (t < 20200) return 3;
  if (t < 23300) return 4;
  if (t < 26600) return null;
  return 6;
}

export const HOLD = 2400;
export const RECENT = 3500;

export function liveCamera(jobs: Job[], events: Exchange[], time: number) {
  const recent = events.find(e => time - e.at >= 0 && time - e.at < RECENT && e.to != null);
  if (recent && recent.to !== REVIEW) return recent.to!;
  const job = jobs.find(isBusy);
  if (job) return job.lane === 2 ? 5 : owner(job);
  if (recent?.to === REVIEW) return recent.from;
  return null;
}

export function handoffNote(e: Exchange, demo: boolean) {
  if (e.to === REVIEW) return '提交审核';
  if (e.from === REVIEW) return e.to === 6 ? '收入成品' : '退回修改';
  if (e.to === 0) return '通知策划';
  if (e.from === 0) return '接收任务';
  if (e.to === 5) return demo && e.from === 3 && e.at > 20000 ? '送交复检' : '核对画芯';
  if (demo && e.from === 5) return '调整留白';
  if (demo && e.from === 1 && e.to === 2) return '同步画框';
  if (demo && e.from === 3 && e.to === 4) return '接入特写';
  if (demo && e.from === 2 && e.to === 4) return '接入远景';
  return '前置素材就绪';
}

export function nodeJobs(id: number, jobs: Job[]) {
  if (id === 5) return jobs.filter(j => j.lane === 2 || j.kind === 4 || !!j.qa);
  if (id === 6) return jobs.filter(j => j.lane === 4);
  if (editors.includes(id)) return jobs.filter(j => owner(j) === id);
  return [];
}

export function panBounds(x: number, y: number, scale: number, width: number, height: number, frameW: number, frameH: number) {
  const bound = (offset: number, edge: number) => edge <= 0 ? 0 : Math.max(-edge, Math.min(edge, offset));
  return {
    x: bound(x, (width * scale - frameW) / 2),
    y: bound(y, (height * scale - frameH) / 2),
  };
}
