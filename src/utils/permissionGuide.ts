/**
 * Konten wizard izin awal.
 *
 * Ditulis dalam bahasa sehari-hari: setiap langkah menjelaskan alasan izin
 * sebelum dialog sistem muncul. Urutannya wajib: lokasi depan → lokasi latar
 * belakang → notifikasi → uji getaran → (Android) pengecualian optimasi baterai
 * atau (iOS) verifikasi izin "Selalu" + Background App Refresh.
 */

export type PermissionStepId =
  | 'location'
  | 'background'
  | 'notifications'
  | 'vibration'
  | 'battery'
  | 'backgroundRefresh';

export type PermissionStepIcon =
  | 'location'
  | 'background'
  | 'bell'
  | 'vibration'
  | 'battery'
  | 'refresh';

export interface PermissionStep {
  id: PermissionStepId;
  icon: PermissionStepIcon;
  title: string;
  body: string;
  reason: string;
  primaryLabel: string;
}

const VIBRATION_STEP: PermissionStep = {
  id: 'vibration',
  icon: 'vibration',
  title: 'Aktifkan Getaran',
  body: 'Getaran membuat Anda merasakan konfirmasi saat menahan tombol SOS dan saat benturan terdeteksi — penting ketika HP sedang di saku atau layar tidak terlihat.',
  reason:
    'Agar Anda tetap mendapat tanda darurat walau layar tertutup atau mode senyap aktif.',
  primaryLabel: 'Uji Getaran',
};

/** Langkah wizard untuk Android (dengan pengecualian optimasi baterai). */
export const NATIVE_PERMISSION_STEPS: PermissionStep[] = [
  {
    id: 'location',
    icon: 'location',
    title: 'Izinkan Lokasi Anda',
    body: 'BantuWarga perlu mengetahui posisi Anda agar bisa mengirim bantuan ke titik yang tepat.',
    reason:
      'Agar lokasi Anda tetap terpantau oleh Circle dan bantuan bisa datang ke tempat yang benar.',
    primaryLabel: 'Izinkan Lokasi',
  },
  {
    id: 'background',
    icon: 'background',
    title: 'Izinkan Lokasi Sepanjang Waktu',
    body: 'Pilih “Izinkan sepanjang waktu” saat Android menanyakan. Tanpa ini, posisi berhenti diperbarui ketika layar HP mati.',
    reason:
      'Agar lokasi Anda tetap terpantau oleh Circle saat layar HP mati atau aplikasi tidak sedang dibuka.',
    primaryLabel: 'Izinkan Sepanjang Waktu',
  },
  {
    id: 'notifications',
    icon: 'bell',
    title: 'Izinkan Notifikasi',
    body: 'Notifikasi dipakai untuk memberi tahu Anda saat ada SOS warga di sekitar, SOS anggota Circle, baterai anggota menipis, atau benturan terdeteksi.',
    reason:
      'Agar peringatan darurat tetap muncul di layar HP Anda, bahkan saat layar mati.',
    primaryLabel: 'Izinkan Notifikasi',
  },
  VIBRATION_STEP,
  {
    id: 'battery',
    icon: 'battery',
    title: 'Bebaskan dari Pembatasan Baterai',
    body: 'Android sering menghentikan aplikasi agar baterai hemat. Izinkan BantuWarga tetap berjalan di latar belakang.',
    reason:
      'Agar pengiriman lokasi dan notifikasi darurat tidak dihentikan sistem saat HP tidak dipakai.',
    primaryLabel: 'Buka Dialog Baterai',
  },
];

/**
 * Langkah wizard untuk iOS.
 *
 * iOS tidak memiliki dialog pengecualian optimasi baterai; sebagai gantinya
 * pengguna memverifikasi izin lokasi "Always" dan Background App Refresh lewat
 * Pengaturan aplikasi.
 */
export const IOS_PERMISSION_STEPS: PermissionStep[] = [
  {
    id: 'location',
    icon: 'location',
    title: 'Izinkan Lokasi Anda',
    body: 'Saat iOS menanyakan, pilih “Izinkan Saat Menggunakan Aplikasi”. Langkah berikutnya akan meminta akses “Selalu”.',
    reason:
      'Agar lokasi Anda tetap terpantau oleh Circle dan bantuan bisa datang ke tempat yang benar.',
    primaryLabel: 'Izinkan Lokasi',
  },
  {
    id: 'background',
    icon: 'background',
    title: 'Izinkan Lokasi Sepanjang Waktu',
    body: 'Pilih “Izinkan Sepanjang Waktu” (Always) saat iOS menanyakan. Tanpa ini, posisi berhenti diperbarui ketika aplikasi ditutup atau layar mati.',
    reason:
      'Agar lokasi Anda tetap terpantau dan benturan tetap terdeteksi saat layar HP mati.',
    primaryLabel: 'Izinkan Sepanjang Waktu',
  },
  {
    id: 'notifications',
    icon: 'bell',
    title: 'Izinkan Notifikasi',
    body: 'Notifikasi dipakai untuk memberi tahu Anda saat ada SOS warga di sekitar, SOS anggota Circle, baterai anggota menipis, atau benturan terdeteksi.',
    reason:
      'Agar peringatan darurat tetap muncul di layar HP Anda, bahkan saat layar mati.',
    primaryLabel: 'Izinkan Notifikasi',
  },
  VIBRATION_STEP,
  {
    id: 'backgroundRefresh',
    icon: 'refresh',
    title: 'Verifikasi “Selalu” & Background App Refresh',
    body: 'Buka Pengaturan iOS → BantuWarga. Pastikan Location bernilai “Always”, lalu aktifkan Background App Refresh untuk BantuWarga.',
    reason:
      'Supaya pelacakan lokasi, deteksi benturan, dan notifikasi darurat tetap hidup di latar belakang.',
    primaryLabel: 'Periksa & Buka Pengaturan',
  },
];

/** Di browser hanya ada lokasi, notifikasi, dan uji getaran. */
export const WEB_PERMISSION_STEPS: PermissionStep[] = [
  NATIVE_PERMISSION_STEPS[0],
  NATIVE_PERMISSION_STEPS[2],
  VIBRATION_STEP,
];

/** Pilih urutan langkah sesuai platform yang sedang menjalankan aplikasi. */
export function getPermissionSteps(
  platform: 'android' | 'ios' | 'web',
): PermissionStep[] {
  if (platform === 'ios') return IOS_PERMISSION_STEPS;
  if (platform === 'android') return NATIVE_PERMISSION_STEPS;
  return WEB_PERMISSION_STEPS;
}
