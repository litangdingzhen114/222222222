import type { Edge, Node } from '@xyflow/react';
import {
  CATEGORIES,
  CATEGORY_LEADS,
  CATEGORY_SUBTITLES,
  MEMBERS,
  STAGES,
  workerIndexForJob,
} from '../../shared/constants.ts';
import { computeTopologicalDepths } from '../../shared/dag.ts';
import type { ComfyWorkflowGraph, Job, JobKind, WorkflowNodeTrace } from '../../shared/types.ts';

export interface ComfyNodeData extends Record<string, unknown> {
  nodeId: string;
  classType: string;
  label: string;
  category: 'input' | 'composite' | 'transform' | 'mask' | 'output' | 'qa';
  params: string[];
  durationMs?: number;
  cached?: boolean;
}

export interface OrcaArtworkData extends Record<string, unknown> {
  title: string;
  totalJobs: number;
  approvedCount: number;
}

export interface OrcaWorkflowData extends Record<string, unknown> {
  kind: JobKind;
  name: string;
  subtitle: string;
  leadBotId: number;
  leadName: string;
  total: number;
  approved: number;
  running: number;
}

export interface OrcaJobData extends Record<string, unknown> {
  job: Job;
  botId: number;
  memberName: string;
  stageLabel: string;
}

function classifyComfyNode(classType: string): ComfyNodeData['category'] {
  if (/Load/i.test(classType)) return 'input';
  if (/Save|Export|Video/i.test(classType)) return 'output';
  if (/Mask|Invert/i.test(classType)) return 'mask';
  if (/Composite|Overlay|Blend/i.test(classType)) return 'composite';
  if (/QA|Verify|Fidelity|Diff/i.test(classType)) return 'qa';
  return 'transform';
}

function summarizeScalarInputs(inputs: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(inputs)) {
    if (Array.isArray(v)) continue;
    if (v === null || v === undefined || v === '') continue;
    const text = typeof v === 'string' ? (v.length > 18 ? `${v.slice(0, 16)}…` : v) : String(v);
    out.push(`${k}: ${text}`);
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * Parses a standard ComfyUI API Workflow Graph JSON (`Record<nodeId, { class_type, inputs }>`)
 * into topologically layered React Flow nodes & labeled edges.
 */
export function buildComfyReactFlowGraph(
  graph: ComfyWorkflowGraph,
  trace: WorkflowNodeTrace[] = [],
  nodeLabels: Record<string, string> = {},
): { nodes: Node<ComfyNodeData>[]; edges: Edge[] } {
  const nodeIds = Object.keys(graph);
  const traceMap = new Map<string, WorkflowNodeTrace>();
  for (const t of trace) {
    traceMap.set(String(t.nodeId), t);
  }

  const incoming = new Map<string, string[]>();
  const edges: Edge[] = [];

  for (const id of nodeIds) {
    incoming.set(id, []);
  }

  for (const [targetId, spec] of Object.entries(graph)) {
    const inputs = spec.inputs ?? {};
    for (const [inputKey, val] of Object.entries(inputs)) {
      if (Array.isArray(val) && val.length >= 2 && (typeof val[0] === 'string' || typeof val[0] === 'number')) {
        const sourceId = String(val[0]);
        if (!graph[sourceId]) continue;
        incoming.get(targetId)!.push(sourceId);
        const isMask = inputKey.toLowerCase().includes('mask');
        edges.push({
          id: `e-${sourceId}-${targetId}-${inputKey}`,
          source: sourceId,
          target: targetId,
          label: inputKey,
          animated: true,
          style: {
            stroke: isMask ? '#f2b476' : '#82d1af',
            strokeWidth: 2,
          },
          labelStyle: {
            fill: '#d4d4d8',
            fontSize: 10,
            fontFamily: 'ui-monospace, SFMono-Regular, monospace',
          },
          labelBgStyle: {
            fill: '#18181b',
            fillOpacity: 0.9,
          },
          labelBgPadding: [4, 2],
          labelBgBorderRadius: 4,
        });
      }
    }
  }

  // Longest-path topological depth from sources
  const depthMemo = new Map<string, number>();
  const visiting = new Set<string>();
  const getDepth = (id: string): number => {
    if (depthMemo.has(id)) return depthMemo.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const parents = incoming.get(id) ?? [];
    const d = parents.length === 0 ? 0 : Math.max(...parents.map((p) => getDepth(p) + 1));
    visiting.delete(id);
    depthMemo.set(id, d);
    return d;
  };

  const columns = new Map<number, string[]>();
  for (const id of nodeIds) {
    const d = getDepth(id);
    if (!columns.has(d)) columns.set(d, []);
    columns.get(d)!.push(id);
  }

  const COL_GAP = 270;
  const ROW_GAP = 148;
  const nodes: Node<ComfyNodeData>[] = [];

  for (const [depth, colIds] of [...columns.entries()].sort((a, b) => a[0] - b[0])) {
    const totalH = (colIds.length - 1) * ROW_GAP;
    colIds.forEach((id, rowIdx) => {
      const spec = graph[id]!;
      const tr = traceMap.get(id);
      nodes.push({
        id,
        type: 'comfyNode',
        position: {
          x: depth * COL_GAP + 30,
          y: rowIdx * ROW_GAP - totalH / 2 + 180,
        },
        data: {
          nodeId: id,
          classType: spec.class_type,
          label: nodeLabels[id] || tr?.label || spec.class_type,
          category: classifyComfyNode(spec.class_type),
          params: summarizeScalarInputs(spec.inputs ?? {}),
          durationMs: tr?.durationMs,
          cached: tr?.cached,
        },
      });
    });
  }

  return { nodes, edges };
}

/**
 * Builds the unified Orca Orchestration DAG React Flow graph:
 * Top: Locked Artwork Hub -> 5 Workflow Summary Cards -> Task-level DAG with multi-dependency edges.
 */
export function buildOrcaReactFlowGraph(
  jobs: Job[],
  artworkTitle: string,
  isMobile: boolean,
): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const approvedCount = jobs.filter((j) => j.lane === 4).length;

  // 1. Artwork Hub node
  const WF_GAP = isMobile ? 210 : 250;
  const totalWfWidth = 4 * WF_GAP;
  const centerX = totalWfWidth / 2;

  nodes.push({
    id: 'artwork-hub',
    type: 'artworkHub',
    position: { x: centerX - 110, y: 16 },
    draggable: false,
    data: {
      title: artworkTitle,
      totalJobs: jobs.length,
      approvedCount,
    } satisfies OrcaArtworkData,
  });

  // 2. Five Workflow Summary Hubs
  for (let k = 0; k < 5; k++) {
    const kind = k as JobKind;
    const wfJobs = jobs.filter((j) => j.kind === kind);
    const leadMember = MEMBERS[CATEGORY_LEADS[kind]!] ?? MEMBERS[1]!;
    const wfRunning = wfJobs.filter((j) => j.lane === 1 || j.lane === 2).length;
    const wfApproved = wfJobs.filter((j) => j.lane === 4).length;
    const wfId = `workflow-${kind}`;

    nodes.push({
      id: wfId,
      type: 'workflowHub',
      position: { x: k * WF_GAP, y: 158 },
      draggable: false,
      data: {
        kind,
        name: CATEGORIES[kind]!,
        subtitle: CATEGORY_SUBTITLES[kind]!,
        leadBotId: leadMember.botId,
        leadName: leadMember.name,
        total: wfJobs.length,
        approved: wfApproved,
        running: wfRunning,
      } satisfies OrcaWorkflowData,
    });

    edges.push({
      id: `hub-${wfId}`,
      source: 'artwork-hub',
      target: wfId,
      animated: wfRunning > 0,
      selectable: false,
      deletable: false,
      style: {
        stroke: wfRunning > 0 ? '#82d1af' : '#3d4047',
        strokeWidth: wfRunning > 0 ? 2.2 : 1.5,
      },
    });
  }

  // 3. Task-level DAG nodes grouped by topological depth
  const depths = computeTopologicalDepths(jobs);
  const byDepth = new Map<number, Job[]>();
  for (const job of jobs) {
    const d = depths.get(job.id) ?? 0;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d)!.push(job);
  }

  const sortedDepths = [...byDepth.keys()].sort((a, b) => a - b);
  const JOB_X_GAP = isMobile ? 220 : 255;
  const JOB_Y_GAP = 148;
  const BASE_Y = 330;

  for (const depth of sortedDepths) {
    const rowJobs = byDepth.get(depth)!.sort((a, b) => a.kind - b.kind || a.id - b.id);
    const rowWidth = (rowJobs.length - 1) * JOB_X_GAP;
    const startX = centerX - rowWidth / 2 - 105;

    rowJobs.forEach((job, idx) => {
      const member = MEMBERS[workerIndexForJob(job)] ?? MEMBERS[1]!;
      const nodeId = `job-${job.id}`;
      nodes.push({
        id: nodeId,
        type: 'orcaJob',
        position: {
          x: startX + idx * JOB_X_GAP,
          y: BASE_Y + depth * JOB_Y_GAP,
        },
        data: {
          job,
          botId: member.botId,
          memberName: member.name,
          stageLabel: STAGES[job.lane]!,
        } satisfies OrcaJobData,
      });

      // Connect root tasks (no dependsOn) to their Workflow Hub so the whole canvas reads as one unified pipeline
      if (job.dependsOn.length === 0) {
        const active = job.lane === 1 || job.lane === 2;
        edges.push({
          id: `wf-link-${job.kind}-${job.id}`,
          source: `workflow-${job.kind}`,
          target: nodeId,
          animated: active,
          selectable: false,
          deletable: false,
          style: {
            stroke: active ? '#82d1af' : '#32343a',
            strokeWidth: active ? 2 : 1.25,
            strokeDasharray: active ? undefined : '4 4',
          },
        });
      }
    });
  }

  // 4. Task -> Task dependency edges (editable on desktop)
  const jobMap = new Map(jobs.map((j) => [j.id, j]));
  for (const job of jobs) {
    for (const depId of job.dependsOn) {
      const upstream = jobMap.get(depId);
      if (!upstream) continue;
      const satisfied = upstream.lane >= 3;
      const activeFlow = job.lane === 1 || job.lane === 2 || upstream.lane === 1 || upstream.lane === 2;
      edges.push({
        id: `dep-${depId}-${job.id}`,
        source: `job-${depId}`,
        target: `job-${job.id}`,
        animated: activeFlow || !satisfied,
        deletable: !isMobile,
        data: { isDependency: true, sourceJobId: depId, targetJobId: job.id },
        style: {
          stroke: activeFlow ? '#82d1af' : satisfied ? '#5fa888' : '#f2b476',
          strokeWidth: 2.4,
        },
      });
    }
  }

  return { nodes, edges };
}
