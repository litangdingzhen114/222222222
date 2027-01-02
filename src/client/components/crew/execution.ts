import type { ComfyWorkflowGraph, Job, WorkflowRun } from '../../../shared/types.ts';
import { computeDepStatus } from '../../../shared/dag.ts';
import { buildComfyReactFlowGraph, type ComfyNodeData } from '../../utils/graphLayout.ts';
import { editors, isBusy, jobLabel, owner, script, type Desk } from './collaboration.ts';

export interface RunRow {
  id: number;
  code: string;
  title: string;
  agent: number;
  state: 'active' | 'check' | 'waiting' | 'done' | 'review' | 'attention';
  status: string;
  progress: number;
  dependencies: number[];
  blocked: number[];
  issue?: string;
  job?: Job;
}

export function liveRows(jobs: Job[]): RunRow[] {
  return jobs.map(job => {
    const blocked = job.lane === 0 ? job.blockedBy ?? computeDepStatus(jobs, job.id).blockedBy : [];
    const issue = job.status === 'failed' ? job.error || '执行失败，请检查任务配置'
      : blocked.length ? '等待前置任务完成'
      : job.status === 'rework' ? job.note || '已退回，请修改后重新制作'
      : job.lane === 3 && job.qa && !job.qa.passed ? job.qa.summary || '质检需要复核' : undefined;
    return {
      id: job.id, code: '#' + job.id, title: job.title, agent: owner(job), job, issue, blocked,
      dependencies: job.dependsOn,
      state: issue ? 'attention' : job.lane === 4 ? 'done' : job.lane === 3 ? 'review'
        : job.lane === 2 ? 'check' : isBusy(job) ? 'active' : 'waiting',
      status: job.status === 'failed' ? '执行失败' : blocked.length ? '前置阻塞'
        : job.lane === 2 ? '质检中' : job.lane === 1 ? '制作中' : jobLabel(job),
      progress: job.lane >= 3 ? 100 : job.progress,
    };
  });
}

const sampleInputs = script.filter(e => editors.includes(e.from) && e.to != null && editors.includes(e.to));
const sampleTitles = ['', '方形商品主图', '客厅挂画场景', '麦秆工艺详情', '竖屏分镜短片'];
export const demoCode = (id: number) => 'D0' + id;

export function sampleRows(desks: Desk[]): RunRow[] {
  return desks.map(({id, label, busy, progress}) => ({
    id, code: demoCode(id), agent: id, title: sampleTitles[id], status: label, progress,
    dependencies: sampleInputs.filter(e => e.to === id).map(e => e.from),
    // The sample shares intermediate assets during parallel work. Unlike
    // the real scheduler, recipients can start before inputs arrive.
    blocked: [],
    state: label === '已采用' ? 'done' : label === '待审核' ? 'review' : label === '已送检' ? 'check'
      : busy ? 'active' : label === '收到返工意见' ? 'attention' : 'waiting',
    issue: label === '收到返工意见' ? '鹤翼特写靠近边缘，等待重排' : undefined,
  }));
}

export interface MaterialLink {
  source: number;
  target: number;
  state: 'ready' | 'blocked' | 'pending';
  count: number;
}

// One rail per pair of stations. Keep per-job dependencies for the inspector,
// including same-station inputs, which do not need a loop on the canvas.
export function materialLinks(rows: RunRow[], time: number, selectedId?: number): MaterialLink[] {
  const byId = new Map(rows.map(r => [r.id, r]));
  const links = new Map<string, MaterialLink>();
  for (const row of rows) {
    for (const input of row.dependencies) {
      if (selectedId != null && input !== selectedId && row.id !== selectedId) continue;
      const source = byId.get(input)?.agent;
      if (source == null || source === row.agent) continue;
      const key = source + '>' + row.agent;
      const cue = !row.job && sampleInputs.find(e => e.from === source && e.to === row.agent);
      const prev = links.get(key);
      links.set(key, {
        source, target: row.agent, count: (prev?.count ?? 0) + 1,
        state: prev?.state === 'blocked' || row.blocked.includes(input) ? 'blocked'
          : cue && time < cue.at ? 'pending' : 'ready',
      });
    }
  }
  return [...links.values()];
}

// When inspecting a dependency, show the actual assets on both ends of the
// wire. A desk can only show one job, so favor blockers over other inputs.
export function pinnedJobs(rows: RunRow[], id: number | undefined, dependencies: boolean) {
  const desks = new Map<number, Job>();
  const pinned = rows.find(r => r.id === id);
  if (!pinned?.job) return desks;
  desks.set(pinned.agent, pinned.job);
  if (dependencies) {
    const byId = new Map(rows.map(row => [row.id, row]));
    const add = (row?: RunRow) => {
      if (row?.job && !desks.has(row.agent)) desks.set(row.agent, row.job);
    };
    for (const input of [...pinned.blocked, ...pinned.dependencies]) add(byId.get(input));
    for (const row of rows) if (row.dependencies.includes(pinned.id)) add(row);
  }
  return desks;
}

export function chooseRow(rows: RunRow[], agent: number | null, id?: number) {
  return rows.find(r => r.id === id)
    ?? rows.find(r => r.agent === agent && r.state === 'active')
    ?? (agent === 5 ? rows.find(r => r.state === 'check') : undefined)
    ?? (agent === 6 ? rows.find(r => r.state === 'done') : undefined)
    ?? rows.find(r => r.agent === agent)
    ?? rows.find(r => r.state === 'active' || r.state === 'check')
    ?? rows.find(r => r.job?.lastRun && r.job.lane >= 3) ?? rows.find(r => r.issue) ?? rows[0];
}

export function formatMs(ms?: number) {
  return ms == null ? '—' : ms < 1000 ? Math.round(ms) + ' ms' : (ms/1000).toFixed(2) + ' s';
}

// Operator graphs for the packaged demo, separate from server runs. Tuple
// inputs are operator ids, not wall-clock deadlines or synthetic timings.
type Spec = [string, string, ...number[]];
const samples: Spec[][] = [
  [],
  [['LoadImage','读取画芯'],['LoadImage','读取展台'],['ImageScale','校准尺寸',1],['InvertMask','提取投影',2],
   ['ImageCompositeMasked','装裱合成',3,4],['ImageSharpen','增强麦秆纹理',5],['SaveImage','提交主图',6]],
  [['LoadImage','读取场景'],['LoadImage','读取画框'],['ImageScale','匹配透视',2],['InvertMask','提取墙面阴影',1],
   ['ImageCompositeMasked','上墙合成',3,4],['ColorCorrect','匹配环境光',5],['SaveImage','导出场景图',6]],
  [['LoadImage','读取原作'],['ImageCrop','裁切鹤翼',1],['ImageScale','调整留白',1],['ImageSharpen','强化纹理',2],
   ['ImageCompositeMasked','合成特写',3,4],['Text','重排标题',5],['SaveImage','导出详情页',6]],
  [['LoadImage','导入全景'],['LoadImage','接入特写'],['LoadImage','接入客厅场景'],
   ['ImageScale','处理全景',1],['ImageScale','处理特写',2],['ImageScale','处理远景',3],
   ['Batch','合并镜头',4,5,6],['FFmpeg','输出竖屏短片',7]],
];

export interface Operator extends ComfyNodeData {
  column: number;
  row: number;
  inputs: string[];
}

export function operators(run: Pick<WorkflowRun, 'graph' | 'trace' | 'nodeLabels'>): Operator[] {
  const {nodes,edges} = buildComfyReactFlowGraph(run.graph ?? {}, run.trace, run.nodeLabels);
  const columns = [...new Set(nodes.map(n => n.position.x))];
  const ops: Operator[] = nodes.map(n => {
    const column = nodes.filter(other => other.position.x === n.position.x);
    return {
      ...n.data, column: columns.indexOf(n.position.x),
      row: (column.indexOf(n)+.5)/column.length,
      inputs: edges.filter(e => e.target === n.id).map(e => e.source),
    };
  });
  // A video may also contain a post-process trace, outside of ComfyUI.
  // Unconnected trace entries are kept separate, never infer edges from time.
  const known = new Set(ops.map(o => o.nodeId));
  for (const tr of run.trace) {
    if (known.has(String(tr.nodeId))) continue;
    ops.push({ ...tr, nodeId: String(tr.nodeId), category: 'output', params: [], inputs: [],
      column: columns.length, row: .5 });
    columns.push(columns.length);
  }
  return ops;
}

export const sampleOperators = samples.map(specs => {
  const graph: ComfyWorkflowGraph = {};
  const nodeLabels: Record<string,string> = {};
  specs.forEach(([type,label,...inputs],i) => {
    graph[i+1] = { class_type: type, inputs: Object.fromEntries(inputs.map((n,k) => [k,[String(n),0]])) };
    nodeLabels[i+1] = label;
  });
  return operators({graph, nodeLabels, trace: []});
});
