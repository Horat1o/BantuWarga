import { useCallback, useEffect, useRef, useState } from 'react';
import { notificationService } from '../services/notificationService';
import { nativeBridge } from '../services/nativeBridge';
import { locationTrackerService } from '../services/locationTrackerService';
import { vibrate } from '../utils/sosFeedback';
import {
  getPermissionSteps,
  type PermissionStep,
} from '../utils/permissionGuide';
import {
  hasCompletedPermissionWizard,
  markPermissionWizardCompleted,
} from '../utils/permissionWizardStorage';

export type WizardStepStatus = 'idle' | 'granted' | 'denied';

export interface PermissionWizardState {
  isOpen: boolean;
  stepIndex: number;
  stepCount: number;
  step: PermissionStep;
  status: WizardStepStatus;
  isBusy: boolean;
  /** Tampilkan tombol "Buka Pengaturan Aplikasi" (izin tidak bisa diberikan di dalam app). */
  showAppSettingsLink: boolean;
  /** Tampilkan tombol pengaturan baterai sebagai cadangan (khusus Android). */
  showBatterySettingsLink: boolean;
  /** True bila semua langkah sudah diperiksa (untuk tombol selesai). */
  isLastStep: boolean;
  start: () => void;
  close: () => void;
  requestCurrent: () => Promise<void>;
  advance: () => void;
}

/**
 * Wizard izin berurutan untuk pertama kali membuka aplikasi.
 *
 * Setiap langkah diminta SATU per satu dan selalu ditunggu (await) sebelum
 * langkah berikutnya, sehingga tidak pernah ada dua dialog izin sistem yang
 * tampil bersamaan. Android meminta pengecualian optimasi baterai; iOS
 * memverifikasi izin "Always" + Background App Refresh lewat pengaturan.
 */
export function usePermissionWizard(options?: {
  /** Panggil setelah wizard ditutup (dipakai untuk melanjutkan tur panduan). */
  onFinished?: () => void;
}): PermissionWizardState {
  const platform = nativeBridge.getPlatform();
  const isNative = platform !== 'web';
  const steps = getPermissionSteps(platform);

  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [status, setStatus] = useState<WizardStepStatus>('idle');
  const [isBusy, setIsBusy] = useState(false);
  const [showAppSettingsLink, setShowAppSettingsLink] = useState(false);
  const [showBatterySettingsLink, setShowBatterySettingsLink] = useState(false);

  const onFinishedRef = useRef(options?.onFinished);
  onFinishedRef.current = options?.onFinished;
  const isBusyRef = useRef(isBusy);
  isBusyRef.current = isBusy;

  const stepCount = steps.length;
  const safeIndex = Math.min(Math.max(stepIndex, 0), stepCount - 1);
  const step = steps[safeIndex];

  const start = useCallback(() => {
    setStepIndex(0);
    setStatus('idle');
    setShowAppSettingsLink(false);
    setShowBatterySettingsLink(false);
    setIsOpen(true);
  }, []);

  const finish = useCallback(() => {
    markPermissionWizardCompleted();
    setIsOpen(false);
    setStatus('idle');
    onFinishedRef.current?.();
  }, []);

  // Muncul otomatis sekali setelah layar utama tampil.
  useEffect(() => {
    if (hasCompletedPermissionWizard()) return;
    const timer = window.setTimeout(() => {
      start();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [start]);

  const checkBatteryExemption = useCallback(async (): Promise<boolean> => {
    const native = await nativeBridge.getPermissionStatus();
    if (!native) return false;
    // batteryOptimized = masih dibatasi; false berarti sudah dikecualikan.
    return native.batteryOptimized === false;
  }, []);

  const requestCurrent = useCallback(async () => {
    if (isBusyRef.current || !step) return;
    setIsBusy(true);
    setStatus('idle');
    setShowAppSettingsLink(false);
    setShowBatterySettingsLink(false);

    let granted = false;
    try {
      switch (step.id) {
        case 'location':
          granted = isNative
            ? await nativeBridge.requestForegroundLocation()
            : await (async () => {
                const result =
                  await locationTrackerService.getCurrentPositionWithResult();
                return result.ok;
              })();
          break;

        case 'background': {
          granted = await nativeBridge.requestBackgroundLocation();
          if (!granted) {
            setShowAppSettingsLink(true);
          }
          break;
        }

        case 'notifications': {
          const state = await notificationService.requestPermission();
          granted = state === 'granted';
          break;
        }

        case 'vibration': {
          // Tidak ada izin runtime untuk getaran; langkah ini menguji hardware.
          vibrate('confirm');
          granted = isNative || typeof navigator.vibrate === 'function';
          break;
        }

        case 'backgroundRefresh': {
          // iOS: verifikasi izin "Always" dan arahkan ke Pengaturan untuk
          // Background App Refresh. Background App Refresh tidak punya API
          // pembacaan status, jadi panduan teks + tombol Pengaturan dipakai.
          const native = await nativeBridge.getPermissionStatus();
          granted = native?.backgroundLocation === true;
          if (!granted) {
            setShowAppSettingsLink(true);
            await nativeBridge.openAppSettings();
          }
          break;
        }

        case 'battery': {
          await nativeBridge.requestIgnoreBatteryOptimizations();
          // Dialog sistem tidak memberi callback: beri waktu pengguna memilih,
          // lalu periksa status sebenarnya.
          await new Promise((resolve) => window.setTimeout(resolve, 1200));
          granted = await checkBatteryExemption();
          if (!granted) {
            setShowBatterySettingsLink(true);
          }
          break;
        }
      }
    } catch (error) {
      console.warn(
        `[BantuWarga] Permintaan izin "${step.id}" gagal:`,
        error,
      );
      granted = false;
    }

    setStatus(granted ? 'granted' : 'denied');
    setIsBusy(false);
  }, [checkBatteryExemption, isNative, step]);

  const advance = useCallback(() => {
    if (safeIndex >= stepCount - 1) {
      finish();
      return;
    }
    setStepIndex(safeIndex + 1);
    setStatus('idle');
    setShowAppSettingsLink(false);
    setShowBatterySettingsLink(false);
  }, [finish, safeIndex, stepCount]);

  return {
    isOpen,
    stepIndex: safeIndex,
    stepCount,
    step,
    status,
    isBusy,
    showAppSettingsLink,
    showBatterySettingsLink,
    isLastStep: safeIndex >= stepCount - 1,
    start,
    close: finish,
    requestCurrent,
    advance,
  };
}
