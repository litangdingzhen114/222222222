import { Cpu, ExternalLink, Play, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { ComfyHealth, StudioRuntimeMode } from '../../../shared/types.ts';
import { ResponsiveSheet } from './ResponsiveSheet.tsx';

export interface EngineSettingsModalProps {
  mode: StudioRuntimeMode;
  comfy: ComfyHealth | null;
  autoSchedule: boolean;
  startingComfy: boolean;
  onClose: () => void;
  onToggleAutoSchedule: () => Promise<void>;
  onRefreshComfy: () => Promise<void>;
  onStartLocalComfy: () => Promise<void>;
  onResetWorkspace: () => Promise<void>;
}

export function EngineSettingsModal({
  mode,
  comfy,
  autoSchedule,
  startingComfy,
  onClose,
  onToggleAutoSchedule,
  onRefreshComfy,
  onStartLocalComfy,
  onResetWorkspace,
}: EngineSettingsModalProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <ResponsiveSheet
      title="渲染引擎与编排设置"
      subtitle="管理本地 ComfyUI / Vercel 云端引擎状态、Orca 自动编排模式与工作台重置"
      maxWidthClass="md:max-w-[640px]"
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Engine Health Card */}
        <div className="rounded-2xl border border-[#2f2f35] bg-[#131416] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#82d1af]" />
              <span className="text-sm font-semibold text-white">
                {mode === 'vercel-cloud' ? 'Vercel Serverless 云端渲染引擎' : '本地 ComfyUI 节点引擎'}
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                mode === 'vercel-cloud' || comfy?.online
                  ? 'bg-[#1c3127] text-[#82d1af]'
                  : 'bg-[#302214] text-[#f2b476]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  mode === 'vercel-cloud' || comfy?.online ? 'bg-[#82d1af]' : 'bg-[#f2b476]'
                }`}
              />
              {mode === 'vercel-cloud'
                ? comfy?.online
                  ? '远程 ComfyUI 已连通'
                  : '云端 Sharp 引擎就绪'
                : comfy?.online
                  ? '在线就绪'
                  : '未启动'}
            </span>
          </div>

          <dl className="mt-3 grid grid-cols-1 gap-2 text-xs text-[#9c9ca5] sm:grid-cols-2">
            <div className="rounded-lg bg-white/[0.03] px-3 py-2">
              <dt className="text-[11px] text-[#75757e]">节点地址</dt>
              <dd className="mt-0.5 truncate font-mono text-[#e4e4e7]">{comfy?.url || 'http://127.0.0.1:8188'}</dd>
            </div>
            <div className="rounded-lg bg-white/[0.03] px-3 py-2">
              <dt className="text-[11px] text-[#75757e]">版本 / 运行设备</dt>
              <dd className="mt-0.5 truncate font-mono text-[#e4e4e7]">
                {comfy?.version || 'Cloud 1.0'} · {comfy?.device || 'CPU'}
              </dd>
            </div>
          </dl>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onRefreshComfy()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#3a3a42] bg-[#1f2024] px-3 text-xs font-medium text-white hover:border-[#555]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新状态
            </button>
            {mode === 'local' && !comfy?.online && (
              <button
                type="button"
                disabled={startingComfy}
                onClick={() => void onStartLocalComfy()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#82d1af] px-3.5 text-xs font-bold text-[#0c1c14] hover:bg-[#99e0c1] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {startingComfy ? '正在启动 ComfyUI…' : '一键启动本地 ComfyUI'}
              </button>
            )}
          </div>
        </div>

        {/* Orca Auto-schedule toggle */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#2f2f35] bg-[#131416] p-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-[#f2b476]" />
              <span>Orca 自动编排调度</span>
            </div>
            <p className="mt-1 text-xs text-[#92929c]">
              开启后，一旦上游任务进入待审核/已采用，被阻塞的下游任务将自动进入渲染队列。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onToggleAutoSchedule()}
            className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition ${
              autoSchedule
                ? 'border-[#468364] bg-[#1c3127] text-[#82d1af]'
                : 'border-[#3a3a42] bg-[#202125] text-[#c8c8ce]'
            }`}
          >
            {autoSchedule ? '已开启' : '手动模式'}
          </button>
        </div>

        {/* Reference Demo & Reset */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2f2f35] bg-[#131416] p-4">
          <a
            href="/reference.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#3a3a42] bg-[#1f2024] px-3.5 text-xs font-medium text-[#d4d4d8] hover:border-[#555] hover:text-white"
          >
            <span>打开英文原版 Software Factory 对照页</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  setConfirmReset(false);
                  await onResetWorkspace();
                  onClose();
                }}
                className="min-h-[42px] rounded-xl bg-[#b93838] px-3.5 text-xs font-semibold text-white hover:bg-[#cf4646]"
              >
                确认重置工作台
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[42px] rounded-xl border border-[#3a3a42] px-3 text-xs text-[#b4b4bc]"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#6e3a3a] bg-[#271818] px-3.5 text-xs font-medium text-[#ffaaaa] hover:bg-[#341f1f]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重置为初始 10 项任务
            </button>
          )}
        </div>
      </div>
    </ResponsiveSheet>
  );
}
