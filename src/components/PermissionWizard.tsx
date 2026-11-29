import { useEffect, useRef } from 'react';
import {
  ArrowRight,
  BatteryCharging,
  Bell,
  Check,
  MapPin,
  Navigation,
  RefreshCw,
  Settings,
  ShieldAlert,
  Vibrate,
  X,
} from 'lucide-react';
import type {
  PermissionWizardState,
  WizardStepStatus,
} from '../hooks/usePermissionWizard';
import type { PermissionStepIcon } from '../utils/permissionGuide';
import { nativeBridge } from '../services/nativeBridge';

const ICONS: Record<PermissionStepIcon, typeof MapPin> = {
  location: MapPin,
  background: Navigation,
  bell: Bell,
  vibration: Vibrate,
  battery: BatteryCharging,
  refresh: RefreshCw,
};

function statusMessage(status: WizardStepStatus): string | null {
  if (status === 'granted') {
    return 'Siap. Getaran/izin ini sudah aktif — Anda bisa melanjutkan.';
  }
  if (status === 'denied') {
    return 'Izin belum diberikan. Anda bisa mengaktifkannya nanti lewat Profil → “Aktifkan Semua Izin”.';
  }
  return null;
}

interface PermissionWizardProps {
  wizard: PermissionWizardState;
}

/**
 * Wizard izin awal: satu langkah per layar, satu dialog sistem per langkah.
 * Tidak pernah memicu dua permintaan izin sekaligus.
 */
export function PermissionWizard({ wizard }: PermissionWizardProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!wizard.isOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        wizard.close();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [wizard.isOpen, wizard.close]);

  if (!wizard.isOpen) return null;

  const { step, status, isBusy } = wizard;
  const Icon = ICONS[step.icon] ?? MapPin;
  const message = statusMessage(status);
  const hasResult = status !== 'idle';

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="permission-wizard-title"
    >
      <div className="bw-tour-card w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-11 h-11 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center shrink-0">
                <Icon className="w-6 h-6" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Siapkan BantuWarga · Langkah {wizard.stepIndex + 1} dari{' '}
                  {wizard.stepCount}
                </p>
                <h2
                  id="permission-wizard-title"
                  className="text-[17px] font-extrabold text-slate-900 dark:text-white leading-tight"
                >
                  {step.title}
                </h2>
              </div>
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={wizard.close}
              aria-label="Lewati pengaturan izin"
              className="p-2 -mr-1 -mt-1 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {step.body}
          </p>

          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <p className="text-[13px] font-semibold text-red-900 dark:text-red-200 leading-snug">
              {step.reason}
            </p>
          </div>

          {message && (
            <div
              role="status"
              aria-live="polite"
              className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                status === 'granted'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
              }`}
            >
              {status === 'granted' ? (
                <Check className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <p className="text-[13px] font-semibold leading-snug">{message}</p>
            </div>
          )}

          {wizard.showAppSettingsLink && (
            <button
              type="button"
              onClick={() => void nativeBridge.openAppSettings()}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
              Buka Pengaturan Aplikasi (pilih “Izinkan sepanjang waktu” / “Always”)
            </button>
          )}

          {wizard.showBatterySettingsLink && (
            <button
              type="button"
              onClick={() => void nativeBridge.openBatteryOptimizationSettings()}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <BatteryCharging className="w-4 h-4" />
              Buka Pengaturan Baterai Manual
            </button>
          )}

          <div className="flex items-center justify-center gap-1.5 pt-1">
            {Array.from({ length: wizard.stepCount }).map((_, index) => (
              <span
                key={index}
                className={`h-1.5 rounded-full transition-all ${
                  index === wizard.stepIndex
                    ? 'w-6 bg-slate-900 dark:bg-slate-100'
                    : 'w-1.5 bg-slate-300 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={wizard.close}
              className="min-h-[44px] px-3 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              Lewati
            </button>

            <div className="flex-1" />

            {hasResult ? (
              <button
                type="button"
                onClick={wizard.advance}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {wizard.isLastStep ? 'Selesai' : 'Lanjut'}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void wizard.requestCurrent()}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                  isBusy
                    ? 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-wait'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
              >
                {isBusy ? 'Menunggu jawaban…' : step.primaryLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
