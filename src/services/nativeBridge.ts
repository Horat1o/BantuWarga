import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Jembatan ke plugin native BantuWargaGuard.
 *
 * Plugin yang sama didaftarkan di dua platform:
 * - Android: `BantuWargaGuardPlugin` + `BantuWargaGuardService` (Foreground Service).
 * - iOS: `BantuWargaGuardPlugin.swift` + `BantuWargaBridgeViewController` (CoreLocation
 *   latar belakang + CoreMotion + notifikasi lokal).
 *
 * Di web `isAvailable()` bernilai false sehingga semua fitur memakai jalur
 * Capacitor resmi (Haptics, LocalNotifications, App) dan Geolocation API.
 */

export type NativeGuardPlatform = 'android' | 'ios' | 'web';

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
  /**
   * True bila BantuWarga belum dikecualikan dari optimasi baterai.
   * Di iOS selalu false karena iOS tidak memiliki optimasi baterai ala Android.
   */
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

function detectPlatform(): NativeGuardPlatform {
  try {
    const platform = Capacitor.getPlatform();
    if (platform === 'android') return 'android';
    if (platform === 'ios') return 'ios';
    return 'web';
  } catch {
    return 'web';
  }
}

function isNativePlatform(): boolean {
  const platform = detectPlatform();
  return platform === 'android' || platform === 'ios';
}

export const nativeBridge = {
  /** Platform tempat plugin Guard terpasang: `android`, `ios`, atau `web`. */
  getPlatform(): NativeGuardPlatform {
    return detectPlatform();
  },

  isAvailable(): boolean {
    return isNativePlatform();
  },

  isAndroidNative(): boolean {
    return detectPlatform() === 'android';
  },

  isIosNative(): boolean {
    return detectPlatform() === 'ios';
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

  /** Dialog sistem pengecualian optimasi baterai (khusus Android). */
  async requestIgnoreBatteryOptimizations(): Promise<boolean> {
    if (detectPlatform() !== 'android') return false;
    const result = await nativePlugin.requestIgnoreBatteryOptimizations();
    return Boolean(result.requested);
  },

  /**
   * Membuka layar pengaturan baterai.
   * Di iOS dipetakan ke pengaturan aplikasi (lokasi & Background App Refresh).
   */
  async openBatteryOptimizationSettings(): Promise<void> {
    if (detectPlatform() === 'android') {
      await nativePlugin.openBatteryOptimizationSettings();
      return;
    }
    if (detectPlatform() === 'ios') {
      await nativePlugin.openAppSettings();
    }
  },

  /** Membuka halaman izin aplikasi (lokasi "sepanjang waktu" / "Always"). */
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

  /** Sinkronkan pengaturan deteksi benturan ke pemantauan native. */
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
