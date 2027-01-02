import type { FrameStyleId, JobKind, MainPresetId } from './types.js';

export const STAGES = ['待制作', '制作中', '校验中', '待审核', '已采用'] as const;
export const STAGES_TEXT = ['等待调度', '引擎制作中', '核对画芯保真', '等待你确认', '已采用'] as const;
export const ROOMS = ['暖光玄关', '墨绿书房', '奶油客厅'] as const;
export const CATEGORIES = ['商品主图', '场景搭配', '详情页', '短视频', '素材检查'] as const;
export const CATEGORY_SUBTITLES = ['正方形 · 1 : 1', '三组室内场景', '标题与微距', '三镜头成片', '像素差异质检'] as const;
export const CATEGORY_CREATIONS = ['主图构图', '空间预览', '图文排版', '分镜视频', '原作校对'] as const;

export const FRAME_STYLES: ReadonlyArray<{ id: FrameStyleId; label: string }> = [
  { id: 'walnut', label: '胡桃木画框' },
  { id: 'gold', label: '鎏金细框' },
  { id: 'ebony', label: '典雅黑檀' },
  { id: 'none', label: '无边框画芯' },
];

export const MAIN_PRESETS: ReadonlyArray<{ id: MainPresetId; label: string }> = [
  { id: 'studio', label: '展陈主图 (1:1 装裱)' },
  { id: 'macro', label: '麦秆纹理特写 (微距)' },
  { id: 'clean', label: '纯净正面图 (全幅画芯)' },
];

export const SUGGESTIONS: readonly string[] = [
  '保留原作色彩与麦秆走向，画芯完整居中。',
  '保持画芯不变，用室内实景表现挂画比例。',
  '突出麦秆纹理，文案不遮挡鹤翼。',
  '用全景、纹理特写和挂画场景组成三个镜头。',
  '校对画芯边缘和色调，核实商品信息。',
];

export interface AgentMember {
  index: number;
  botId: number;
  name: string;
  role: string;
}

export const MEMBERS: readonly AgentMember[] = [
  { index: 0, botId: 0, name: '创意策划', role: '统筹制作顺序' },
  { index: 1, botId: 9, name: '主图设计', role: '构图与画面留白' },
  { index: 2, botId: 5, name: '场景设计', role: '室内挂画搭配' },
  { index: 3, botId: 2, name: '详情页设计', role: '图文编排' },
  { index: 4, botId: 4, name: '分镜导演', role: '设计镜头节奏' },
  { index: 5, botId: 7, name: '素材质检', role: '核对原作细节' },
  { index: 6, botId: 6, name: '交付助理', role: '整理已采用的方案' },
];

export const CATEGORY_LEADS: readonly number[] = [1, 2, 3, 4, 5];

export const STUDIO_RULES = [
  '保持画芯与原作一致',
  '不虚构尺寸和工艺',
  '交付前人工确认',
] as const;

export const BOT_COLORS: readonly string[] = [
  '#248dff',
  '#ff7412',
  '#17b475',
  '#ffae17',
  '#945dff',
  '#44b4fc',
  '#00c6b1',
  '#ff4197',
  '#88d344',
  '#f6bf00',
  '#a88064',
  '#fa5254',
];

export function workerIndexForJob(job: { kind: JobKind; lane: number }): number {
  if (job.lane === 4) return 6;
  if (job.lane === 2) return 5;
  return CATEGORY_LEADS[job.kind] ?? 1;
}
