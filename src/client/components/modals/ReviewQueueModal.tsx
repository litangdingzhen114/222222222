import { CheckCircle2, Download, Eye, Sparkles } from 'lucide-react';
import { CATEGORIES } from '../../../shared/constants.ts';
import type { ArtworkState, Job } from '../../../shared/types.ts';
import { VisualPreview } from '../preview/VisualPreview.tsx';
import { ResponsiveSheet } from './ResponsiveSheet.tsx';

export interface ReviewQueueModalProps {
  jobs: Job[];
  artwork: ArtworkState;
  onClose: () => void;
  onApprove: (id: number) => Promise<void>;
  onApproveAll: () => Promise<void>;
  onSelectJob: (id: number) => void;
  onExportZip: () => Promise<void>;
}

export function ReviewQueueModal({
  jobs,
  artwork,
  onClose,
  onApprove,
  onApproveAll,
  onSelectJob,
  onExportZip,
}: ReviewQueueModalProps) {
  const reviewJobs = jobs.filter((j) => j.lane === 3);
  const approvedCount = jobs.filter((j) => j.lane === 4 && j.artifact).length;

  return (
    <ResponsiveSheet
      title={`待审核作品 (${reviewJobs.length})`}
      subtitle="人工确认画芯保真与排版质量后采用；已采用作品可一键打包导出 ZIP"
      maxWidthClass="md:max-w-[780px]"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={approvedCount === 0}
            onClick={() => void onExportZip()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#3a3a42] bg-[#212226] px-3.5 text-xs font-medium text-[#e4e4e7] hover:border-[#5a5a64] disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            导出已采用 ({approvedCount})
          </button>

          <button
            type="button"
            disabled={reviewJobs.length === 0}
            onClick={() => void onApproveAll()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#82d1af] px-4 text-xs font-bold text-[#0c1c14] shadow-[0_4px_14px_rgba(130,209,175,0.3)] hover:bg-[#99e0c1] disabled:opacity-40"
          >
            <CheckCircle2 className="h-4 w-4" />
            一键全部采用 ({reviewJobs.length})
          </button>
        </div>
      }
    >
      {reviewJobs.length === 0 ? (
        <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#303036] bg-[#131416] text-sm text-[#8d8d95]">
          <Sparkles className="h-6 w-6 text-[#82d1af]" />
          <p>当前没有待审核方案，所有已生成作品都已确认完毕！</p>
        </div>
      ) : (
        <div className="space-y-3">
          {reviewJobs.map((job) => (
            <div
              key={job.id}
              className="flex flex-col gap-3 rounded-2xl border border-[#6e4f2d] bg-[#221a12] p-3 sm:flex-row sm:items-center"
            >
              <div className="aspect-[16/10] w-full shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#0d0f11] sm:w-40">
                <VisualPreview job={job} artwork={artwork} preferReal showBadge={false} />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[#b58a5b]">#{job.id}</span>
                  <h3 className="truncate text-sm font-semibold text-white">{job.title}</h3>
                </div>
                <p className="text-xs text-[#d6b793]">
                  {CATEGORIES[job.kind]} · {job.qa ? `原作保真 ${job.qa.fidelityScore} 分 (${job.qa.dimensions})` : '已完成渲染'}
                </p>
                {job.note && <p className="line-clamp-2 text-xs text-[#a5998c]">{job.note}</p>}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectJob(job.id);
                  }}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1 rounded-xl border border-[#44444c] bg-[#1e1f22] px-3 text-xs font-medium text-white hover:bg-[#2a2b30] sm:flex-none"
                >
                  <Eye className="h-3.5 w-3.5" />
                  查看细节
                </button>
                <button
                  type="button"
                  disabled={!job.artifact}
                  onClick={() => void onApprove(job.id)}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1 rounded-xl bg-[#82d1af] px-3.5 text-xs font-bold text-[#0c1c14] hover:bg-[#99e0c1] disabled:opacity-40 sm:flex-none"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  采用
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ResponsiveSheet>
  );
}
