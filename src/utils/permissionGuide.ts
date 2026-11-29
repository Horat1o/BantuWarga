/**
 * Konten wizard izin awal.
 *
 * Ditulis dalam bahasa sehari-hari: setiap langkah menjelaskan alasan izin
 * sebelum dialog sistem muncul. Urutannya wajib: lokasi depan → lokasi latar
 * belakang → notifikasi → pengecualian optimasi baterai.
 */

export type PermissionStepId =
  | 'location'
  | 'background'
  | 'notifications'
  | 'battery';

export type PermissionStepIcon =
  | 'location'
  | 'background'
  | 'bell'
  | 'battery';

export interface PermissionStep {
  id: PermissionStepId;
  icon: PermissionStepIcon;
  title: string;
  body: string;
  reason: string;
  primaryLabel: string;
}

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

/** Di browser hanya ada lokasi & notifikasi; latar belakang/baterai khusus Android. */
export const WEB_PERMISSION_STEPS: PermissionStep[] = [
  NATIVE_PERMISSION_STEPS[0],
  NATIVE_PERMISSION_STEPS[2],
];
