import {
  normalizeBatteryRatioToPercent,
  type BatterySnapshot,
} from '../utils/batteryHelpers';

export interface BatteryManagerLike extends EventTarget {
  readonly charging: boolean;
  readonly level: number;
}

interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<BatteryManagerLike>;
}

type BatteryListener = (snapshot: BatterySnapshot) => void;

const UNSUPPORTED_SNAPSHOT: BatterySnapshot = {
  supported: false,
  level: null,
  isCharging: false,
};

export class BatteryStatusService {
  private listeners = new Set<BatteryListener>();
  private currentSnapshot: BatterySnapshot = UNSUPPORTED_SNAPSHOT;
  private batteryManager: BatteryManagerLike | null = null;
  private initPromise: Promise<BatterySnapshot> | null = null;
  private boundHandleChange: (() => void) | null = null;

  get snapshot(): BatterySnapshot {
    return this.currentSnapshot;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.currentSnapshot);
    }
  }

  private updateFromManager(manager: BatteryManagerLike): BatterySnapshot {
    const next: BatterySnapshot = {
      supported: true,
      level: normalizeBatteryRatioToPercent(manager.level),
      isCharging: Boolean(manager.charging),
    };
    this.currentSnapshot = next;
    this.emit();
    return next;
  }

  async initialize(): Promise<BatterySnapshot> {
    if (this.batteryManager) {
      return this.updateFromManager(this.batteryManager);
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      if (typeof navigator === 'undefined') {
        this.currentSnapshot = UNSUPPORTED_SNAPSHOT;
        return this.currentSnapshot;
      }

      const nav = navigator as NavigatorWithBattery;
      if (typeof nav.getBattery !== 'function') {
        this.currentSnapshot = UNSUPPORTED_SNAPSHOT;
        this.emit();
        return this.currentSnapshot;
      }

      try {
        const manager = await nav.getBattery();
        this.batteryManager = manager;
        this.boundHandleChange = () => {
          this.updateFromManager(manager);
        };
        manager.addEventListener('levelchange', this.boundHandleChange);
        manager.addEventListener('chargingchange', this.boundHandleChange);
        return this.updateFromManager(manager);
      } catch {
        this.currentSnapshot = UNSUPPORTED_SNAPSHOT;
        this.emit();
        return this.currentSnapshot;
      }
    })();

    return this.initPromise;
  }

  async readOnce(): Promise<BatterySnapshot> {
    if (this.batteryManager) {
      return {
        supported: true,
        level: normalizeBatteryRatioToPercent(this.batteryManager.level),
        isCharging: Boolean(this.batteryManager.charging),
      };
    }
    return this.initialize();
  }

  subscribe(listener: BatteryListener): () => void {
    this.listeners.add(listener);
    listener(this.currentSnapshot);
    void this.initialize();

    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.dispose();
      }
    };
  }

  dispose(): void {
    if (this.batteryManager && this.boundHandleChange) {
      this.batteryManager.removeEventListener(
        'levelchange',
        this.boundHandleChange,
      );
      this.batteryManager.removeEventListener(
        'chargingchange',
        this.boundHandleChange,
      );
    }
    this.batteryManager = null;
    this.boundHandleChange = null;
    this.initPromise = null;
  }
}

export const batteryStatusService = new BatteryStatusService();
