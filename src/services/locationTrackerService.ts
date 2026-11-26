export interface DevicePosition {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number;
}

export interface DeviceTelemetrySnapshot {
  position: DevicePosition;
  batteryLevel: number;
  isCharging: boolean;
}

interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<{
    level: number;
    charging: boolean;
  }>;
}

export class LocationTrackerService {
  private watchId: number | null = null;
  private isRunning = false;
  private lastEmergency: boolean | null = null;

  async ensurePermission(): Promise<boolean> {
    if (!('geolocation' in navigator)) return false;

    try {
      if ('permissions' in navigator && navigator.permissions?.query) {
        const status = await navigator.permissions.query({
          name: 'geolocation' as PermissionName,
        });
        if (status.state === 'denied') return false;
      }
      return true;
    } catch {
      return true;
    }
  }

  async readBatteryStatus(): Promise<{ level: number; isCharging: boolean }> {
    try {
      const nav = navigator as NavigatorWithBattery;
      if (typeof nav.getBattery === 'function') {
        const battery = await nav.getBattery();
        return {
          level: Math.round(battery.level * 100),
          isCharging: battery.charging,
        };
      }
    } catch {
      // Abaikan jika Battery API tidak tersedia pada browser.
    }
    return { level: 85, isCharging: false };
  }

  async getCurrentPositionSafe(): Promise<DevicePosition | null> {
    if (!('geolocation' in navigator)) return null;

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 10,
            speed: pos.coords.speed ?? 0,
          });
        },
        () => resolve(null),
        {
          enableHighAccuracy: true,
          timeout: 6000,
          maximumAge: 15000,
        },
      );
    });
  }

  async startTracking(params: {
    isEmergency: boolean;
    onTelemetryChanged: (snapshot: DeviceTelemetrySnapshot) => void;
    onError?: (errorMessage: string) => void;
  }): Promise<void> {
    if (this.isRunning && this.lastEmergency === params.isEmergency) {
      return;
    }

    this.stopTracking();

    if (!('geolocation' in navigator)) {
      params.onError?.('Geolocation browser tidak tersedia.');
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
        params.onError?.(err.message || 'Izin lokasi ditolak atau tidak tersedia.');
      },
      {
        enableHighAccuracy: true,
        timeout: params.isEmergency ? 5000 : 10000,
        maximumAge: params.isEmergency ? 0 : 10000,
      },
    );
  }

  stopTracking(): void {
    this.isRunning = false;
    this.lastEmergency = null;
    if (this.watchId !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }
}

export const locationTrackerService = new LocationTrackerService();
