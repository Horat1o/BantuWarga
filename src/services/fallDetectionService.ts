import {
  computeGForce,
  shouldTriggerFallImpact,
} from '../utils/circleHelpers';
import {
  classifyImpactLevel,
  type ImpactLevel,
} from '../utils/impactHelpers';

const MOTION_THROTTLE_MS = 120;

interface DeviceMotionPermissionStatic {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export class FallDetectionService {
  private motionHandler: ((event: DeviceMotionEvent) => void) | null = null;
  private lastTriggerAtMs: number | null = null;
  private lastSampleAtMs = 0;
  private sensitivityG = 2.8;
  private enabled = true;

  configure(params: { enabled: boolean; sensitivityG: number }): void {
    this.enabled = params.enabled;
    this.sensitivityG = Math.min(4.5, Math.max(1.8, params.sensitivityG));
  }

  async requestMotionPermissionIfNeeded(): Promise<boolean> {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      return false;
    }
    const ctor = window.DeviceMotionEvent as unknown as DeviceMotionPermissionStatic;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const res = await ctor.requestPermission();
        return res === 'granted';
      } catch {
        return false;
      }
    }
    return true;
  }

  startListening(
    onImpactDetected: (level: ImpactLevel) => void,
    onImpactSample?: (level: ImpactLevel) => void,
  ): void {
    this.dispose();
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      return;
    }

    this.motionHandler = (event: DeviceMotionEvent) => {
      if (!this.enabled) return;

      const now = Date.now();
      if (now - this.lastSampleAtMs < MOTION_THROTTLE_MS) {
        return;
      }
      this.lastSampleAtMs = now;

      const acc = event.accelerationIncludingGravity ?? event.acceleration;
      if (!acc) return;

      const gForce = computeGForce(acc.x ?? 0, acc.y ?? 0, acc.z ?? 0);
      const level = classifyImpactLevel(gForce, this.sensitivityG);

      if (level !== 'ringan') {
        onImpactSample?.(level);
      }

      if (
        level === 'keras' &&
        shouldTriggerFallImpact({
          gForce,
          sensitivityG: this.sensitivityG,
          lastTriggerAtMs: this.lastTriggerAtMs,
          nowMs: now,
        })
      ) {
        this.lastTriggerAtMs = now;
        onImpactDetected(level);
      }
    };

    window.addEventListener('devicemotion', this.motionHandler, {
      passive: true,
    });
  }

  dispose(): void {
    if (this.motionHandler && typeof window !== 'undefined') {
      window.removeEventListener('devicemotion', this.motionHandler);
      this.motionHandler = null;
    }
  }
}

export const fallDetectionService = new FallDetectionService();
