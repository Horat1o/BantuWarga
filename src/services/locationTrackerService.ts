import {
  classifyGeolocationError,
  type ClassifiedGeolocationError,
} from '../utils/firebaseHelpers';
import { batteryStatusService } from './batteryStatusService';
import { nativeBridge, type NativeLocationUpdate } from './nativeBridge';

export interface DevicePosition {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number;
}

export interface DeviceTelemetrySnapshot {
  position: DevicePosition;
  batteryLevel: number | null;
  isCharging: boolean;
}

export type GeolocationResult =
  | { ok: true; position: DevicePosition }
  | { ok: false; error: ClassifiedGeolocationError };

interface TrackingParams {
  isEmergency: boolean;
  onTelemetryChanged: (snapshot: DeviceTelemetrySnapshot) => void;
  onError?: (error: ClassifiedGeolocationError) => void;
}

/**
 * Pelacakan lokasi perangkat.
 *
 * Di Android, pemantauan dilakukan oleh layanan latar belakang native
 * (Foreground Service) sehingga posisi tetap terkirim saat layar mati atau
 * aplikasi di latar belakang. Di iOS, plugin `BantuWargaGuard` yang sama
 * memakai `CLLocationManager` dengan `allowsBackgroundLocationUpdates`, jadi
 * alur `startTracking` tetap menerima pembaruan lokasi lewat event native.
 * Di web, fallback memakai Geolocation API biasa.
 */
export class LocationTrackerService {
  private watchId: number | null = null;
  private isRunning = false;
  private lastEmergency: boolean | null = null;
  private nativeRemoveListener: (() => void) | null = null;
  private nativeRunning = false;
  private backgroundPermissionGranted = false;

  async getPermissionState(): Promise<'granted' | 'prompt' | 'denied' | 'unsupported'> {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return 'unsupported';
    }
    try {
      if ('permissions' in navigator && navigator.permissions?.query) {
        const status = await navigator.permissions.query({
          name: 'geolocation' as PermissionName,
        });
        if (status.state === 'granted') return 'granted';
        if (status.state === 'denied') return 'denied';
        return 'prompt';
      }
      return 'prompt';
    } catch {
      return 'prompt';
    }
  }

  async ensurePermission(): Promise<boolean> {
    const state = await this.getPermissionState();
    return state !== 'denied' && state !== 'unsupported';
  }

  async readBatteryStatus(): Promise<{ level: number | null; isCharging: boolean }> {
    const snapshot = await batteryStatusService.readOnce();
    return {
      level: snapshot.level,
      isCharging: snapshot.isCharging,
    };
  }

  /** True bila layanan lokasi latar belakang native sedang aktif. */
  get isBackgroundTrackingActive(): boolean {
    return this.nativeRunning;
  }

  /** True bila pengguna memberi izin lokasi "sepanjang waktu". */
  get hasBackgroundPermission(): boolean {
    return this.backgroundPermissionGranted;
  }

  async getCurrentPositionWithResult(): Promise<GeolocationResult> {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return {
        ok: false,
        error: {
          kind: 'unsupported',
          title: 'Browser tidak mendukung GPS',
          message:
            'Perangkat atau browser ini tidak menyediakan fitur Geolocation API.',
        },
      };
    }

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            ok: true,
            position: {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy ?? 10,
              speed: pos.coords.speed ?? 0,
            },
          });
        },
        (err) => {
          resolve({
            ok: false,
            error: classifyGeolocationError(err),
          });
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 10000,
        },
      );
    });
  }

  async getCurrentPositionSafe(): Promise<DevicePosition | null> {
    const res = await this.getCurrentPositionWithResult();
    return res.ok ? res.position : null;
  }

  async startTracking(params: TrackingParams): Promise<void> {
    if (this.isRunning && this.lastEmergency === params.isEmergency) {
      return;
    }

    this.stopTracking();

    if (nativeBridge.isAvailable()) {
      const started = await this.startNativeTracking(params);
      if (started) return;
      // Gagal memakai layanan native: jatuh ke pelacakan browser.
    }

    this.startWebTracking(params);
  }

  /** Pelacakan lewat plugin Guard native (Android Foreground Service / iOS CoreLocation). */
  private async startNativeTracking(params: TrackingParams): Promise<boolean> {
    try {
      const result = await nativeBridge.startBackgroundLocation();
      if (!result.started) {
        return false;
      }
      this.backgroundPermissionGranted = Boolean(result.backgroundPermission);

      const remove = await nativeBridge.addLocationListener((update) => {
        if (!this.isRunning && !this.nativeRunning) return;
        void this.handleNativeUpdate(update, params);
      });
      this.nativeRemoveListener = remove;
      this.nativeRunning = true;
      this.isRunning = true;
      this.lastEmergency = params.isEmergency;

      if (!this.backgroundPermissionGranted) {
        console.warn(
          '[BantuWarga] Izin lokasi "sepanjang waktu" belum aktif; pembaruan lokasi hanya berjalan saat aplikasi dipakai.',
        );
      }
      return true;
    } catch (error) {
      console.warn(
        '[BantuWarga] Layanan lokasi latar belakang gagal dimulai, memakai pelacakan biasa:',
        error,
      );
      return false;
    }
  }

  private async handleNativeUpdate(
    update: NativeLocationUpdate,
    params: TrackingParams,
  ): Promise<void> {
    const battery = await this.readBatteryStatus();
    params.onTelemetryChanged({
      position: {
        latitude: update.latitude,
        longitude: update.longitude,
        accuracy: update.accuracy ?? 10,
        speed: update.speed ?? 0,
      },
      batteryLevel: battery.level,
      isCharging: battery.isCharging,
    });
  }

  /** Fallback web: `navigator.geolocation.watchPosition`. */
  private startWebTracking(params: TrackingParams): void {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      params.onError?.({
        kind: 'unsupported',
        title: 'Browser tidak mendukung GPS',
        message:
          'Perangkat atau browser ini tidak menyediakan fitur Geolocation API.',
      });
      return;
    }

    this.lastEmergency = params.isEmergency;
    this.isRunning = true;

    this.watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const battery = await this.readBatteryStatus();
        params.onTelemetryChanged({
          position: {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 10,
            speed: pos.coords.speed ?? 0,
          },
          batteryLevel: battery.level,
          isCharging: battery.isCharging,
        });
      },
      (err) => {
        this.isRunning = false;
        params.onError?.(classifyGeolocationError(err));
      },
      {
        enableHighAccuracy: true,
        timeout: params.isEmergency ? 6000 : 12000,
        maximumAge: params.isEmergency ? 0 : 10000,
      },
    );
  }

  /**
   * Hentikan pelacakan.
   *
   * @param options.keepNativeRunning biarkan Foreground Service tetap hidup
   *   (dipakai saat pengguna mengaktifkan berbagi lokasi 24/7, agar posisi
   *   tetap terkirim walau aplikasi ditutup).
   */
  stopTracking(options?: { keepNativeRunning?: boolean }): void {
    const keepNativeRunning = options?.keepNativeRunning ?? false;

    this.isRunning = false;
    this.lastEmergency = null;

    if (this.nativeRemoveListener) {
      this.nativeRemoveListener();
      this.nativeRemoveListener = null;
    }

    if (this.nativeRunning) {
      this.nativeRunning = false;
      if (!keepNativeRunning) {
        void nativeBridge.stopBackgroundLocation().catch((error) => {
          console.warn(
            '[BantuWarga] Gagal menghentikan layanan lokasi latar belakang:',
            error,
          );
        });
      }
    }

    if (
      this.watchId !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }
}

export const locationTrackerService = new LocationTrackerService();
