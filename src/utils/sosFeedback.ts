/**
 * Getaran untuk alur SOS & deteksi benturan.
 *
 * Implementasi saat ini memakai Vibration API web dengan penjagaan penuh, dan
 * sengaja dipusatkan di satu modul agar jalur native (@capacitor/haptics) bisa
 * dipasang nanti tanpa mengubah pemanggilnya.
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

const PATTERNS: Record<SosVibrationPattern, number | number[]> = {
  tap: 28,
  tick: 55,
  confirm: [45, 55, 150],
  alert: [260, 120, 260, 120, 360],
  impact: [320, 90, 320, 90, 500],
  warn: [120, 80, 120],
};

/**
 * Memicu getaran. Tidak pernah melempar error: perangkat/browser yang tidak
 * mendukung Vibration API hanya akan diabaikan tanpa mengganggu alur darurat.
 */
export function vibrate(pattern: SosVibrationPattern): void {
  try {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.vibrate !== 'function'
    ) {
      return;
    }
    navigator.vibrate(PATTERNS[pattern]);
  } catch {
    // Abaikan jika browser/WebView memblokir Vibration API.
  }
}
