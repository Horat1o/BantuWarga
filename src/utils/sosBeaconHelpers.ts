import {
  COMMUNITY_ALERT_RADIUS_METERS,
  SosTriggerSource,
  type ActiveSosBeacon,
  type ActiveSosMedicalCard,
} from '../models/emergencyIncident';
import type { MedicalId } from '../models/medicalId';
import { stripSelfSuffix } from './circleHelpers';
import {
  calculateHaversineMeters,
  clampLatLng,
  clampString,
  sanitizeFirestoreId,
} from './firebaseHelpers';

export interface ActiveSosBeaconWithDistance extends ActiveSosBeacon {
  distanceMeters: number;
}

const ALERT_SOUND_MUTE_KEY = 'bantuwarga_alert_sound_muted_v1';

export function buildActiveSosMedicalCard(params: {
  fullName: string;
  medicalId: MedicalId;
}): ActiveSosMedicalCard {
  const cleanName =
    clampString(stripSelfSuffix(params.fullName) || 'Warga BantuWarga', 120) ||
    'Warga BantuWarga';
  return {
    fullName: cleanName,
    bloodType: clampString(params.medicalId.bloodType ?? '', 16),
    allergies: clampString(params.medicalId.allergies ?? '', 240),
    medicalConditions: clampString(params.medicalId.medicalConditions ?? '', 240),
    medications: clampString(params.medicalId.medications ?? '', 240),
    emergencyContactName: clampString(
      params.medicalId.emergencyContactName ?? '',
      120,
    ),
    emergencyContactPhone: clampString(
      params.medicalId.emergencyContactPhone ?? '',
      32,
    ),
    notes: clampString(params.medicalId.notes ?? '', 320),
  };
}

export function sanitizeActiveSosPayload(params: {
  sosId: string;
  victimUserId: string;
  latitude: number;
  longitude: number;
  source: SosTriggerSource;
  startedAtMs: number;
  expiresAtMs: number;
  medicalCard: ActiveSosMedicalCard | null;
}): {
  sosId: string;
  victimUserId: string;
  status: 'active';
  latitude: number;
  longitude: number;
  source: SosTriggerSource;
  startedAtMs: number;
  expiresAtMs: number;
  medicalCard: ActiveSosMedicalCard | null;
} {
  const coords = clampLatLng(params.latitude, params.longitude);
  const startedAtMs =
    Number.isFinite(params.startedAtMs) && params.startedAtMs > 0
      ? Math.floor(params.startedAtMs)
      : Date.now();
  const expiresAtMs = Math.max(
    startedAtMs,
    Number.isFinite(params.expiresAtMs)
      ? Math.floor(params.expiresAtMs)
      : startedAtMs + 30 * 60 * 1000,
  );

  const allowedSources: SosTriggerSource[] = [
    SosTriggerSource.inAppButton,
    SosTriggerSource.lockscreenAction,
    SosTriggerSource.fallDetector,
    SosTriggerSource.homescreenWidget,
  ];
  const source = allowedSources.includes(params.source)
    ? params.source
    : SosTriggerSource.inAppButton;

  return {
    sosId: sanitizeFirestoreId(params.sosId),
    victimUserId: sanitizeFirestoreId(params.victimUserId),
    status: 'active',
    latitude: coords.lat,
    longitude: coords.lng,
    source,
    startedAtMs,
    expiresAtMs,
    medicalCard: params.medicalCard,
  };
}

export function isSosBeaconActive(
  beacon: ActiveSosBeacon | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!beacon || beacon.status !== 'active') return false;
  return nowMs < beacon.expiresAtMs;
}

export function computeBeaconsWithDistance(
  beacons: ReadonlyArray<ActiveSosBeacon>,
  originLat: number,
  originLng: number,
  nowMs = Date.now(),
): ActiveSosBeaconWithDistance[] {
  return beacons
    .filter((b) => isSosBeaconActive(b, nowMs))
    .map((beacon) => ({
      ...beacon,
      distanceMeters: calculateHaversineMeters(
        originLat,
        originLng,
        beacon.latitude,
        beacon.longitude,
      ),
    }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function findNearbyActiveSosBeacons(params: {
  beacons: ReadonlyArray<ActiveSosBeacon>;
  originLat: number;
  originLng: number;
  selfUserId: string;
  radiusMeters?: number;
  nowMs?: number;
}): ActiveSosBeaconWithDistance[] {
  const radius = params.radiusMeters ?? COMMUNITY_ALERT_RADIUS_METERS;
  const nowMs = params.nowMs ?? Date.now();
  const withDistance = computeBeaconsWithDistance(
    params.beacons,
    params.originLat,
    params.originLng,
    nowMs,
  );

  return withDistance.filter((beacon) => {
    if (beacon.victimUserId === params.selfUserId) return false;
    return beacon.distanceMeters <= radius;
  });
}

export function formatRelativeElapsedTime(
  startedAtMs: number,
  nowMs = Date.now(),
): string {
  const diffSec = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  if (diffSec < 60) {
    return 'Baru saja';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin} mnt lalu`;
  }
  const diffHours = Math.floor(diffMin / 60);
  return `${diffHours} jam lalu`;
}

export function extractAndCleanSosDeepLink(locationLike: {
  pathname: string;
  search: string;
  hash: string;
}): {
  triggered: boolean;
  needsUrlCleanup: boolean;
  cleanedUrl: string;
} {
  const params = new URLSearchParams(locationLike.search);
  const hasSosParam = params.get('sos') === '1';
  const normalizedHash = locationLike.hash.toLowerCase();
  const hasSosHash = normalizedHash === '#sos';

  if (hasSosParam) {
    params.delete('sos');
  }

  const remainingSearch = params.toString();
  const cleanSearch = remainingSearch ? `?${remainingSearch}` : '';
  const cleanHash = hasSosHash ? '' : locationLike.hash;
  const cleanPath = locationLike.pathname || '/';

  return {
    triggered: hasSosParam || hasSosHash,
    needsUrlCleanup: hasSosParam || hasSosHash,
    cleanedUrl: `${cleanPath}${cleanSearch}${cleanHash}`,
  };
}

export function loadAlertSoundMuted(): boolean {
  try {
    return localStorage.getItem(ALERT_SOUND_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveAlertSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(ALERT_SOUND_MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Abaikan jika localStorage tidak tersedia.
  }
}

export function triggerEmergencyAlertFeedback(params?: {
  muted?: boolean;
  victimName?: string;
  distanceMeters?: number;
}): void {
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate([260, 120, 260, 120, 360]);
    }
  } catch {
    // Abaikan jika browser memblokir Vibration API.
  }

  if (!params?.muted) {
    try {
      if (typeof window !== 'undefined') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const now = ctx.currentTime;
          const freqs = [880, 1174.66, 880, 1174.66];
          freqs.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.16);
            gain.gain.setValueAtTime(0.001, now + idx * 0.16);
            gain.gain.exponentialRampToValueAtTime(0.15, now + idx * 0.16 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.14);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.16);
            osc.stop(now + idx * 0.16 + 0.15);
          });
          window.setTimeout(() => {
            void ctx.close().catch(() => {});
          }, 950);
        }
      }
    } catch {
      // Abaikan jika Web Audio autoplay dibatasi browser.
    }
  }

  try {
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      const distText =
        typeof params?.distanceMeters === 'number' &&
        Number.isFinite(params.distanceMeters)
          ? `${Math.max(1, Math.round(params.distanceMeters))} m`
          : 'sekitar 300 m';
      const title = `Warga Butuh Bantuan (${distText})`;
      const victimLabel = params?.victimName?.trim() || 'Warga BantuWarga';
      const body = `${victimLabel} memicu SOS di radius ${distText}. Ketuk untuk lihat Medical ID & rute lokasi.`;

      if (
        typeof navigator !== 'undefined' &&
        'serviceWorker' in navigator &&
        navigator.serviceWorker.ready
      ) {
        void navigator.serviceWorker.ready
          .then((reg) => {
            if (reg && typeof reg.showNotification === 'function') {
              return reg.showNotification(title, {
                body,
                tag: 'bantuwarga-sos-300m',
                requireInteraction: true,
              });
            }
            new Notification(title, { body, tag: 'bantuwarga-sos-300m' });
            return undefined;
          })
          .catch(() => {
            new Notification(title, { body, tag: 'bantuwarga-sos-300m' });
          });
      } else {
        new Notification(title, { body, tag: 'bantuwarga-sos-300m' });
      }
    }
  } catch {
    // Abaikan jika Notification API diblokir di lingkungan iFrame/webview.
  }
}
