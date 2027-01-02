import assert from 'node:assert/strict';
import test from 'node:test';
import { buildComfyReactFlowGraph, buildOrcaReactFlowGraph } from '../src/client/utils/graphLayout.ts';
import type { ComfyWorkflowGraph, Job, WorkflowNodeTrace } from '../src/shared/types.ts';

test('buildComfyReactFlowGraph parses 9-node scene workflow with topological x-order and labeled edges', () => {
  const graph: ComfyWorkflowGraph = {
    '1': { class_type: 'LoadImage', inputs: { image: 'room_0.png' } },
    '2': { class_type: 'ImageScale', inputs: { image: ['1', 0], width: 1024, height: 1024 } },
    '3': { class_type: 'LoadImage', inputs: { image: 'shadow.png' } },
    '4': { class_type: 'InvertMask', inputs: { mask: ['3', 1] } },
    '5': { class_type: 'ImageCompositeMasked', inputs: { destination: ['2', 0], source: ['3', 0], mask: ['4', 0], x: 180, y: 120 } },
    '6': { class_type: 'LoadImage', inputs: { image: 'framed.png' } },
    '7': { class_type: 'ImageCompositeMasked', inputs: { destination: ['5', 0], source: ['6', 0], x: 200, y: 140 } },
    '8': { class_type: 'ImageSharpen', inputs: { image: ['7', 0], sharpen_radius: 1, alpha: 0.2 } },
    '9': { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: 'scene_1002' } },
  };
  const trace: WorkflowNodeTrace[] = [
    { nodeId: '1', classType: 'LoadImage', label: '加载室内实景', durationMs: 12 },
    { nodeId: '5', classType: 'ImageCompositeMasked', label: '合成真实墙面投影', durationMs: 48 },
    { nodeId: '9', classType: 'SaveImage', label: '保存挂画场景图', durationMs: 25 },
  ];
  const nodeLabels: Record<string, string> = {
    '1': '加载室内实景',
    '4': '反转 Alpha 投影遮罩',
    '5': '合成真实墙面投影',
    '9': '保存挂画场景图',
  };

  const { nodes, edges } = buildComfyReactFlowGraph(graph, trace, nodeLabels);
  assert.equal(nodes.length, 9);
  assert.ok(edges.length >= 9);

  const byId = new Map(nodes.map((n) => [n.id, n]));
  assert.ok(byId.get('1')!.position.x < byId.get('2')!.position.x);
  assert.ok(byId.get('2')!.position.x < byId.get('5')!.position.x);
  assert.ok(byId.get('4')!.position.x < byId.get('5')!.position.x);
  assert.ok(byId.get('5')!.position.x < byId.get('7')!.position.x);
  assert.ok(byId.get('7')!.position.x < byId.get('8')!.position.x);
  assert.ok(byId.get('8')!.position.x < byId.get('9')!.position.x);

  const edgeLabels = new Set(edges.map((e) => String(e.label || '')));
  assert.ok(edgeLabels.has('destination'));
  assert.ok(edgeLabels.has('source'));
  assert.ok(edgeLabels.has('mask'));
  assert.ok(edgeLabels.has('images'));

  const node5Data = byId.get('5')!.data as { durationMs?: number; label?: string };
  assert.equal(node5Data.durationMs, 48);
  assert.equal(node5Data.label, '合成真实墙面投影');
});

test('buildOrcaReactFlowGraph emits artwork hub, 5 workflow hubs, all jobs, and multi-dep edges', () => {
  const mk = (id: number, kind: Job['kind'], lane: Job['lane'], dependsOn: number[]): Job => ({
    id,
    title: `任务${id}`,
    kind,
    lane,
    room: 0,
    size: 44,
    duration: 15,
    callout: '非遗麦秆画',
    frameStyle: 'walnut',
    preset: 'studio',
    note: '',
    dependsOn,
    progress: lane >= 3 ? 1 : 0,
    status: lane === 4 ? 'approved' : 'idle',
    runCount: lane >= 3 ? 1 : 0,
  });

  const jobs = [
    mk(1001, 0, 4, []),
    mk(1002, 1, 3, [1001]),
    mk(1004, 3, 1, [1001, 1002]),
  ];

  const { nodes, edges } = buildOrcaReactFlowGraph(jobs, '鹤舞朝阳', false);
  assert.ok(nodes.some((n) => n.id === 'artwork-hub'));
  for (let k = 0; k < 5; k++) {
    assert.ok(nodes.some((n) => n.id === `workflow-${k}`));
  }
  assert.ok(nodes.some((n) => n.id === 'job-1001'));
  assert.ok(nodes.some((n) => n.id === 'job-1002'));
  assert.ok(nodes.some((n) => n.id === 'job-1004'));

  // Multi-dep edges into job-1004
  assert.ok(edges.some((e) => e.source === 'job-1001' && e.target === 'job-1004'));
  assert.ok(edges.some((e) => e.source === 'job-1002' && e.target === 'job-1004'));
  assert.ok(edges.some((e) => e.source === 'job-1001' && e.target === 'job-1002'));
});
