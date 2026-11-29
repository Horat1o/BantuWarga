import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Jembatan ke plugin native BantuWarga (layanan lokasi latar belakang).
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

interface BantuWargaBackgroundPlugin {
  start(): Promise<BackgroundLocationStartResult>;
  stop(): Promise<void>;
  isRunning(): Promise<{ running: boolean }>;
  openBatteryOptimizationSettings(): Promise<void>;
  addListener(
    eventName: 'location',
    listenerFunc: (data: NativeLocationUpdate) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const nativePlugin = registerPlugin<BantuWargaBackgroundPlugin>(
  'BantuWargaBackground',
);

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

  /** Membuka layar pengaturan optimasi baterai agar Android tidak mematikan layanan. */
  async openBatteryOptimizationSettings(): Promise<void> {
    if (!isNativePlatform()) return;
    await nativePlugin.openBatteryOptimizationSettings();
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
