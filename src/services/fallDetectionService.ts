import {
  computeGForce,
  shouldTriggerFallImpact,
} from '../utils/circleHelpers';
import {
  classifyImpactLevel,
  type ImpactLevel,
} from '../utils/impactHelpers';
import { vibrate } from '../utils/sosFeedback';
import { nativeBridge } from './nativeBridge';

const MOTION_THROTTLE_MS = 120;

/** Jeda minimum antar getaran peringatan benturan sedang (milidetik). */
const SOFT_IMPACT_WARN_COOLDOWN_MS = 4000;

/** Batas usia benturan tertunda yang masih boleh melanjutkan SOS (milidetik). */
const PENDING_IMPACT_MAX_AGE_MS = 120_000;

interface DeviceMotionPermissionStatic {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export class FallDetectionService {
  private motionHandler: ((event: DeviceMotionEvent) => void) | null = null;
  private lastTriggerAtMs: number | null = null;
  private lastSoftWarnAtMs: number | null = null;
  private lastSampleAtMs = 0;
  private sensitivityG = 2.8;
  private enabled = true;

  /** Listener event `impact` dari plugin native iOS. */
  private nativeImpactRemoveListener: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;
  private iosNativeBridgeActive = false;

  configure(params: { enabled: boolean; sensitivityG: number }): void {
    this.enabled = params.enabled;
    this.sensitivityG = Math.min(4.5, Math.max(1.8, params.sensitivityG));

    // iOS: teruskan sensitivitas ke CMMotionManager agar deteksi benturan saat
    // aplikasi tertutup memakai nilai yang sama dengan UI.
    if (nativeBridge.isIosNative()) {
      void nativeBridge
        .setFallDetection({
          enabled: this.enabled,
          sensitivityG: this.sensitivityG,
        })
        .catch((error) => {
          console.warn(
            '[BantuWarga] Gagal menyinkronkan deteksi benturan iOS:',
            error,
          );
        });
    }
  }

  async requestMotionPermissionIfNeeded(): Promise<boolean> {
    // Deteksi benturan native (Android & iOS) tidak memerlukan izin gerak
    // berbasis Web API; plugin memakai sensor sistem + NSMotionUsageDescription.
    if (nativeBridge.isAvailable()) {
      return true;
    }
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

    // iOS: WebView tidak menerima `devicemotion` saat aplikasi di latar
    // belakang. Plugin native yang memantau akselerometer, lalu web menerima
    // event `impact` + memulihkan `pending_impact_at` saat aplikasi aktif.
    if (nativeBridge.isIosNative()) {
      this.startIosNativeListening(onImpactDetected);
      return;
    }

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

      // Getaran peringatan untuk benturan sedang, dengan cooldown agar tidak
      // bergetar terus-menerus selama guncangan berlangsung.
      if (
        level === 'sedang' &&
        (this.lastSoftWarnAtMs === null ||
          now - this.lastSoftWarnAtMs >= SOFT_IMPACT_WARN_COOLDOWN_MS)
      ) {
        this.lastSoftWarnAtMs = now;
        vibrate('warn');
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
        // Getaran pola benturan keras, lalu eskalasi ke hitung mundur SOS.
        vibrate('impact');
        onImpactDetected(level);
      }
    };

    window.addEventListener('devicemotion', this.motionHandler, {
      passive: true,
    });
  }

  /** Jalur iOS: event native + pemulihan benturan yang terjadi saat tertutup. */
  private startIosNativeListening(
    onImpactDetected: (level: ImpactLevel) => void,
  ): void {
    this.iosNativeBridgeActive = true;

    const handleNativeImpact = () => {
      if (!this.iosNativeBridgeActive) return;
      vibrate('impact');
      onImpactDetected('keras');
    };

    const consumePending = async () => {
      try {
        const pending = await nativeBridge.consumePendingImpact();
        if (
          pending.detected &&
          pending.ageMs >= 0 &&
          pending.ageMs < PENDING_IMPACT_MAX_AGE_MS
        ) {
          handleNativeImpact();
        }
      } catch (error) {
        console.warn(
          '[BantuWarga] Gagal memeriksa benturan tertunda iOS:',
          error,
        );
      }
    };

    void consumePending();

    void nativeBridge
      .addImpactListener(() => handleNativeImpact())
      .then((remove) => {
        if (!this.iosNativeBridgeActive) {
          remove?.();
          return;
        }
        this.nativeImpactRemoveListener = remove;
      })
      .catch((error) => {
        console.warn(
          '[BantuWarga] Gagal mendengarkan benturan native iOS:',
          error,
        );
      });

    // Saat aplikasi kembali aktif dari latar belakang, ambil benturan yang
    // tersimpan selama WebView ditangguhkan.
    if (typeof document !== 'undefined') {
      const handler = () => {
        if (document.visibilityState === 'visible') void consumePending();
      };
      document.addEventListener('visibilitychange', handler);
      this.visibilityHandler = handler;
    }
  }

  dispose(): void {
    if (this.motionHandler && typeof window !== 'undefined') {
      window.removeEventListener('devicemotion', this.motionHandler);
      this.motionHandler = null;
    }

    this.iosNativeBridgeActive = false;
    if (this.nativeImpactRemoveListener) {
      this.nativeImpactRemoveListener();
      this.nativeImpactRemoveListener = null;
    }
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }
}

export const fallDetectionService = new FallDetectionService();
