import { BOT_COLORS, CATEGORY_LEADS, MEMBERS, STAGES } from '../../../shared/constants.ts';
import type { Job } from '../../../shared/types.ts';

export const REVIEW = 7;
export const editors = [1, 2, 3, 4];
export const nameOf = (id: number) => MEMBERS[id]?.name ?? '人工审核';
export const colorOf = (id: number) => BOT_COLORS[MEMBERS[id]?.botId] ?? '#ffba73';
export const isBusy = (job: Job) => job.lane === 1 || job.lane === 2;
export const owner = (job: Job) => CATEGORY_LEADS[job.kind];
export const thumbnail = (job?: Job) => job?.artifact?.posterUrl ?? job?.artifact?.shots?.[0]
  ?? (job?.artifact?.type === 'image' ? job.artifact.url : undefined);

export interface Exchange {
  at: number;
  from: number;
  to?: number;
  text: string;
  jobId?: number;
  media?: string;
  snapshot?: boolean;
}

export function jobLabel(job: Job) {
  if (job.status === 'failed') return '制作失败';
  if (job.status === 'cancelled') return '已取消';
  if (job.status === 'rework') return '需要返工';
  if (job.status === 'modified_needs_review') return '修改后待审';
  if (job.lane === 0 && job.blockedBy?.length) return '等待 #' + job.blockedBy.join('、#');
  if (job.status === 'queued') return '排队中';
  if (isBusy(job)) return job.nodeLabel || STAGES[job.lane];
  return STAGES[job.lane];
}

// Subscribe to individual store updates. A fast local render can pass through
// multiple lanes in the same React paint. Never invent handoffs on hydration.
export function changes(before: Job[], after: Job[], at: number): Exchange[] {
  const out: Exchange[] = [];
  const previous = new Map(before.map((j) => [j.id, j]));
  for (const j of after) {
    const old = previous.get(j.id);
    if (old === j) continue;
    const lead = owner(j);
    const emit = (from: number, to: number | undefined, text: string, media?: string) =>
      out.push({ at, from, to: to === from ? undefined : to, text, media, jobId: j.id });
    if (!old) {
      emit(0, undefined, `新任务「${j.title}」· ${jobLabel(j)}`);
      continue;
    }
    if (j.lane === 0 && old.blockedBy?.length && !j.blockedBy?.length && j.dependsOn.length) {
      emit(0, lead, `前置任务已满足，可以开始「${j.title}」`);
    }
    // ComfyUI may report dozens of node labels per second. Keep those in
    // the station's live caption so they cannot bury the handoff history.
    if (old.lane === j.lane && old.status === j.status) continue;
    switch (j.lane) {
      case 1:
        if (old.lane === 1) break;
        emit(0, lead, `开始制作「${j.title}」`);
        for (const dep of j.dependsOn) {
          const input = after.find((item) => item.id === dep);
          if (input && input.lane >= 3) {
            emit(owner(input), lead, `前置任务「${input.title}」${input.lane === 4 ? '已采用' : '已完成，待审核'}`, thumbnail(input));
          }
        }
        break;
      case 2:
        if (old.lane !== 2) emit(lead, 5, `核对「${j.title}」的画芯与原作`, thumbnail(j));
        break;
      case 3:
        if (j.status === 'modified_needs_review') {
          emit(lead, REVIEW, `「${j.title}」已修改，请重新审核`, thumbnail(j));
        } else {
          const score = j.qa ? `保真 ${j.qa.fidelityScore}%${j.qa.passed ? '' : '，请复核'}` : '等待确认';
          emit(5, REVIEW, `「${j.title}」· ${score}`, thumbnail(j));
        }
        break;
      case 4:
        emit(REVIEW, 6, `「${j.title}」已采用，加入交付清单`, thumbnail(j));
        break;
      case 0:
        if (j.status === 'rework') emit(REVIEW, lead, `退回「${j.title}」重新制作`);
        else if (j.status === 'failed') emit(old.lane === 2 ? 5 : lead, 0, j.error || `「${j.title}」制作失败`);
        else if (j.status === 'cancelled') emit(lead, 0, `「${j.title}」已取消`);
        else emit(0, undefined, `「${j.title}」· ${jobLabel(j)}`);
        break;
    }
  }
  return out;
}

export const samples = [
  '/assets/hewu.jpg',
  '/assets/samples/sample-1001.jpg',
  '/assets/samples/sample-1002.jpg',
  '/assets/samples/sample-1003.jpg',
  '/assets/samples/sample-1004-poster.jpg',
];
export const duration = 30000;

// Scripted playback uses only packaged sample artwork. It has no Job IDs,
// access to the store, or paths to the review / generation endpoints.
function cue(at: number, from: number, to: number | undefined, text: string, sample?: number): Exchange {
  return { at, from, to, text, media: sample === undefined ? undefined : samples[sample] };
}

export const script = [
  cue(0, 0, undefined, '收到《鹤舞朝阳》。拆成主图、场景、详情页和短视频四个任务。', 0),
  cue(350, 0, 1, '先定主图留白，给后面三个工位共用。', 0),
  cue(1200, 0, 2, '在暖光客厅试挂，注意画框比例。', 0),
  cue(2150, 0, 3, '提取鹤翼的麦秆纹理，做工艺特写。', 0),
  cue(3100, 0, 4, '用全景、细节和上墙效果做三段分镜。', 0),
  cue(4600, 1, 2, '画框边界定了，按这版匹配墙面透视。', 1),
  cue(6100, 3, 4, '鹤翼特写已裁好，可以接到第二镜。', 3),
  cue(7700, 1, 5, '方形主图完成，麻烦对照原作。', 1),
  cue(9150, 4, undefined, '第二镜已接入，等客厅远景收尾。'),
  cue(10400, 2, 4, '客厅场景就绪，第三镜可以开工了。', 2),
  cue(11800, 5, REVIEW, '主图画芯与原作一致，提交审核。', 1),
  cue(13200, 3, 5, '图文初稿排完了，请检查细节。', 3),
  cue(14800, 2, 5, '挂画比例已校正，送检客厅图。', 2),
  cue(16300, 5, 3, '特写离边缘太近了，请给鹤翼再留一点空间。', 3),
  cue(18000, 3, undefined, '收到，缩小特写并重排标题。'),
  cue(19100, 5, REVIEW, '客厅图核对完成，待确认。', 2),
  cue(20600, 4, 5, '三段镜头已合成，送检竖版样片。', 4),
  cue(22000, 3, 5, '已补足右侧留白，提交第二版。', 3),
  cue(23400, 5, REVIEW, '视频三个镜头都已核对。', 4),
  cue(24800, 5, REVIEW, '新版详情页通过复核，四项齐了。', 3),
  cue(26600, REVIEW, 6, '模拟审核已通过，整理四件作品。', 1),
  cue(28400, 6, undefined, '主图、场景、详情页和短视频已整理到交付清单。'),
];

const start = [0, 1250, 2100, 3050, 4000];
const finish = [0, 7700, 14800, 13200, 20600];
const tools = [
  [],
  ['锁定原作', '调整留白', '校准画框'],
  ['测量墙面', '匹配透视', '调整光影'],
  ['提取纹理', '编排标题', '生成详情页'],
  ['规划镜头', '剪辑特写', '合成样片'],
];

export interface Desk {
  id: number;
  busy: boolean;
  label: string;
  progress: number;
  image: string;
  job?: Job;
  count?: number;
  sequence?: string[];
}

export function demoDesk(id: number, time: number): Desk {
  const redo = id === 3 && time >= 16300;
  const begin = redo ? 17400 : start[id];
  const end = redo ? 22000 : finish[id];
  const progress = Math.max(0, Math.min(100, (time - begin) / (end - begin) * 100));
  const busy = time >= begin && time < end;
  const steps = redo ? ['调整留白', '重排标题', '导出第二版'] : tools[id];
  const sent = time >= [0, 11800, 19100, 24800, 23400][id];
  const label = time >= 26600 ? '已采用' : sent ? '待审核'
    : time >= end ? '已送检' : time < begin ? (redo ? '收到返工意见' : '等待派单')
    : steps[Math.min(2, Math.floor(progress * 0.03))];
  return { id, busy, progress, label, image: samples[id], sequence: steps };
}

export function liveDesk(id: number, jobs: Job[], source: string): Desk {
  const tasks = jobs.filter(j => owner(j) === id);
  const active = tasks.filter(isBusy);
  const job = active.find(j => j.lane === 1) ?? active[0] ?? tasks.find(j => j.status === 'queued')
    ?? tasks.find(j => j.status === 'failed' || j.status === 'rework')
    ?? tasks.find(j => j.lane === 3) ?? tasks.find(j => j.lane === 4) ?? tasks[0];
  const busy = job?.lane === 1;
  return {
    id, job, busy, image: thumbnail(job) || source, count: active.length,
    label: job?.lane === 2 ? '质检中' : job ? jobLabel(job) : '等待任务',
    progress: job && job.lane > 1 ? 100 : job?.progress ?? 0,
  };
}
