/**
 * Penyimpanan status tur panduan.
 *
 * Tur hanya muncul otomatis satu kali setelah pengguna pertama kali masuk.
 * Status disimpan di penyimpanan lokal perangkat, jadi tidak memerlukan
 * jaringan maupun data akun.
 */

const TOUR_COMPLETED_KEY = 'bantuwarga_onboarding_tour_v1';

export function hasCompletedOnboardingTour(): boolean {
  try {
    return localStorage.getItem(TOUR_COMPLETED_KEY) === '1';
  } catch {
    // Jika penyimpanan diblokir, jangan tampilkan tur berulang-ulang.
    return true;
  }
}

export function markOnboardingTourCompleted(): void {
  try {
    localStorage.setItem(TOUR_COMPLETED_KEY, '1');
  } catch {
    // Abaikan: penyimpanan lokal tidak tersedia.
  }
}

export function resetOnboardingTour(): void {
  try {
    localStorage.removeItem(TOUR_COMPLETED_KEY);
  } catch {
    // Abaikan: penyimpanan lokal tidak tersedia.
  }
}
