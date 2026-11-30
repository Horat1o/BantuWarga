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
 * sehingga terasa walau mode senyap aktif. Di web/desktop, Vibration API dipakai
 * sebagai fallback. Kegagalan tidak pernah ditelan diam-diam: setiap kegagalan
 * dicatat dan dicoba jalur cadangannya, supaya tombol SOS tetap memberi umpan
 * balik pada perangkat Android nyata.
 */

export type SosVibrationPattern =
  /** Sentuhan singkat saat tombol SOS mulai ditekan. */
  | 'tap'
  /** Denyut halus pada tiap detik hitung mundur / saat ditahan. */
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
  tap: 32,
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

let hasWarnedUnavailable = false;

function isNativePlatform(): boolean {
  try {
    return typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function playWeb(pattern: SosVibrationPattern): void {
  try {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.vibrate !== 'function'
    ) {
      if (!hasWarnedUnavailable) {
        hasWarnedUnavailable = true;
        console.warn(
          '[BantuWarga] Perangkat ini tidak menyediakan Vibration API; getaran dilewati.',
        );
      }
      return;
    }
    navigator.vibrate(WEB_PATTERNS[pattern]);
  } catch (error) {
    console.warn('[BantuWarga] Getaran web gagal dipicu:', error);
  }
}

/** Jalankan satu panggilan haptics; bila gagal, jatuh ke getaran web. */
function runHaptic(
  pattern: SosVibrationPattern,
  action: () => Promise<void>,
): void {
  try {
    void action().catch((error) => {
      console.warn(
        '[BantuWarga] Haptics native gagal, memakai getaran web:',
        error,
      );
      playWeb(pattern);
    });
  } catch (error) {
    console.warn('[BantuWarga] Haptics native error:', error);
    playWeb(pattern);
  }
}

/** Mainkan pola getar native secara berurutan tanpa menahan thread. */
function playNativeBurst(pattern: number[], fallback: SosVibrationPattern): void {
  if (typeof window === 'undefined') {
    playWeb(fallback);
    return;
  }
  let elapsed = 0;
  for (let index = 0; index < pattern.length; index += 1) {
    const value = pattern[index];
    if (index % 2 === 0) {
      const delay = elapsed;
      window.setTimeout(() => {
        runHaptic(fallback, () => Haptics.vibrate({ duration: value }));
      }, delay);
    }
    elapsed += value;
  }
}

function playNative(pattern: SosVibrationPattern): void {
  switch (pattern) {
    case 'tap':
      // Medium, bukan Light: Light terlalu halus untuk terasa di banyak HP.
      runHaptic(pattern, () =>
        Haptics.impact({ style: ImpactStyle.Medium }),
      );
      return;
    case 'tick':
      runHaptic(pattern, () =>
        Haptics.vibrate({ duration: WEB_PATTERNS.tick as number }),
      );
      return;
    case 'confirm':
      runHaptic(pattern, () =>
        Haptics.notification({ type: NotificationType.Success }),
      );
      runHaptic(pattern, () => Haptics.impact({ style: ImpactStyle.Heavy }));
      return;
    default: {
      const burst = NATIVE_BURSTS[pattern];
      if (burst) {
        playNativeBurst(burst, pattern);
        return;
      }
      runHaptic(pattern, () => Haptics.vibrate({ duration: 200 }));
    }
  }
}

/**
 * Memicu getaran sesuai pola. Tidak pernah melempar error: perangkat yang tidak
 * mendukung getaran akan dicatat ke log, bukan menggagalkan alur darurat.
 */
export function vibrate(pattern: SosVibrationPattern): void {
  if (isNativePlatform()) {
    try {
      playNative(pattern);
      return;
    } catch (error) {
      console.warn('[BantuWarga] Getaran native gagal, memakai web:', error);
    }
  }
  playWeb(pattern);
}

/** Durasi satu denyut getaran tahan (ms). */
const HOLD_VIBRATION_DURATION_MS = 900;
/** Selang antar denyut getaran tahan (ms) — denyut terasa nyaris bersambung. */
const HOLD_VIBRATION_INTERVAL_MS = 950;

let holdVibrationInterval: number | null = null;

function clearHoldVibrationInterval(): void {
  if (holdVibrationInterval === null) return;
  try {
    window.clearInterval(holdVibrationInterval);
  } catch (error) {
    console.warn(
      '[BantuWarga] Gagal membersihkan interval getaran tahan:',
      error,
    );
  }
  holdVibrationInterval = null;
}

/** Satu denyut getaran panjang di web; diam saja bila tak didukung. */
function pulseHoldVibrationWeb(): void {
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate(HOLD_VIBRATION_DURATION_MS);
    }
  } catch (error) {
    console.warn('[BantuWarga] Getaran tahan web gagal dipicu:', error);
  }
}

/** Satu denyut getaran panjang di native; jatuh ke web bila gagal. */
function pulseHoldVibrationNative(): void {
  try {
    void Haptics.vibrate({ duration: HOLD_VIBRATION_DURATION_MS }).catch(
      (error) => {
        console.warn(
          '[BantuWarga] Getaran tahan native gagal, memakai web:',
          error,
        );
        pulseHoldVibrationWeb();
      },
    );
  } catch (error) {
    console.warn('[BantuWarga] Getaran tahan native error:', error);
    pulseHoldVibrationWeb();
  }
}

/**
 * Mulai getaran panjang nyaris berkesinambungan selama tombol SOS ditahan:
 * denyut 900 ms diulang tiap 950 ms, dengan denyut pertama langsung saat mulai.
 * Idempoten: memanggil ulang hanya menyegarkan denyut pertama. Tidak pernah
 * melempar error — kegagalan dicatat ke log dan getaran dilewati saja.
 */
export function startHoldVibration(): void {
  try {
    stopHoldVibration();
    if (isNativePlatform()) {
      pulseHoldVibrationNative();
    } else {
      pulseHoldVibrationWeb();
    }
    if (typeof window === 'undefined') return;
    holdVibrationInterval = window.setInterval(() => {
      if (isNativePlatform()) {
        pulseHoldVibrationNative();
      } else {
        pulseHoldVibrationWeb();
      }
    }, HOLD_VIBRATION_INTERVAL_MS);
  } catch (error) {
    console.warn('[BantuWarga] Getaran tahan gagal dimulai:', error);
  }
}

/**
 * Hentikan getaran tahan; di web juga membatalkan getaran yang sedang berjalan.
 * Aman dipanggil berulang kali dan tidak pernah melempar error.
 */
export function stopHoldVibration(): void {
  try {
    clearHoldVibrationInterval();
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate(0);
    }
  } catch (error) {
    console.warn('[BantuWarga] Gagal menghentikan getaran tahan:', error);
  }
}
