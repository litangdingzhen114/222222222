import { X } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { useEffect } from 'react';

export interface ResponsiveSheetProps {
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}

export function ResponsiveSheet({
  title,
  subtitle,
  maxWidthClass = 'md:max-w-[780px]',
  onClose,
  footer,
  children,
}: ResponsiveSheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-5"
    >
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/85 backdrop-blur-sm"
      />

      {/* Dialog / Mobile Bottom Sheet */}
      <motion.div
        initial={{ opacity: 0, y: 36, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 28, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        className={`relative z-10 flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[24px] border border-[#3c3c44] bg-[#16171a] shadow-[0_30px_90px_rgba(0,0,0,0.9)] md:max-h-[90dvh] md:rounded-[24px] ${maxWidthClass}`}
      >
        {/* Drag handle indicator (mobile) */}
        <div className="flex justify-center pt-2 md:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-white/25" />
        </div>

        {/* Sticky header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#2b2b30] bg-[#16171a] px-4 py-3 md:px-6 md:py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-white md:text-lg">{title}</h2>
            {subtitle && <p className="truncate text-xs text-[#92929c]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#a1a1aa] transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#16171a] px-4 py-4 md:px-6 md:py-5">{children}</div>

        {/* Optional sticky footer */}
        {footer && (
          <div className="pb-safe shrink-0 border-t border-[#2b2b30] bg-[#121316] px-4 py-2.5 md:px-6 md:py-3">
            {footer}
          </div>
        )}
      </motion.div>
    </div>
  );
}
