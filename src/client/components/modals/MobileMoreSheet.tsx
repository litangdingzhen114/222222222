import { CheckSquare, Download, ExternalLink, Image as ImageIcon, Settings, Users } from 'lucide-react';
import { MEMBERS, STUDIO_RULES } from '../../../shared/constants.ts';
import type { ArtworkState, Job } from '../../../shared/types.ts';
import type { ModalId } from '../../store/useStudioStore.ts';
import { AgentBot } from '../icons/AgentBot.tsx';
import { ResponsiveSheet } from './ResponsiveSheet.tsx';

export interface MobileMoreSheetProps {
  artwork: ArtworkState;
  jobs: Job[];
  onClose: () => void;
  onOpenModal: (modal: ModalId) => void;
  onExportZip: () => Promise<void>;
}

export function MobileMoreSheet({
  artwork,
  jobs,
  onClose,
  onOpenModal,
  onExportZip,
}: MobileMoreSheetProps) {
  const reviewCount = jobs.filter((j) => j.lane === 3).length;
  const approvedCount = jobs.filter((j) => j.lane === 4 && j.artifact).length;

  return (
    <ResponsiveSheet title="更多功能与协作团队" subtitle={`当前锁定原作：${artwork.title}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onOpenModal('review')}
            className="flex min-h-[68px] flex-col justify-between rounded-2xl border border-[#8f6437] bg-[#2a1f14] p-3.5 text-left"
          >
            <div className="flex items-center justify-between">
              <CheckSquare className="h-5 w-5 text-[#f2b476]" />
              <span className="rounded-full bg-[#ff7e17] px-2 py-0.5 text-xs font-bold text-[#111]">
                {reviewCount}
              </span>
            </div>
            <span className="text-sm font-semibold text-white">待审核作品</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('artwork')}
            className="flex min-h-[68px] flex-col justify-between rounded-2xl border border-[#324f40] bg-[#16231d] p-3.5 text-left"
          >
            <ImageIcon className="h-5 w-5 text-[#82d1af]" />
            <span className="text-sm font-semibold text-white">画芯与作品档案</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('settings')}
            className="flex min-h-[68px] flex-col justify-between rounded-2xl border border-[#303036] bg-[#18191c] p-3.5 text-left"
          >
            <Settings className="h-5 w-5 text-[#a4a4b0]" />
            <span className="text-sm font-semibold text-white">引擎与编排设置</span>
          </button>

          <button
            type="button"
            disabled={approvedCount === 0}
            onClick={() => {
              onClose();
              void onExportZip();
            }}
            className="flex min-h-[68px] flex-col justify-between rounded-2xl border border-[#303036] bg-[#18191c] p-3.5 text-left disabled:opacity-45"
          >
            <Download className="h-5 w-5 text-[#82d1af]" />
            <span className="text-sm font-semibold text-white">导出 ZIP ({approvedCount})</span>
          </button>
        </div>

        {/* Studio Rules */}
        <div className="rounded-2xl border border-[#2a2a30] bg-[#131416] p-3.5">
          <div className="mb-2 text-xs font-semibold text-[#9a9aa2]">创作铁律</div>
          <div className="flex flex-wrap gap-1.5">
            {STUDIO_RULES.map((r) => (
              <span key={r} className="rounded-lg bg-white/5 px-2.5 py-1 text-xs text-[#d4d4d8]">
                {r}
              </span>
            ))}
          </div>
        </div>

        {/* 7 Agents */}
        <div className="rounded-2xl border border-[#2a2a30] bg-[#131416] p-3.5">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#9a9aa2]">
            <Users className="h-3.5 w-3.5 text-[#66b8ff]" />
            <span>7 位协作成员</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {MEMBERS.map((m) => (
              <div key={m.index} className="flex items-center gap-2 rounded-xl bg-white/[0.03] p-2">
                <AgentBot botId={m.botId} size={18} tileSize={30} />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">{m.name}</div>
                  <div className="truncate text-[10.5px] text-[#8d8d95]">{m.role}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <a
          href="/reference.html"
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-[46px] items-center justify-between rounded-xl border border-[#2f2f35] bg-[#16171a] px-4 text-xs font-medium text-[#c4c4cc]"
        >
          <span>查看英文原版 Software Factory 对照页</span>
          <ExternalLink className="h-4 w-4" />
        </a>
      </div>
    </ResponsiveSheet>
  );
}
