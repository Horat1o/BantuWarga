import { useCallback, useEffect, useState } from 'react';
import { ONBOARDING_TOUR_STEPS } from '../utils/onboardingGuide';
import {
  hasCompletedOnboardingTour,
  markOnboardingTourCompleted,
} from '../utils/onboardingStorage';

export interface OnboardingTourState {
  /** Tur sedang tampil. */
  isOpen: boolean;
  /** Indeks langkah aktif (0-based). */
  stepIndex: number;
  /** Jumlah langkah keseluruhan. */
  stepCount: number;
  /** Mulai tur dari langkah pertama (dipakai tombol "Putar Ulang Tur"). */
  start: () => void;
  next: () => void;
  back: () => void;
  /** Selesaikan tur dan tandai sudah pernah dilihat. */
  finish: () => void;
  /** Lewati tur (diperlakukan sama seperti selesai). */
  skip: () => void;
}

/**
 * Mengatur status tur panduan singkat.
 *
 * Tur otomatis tampil sekali saat komponen pemilik pertama kali dipasang
 * (yaitu setelah pengguna berhasil masuk). Seluruh status berupa state biasa,
 * tanpa pengukuran DOM, sehingga tidak memicu render ulang peta.
 */
export function useOnboardingTour(options?: {
  /** Saat false, tur tidak muncul sendiri (dijalankan pemanggil). */
  autoStart?: boolean;
}): OnboardingTourState {
  const autoStart = options?.autoStart ?? true;
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const stepCount = ONBOARDING_TOUR_STEPS.length;

  useEffect(() => {
    if (!autoStart) return;
    if (!hasCompletedOnboardingTour()) {
      setStepIndex(0);
      setIsOpen(true);
    }
  }, [autoStart]);

  const start = useCallback(() => {
    setStepIndex(0);
    setIsOpen(true);
  }, []);

  const finish = useCallback(() => {
    markOnboardingTourCompleted();
    setIsOpen(false);
    setStepIndex(0);
  }, []);

  const next = useCallback(() => {
    setStepIndex((current) => {
      if (current >= stepCount - 1) {
        markOnboardingTourCompleted();
        setIsOpen(false);
        return 0;
      }
      return current + 1;
    });
  }, [stepCount]);

  const back = useCallback(() => {
    setStepIndex((current) => (current > 0 ? current - 1 : 0));
  }, []);

  return {
    isOpen,
    stepIndex,
    stepCount,
    start,
    next,
    back,
    finish,
    skip: finish,
  };
}
