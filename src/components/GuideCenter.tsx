import { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  HeartPulse,
  HelpCircle,
  PlayCircle,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import {
  GUIDE_FAQ,
  GUIDE_PURPOSES,
  READINESS_CHECKLIST,
  type GuideIconKey,
} from '../utils/onboardingGuide';

const ICONS: Record<GuideIconKey, typeof HelpCircle> = {
  map: BookOpen,
  bell: BellRing,
  sos: ShieldCheck,
  phone: HelpCircle,
  widget: Smartphone,
  shield: ShieldCheck,
  heart: HeartPulse,
  users: Users,
  help: HelpCircle,
};

interface GuideCenterProps {
  isOpen: boolean;
  onClose: () => void;
  /** Memulai ulang tur panduan dari langkah pertama. */
  onReplayTour: () => void;
}

/**
 * Pusat panduan lengkap & FAQ. Hanya dirender saat dibuka sehingga tidak
 * menambah biaya render pada layar utama.
 */
export function GuideCenter({
  isOpen,
  onClose,
  onReplayTour,
}: GuideCenterProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-center-title"
      onClick={onClose}
    >
      <div
        className="bw-tour-card w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Panduan BantuWarga
            </p>
            <h2
              id="guide-center-title"
              className="text-[18px] font-extrabold text-slate-900 dark:text-white leading-tight"
            >
              Panduan &amp; Pertanyaan Umum
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="p-2 -mr-1 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* 1. Untuk apa aplikasi ini */}
          <section aria-labelledby="guide-purpose-title" className="space-y-3">
            <div>
              <h3
                id="guide-purpose-title"
                className="text-[15px] font-extrabold text-slate-900 dark:text-white"
              >
                BantuWarga Ini untuk Apa?
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                Empat situasi utama yang dibantu aplikasi ini — sebelum, saat,
                dan setelah keadaan darurat.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {GUIDE_PURPOSES.map((item) => {
                const Icon = ICONS[item.icon] ?? HelpCircle;
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-lg bg-red-100 dark:bg-red-950/70 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <h4 className="text-[13px] font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </h4>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Checklist kesiapan */}
          <section aria-labelledby="guide-checklist-title" className="space-y-2.5">
            <div>
              <h3
                id="guide-checklist-title"
                className="text-[15px] font-extrabold text-slate-900 dark:text-white"
              >
                Checklist Kesiapan Awal
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                Siapkan ini selagi situasi masih tenang, supaya semuanya siap
                saat dibutuhkan.
              </p>
            </div>

            <ul className="space-y-2">
              {READINESS_CHECKLIST.map((item) => (
                <li
                  key={item.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-slate-900 dark:text-white">
                      {item.label}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                      {item.hint}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* 3. FAQ */}
          <section aria-labelledby="guide-faq-title" className="space-y-2.5">
            <h3
              id="guide-faq-title"
              className="text-[15px] font-extrabold text-slate-900 dark:text-white"
            >
              Pertanyaan yang Sering Ditanyakan
            </h3>

            <div className="space-y-2">
              {GUIDE_FAQ.map((item) => {
                const isOpenFaq = openFaqId === item.id;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpenFaq ? null : item.id)}
                      aria-expanded={isOpenFaq}
                      className="w-full min-h-[48px] px-3.5 py-3 flex items-center justify-between gap-3 text-left bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span className="text-[13px] font-bold text-slate-900 dark:text-white">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400 transition-transform ${
                          isOpenFaq ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isOpenFaq && (
                      <div className="px-3.5 py-3 space-y-2 bg-white dark:bg-slate-900">
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {item.answer}
                        </p>
                        {item.steps && (
                          <ol className="list-decimal pl-4 space-y-1.5">
                            {item.steps.map((stepLine) => (
                              <li
                                key={stepLine}
                                className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                              >
                                {stepLine}
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Putar ulang tur */}
          <section className="pt-1">
            <button
              type="button"
              onClick={onReplayTour}
              className="w-full min-h-[50px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <PlayCircle className="w-5 h-5" />
              Putar Ulang Tur Panduan
            </button>
            <p className="mt-2 text-[11px] text-center text-slate-500 dark:text-slate-400">
              Tur akan dimulai dari langkah pertama.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
