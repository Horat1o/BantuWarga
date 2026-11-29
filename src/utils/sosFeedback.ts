import { Capacitor } from '@capacitor/core';
import {
  Haptics,
  ImpactStyle,
  NotificationType,
} from '@capacitor/haptics';

/**
 * Getaran untuk alur SOS & deteksi benturan.
 *
 * Di perangkat native (@capacitor/haptics) getaran memakai motor haptic sistem
 * sehingga terasa konsisten walau mode senyap aktif. Di web/desktop, Vibration
 * API dipakai sebagai fallback. Semua jalur aman: tidak pernah melempar error
 * sehingga tidak mengganggu alur darurat.
 */

export type SosVibrationPattern =
  /** Sentuhan singkat saat tombol SOS mulai ditekan. */
  | 'tap'
  /** Denyut halus pada tiap detik hitung mundur. */
  | 'tick'
  /** Konfirmasi kuat saat SOS benar-benar terpicu. */
  | 'confirm'
  /** Pola peringatan alert komunitas radius 300 m. */
  | 'alert'
  /** Pola benturan keras dari deteksi kecelakaan. */
  | 'impact'
  /** Peringatan benturan sedang (tidak memicu SOS). */
  | 'warn';

/** Pola getar untuk fallback web (ms: getar, jeda, getar, ...). */
const WEB_PATTERNS: Record<SosVibrationPattern, number | number[]> = {
  tap: 28,
  tick: 55,
  confirm: [45, 55, 150],
  alert: [260, 120, 260, 120, 360],
  impact: [320, 90, 320, 90, 500],
  warn: [120, 80, 120],
};

/** Pola burst untuk haptics native (ms: getar, jeda, getar, ...). */
const NATIVE_BURSTS: Partial<Record<SosVibrationPattern, number[]>> = {
  confirm: [45, 55, 150],
  alert: [260, 120, 260, 120, 360],
  impact: [320, 90, 320, 90, 500],
  warn: [120, 80, 120],
};

function isNativePlatform(): boolean {
  try {
    return typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Mainkan pola getar native secara berurutan tanpa menahan thread. */
function playNativeBurst(pattern: number[]): void {
  if (typeof window === 'undefined') return;
  let elapsed = 0;
  for (let index = 0; index < pattern.length; index += 1) {
    const value = pattern[index];
    if (index % 2 === 0) {
      const delay = elapsed;
      window.setTimeout(() => {
        void Haptics.vibrate({ duration: value }).catch(() => {});
      }, delay);
    }
    elapsed += value;
  }
}

function playNative(pattern: SosVibrationPattern): void {
  switch (pattern) {
    case 'tap':
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      return;
    case 'tick':
      void Haptics.vibrate({ duration: WEB_PATTERNS.tick as number }).catch(
        () => {},
      );
      return;
    case 'confirm':
      void Haptics.notification({
        type: NotificationType.Success,
      }).catch(() => {});
      return;
    default: {
      const burst = NATIVE_BURSTS[pattern];
      if (burst) {
        playNativeBurst(burst);
        return;
      }
      void Haptics.vibrate({ duration: 200 }).catch(() => {});
    }
  }
}

function playWeb(pattern: SosVibrationPattern): void {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.vibrate !== 'function'
  ) {
    return;
  }
  navigator.vibrate(WEB_PATTERNS[pattern]);
}

/**
 * Memicu getaran sesuai pola. Tidak pernah melempar error: perangkat yang tidak
 * mendukung getaran hanya akan diabaikan.
 */
export function vibrate(pattern: SosVibrationPattern): void {
  try {
    if (isNativePlatform()) {
      playNative(pattern);
      return;
    }
    playWeb(pattern);
  } catch {
    // Abaikan jika browser/WebView memblokir Vibration API maupun haptics.
  }
}
