import { SOS_COUNTDOWN_SECONDS, SOS_HOLD_SECONDS } from './sosTiming';

/**
 * Seluruh teks panduan pengguna BantuWarga.
 *
 * Ditulis dengan bahasa sehari-hari: hindari istilah teknis internal. Angka
 * durasi selalu diambil dari konstanta di sosTiming.ts agar tidak pernah
 * berbeda dengan perilaku aplikasi yang sebenarnya.
 */

export type GuideIconKey =
  | 'map'
  | 'bell'
  | 'sos'
  | 'phone'
  | 'widget'
  | 'shield'
  | 'heart'
  | 'users'
  | 'help';

export interface OnboardingStep {
  id: string;
  icon: GuideIconKey;
  title: string;
  body: string;
  highlights: string[];
  /** Tab yang sebaiknya tampil saat langkah ini aktif (0 peta, 1 SOS, 2 profil). */
  tab: 0 | 1 | 2;
}

export const ONBOARDING_TOUR_STEPS: OnboardingStep[] = [
  {
    id: 'peta-circle',
    icon: 'map',
    title: 'Peta & Circle Anda',
    body: 'Halaman ini memperlihatkan posisi anggota keluarga atau teman yang sudah bergabung di Circle Anda, lengkap dengan sisa baterai HP mereka.',
    highlights: [
      'Ketuk foto anggota di peta untuk melihat detailnya.',
      'Tarik gagang panel di bagian bawah ke atas — atau cukup ketuk — untuk membuka daftar anggota dan status baterainya.',
    ],
    tab: 0,
  },
  {
    id: 'peringatan',
    icon: 'bell',
    title: 'Peringatan di Sekitar Anda',
    body: 'Kalau ada warga lain dalam radius 300 meter memicu SOS, aplikasi menampilkan kartu merah dan mengirim notifikasi. Circle Anda juga mengabari saat ada anggota memicu SOS, anggota baru bergabung, atau baterai anggota tersisa di bawah 15%.',
    highlights: [
      `Kalau ponsel mendeteksi benturan keras, hitung mundur ${SOS_COUNTDOWN_SECONDS} detik berjalan otomatis. Batalkan bila kondisi Anda baik-baik saja.`,
      'Semua peringatan bisa Anda bunyikan atau bisukan lewat ikon pengeras suara.',
    ],
    tab: 0,
  },
  {
    id: 'tombol-sos',
    icon: 'sos',
    title: 'Tombol SOS Darurat',
    body: `Ketuk tombol SOS, atau tahan selama ${SOS_HOLD_SECONDS} detik sampai cincinnya penuh, untuk meminta bantuan. Setelah itu masih ada hitung mundur ${SOS_COUNTDOWN_SECONDS} detik sebelum sinyal darurat benar-benar dikirim.`,
    highlights: [
      `Berubah pikiran? Selama hitung mundur ${SOS_COUNTDOWN_SECONDS} detik masih berjalan, ketuk "CANCEL · BATALKAN SOS".`,
      'Saat SOS aktif, lokasi dan Digital Medical ID Anda dibagikan kepada Circle dan penolong terdekat.',
    ],
    tab: 1,
  },
  {
    id: 'pusat-darurat',
    icon: 'phone',
    title: 'Pusat Darurat: 110, 119, 113',
    body: 'Tiga tombol di bawah tombol SOS tersambung langsung ke petugas. Gunakan saat Anda butuh bantuan resmi segera.',
    highlights: [
      'Polisi 110 — gangguan keamanan atau tindak kriminal.',
      'Ambulans 119 — gawat darurat medis dan kebutuhan rumah sakit.',
      'Damkar 113 — kebakaran dan penyelamatan.',
    ],
    tab: 1,
  },
  {
    id: 'widget',
    icon: 'widget',
    title: 'Widget di Layar Utama',
    body: 'Pasang widget BantuWarga di layar utama HP Android supaya tombol SOS bisa dijangkau hanya dengan satu ketukan, tanpa perlu membuka aplikasi lebih dulu.',
    highlights: [
      'Tekan lama area kosong layar utama, pilih "Widget", cari "BantuWarga", lalu seret widget SOS ke layar.',
      'Ketuk widget tersebut untuk langsung membuka SOS.',
    ],
    tab: 2,
  },
];

export type QuickHelpPageId = 'circle-map' | 'sos' | 'profile';

export interface QuickHelpPage {
  title: string;
  subtitle: string;
  points: string[];
}

export const QUICK_HELP_PAGES: Record<QuickHelpPageId, QuickHelpPage> = {
  'circle-map': {
    title: 'Cara Pakai Halaman Peta & Circle',
    subtitle: 'Memantau orang terdekat dalam satu layar',
    points: [
      'Peta menampilkan posisi anggota Circle Anda secara berkala.',
      'Tarik gagang panel di bawah ke atas (atau ketuk) untuk melihat daftar anggota, detail, dan sisa baterai.',
      'Ketuk foto anggota untuk melihat lokasi, status baterai, dan riwayat perjalanannya.',
      'Tombol + di sisi kanan untuk mengundang anggota lain memakai kode undangan.',
    ],
  },
  sos: {
    title: 'Cara Pakai Halaman SOS',
    subtitle: 'Meminta bantuan secepat mungkin',
    points: [
      `Ketuk tombol SOS, atau tahan ${SOS_HOLD_SECONDS} detik sampai cincinnya penuh.`,
      `Hitung mundur ${SOS_COUNTDOWN_SECONDS} detik berjalan sebelum sinyal dikirim. Ketuk "CANCEL · BATALKAN SOS" untuk membatalkan.`,
      'Panggilan cepat Polisi 110, Ambulans 119, dan Damkar 113 tersedia tepat di halaman ini.',
      'Saat SOS aktif, lokasi dan Digital Medical ID Anda dibagikan kepada Circle.',
    ],
  },
  profile: {
    title: 'Cara Pakai Halaman Profil',
    subtitle: 'Menyiapkan data sebelum keadaan darurat',
    points: [
      'Isi Digital Medical ID: golongan darah, alergi, obat rutin, dan kontak darurat.',
      'Tambahkan kontak WhatsApp darurat agar pesan SOS bisa dikirim otomatis.',
      'Atur sensitivitas deteksi benturan dan tema tampilan sesuai kenyamanan Anda.',
      'Pasang widget BantuWarga di layar utama untuk akses SOS satu ketukan.',
    ],
  },
};

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  steps?: string[];
}

/**
 * Langkah memasang Widget BantuWarga di layar utama Android.
 * Dipakai bersama oleh modal pemasangan dan FAQ agar tidak ada dua versi teks.
 */
export const WIDGET_INSTALL_STEPS: string[] = [
  'Tekan lama area kosong di layar utama HP Anda.',
  'Pilih menu "Widget" (di sebagian HP bernama "Alat widget").',
  'Cari "BantuWarga", lalu seret widget "SOS BantuWarga" ke layar utama.',
  'Ketuk widget tersebut untuk langsung membuka SOS.',
];

export const GUIDE_FAQ: FaqItem[] = [
  {
    id: 'beda-sos',
    question: 'Apa bedanya tombol SOS dengan menelepon 110 / 119 / 113?',
    answer:
      'Tombol SOS tidak melakukan panggilan telepon. Tombol ini memberi tahu Circle dan warga di sekitar bahwa Anda butuh bantuan, sekaligus membagikan lokasi serta Digital Medical ID Anda. Untuk bicara langsung dengan petugas, gunakan panggilan cepat 110, 119, atau 113.',
  },
  {
    id: 'batal-countdown',
    question: `Bagaimana cara membatalkan hitung mundur ${SOS_COUNTDOWN_SECONDS} detik?`,
    answer: `Selama angka hitung mundur masih berjalan di layar, ketuk tombol besar "CANCEL · BATALKAN SOS" di bagian bawah. Sinyal darurat tidak akan dikirim dan tidak ada yang diberi tahu.`,
  },
  {
    id: 'tarik-panel',
    question: 'Bagaimana cara menarik panel anggota Circle?',
    answer:
      'Letakkan jari pada gagang kecil di bagian atas panel, lalu geser ke atas. Panel akan berhenti di tiga ukuran: kecil, sedang, dan tinggi. Mengetuk gagangnya juga bisa membuka dan menutup panel.',
  },
  {
    id: 'pasang-widget',
    question: 'Bagaimana menambah widget BantuWarga di layar utama HP Android?',
    answer:
      'Widget membuat tombol SOS bisa dijangkau lebih cepat saat tangan sedang sibuk.',
    steps: WIDGET_INSTALL_STEPS,
  },
];

export interface ReadinessItem {
  id: string;
  label: string;
  hint: string;
}

export const READINESS_CHECKLIST: ReadinessItem[] = [
  {
    id: 'lokasi',
    label: 'Izin Lokasi (GPS) aktif',
    hint: 'Agar posisi Anda bisa dilihat Circle saat dibutuhkan.',
  },
  {
    id: 'notifikasi',
    label: 'Izin Notifikasi aktif',
    hint: 'Supaya peringatan darurat benar-benar muncul di layar HP.',
  },
  {
    id: 'circle',
    label: 'Sudah membuat atau bergabung Circle',
    hint: 'Minimal satu orang terpercaya di dalam Circle Anda.',
  },
  {
    id: 'medical-id',
    label: 'Digital Medical ID terisi',
    hint: 'Golongan darah, alergi, obat rutin, dan kontak darurat.',
  },
  {
    id: 'whatsapp',
    label: 'Kontak WhatsApp darurat ditambahkan',
    hint: 'Pesan SOS bisa dikirim otomatis ke 1–7 orang terpercaya.',
  },
  {
    id: 'widget',
    label: 'Widget BantuWarga terpasang',
    hint: 'Satu ketukan dari layar utama saat panik.',
  },
];

export interface GuidePurposeItem {
  id: string;
  icon: GuideIconKey;
  title: string;
  body: string;
}

export const GUIDE_PURPOSES: GuidePurposeItem[] = [
  {
    id: 'darurat',
    icon: 'sos',
    title: 'Darurat pribadi',
    body: 'Saat Anda butuh pertolongan cepat, tombol SOS mengirim sinyal ke Circle dan warga di sekitar.',
  },
  {
    id: 'pantau',
    icon: 'users',
    title: 'Memantau keselamatan Circle',
    body: 'Lihat posisi dan sisa baterai anggota keluarga atau teman yang Anda percaya.',
  },
  {
    id: 'radius',
    icon: 'bell',
    title: 'Membantu warga sekitar',
    body: 'Jika ada warga lain dalam radius 300 meter memicu SOS, Anda akan diberi tahu.',
  },
  {
    id: 'medis',
    icon: 'heart',
    title: 'Digital Medical ID',
    body: 'Simpan golongan darah, alergi, dan kontak darurat agar penolong tahu kondisi Anda.',
  },
];
