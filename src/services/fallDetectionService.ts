export class FallDetectionService {
  private motionHandler: ((event: DeviceMotionEvent) => void) | null = null;
  private lastTriggerAtMs: number | null = null;
  private sensitivityG = 2.8;
  private enabled = true;

  configure(params: { enabled: boolean; sensitivityG: number }): void {
    this.enabled = params.enabled;
    this.sensitivityG = Math.min(4.5, Math.max(1.8, params.sensitivityG));
  }

  startListening(onImpactDetected: (measuredG: number) => void): void {
    this.dispose();
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      return;
    }

    this.motionHandler = (event: DeviceMotionEvent) => {
      if (!this.enabled) return;
      const acc = event.accelerationIncludingGravity ?? event.acceleration;
      if (!acc) return;

      const x = acc.x ?? 0;
      const y = acc.y ?? 0;
      const z = acc.z ?? 0;
      const totalAcceleration = Math.sqrt(x * x + y * y + z * z);
      const gForce = totalAcceleration / 9.80665;

      if (gForce >= this.sensitivityG) {
        const now = Date.now();
        const inCooldown =
          this.lastTriggerAtMs !== null && now - this.lastTriggerAtMs < 15000;
        if (!inCooldown) {
          this.lastTriggerAtMs = now;
          onImpactDetected(gForce);
        }
      }
    };

    window.addEventListener('devicemotion', this.motionHandler);
  }

  simulateImpactForTest(onImpactDetected: (measuredG: number) => void): void {
    onImpactDetected(this.sensitivityG + 0.6);
  }

  dispose(): void {
    if (this.motionHandler && typeof window !== 'undefined') {
      window.removeEventListener('devicemotion', this.motionHandler);
      this.motionHandler = null;
    }
  }
}

export const fallDetectionService = new FallDetectionService();
