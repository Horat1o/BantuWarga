/**
 * Penanda wizard izin pertama kali.
 *
 * Wizard hanya muncul otomatis sekali setelah pengguna masuk. Status disimpan
 * di perangkat sehingga pembukaan aplikasi berikutnya tidak diganggu. Pengguna
 * tetap bisa memicunya ulang lewat tombol "Aktifkan Semua Izin".
 */

const FIRST_LAUNCH_KEY = 'first_launch_permissions_requested';

export function hasCompletedPermissionWizard(): boolean {
  try {
    return localStorage.getItem(FIRST_LAUNCH_KEY) === '1';
  } catch {
    // Bila penyimpanan diblokir, jangan menampilkan wizard berulang-ulang.
    return true;
  }
}

export function markPermissionWizardCompleted(): void {
  try {
    localStorage.setItem(FIRST_LAUNCH_KEY, '1');
  } catch {
    // Abaikan: penyimpanan lokal tidak tersedia.
  }
}

export function resetPermissionWizard(): void {
  try {
    localStorage.removeItem(FIRST_LAUNCH_KEY);
  } catch {
    // Abaikan: penyimpanan lokal tidak tersedia.
  }
}
