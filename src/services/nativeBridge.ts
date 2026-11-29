import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Jembatan ke plugin native BantuWargaGuard (izin lokasi, optimasi baterai, dan
 * layanan lokasi latar belakang).
 *
 * Plugin ini hanya ada di build Android. Di web semua pemanggilan akan
 * ditolak oleh Capacitor, jadi setiap pemakaian wajib lewat `isAvailable()`.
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
  addListener(
    eventName: 'location',
    listenerFunc: (data: NativeLocationUpdate) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const nativePlugin = registerPlugin<BantuWargaGuardPlugin>('BantuWargaGuard');

function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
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
    const handle = await nativePlugin.addListener('location', callback);
    return () => {
      void handle.remove();
    };
  },
};
