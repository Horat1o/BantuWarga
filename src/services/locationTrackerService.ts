import {
  classifyGeolocationError,
  type ClassifiedGeolocationError,
} from '../utils/firebaseHelpers';
import { batteryStatusService } from './batteryStatusService';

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

export class LocationTrackerService {
  private watchId: number | null = null;
  private isRunning = false;
  private lastEmergency: boolean | null = null;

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

  async startTracking(params: {
    isEmergency: boolean;
    onTelemetryChanged: (snapshot: DeviceTelemetrySnapshot) => void;
    onError?: (error: ClassifiedGeolocationError) => void;
  }): Promise<void> {
    if (this.isRunning && this.lastEmergency === params.isEmergency) {
      return;
    }

    this.stopTracking();

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      params.onError?.({
        kind: 'unsupported',
        title: 'Browser tidak mendukung GPS',
        message:
          'Perangkat atau browser ini tidak mendukung Geolocation API.',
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

  stopTracking(): void {
    this.isRunning = false;
    this.lastEmergency = null;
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
