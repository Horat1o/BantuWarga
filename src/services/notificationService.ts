import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  type Channel,
  type LocalNotificationSchema,
} from '@capacitor/local-notifications';

/**
 * Pengiriman notifikasi sistem BantuWarga.
 *
 * Di perangkat Android memakai @capacitor/local-notifications (butuh izin
 * POST_NOTIFICATIONS pada Android 13+ dan sebuah notification channel). Di web
 * jatuh kembali ke Notification API seperti sebelumnya.
 *
 * ROUTING TAP NOTIFIKASI (di mana ketukan notifikasi diarahkan):
 * - Notifikasi benturan native TIDAK dikirim lewat service ini. Android
 *   (BantuWargaGuardService.postImpactNotification, PendingIntent ACTION_VIEW)
 *   dan iOS (BantuWargaGuardPlugin.scheduleImpactNotification + AppDelegate
 *   sebagai UNUserNotificationCenterDelegate) mem-posting sendiri dengan deep
 *   link `bantuwarga://open/?sos=1&source=fall`.
 * - Deep link tersebut dibaca `src/App.tsx` lewat listener `appUrlOpen` /
 *   `getLaunchUrl` Capacitor dan diarahkan ke hitung mundur SOS dengan sumber
 *   `SosTriggerSource.fallDetector` (lihat handleUrl di App.tsx).
 * - Notifikasi lokal dari service ini (SOS Circle, anggota baru, baterai
 *   kritis) tidak memasang payload deep link: di Capacitor Android, ketukan
 *   notifikasi lokal membuka aplikasi secara default (content intent ke
 *   MainActivity). Bila kelak butuh routing khusus per jenis notifikasi,
 *   daftarkan listener `localNotificationActionPerformed` di sini — jangan
 *   menambahkan logika tap baru ke App.tsx.
 */

export type NotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'unsupported';

export type AppNotificationKind =
  /** SOS warga lain dalam radius 300 m. */
  | 'community-300m'
  /** Anggota Circle memicu SOS. */
  | 'circle-sos'
  /** Anggota baru bergabung ke Circle. */
  | 'circle-member'
  /** Baterai anggota Circle kritis (<15%). */
  | 'circle-battery';

export interface AppNotificationParams {
  kind: AppNotificationKind;
  title: string;
  body: string;
  /** Kunci dedup; notifikasi dengan kunci sama dalam jendela waktu dilewati. */
  dedupeKey?: string;
  /** Jendela dedup dalam milidetik (default 60 detik). */
  dedupeWindowMs?: number;
  /** Data tambahan yang dibawa ke handler tap notifikasi. */
  extra?: Record<string, unknown>;
}

const CHANNEL_ID = 'bantuwarga-alerts-v2';
const NOTIFICATION_GROUP = 'bantuwarga-alerts';
const DEFAULT_DEDUPE_WINDOW_MS = 60_000;

const ALERT_CHANNEL: Channel = {
  id: CHANNEL_ID,
  name: 'Peringatan Darurat BantuWarga',
  description:
    'SOS warga sekitar, insiden Circle, anggota baru, dan peringatan baterai kritis',
  importance: 5,
  visibility: 1,
  vibration: true,
  lights: true,
  lightColor: '#DC2626',
  // Suara kustom dari res/raw/bantuwarga_alert.wav. Channel lama tanpa suara
  // tidak bisa diubah lagi oleh Android, karena itu id channel dinaikkan.
  // JANGAN mengubah nilai 'bantuwarga_alert' maupun CHANNEL_ID: channel
  // Android immutable setelah dibuat (mengubah suara/konfigurasi butuh id
  // channel baru + migrasi seluruh pengguna). File suaranya wajib tetap ada
  // di res/raw/bantuwarga_alert.wav.
  sound: 'bantuwarga_alert',
};

/** Ubah kunci dedup menjadi id numerik stabil untuk notifikasi native. */
function toNotificationId(key: string): number {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 2_000_000_000;
}

function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function mapNativePermission(
  display: string | undefined,
): NotificationPermissionState {
  // Pertahanan: nilai `display` native apa pun yang tidak dikenal (termasuk
  // 'prompt-with-rationale' dari Capacitor atau nilai baru di versi mendatang)
  // dipetakan ke 'prompt' supaya izin masih bisa diminta.
  switch (display) {
    case 'granted':
      return 'granted';
    case 'denied':
      return 'denied';
    case 'unsupported':
      return 'unsupported';
    default:
      return 'prompt';
  }
}

export class NotificationService {
  private channelReady = false;
  private lastNotifiedAt = new Map<string, number>();

  async getPermissionState(): Promise<NotificationPermissionState> {
    if (isNativePlatform()) {
      try {
        const status = await LocalNotifications.checkPermissions();
        return mapNativePermission(status.display);
      } catch {
        return 'unsupported';
      }
    }
    if (typeof Notification === 'undefined') return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    return 'prompt';
  }

  /**
   * Periksa ulang izin notifikasi langsung dari OS. Service ini tidak
   * menyimpan cache izin (setiap panggilan membaca status terbaru), jadi
   * hasilnya selalu segar; method ini disediakan sebagai API eksplisit untuk
   * pemanggil seperti wizard izin / halaman Profil, mis. setelah pengguna
   * kembali dari layar Pengaturan aplikasi.
   */
  async refreshPermissionState(): Promise<NotificationPermissionState> {
    return this.getPermissionState();
  }

  async requestPermission(): Promise<NotificationPermissionState> {
    if (isNativePlatform()) {
      try {
        const status = await LocalNotifications.requestPermissions();
        return mapNativePermission(status.display);
      } catch {
        return 'denied';
      }
    }
    if (typeof Notification === 'undefined') return 'unsupported';
    try {
      const result = await Notification.requestPermission();
      return result === 'granted'
        ? 'granted'
        : result === 'denied'
          ? 'denied'
          : 'prompt';
    } catch {
      return 'denied';
    }
  }

  /** Minta izin notifikasi bila statusnya masih "prompt". */
  async ensurePermission(): Promise<NotificationPermissionState> {
    const current = await this.getPermissionState();
    if (current !== 'prompt') return current;
    return this.requestPermission();
  }

  /** Channel wajib dibuat sekali sebelum notifikasi Android bisa muncul. */
  private async ensureChannel(): Promise<void> {
    if (!isNativePlatform() || this.channelReady) return;
    try {
      // createChannel idempoten: bila channel sudah ada, panggilan sukses
      // tanpa mengubah apa pun (channel Android immutable setelah dibuat).
      await LocalNotifications.createChannel(ALERT_CHANNEL);
      this.channelReady = true;
    } catch (error) {
      // Kegagalan sungguhan (bukan "channel sudah ada"): jangan tandai ready
      // supaya notify() berikutnya mencoba membuat ulang channel.
      this.channelReady = false;
      console.warn(
        `[BantuWarga] Gagal membuat channel notifikasi "${CHANNEL_ID}":`,
        error,
      );
    }
  }

  /**
   * Pastikan izin tersedia sebelum mengirim. Di Android izin diminta sekali
   * secara otomatis saat peringatan pertama perlu dikirim (Android 13+).
   * Di web, permintaan otomatis tidak dilakukan karena butuh gestur pengguna.
   */
  private async ensurePermissionForDelivery(): Promise<boolean> {
    const state = await this.getPermissionState();
    if (state === 'granted') return true;
    // 'denied' / 'unsupported': JANGAN meminta izin lagi. OS hanya mengizinkan
    // satu prompt per aplikasi; memanggil requestPermission pada status ini
    // tidak memunculkan dialog kedua dan bisa membingungkan alur darurat.
    // Pengguna harus membuka Pengaturan aplikasi.
    if (state !== 'prompt') return false;
    // Web: tidak boleh meminta izin otomatis tanpa gestur pengguna.
    if (!isNativePlatform()) return false;
    // Native dengan status 'prompt': minta izin tepat satu kali (Android 13+
    // dan iOS). Ini satu-satunya jalur yang boleh memicu dialog izin.
    const next = await this.requestPermission();
    return next === 'granted';
  }

  /**
   * Kirim notifikasi sistem. Tidak pernah melempar error agar alur darurat
   * tidak terganggu bila izin ditolak atau plugin tidak tersedia.
   */
  async notify(params: AppNotificationParams): Promise<void> {
    const key = params.dedupeKey ?? params.kind;
    const windowMs = params.dedupeWindowMs ?? DEFAULT_DEDUPE_WINDOW_MS;
    const now = Date.now();
    const last = this.lastNotifiedAt.get(key);
    if (last !== undefined && now - last < windowMs) {
      return;
    }
    // Timestamp dedup dicatat SEBELUM penjadwalan, bukan setelah sukses.
    // Pilihan disengaja: bila pengiriman gagal (izin/plugin bermasalah),
    // percobaan berulang dari snapshot Firestore tetap ter-throttle sehingga
    // tidak menyemprot spam notifikasi.
    this.lastNotifiedAt.set(key, now);

    if (isNativePlatform()) {
      const permitted = await this.ensurePermissionForDelivery();
      if (!permitted) return;
      await this.ensureChannel();

      const notification: LocalNotificationSchema = {
        id: toNotificationId(key),
        title: params.title,
        body: params.body,
        channelId: CHANNEL_ID,
        group: NOTIFICATION_GROUP,
        // Bukan ringkasan grup: setiap peringatan tampil sendiri-sendiri.
        groupSummary: false,
        // iOS: false = notifikasi tetap boleh tampil saat aplikasi di depan.
        silent: false,
        autoCancel: true,
        // Notifikasi darurat harus langsung tampil; jangan menunggu izin
        // exact alarm (Android 12+) yang bisa membuka layar pengaturan.
        isExactNotification: false,
        // Tunda ~350 ms lalu tampilkan: tanpa izin exact alarm, alarm inexact
        // boleh tertunda oleh sistem, tapi jeda kecil membuat notifikasi
        // muncul segera dan andal tanpa dialog pengaturan tambahan.
        schedule: { at: new Date(Date.now() + 350) },
        extra: params.extra,
      };

      try {
        await LocalNotifications.schedule({ notifications: [notification] });
      } catch (firstError) {
        // Penjadwalan bisa gagal bila channel belum terdaftar (mis. data
        // aplikasi baru dihapus) atau plugin belum siap. Pastikan channel
        // (ensureChannel mencoba ulang bila sebelumnya gagal), lalu coba
        // sekali lagi sebelum menyerah.
        await this.ensureChannel();
        try {
          await LocalNotifications.schedule({ notifications: [notification] });
        } catch (secondError) {
          console.warn(
            '[BantuWarga] Gagal menjadwalkan notifikasi lokal:',
            secondError,
          );
        }
      }
      return;
    }

    try {
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        // Bila permission masih 'default', sengaja TIDAK meminta izin
        // otomatis: browser mewajibkan gestur pengguna (ditangani wizard izin).
        new Notification(params.title, {
          body: params.body,
          tag: key,
          // Ikon opsional dari public/apple-touch-icon.png; browser yang
          // tidak mendukung opsi ini akan mengabaikannya.
          icon: '/apple-touch-icon.png',
        });
      }
    } catch {
      // Abaikan jika Notification API diblokir di lingkungan iFrame/WebView.
    }
  }
}

export const notificationService = new NotificationService();
