import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
}: DialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="eduka-dialog-title"
    >
      <div
        className="fixed inset-0 bg-black/40 dark:bg-black/65"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-[#E5E7EB] bg-white shadow-lg dark:border-[#272A30] dark:bg-[#181A1D]">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E7EB] px-6 py-4 dark:border-[#272A30]">
          <div>
            <h2
              id="eduka-dialog-title"
              className="text-lg font-semibold text-[#111827] dark:text-[#F3F4F6]"
            >
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827] cursor-pointer dark:text-[#9CA3AF] dark:hover:bg-[#1F2226] dark:hover:text-[#F3F4F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-6 py-5 scrollbar-thin">
          {children}
        </div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] px-6 py-4 dark:border-[#272A30]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
