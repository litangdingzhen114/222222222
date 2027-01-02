import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ChevronDown, ChevronRight, Clock, Cpu } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { WorkflowRun } from '../../../shared/types.ts';
import { buildComfyReactFlowGraph, type ComfyNodeData } from '../../utils/graphLayout.ts';

const CATEGORY_STYLES: Record<
  ComfyNodeData['category'],
  { border: string; badge: string; title: string }
> = {
  input: {
    border: 'border-[#3d6b99]/80 bg-[#15202b]',
    badge: 'bg-[#21384f] text-[#8bc8ff]',
    title: '输入节点',
  },
  composite: {
    border: 'border-[#3b7a5b]/80 bg-[#14251e]',
    badge: 'bg-[#1e3a2d] text-[#82d1af]',
    title: '合成节点',
  },
  mask: {
    border: 'border-[#966a38]/80 bg-[#251d14]',
    badge: 'bg-[#3b2c1a] text-[#f2b476]',
    title: '遮罩节点',
  },
  transform: {
    border: 'border-[#615299]/80 bg-[#1d1a2b]',
    badge: 'bg-[#2d2647] text-[#c3b5ff]',
    title: '变换节点',
  },
  output: {
    border: 'border-[#c46b22]/80 bg-[#281b12]',
    badge: 'bg-[#402612] text-[#ffaa5c]',
    title: '输出节点',
  },
  qa: {
    border: 'border-[#3a8067]/80 bg-[#122621]',
    badge: 'bg-[#1a3d33] text-[#7be0be]',
    title: '质检节点',
  },
};

function ComfyNodeCard({ data }: NodeProps) {
  const d = data as ComfyNodeData;
  const theme = CATEGORY_STYLES[d.category] ?? CATEGORY_STYLES.transform;

  return (
    <div className={`w-[218px] rounded-xl border px-3 py-2.5 shadow-lg ${theme.border}`}>
      <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !border-[#111] !bg-[#82d1af]" />
      <div className="flex items-center justify-between gap-1.5">
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${theme.badge}`}>
          #{d.nodeId} · {theme.title}
        </span>
        {typeof d.durationMs === 'number' && (
          <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#b4b4bc]">
            <Clock className="h-2.5 w-2.5" />
            {d.cached ? '缓存' : `${d.durationMs}ms`}
          </span>
        )}
      </div>

      <div className="mt-1.5 truncate text-[12.5px] font-semibold text-white">{d.label}</div>
      <div className="truncate font-mono text-[10.5px] text-[#9b9ba4]">{d.classType}</div>

      {d.params.length > 0 && (
        <div className="mt-2 space-y-0.5 border-t border-white/8 pt-1.5">
          {d.params.map((p) => (
            <div key={p} className="truncate font-mono text-[10px] text-[#b8b8c0]">
              {p}
            </div>
          ))}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !border-[#111] !bg-[#f2b476]" />
    </div>
  );
}

const NODE_TYPES = { comfyNode: ComfyNodeCard };

export interface ComfyNodeGraphProps {
  lastRun: WorkflowRun | null | undefined;
}

export default function ComfyNodeGraph({ lastRun }: ComfyNodeGraphProps) {
  const [showRawJson, setShowRawJson] = useState(false);

  const { nodes, edges } = useMemo(() => {
    if (!lastRun?.graph || Object.keys(lastRun.graph).length === 0) {
      return { nodes: [], edges: [] };
    }
    return buildComfyReactFlowGraph(lastRun.graph, lastRun.trace ?? [], lastRun.nodeLabels ?? {});
  }, [lastRun]);

  if (!lastRun) {
    return (
      <div className="flex h-[300px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#34343a] bg-[#121315] p-6 text-center text-sm text-[#8d8d95]">
        <Cpu className="h-7 w-7 opacity-50" />
        <p>该任务尚未运行工作流</p>
        <p className="text-xs text-[#6f6f77]">点击「提交生成」后，将在此展示真实 ComfyUI 节点连线画布与每节点耗时。</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Run summary bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2c2c31] bg-[#151618] px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <Cpu className="h-3.5 w-3.5 text-[#82d1af]" />
          <span className="font-semibold text-white">{lastRun.workflowName}</span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px] text-[#9e9ea6]">
          <span>{lastRun.nodeCount} 节点</span>
          <span>耗时 {lastRun.elapsedMs}ms</span>
          <span className="hidden sm:inline">ID: {lastRun.promptId.slice(0, 12)}</span>
        </div>
      </div>

      {/* Interactive React Flow Canvas */}
      {nodes.length > 0 ? (
        <div className="h-[320px] w-full overflow-hidden rounded-xl border border-[#2d2d32] bg-[#0e100f] sm:h-[360px]">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            fitView
            fitViewOptions={{ maxZoom: 1.6, padding: 0.22 }}
            minZoom={0.25}
            maxZoom={3}
            nodesDraggable={false}
            nodesConnectable={false}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#24272b" gap={20} size={1} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      ) : (
        <div className="space-y-1.5 rounded-xl border border-[#2b2b30] bg-[#141517] p-3">
          {lastRun.trace.map((step) => (
            <div key={step.nodeId} className="flex items-center justify-between rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
              <span className="font-medium text-white">
                #{step.nodeId} {step.label}
              </span>
              <span className="font-mono text-[#82d1af]">{step.durationMs}ms</span>
            </div>
          ))}
        </div>
      )}

      {/* Collapsible Raw Workflow JSON */}
      <div className="rounded-xl border border-[#29292e] bg-[#141517]">
        <button
          type="button"
          onClick={() => setShowRawJson((v) => !v)}
          className="flex min-h-[40px] w-full items-center justify-between px-3 text-xs font-medium text-[#b4b4bc] hover:text-white"
        >
          <span>查看原始 ComfyUI Workflow JSON</span>
          {showRawJson ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
        {showRawJson && (
          <pre className="max-h-[240px] overflow-auto border-t border-[#26262b] p-3 font-mono text-[11px] leading-relaxed text-[#a6d9c2]">
            {JSON.stringify(lastRun.graph ?? lastRun.trace, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
