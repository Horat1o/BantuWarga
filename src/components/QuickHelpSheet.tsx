import { useEffect, useRef } from 'react';
import { BookOpen, Check, X } from 'lucide-react';
import {
  QUICK_HELP_PAGES,
  type QuickHelpPageId,
} from '../utils/onboardingGuide';

interface QuickHelpSheetProps {
  /** Halaman yang sedang dibantu; `null` berarti sheet tertutup. */
  page: QuickHelpPageId | null;
  onClose: () => void;
  onOpenGuide: () => void;
}

/**
 * Bantuan kontekstual ringan: 3–4 poin bahasa awam tentang layar yang sedang
 * dibuka, plus jalan pintas ke panduan lengkap.
 */
export function QuickHelpSheet({
  page,
  onClose,
  onOpenGuide,
}: QuickHelpSheetProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!page) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [page, onClose]);

  if (!page) return null;

  const content = QUICK_HELP_PAGES[page];

  return (
    <div
      className="fixed inset-0 z-[65] bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-help-title"
      onClick={onClose}
    >
      <div
        className="bw-tour-card w-full sm:max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Cara Pakai Halaman Ini
              </p>
              <h2
                id="quick-help-title"
                className="text-[17px] font-extrabold text-slate-900 dark:text-white leading-tight"
              >
                {content.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {content.subtitle}
              </p>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Tutup bantuan"
              className="p-2 -mr-1 -mt-1 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <ul className="space-y-2.5">
            {content.points.map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span className="text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  {point}
                </span>
              </li>
            ))}
          </ul>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenGuide}
              className="flex-1 min-h-[46px] rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              Buka Panduan Lengkap
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
