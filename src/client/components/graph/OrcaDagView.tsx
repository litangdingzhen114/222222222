import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { GitBranch, Layers, List, Network, ShieldCheck, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CATEGORIES, MEMBERS, STAGES, workerIndexForJob } from '../../../shared/constants.ts';
import type { ArtworkState, Job, JobKind } from '../../../shared/types.ts';
import {
  buildOrcaReactFlowGraph,
  type OrcaArtworkData,
  type OrcaJobData,
  type OrcaWorkflowData,
} from '../../utils/graphLayout.ts';
import { AgentBot } from '../icons/AgentBot.tsx';

function ArtworkHubNode({ data }: NodeProps) {
  const d = data as OrcaArtworkData;
  return (
    <div className="w-[220px] rounded-2xl border border-[#c9ad7c]/60 bg-gradient-to-b from-[#272219] to-[#1a1712] px-4 py-3 text-center shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
      <div className="inline-flex items-center gap-1 rounded-full bg-[#82d1af]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#82d1af]">
        <ShieldCheck className="h-3 w-3" />
        锁定原作画芯
      </div>
      <div className="mt-1.5 truncate text-sm font-bold text-white">{d.title}</div>
      <div className="mt-1 text-[11px] text-[#b4a894]">
        已采用 {d.approvedCount} / 共 {d.totalJobs} 项任务
      </div>
      <Handle type="source" position={Position.Bottom} className="!h-2.5 !w-2.5 !border-[#111] !bg-[#f2b476]" />
    </div>
  );
}

function WorkflowHubNode({ data }: NodeProps) {
  const d = data as OrcaWorkflowData;
  return (
    <div
      className={`w-[210px] cursor-pointer rounded-2xl border px-3.5 py-3 shadow-lg transition hover:border-[#82d1af] ${
        d.running > 0
          ? 'border-[#82d1af]/70 bg-gradient-to-b from-[#1a2b24] to-[#151c19]'
          : 'border-[#33343a] bg-gradient-to-b from-[#212226] to-[#1a1b1e]'
      }`}
    >
      <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-[#111] !bg-[#82d1af]" />
      <div className="flex items-center gap-2">
        <AgentBot botId={d.leadBotId} size={20} active={d.running > 0} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-white">{d.name}</div>
          <div className="truncate text-[10.5px] text-[#92929c]">{d.subtitle}</div>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-white/8 pt-2 text-[11px]">
        <span className="text-[#82d1af]">已采用 {d.approved}/{d.total}</span>
        <span className="text-[#9e9ea6]">点击筛选看板 →</span>
      </div>
      <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-[#111] !bg-[#82d1af]" />
    </div>
  );
}

function OrcaJobNode({ data }: NodeProps) {
  const d = data as OrcaJobData;
  const { job } = d;
  const isWorking = job.lane === 1 || job.lane === 2;
  const isReview = job.lane === 3;
  const isApproved = job.lane === 4;

  return (
    <div
      className={`w-[214px] cursor-pointer rounded-xl border px-3 py-2.5 shadow-lg transition hover:border-white/50 ${
        isApproved
          ? 'border-[#3f7a5e] bg-[#17261f]'
          : isReview
            ? 'border-[#b5804a] bg-[#2c2015]'
            : isWorking
              ? 'border-[#82d1af] bg-[#192c25] shadow-[0_0_20px_rgba(130,209,175,0.22)]'
              : 'border-[#383840] bg-[#222226]'
      }`}
    >
      <Handle type="target" position={Position.Top} className="!h-2.5 !w-2.5 !border-[#111] !bg-[#f2b476]" />
      <div className="flex items-center justify-between gap-1.5">
        <span className="font-mono text-[10.5px] text-[#8d8d96]">#{job.id}</span>
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
            isApproved
              ? 'bg-[#82d1af]/20 text-[#82d1af]'
              : isReview
                ? 'bg-[#f2b476]/20 text-[#f2b476]'
                : isWorking
                  ? 'bg-[#82d1af]/25 text-[#d6fff0]'
                  : 'bg-white/8 text-[#a6a6ae]'
          }`}
        >
          {d.stageLabel}
        </span>
      </div>

      <div className="mt-1 truncate text-[13px] font-semibold text-white">{job.title}</div>

      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#b4b4bc]">
        <AgentBot botId={d.botId} size={16} active={isWorking} />
        <span className="truncate">{d.memberName}</span>
        {job.qa && (
          <span className="ml-auto font-mono text-[10.5px] text-[#82d1af]">{job.qa.fidelityScore}分</span>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} className="!h-2.5 !w-2.5 !border-[#111] !bg-[#82d1af]" />
    </div>
  );
}

const NODE_TYPES = {
  artworkHub: ArtworkHubNode,
  workflowHub: WorkflowHubNode,
  orcaJob: OrcaJobNode,
};

export interface OrcaDagViewProps {
  jobs: Job[];
  artwork: ArtworkState;
  autoSchedule: boolean;
  onToggleAutoSchedule: () => void;
  onSelectWorkflow: (kind: JobKind) => void;
  onSelectJob: (id: number) => void;
  onOpenArtwork: () => void;
  onConnectDep: (sourceId: number, targetId: number) => void;
  onRemoveDep: (sourceId: number, targetId: number) => void;
}

export default function OrcaDagView({
  jobs,
  artwork,
  autoSchedule,
  onToggleAutoSchedule,
  onSelectWorkflow,
  onSelectJob,
  onOpenArtwork,
  onConnectDep,
  onRemoveDep,
}: OrcaDagViewProps) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [mobileMode, setMobileMode] = useState<'list' | 'graph'>('graph');

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const computed = useMemo(
    () => buildOrcaReactFlowGraph(jobs, artwork.title, isMobile),
    [jobs, artwork.title, isMobile],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState(
    computed.nodes.map((n) => ({ ...n, deletable: false })),
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState(computed.edges);

  // Sync updated job states/edges into controlled React Flow state while preserving user-dragged node positions
  useEffect(() => {
    setNodes((prev) => {
      const prevPos = new Map(prev.map((n) => [n.id, n.position]));
      return computed.nodes.map((n) => ({
        ...n,
        deletable: false,
        position: prevPos.get(n.id) ?? n.position,
      }));
    });
  }, [computed.nodes, setNodes]);

  useEffect(() => {
    setEdges((prev) => {
      const selectedIds = new Set(prev.filter((e) => e.selected).map((e) => e.id));
      return computed.edges.map((e) => {
        const isSel = selectedIds.has(e.id);
        return {
          ...e,
          selected: isSel,
          style: isSel ? { ...e.style, stroke: '#ff7e17', strokeWidth: 3.2 } : e.style,
        };
      });
    });
  }, [computed.edges, setEdges]);

  const handleNodeClick = useCallback(
    (_ev: unknown, node: { id: string; type?: string; data: Record<string, unknown> }) => {
      if (node.id === 'artwork-hub') {
        onOpenArtwork();
        return;
      }
      if (node.type === 'workflowHub') {
        const wf = node.data as OrcaWorkflowData;
        onSelectWorkflow(wf.kind);
        return;
      }
      if (node.type === 'orcaJob') {
        const jData = node.data as OrcaJobData;
        onSelectJob(jData.job.id);
      }
    },
    [onOpenArtwork, onSelectWorkflow, onSelectJob],
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (isMobile) return;
      if (!conn.source?.startsWith('job-') || !conn.target?.startsWith('job-')) return;
      const sourceId = Number(conn.source.slice(4));
      const targetId = Number(conn.target.slice(4));
      if (!Number.isFinite(sourceId) || !Number.isFinite(targetId)) return;
      onConnectDep(sourceId, targetId);
    },
    [isMobile, onConnectDep],
  );

  const handleEdgesDelete = useCallback(
    (deleted: Edge[]) => {
      if (isMobile) return;
      for (const edge of deleted) {
        const d = edge.data as { isDependency?: boolean; sourceJobId?: number; targetJobId?: number } | undefined;
        if (d?.isDependency && d.sourceJobId && d.targetJobId) {
          onRemoveDep(d.sourceJobId, d.targetJobId);
        }
      }
    },
    [isMobile, onRemoveDep],
  );

  const approvedCount = jobs.filter((j) => j.lane === 4).length;
  const reviewCount = jobs.filter((j) => j.lane === 3).length;
  const runningCount = jobs.filter((j) => j.lane === 1 || j.lane === 2).length;
  const depEdgeCount = jobs.reduce((acc, j) => acc + j.dependsOn.length, 0);

  return (
    <section aria-label="Orca 制作总览与 DAG 编排" className="flex flex-col gap-3">
      {/* Top KPI + Orchestrator controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2a2a2f] bg-[#141517] px-4 py-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-[#82d1af]" />
            <h1 className="text-sm font-semibold text-white md:text-base">Orca 多 Agent 编排总览</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg bg-[#1d2c24] px-2.5 py-1 text-[#82d1af]">已采用 {approvedCount}</span>
            <span className="rounded-lg bg-[#2e2215] px-2.5 py-1 text-[#f2b476]">待审核 {reviewCount}</span>
            <span className="rounded-lg bg-white/6 px-2.5 py-1 text-[#cfcfd5]">
              运行中 {runningCount} · 依赖边 {depEdgeCount}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Mobile list/graph switch */}
          <div className="flex items-center rounded-xl border border-[#2e2e34] bg-[#101113] p-0.5 md:hidden">
            <button
              type="button"
              onClick={() => setMobileMode('graph')}
              className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-xs font-medium ${
                mobileMode === 'graph' ? 'bg-[#28292e] text-white' : 'text-[#8d8d95]'
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              图形
            </button>
            <button
              type="button"
              onClick={() => setMobileMode('list')}
              className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-xs font-medium ${
                mobileMode === 'list' ? 'bg-[#28292e] text-white' : 'text-[#8d8d95]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              列表
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleAutoSchedule}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition md:min-h-[38px] ${
              autoSchedule
                ? 'border-[#468364] bg-[#1c3127] text-[#82d1af]'
                : 'border-[#3a3a42] bg-[#1e1f22] text-[#d4d4d8] hover:border-[#5a5a64]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {autoSchedule ? 'Orca 自动调度：开' : 'Orca 自动调度：手动'}
          </button>
        </div>
      </div>

      {/* Hint bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#8d8d95]">
        <span>
          {isMobile
            ? '移动端画布已锁定只读防误触，支持双指缩放；点击节点可打开任务详情编辑多前置依赖。'
            : '点击工作流卡筛选看板 · 点击任务节点打开详情 · 拖拽任务底部圆点连到下游顶部圆点即可新增依赖（自动防环），选中依赖边按 Delete 删除。'}
        </span>
      </div>

      {/* Mobile list fallback view */}
      {isMobile && mobileMode === 'list' ? (
        <div className="space-y-2.5">
          {jobs.map((job) => {
            const member = MEMBERS[workerIndexForJob(job)] ?? MEMBERS[1]!;
            return (
              <button
                key={job.id}
                type="button"
                onClick={() => onSelectJob(job.id)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#2f2f34] bg-[#191a1d] p-3.5 text-left"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <AgentBot botId={member.botId} size={22} tileSize={38} active={job.lane === 1 || job.lane === 2} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">
                      #{job.id} {job.title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#94949c]">
                      <span>{CATEGORIES[job.kind]}</span>
                      <span>·</span>
                      <span>{STAGES[job.lane]}</span>
                      {job.dependsOn.length > 0 && (
                        <span className="text-[#f2b476]">依赖 #{job.dependsOn.join(', #')}</span>
                      )}
                    </div>
                  </div>
                </div>
                <Layers className="h-4 w-4 shrink-0 text-[#6e6e76]" />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="h-[calc(100dvh-290px)] min-h-[360px] w-full overflow-hidden rounded-2xl border border-[#2c2c31] bg-[#0e100f] md:h-[calc(100dvh-250px)] md:min-h-[460px]">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={handleNodeClick}
            onConnect={handleConnect}
            onEdgesDelete={handleEdgesDelete}
            nodesDraggable={!isMobile}
            nodesConnectable={!isMobile}
            elementsSelectable={!isMobile}
            deleteKeyCode={isMobile ? null : ['Backspace', 'Delete']}
            fitView
            fitViewOptions={{ maxZoom: 1.5, padding: 0.16 }}
            minZoom={0.22}
            maxZoom={3}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#23262a" gap={22} size={1} />
            <Controls position={isMobile ? 'top-right' : 'bottom-left'} showInteractive={false} />
            {!isMobile && (
              <MiniMap
                nodeColor={(n) => {
                  if (n.id === 'artwork-hub') return '#d4b483';
                  if (n.type === 'workflowHub') return '#52525b';
                  const d = n.data as OrcaJobData;
                  if (d?.job?.lane === 4) return '#82d1af';
                  if (d?.job?.lane === 3) return '#f2b476';
                  return '#3b82f6';
                }}
                maskColor="rgba(11, 13, 11, 0.72)"
              />
            )}
          </ReactFlow>
        </div>
      )}
    </section>
  );
}
