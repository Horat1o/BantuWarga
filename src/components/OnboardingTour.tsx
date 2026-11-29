import { useEffect, useRef } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  BellRing,
  Check,
  ChevronLeft,
  HeartPulse,
  HelpCircle,
  Map as MapIcon,
  Phone,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import {
  ONBOARDING_TOUR_STEPS,
  type GuideIconKey,
} from '../utils/onboardingGuide';

const ICONS: Record<GuideIconKey, typeof MapIcon> = {
  map: MapIcon,
  bell: BellRing,
  sos: AlertOctagon,
  phone: Phone,
  widget: Smartphone,
  shield: ShieldCheck,
  heart: HeartPulse,
  users: Users,
  help: HelpCircle,
};

interface OnboardingTourProps {
  isOpen: boolean;
  stepIndex: number;
  stepCount: number;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
}

/**
 * Tur panduan singkat bentuk kartu.
 *
 * Sengaja memakai kartu di bagian bawah layar (bukan sorotan yang mengukur
 * posisi elemen): tidak ada pembacaan DOM/scrolling, sehingga tidak memicu
 * render ulang pada peta Leaflet maupun panel anggota Circle.
 */
export function OnboardingTour({
  isOpen,
  stepIndex,
  stepCount,
  onNext,
  onBack,
  onSkip,
}: OnboardingTourProps) {
  const primaryButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    primaryButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, stepIndex, onSkip]);

  if (!isOpen) return null;

  const safeIndex = Math.min(Math.max(stepIndex, 0), stepCount - 1);
  const step = ONBOARDING_TOUR_STEPS[safeIndex];
  if (!step) return null;

  const Icon = ICONS[step.icon] ?? HelpCircle;
  const isLastStep = safeIndex === stepCount - 1;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-tour-title"
      aria-describedby="onboarding-tour-body"
    >
      <div className="bw-tour-card w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-11 h-11 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0">
                <Icon className="w-6 h-6" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                  Panduan · Langkah {safeIndex + 1} dari {stepCount}
                </p>
                <h2
                  id="onboarding-tour-title"
                  className="text-[17px] font-extrabold text-slate-900 dark:text-white leading-tight"
                >
                  {step.title}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onSkip}
              aria-label="Lewati panduan"
              className="p-2 -mr-1 -mt-1 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <p
            id="onboarding-tour-body"
            className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
          >
            {step.body}
          </p>

          <ul className="space-y-2">
            {step.highlights.map((line) => (
              <li key={line} className="flex items-start gap-2">
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span className="text-[13px] text-slate-700 dark:text-slate-300 leading-snug">
                  {line}
                </span>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-center gap-1.5 pt-1">
            {Array.from({ length: stepCount }).map((_, index) => (
              <span
                key={index}
                className={`h-1.5 rounded-full transition-all ${
                  index === safeIndex
                    ? 'w-6 bg-red-600'
                    : 'w-1.5 bg-slate-300 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onSkip}
              className="min-h-[44px] px-3 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              Lewati
            </button>

            <div className="flex-1" />

            {safeIndex > 0 && (
              <button
                type="button"
                onClick={onBack}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Kembali
              </button>
            )}

            <button
              ref={primaryButtonRef}
              type="button"
              onClick={onNext}
              className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isLastStep ? 'Selesai' : 'Lanjut'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
