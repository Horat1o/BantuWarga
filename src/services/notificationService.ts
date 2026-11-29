import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  type Channel,
} from '@capacitor/local-notifications';

/**
 * Pengiriman notifikasi sistem BantuWarga.
 *
 * Di perangkat Android memakai @capacitor/local-notifications (butuh izin
 * POST_NOTIFICATIONS pada Android 13+ dan sebuah notification channel). Di web
 * jatuh kembali ke Notification API seperti sebelumnya.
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
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  if (display === 'unsupported') return 'unsupported';
  return 'prompt';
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
      await LocalNotifications.createChannel(ALERT_CHANNEL);
      this.channelReady = true;
    } catch {
      // Abaikan: channel mungkin sudah ada atau platform tidak mendukung.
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
    if (state !== 'prompt') return false;
    if (!isNativePlatform()) return false;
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
    this.lastNotifiedAt.set(key, now);

    if (isNativePlatform()) {
      const permitted = await this.ensurePermissionForDelivery();
      if (!permitted) return;
      await this.ensureChannel();
      try {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: toNotificationId(key),
              title: params.title,
              body: params.body,
              channelId: CHANNEL_ID,
              group: NOTIFICATION_GROUP,
              autoCancel: true,
              // Notifikasi darurat harus langsung tampil; jangan menunggu izin
              // exact alarm (Android 12+) yang bisa membuka layar pengaturan.
              isExactNotification: false,
              extra: params.extra,
            },
          ],
        });
      } catch {
        // Abaikan bila izin belum diberikan atau penjadwalan gagal.
      }
      return;
    }

    try {
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        new Notification(params.title, {
          body: params.body,
          tag: key,
        });
      }
    } catch {
      // Abaikan jika Notification API diblokir di lingkungan iFrame/WebView.
    }
  }
}

export const notificationService = new NotificationService();
