import { CheckCircle2, Download, RotateCcw, ShieldCheck, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { CATEGORIES } from '../../../shared/constants.ts';
import type { ArtworkState, Job } from '../../../shared/types.ts';
import { ResponsiveSheet } from './ResponsiveSheet.tsx';

export interface ArtworkLibraryModalProps {
  artwork: ArtworkState;
  jobs: Job[];
  onClose: () => void;
  onUploadArtwork: (file: File) => Promise<void>;
  onResetArtwork: () => Promise<void>;
  onExportZip: () => Promise<void>;
  onSelectJob: (id: number) => void;
}

export function ArtworkLibraryModal({
  artwork,
  jobs,
  onClose,
  onUploadArtwork,
  onResetArtwork,
  onExportZip,
  onSelectJob,
}: ArtworkLibraryModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const approvedJobs = jobs.filter((j) => j.lane === 4 && j.artifact);

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    await onUploadArtwork(file);
    setBusy(false);
  };

  return (
    <ResponsiveSheet
      title="作品档案与画芯锁定"
      subtitle="替换自定义麦秆画原作，或打包下载全部已采用方案（含 UTF-8 清单）"
      maxWidthClass="md:max-w-[740px]"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[#92929c]">
            当前已采用 {approvedJobs.length} 项可交付成品
          </span>
          <button
            type="button"
            disabled={approvedJobs.length === 0}
            onClick={() => void onExportZip()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#82d1af] px-4 text-xs font-bold text-[#0c1c14] transition hover:bg-[#9ae2c3] disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            打包导出已采用交付包 (.zip)
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Locked Painting Card */}
        <div className="flex flex-col gap-4 rounded-2xl border border-[#303036] bg-[#131416] p-4 sm:flex-row sm:items-center">
          <div
            className="straw-sprite-painting mx-auto aspect-square h-36 w-36 shrink-0 rounded-xl border border-[#d6bc90]/60 shadow-lg sm:mx-0"
            style={
              artwork.custom
                ? { backgroundImage: `url("${artwork.previewUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
                : undefined
            }
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#1b2e24] px-2.5 py-0.5 text-xs font-medium text-[#82d1af]">
              <ShieldCheck className="h-3.5 w-3.5" />
              {artwork.custom ? '已锁定自定义原作' : '默认非遗原作'}
            </div>
            <h3 className="text-base font-bold text-white">{artwork.title}</h3>
            <p className="text-xs leading-relaxed text-[#9e9ea6]">
              所有 ComfyUI 与云端渲染工作流都直接复用这张原作画芯并运行像素级保真对比，绝不重绘、畸变或私自篡改工艺细节。
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleFileChange(file);
                }}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => inputRef.current?.click()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#ff7e17] px-3.5 text-xs font-semibold text-[#111] hover:bg-[#ff9138] disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                {busy ? '处理中…' : '上传自定义麦秆画'}
              </button>
              {artwork.custom && (
                <button
                  type="button"
                  onClick={() => void onResetArtwork()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#3a3a42] bg-[#202125] px-3.5 text-xs font-medium text-[#d4d4d8] hover:border-[#555]"
                >
                  <RotateCcw className="h-4 w-4" />
                  恢复「鹤舞朝阳」
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Approved Deliverables List */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wide text-[#9a9aa2]">
            已采用交付清单 ({approvedJobs.length})
          </h3>
          {approvedJobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#2e2e34] bg-[#131416] p-6 text-center text-xs text-[#7d7d85]">
              尚无已采用成品，请在「待审核」确认方案后再打包导出。
            </div>
          ) : (
            <div className="space-y-2">
              {approvedJobs.map((j) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectJob(j.id);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#2c3f35] bg-[#15201b] p-3 text-left transition hover:border-[#82d1af]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#82d1af]" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-white">
                        #{j.id} {j.title}
                      </div>
                      <div className="truncate text-xs text-[#8fa89c]">
                        {CATEGORIES[j.kind]} · {j.artifact?.filename}
                      </div>
                    </div>
                  </div>
                  {j.qa && (
                    <span className="shrink-0 rounded-md bg-[#1f3b2e] px-2 py-0.5 font-mono text-xs text-[#82d1af]">
                      {j.qa.fidelityScore} 分
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </ResponsiveSheet>
  );
}
