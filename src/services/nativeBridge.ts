import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Jembatan ke plugin native BantuWargaGuard (khusus Android).
 *
 * Di iOS dan web plugin ini tidak terdaftar, jadi `isAvailable()` hanya true
 * untuk Android. Semua fitur di iOS memakai jalur web + plugin Capacitor resmi
 * (Haptics, LocalNotifications, App).
 */

export interface NativeLocationUpdate {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number;
  timestamp: number;
}

export interface BackgroundLocationStartResult {
  started: boolean;
  /** True bila izin "Izinkan sepanjang waktu" sudah diberikan. */
  backgroundPermission: boolean;
}

export interface NativePermissionStatus {
  location: boolean;
  backgroundLocation: boolean;
  /** True bila BantuWarga belum dikecualikan dari optimasi baterai. */
  batteryOptimized: boolean;
  running: boolean;
}

export interface NativeImpactResult {
  detected: boolean;
  /** Usia kejadian dalam milidetik; -1 bila tidak ada. */
  ageMs: number;
}

interface BantuWargaGuardPlugin {
  start(): Promise<BackgroundLocationStartResult>;
  stop(): Promise<void>;
  isRunning(): Promise<{ running: boolean }>;
  requestForegroundLocation(): Promise<{ granted: boolean }>;
  requestBackgroundLocation(): Promise<{ granted: boolean }>;
  getPermissionStatus(): Promise<NativePermissionStatus>;
  requestIgnoreBatteryOptimizations(): Promise<{ requested: boolean }>;
  openBatteryOptimizationSettings(): Promise<void>;
  openAppSettings(): Promise<void>;
  setFallDetection(options: {
    enabled: boolean;
    sensitivityG: number;
  }): Promise<{ enabled: boolean }>;
  consumePendingImpact(): Promise<NativeImpactResult>;
  addListener(
    eventName: 'location' | 'impact',
    listenerFunc: (data: NativeLocationUpdate | { timestamp: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const nativePlugin = registerPlugin<BantuWargaGuardPlugin>('BantuWargaGuard');

function isNativePlatform(): boolean {
  try {
    // Plugin Guard hanya didaftarkan di MainActivity (Android).
    return Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export const nativeBridge = {
  isAvailable(): boolean {
    return isNativePlatform();
  },

  async startBackgroundLocation(): Promise<BackgroundLocationStartResult> {
    if (!isNativePlatform()) {
      return { started: false, backgroundPermission: false };
    }
    return nativePlugin.start();
  },

  async stopBackgroundLocation(): Promise<void> {
    if (!isNativePlatform()) return;
    await nativePlugin.stop();
  },

  async isBackgroundLocationRunning(): Promise<boolean> {
    if (!isNativePlatform()) return false;
    const result = await nativePlugin.isRunning();
    return Boolean(result.running);
  },

  /** Minta izin lokasi depan saja (langkah 1 wizard). */
  async requestForegroundLocation(): Promise<boolean> {
    if (!isNativePlatform()) return false;
    const result = await nativePlugin.requestForegroundLocation();
    return Boolean(result.granted);
  },

  /** Minta izin lokasi "sepanjang waktu" (langkah 2 wizard). */
  async requestBackgroundLocation(): Promise<boolean> {
    if (!isNativePlatform()) return false;
    const result = await nativePlugin.requestBackgroundLocation();
    return Boolean(result.granted);
  },

  async getPermissionStatus(): Promise<NativePermissionStatus | null> {
    if (!isNativePlatform()) return null;
    return nativePlugin.getPermissionStatus();
  },

  /** Dialog sistem pengecualian optimasi baterai (langkah 4 wizard). */
  async requestIgnoreBatteryOptimizations(): Promise<boolean> {
    if (!isNativePlatform()) return false;
    const result = await nativePlugin.requestIgnoreBatteryOptimizations();
    return Boolean(result.requested);
  },

  /** Membuka layar pengaturan baterai (cadangan bila dialog tidak muncul). */
  async openBatteryOptimizationSettings(): Promise<void> {
    if (!isNativePlatform()) return;
    await nativePlugin.openBatteryOptimizationSettings();
  },

  /** Membuka halaman izin aplikasi (untuk lokasi "sepanjang waktu"). */
  async openAppSettings(): Promise<void> {
    if (!isNativePlatform()) return;
    await nativePlugin.openAppSettings();
  },

  async addLocationListener(
    callback: (data: NativeLocationUpdate) => void,
  ): Promise<(() => void) | null> {
    if (!isNativePlatform()) return null;
    const handle = await nativePlugin.addListener('location', (data) => {
      callback(data as NativeLocationUpdate);
    });
    return () => {
      void handle.remove();
    };
  },

  /** Sinkronkan pengaturan deteksi benturan ke layanan latar belakang. */
  async setFallDetection(options: {
    enabled: boolean;
    sensitivityG: number;
  }): Promise<void> {
    if (!isNativePlatform()) return;
    await nativePlugin.setFallDetection(options);
  },

  /** Ambil benturan yang terjadi saat aplikasi tertutup (sekali pakai). */
  async consumePendingImpact(): Promise<NativeImpactResult> {
    if (!isNativePlatform()) return { detected: false, ageMs: -1 };
    return nativePlugin.consumePendingImpact();
  },

  /** Dengarkan benturan yang terdeteksi saat aplikasi masih hidup. */
  async addImpactListener(
    callback: (timestampMs: number) => void,
  ): Promise<(() => void) | null> {
    if (!isNativePlatform()) return null;
    const handle = await nativePlugin.addListener('impact', (data) => {
      callback((data as { timestamp: number }).timestamp);
    });
    return () => {
      void handle.remove();
    };
  },
};
