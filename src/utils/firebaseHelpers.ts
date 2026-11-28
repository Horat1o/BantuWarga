import type { EmergencyIncident, SosTriggerSource } from '../models/emergencyIncident';
import type { MedicalId } from '../models/medicalId';
import type { MemberLocation } from '../models/memberLocation';
import type { SafetyPreferences, TrustedCircleGroup } from '../models/userProfile';
import type { EmergencyWhatsappContact } from './whatsappContacts';
import { MAX_EMERGENCY_WHATSAPP_CONTACTS } from './whatsappContacts';

export interface FirebaseRuntimeConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

export interface ResolvedFirebaseConfig {
  config: FirebaseRuntimeConfig | null;
  isConfigured: boolean;
  source: 'env' | 'bundled' | 'none';
}

export function resolveFirebaseConfig(params: {
  env: Record<string, string | boolean | undefined>;
  bundledConfig?: Partial<FirebaseRuntimeConfig> | null;
}): ResolvedFirebaseConfig {
  const { env, bundledConfig } = params;

  const str = (val: unknown): string => {
    if (typeof val !== 'string') return '';
    let cleaned = val.trim();
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'"))
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    return cleaned;
  };

  const envApiKey = str(env.VITE_FIREBASE_API_KEY);
  const envAuthDomain = str(env.VITE_FIREBASE_AUTH_DOMAIN);
  const envProjectId = str(env.VITE_FIREBASE_PROJECT_ID);
  const envAppId = str(env.VITE_FIREBASE_APP_ID);
  const envDbId = str(env.VITE_FIREBASE_DATABASE_ID);
  const envBucket = str(env.VITE_FIREBASE_STORAGE_BUCKET);
  const envSender = str(env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  const envMeasurement = str(env.VITE_FIREBASE_MEASUREMENT_ID);

  const hasFullEnv =
    envApiKey.length > 0 &&
    envAuthDomain.length > 0 &&
    envProjectId.length > 0 &&
    envAppId.length > 0;

  const envProject = envProjectId;
  const bundledProject = str(bundledConfig?.projectId);
  const sameProject =
    !envProject || !bundledProject || envProject === bundledProject;

  const rawDbId =
    envDbId || (sameProject ? str(bundledConfig?.firestoreDatabaseId) : '');
  const normalizedDbId =
    rawDbId && rawDbId.toLowerCase() !== '(default)' ? rawDbId : undefined;

  const merged: FirebaseRuntimeConfig = {
    apiKey: envApiKey || (sameProject ? str(bundledConfig?.apiKey) : ''),
    authDomain:
      envAuthDomain || (sameProject ? str(bundledConfig?.authDomain) : ''),
    projectId: envProject || bundledProject,
    appId: envAppId || (sameProject ? str(bundledConfig?.appId) : ''),
    firestoreDatabaseId: normalizedDbId,
    storageBucket:
      envBucket || (sameProject ? str(bundledConfig?.storageBucket) : '') || undefined,
    messagingSenderId:
      envSender ||
      (sameProject ? str(bundledConfig?.messagingSenderId) : '') ||
      undefined,
    measurementId:
      envMeasurement ||
      (sameProject ? str(bundledConfig?.measurementId) : '') ||
      undefined,
  };

  const isPlaceholder =
    merged.projectId === 'remixed-project-id' ||
    merged.apiKey === 'YOUR_API_KEY' ||
    merged.apiKey.startsWith('demo-');

  const valid =
    !isPlaceholder &&
    merged.apiKey.length > 0 &&
    merged.authDomain.length > 0 &&
    merged.projectId.length > 0 &&
    merged.appId.length > 0;

  if (!valid) {
    return { config: null, isConfigured: false, source: 'none' };
  }

  return {
    config: merged,
    isConfigured: true,
    source: hasFullEnv ? 'env' : 'bundled',
  };
}

export const REQUIRED_FIREBASE_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export const OPTIONAL_FIREBASE_ENV_KEYS = [
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_MEASUREMENT_ID',
  'VITE_FIREBASE_DATABASE_ID',
] as const;

export function inspectFirebaseEnvKeys(
  env: Record<string, string | boolean | undefined>,
): {
  missingRequired: string[];
  emptyOptional: string[];
} {
  const isEmpty = (key: string): boolean => {
    const raw = env[key];
    if (typeof raw !== 'string') return true;
    const trimmed = raw.trim().replace(/^["']|["']$/g, '').trim();
    return trimmed.length === 0;
  };

  return {
    missingRequired: REQUIRED_FIREBASE_ENV_KEYS.filter(isEmpty),
    emptyOptional: OPTIONAL_FIREBASE_ENV_KEYS.filter(isEmpty),
  };
}

export function buildFirestoreSettings(isBrowser: boolean): {
  experimentalForceLongPolling?: boolean;
  ignoreUndefinedProperties: boolean;
} {
  if (isBrowser) {
    return {
      experimentalForceLongPolling: true,
      ignoreUndefinedProperties: true,
    };
  }
  return {
    ignoreUndefinedProperties: true,
  };
}

export function isFirestoreOfflineError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    if (typeof error === 'string') {
      const lower = error.toLowerCase();
      return (
        lower.includes('client is offline') ||
        lower.includes('could not reach cloud firestore') ||
        lower.includes('unavailable')
      );
    }
    return false;
  }

  const code =
    'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : 'message' in error &&
          typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message.toLowerCase()
        : '';

  if (code === 'permission-denied' || message.includes('insufficient permissions')) {
    return false;
  }

  return (
    code === 'unavailable' ||
    code === 'firestore/unavailable' ||
    message.includes('client is offline') ||
    message.includes('could not reach cloud firestore') ||
    message.includes('backend didn\'t respond') ||
    message.includes('network error')
  );
}

export function clampString(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return trimmed.slice(0, maxLength);
}

export function sanitizeFirestoreId(raw: string, fallback = 'id-01'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeInviteCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
}

export function generateCircleInviteCode(seedRandom = Math.random): string {
  const digits = Math.floor(1000 + seedRandom() * 9000);
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const c1 = letters[Math.floor(seedRandom() * letters.length)] ?? 'K';
  const c2 = letters[Math.floor(seedRandom() * letters.length)] ?? 'W';
  return `BW-${digits}${c1}${c2}`;
}

export function clampLatLng(lat: number, lng: number): { lat: number; lng: number } {
  const safeLat = Number.isFinite(lat) ? Math.max(-90, Math.min(90, lat)) : -6.2;
  const safeLng = Number.isFinite(lng) ? Math.max(-180, Math.min(180, lng)) : 106.8166;
  return { lat: safeLat, lng: safeLng };
}

export function sanitizeMedicalIdForFirestore(medicalId: MedicalId): MedicalId {
  return {
    bloodType: clampString(medicalId.bloodType ?? '', 16),
    allergies: clampString(medicalId.allergies ?? '', 240),
    medicalConditions: clampString(medicalId.medicalConditions ?? '', 240),
    medications: clampString(medicalId.medications ?? '', 240),
    emergencyContactName: clampString(medicalId.emergencyContactName ?? '', 120),
    emergencyContactPhone: clampString(medicalId.emergencyContactPhone ?? '', 32),
    notes: clampString(medicalId.notes ?? '', 320),
  };
}

export function sanitizePreferencesForFirestore(
  prefs: SafetyPreferences,
): SafetyPreferences {
  const sensitivity = Number.isFinite(prefs.fallSensitivityG)
    ? Math.max(1.0, Math.min(8.0, prefs.fallSensitivityG))
    : 2.8;
  const limit = Number.isFinite(prefs.dailySosQuotaLimit)
    ? Math.max(1, Math.min(50, Math.floor(prefs.dailySosQuotaLimit)))
    : 3;
  const count = Number.isFinite(prefs.sosTriggeredToday)
    ? Math.max(0, Math.min(100, Math.floor(prefs.sosTriggeredToday)))
    : 0;
  return {
    shareLocation24x7: Boolean(prefs.shareLocation24x7),
    optInCommunity300mAlert: Boolean(prefs.optInCommunity300mAlert),
    shareMedicalIdWithResponders: Boolean(prefs.shareMedicalIdWithResponders),
    fallDetectionEnabled: Boolean(prefs.fallDetectionEnabled),
    fallSensitivityG: sensitivity,
    enforceDailySosQuota: Boolean(prefs.enforceDailySosQuota),
    dailySosQuotaLimit: limit,
    sosTriggeredToday: count,
    customEmergencyMessage: clampString(
      prefs.customEmergencyMessage ?? '',
      500,
    ),
  };
}

export function sanitizeCirclesForFirestore(
  circles: TrustedCircleGroup[],
): TrustedCircleGroup[] {
  return circles.slice(0, 20).map((c) => ({
    circleId: sanitizeFirestoreId(c.circleId),
    name: clampString(c.name || 'Circle', 80) || 'Circle',
    inviteCode: sanitizeInviteCode(c.inviteCode) || 'BW-0000',
  }));
}

export function sanitizeWhatsappContactsForFirestore(
  contacts: EmergencyWhatsappContact[],
): EmergencyWhatsappContact[] {
  return contacts.slice(0, MAX_EMERGENCY_WHATSAPP_CONTACTS).map((c) => ({
    id: sanitizeFirestoreId(c.id),
    name: clampString(c.name || 'Kontak Darurat', 120) || 'Kontak Darurat',
    relation: clampString(c.relation || 'Keluarga', 60) || 'Keluarga',
    phoneNumber: clampString(c.phoneNumber, 32),
    createdAt: clampString(c.createdAt || new Date().toISOString(), 64),
  }));
}

export function sanitizeAvatarPathForFirestore(
  avatarPath: string | undefined | null,
): string | null {
  if (!avatarPath) return null;
  const trimmed = avatarPath.trim();
  if (trimmed === '' || trimmed.length > 65536) return null;
  return trimmed;
}

export function sanitizeMemberLocationPayload(params: {
  location: MemberLocation;
  circleMemberIds: string[];
}): {
  userId: string;
  circleId: string;
  circleMemberIds: string[];
  displayName: string;
  roleLabel: string;
  areaLabel: string;
  avatarPath: string | null;
  avatarColorHex: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  speedMps: number;
  batteryLevel: number | null;
  isCharging: boolean;
  isSharingEnabled: boolean;
  isEmergency: boolean;
} {
  const { location, circleMemberIds } = params;
  const coords = clampLatLng(location.latitude, location.longitude);
  const boundedMembers = Array.from(
    new Set([location.userId, ...circleMemberIds]),
  )
    .map((id) => sanitizeFirestoreId(id))
    .slice(0, 25);

  const safeAccuracy = Number.isFinite(location.accuracy)
    ? Math.max(0, Math.min(100000, location.accuracy))
    : 10;
  const safeSpeed = Number.isFinite(location.speedMps)
    ? Math.max(0, Math.min(500, location.speedMps))
    : 0;
  const safeBattery =
    location.batteryLevel === null || !Number.isFinite(location.batteryLevel)
      ? null
      : Math.max(0, Math.min(100, Math.round(location.batteryLevel)));

  const color = clampString(location.avatarColorHex || '#0F172A', 16);

  return {
    userId: sanitizeFirestoreId(location.userId),
    circleId: sanitizeFirestoreId(location.groupId),
    circleMemberIds: boundedMembers,
    displayName: clampString(location.name || 'Anggota Circle', 120) || 'Anggota Circle',
    roleLabel: clampString(location.roleLabel || 'Anggota Circle', 60),
    areaLabel: clampString(location.areaLabel || 'Lokasi Aktif', 140),
    avatarPath: sanitizeAvatarPathForFirestore(location.avatarPath),
    avatarColorHex: color.length >= 4 ? color : '#0F172A',
    latitude: coords.lat,
    longitude: coords.lng,
    accuracy: safeAccuracy,
    speedMps: safeSpeed,
    batteryLevel: safeBattery,
    isCharging: Boolean(location.isCharging),
    isSharingEnabled: Boolean(location.isSharingEnabled),
    isEmergency: Boolean(location.isEmergency),
  };
}

export function sanitizeIncidentPayload(params: {
  incident: EmergencyIncident;
  circleMemberIds: string[];
  medicalSummary?: string | null;
}) {
  const { incident, circleMemberIds, medicalSummary } = params;
  const coords = clampLatLng(incident.latitude, incident.longitude);
  const boundedMembers = Array.from(
    new Set([incident.victimUserId, ...circleMemberIds]),
  )
    .map((id) => sanitizeFirestoreId(id))
    .slice(0, 25);

  const startedAtMs = Date.parse(incident.startedAt) || Date.now();
  const expiresAtMs = Math.max(
    startedAtMs,
    Date.parse(incident.expiresAt) || startedAtMs + 30 * 60 * 1000,
  );

  const allowedSources: SosTriggerSource[] = [
    'inAppButton' as SosTriggerSource,
    'lockscreenAction' as SosTriggerSource,
    'fallDetector' as SosTriggerSource,
    'homescreenWidget' as SosTriggerSource,
  ];
  const source = allowedSources.includes(incident.source)
    ? incident.source
    : ('inAppButton' as SosTriggerSource);

  return {
    incidentId: sanitizeFirestoreId(incident.incidentId),
    circleId: sanitizeFirestoreId(incident.circleId),
    circleMemberIds: boundedMembers,
    victimUserId: sanitizeFirestoreId(incident.victimUserId),
    victimName: clampString(incident.victimName || 'Pengguna BantuWarga', 120) || 'Pengguna BantuWarga',
    latitude: coords.lat,
    longitude: coords.lng,
    source,
    status: incident.isResolved ? ('resolved' as const) : ('active' as const),
    startedAtMs,
    expiresAtMs,
    medicalSummary: medicalSummary ? clampString(medicalSummary, 1200) : null,
  };
}

export type GeolocationErrorKind =
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'unsupported';

export interface ClassifiedGeolocationError {
  kind: GeolocationErrorKind;
  title: string;
  message: string;
}

export function classifyGeolocationError(
  err: { code?: number; message?: string } | null | undefined,
): ClassifiedGeolocationError {
  if (!err) {
    return {
      kind: 'unavailable',
      title: 'Lokasi GPS tidak tersedia',
      message:
        'Tidak dapat membaca koordinat perangkat saat ini. Pastikan GPS aktif lalu coba lagi.',
    };
  }

  if (err.code === 1) {
    return {
      kind: 'denied',
      title: 'Izin lokasi GPS ditolak',
      message:
        'Aktifkan izin lokasi di pengaturan browser/HP Anda agar posisi real-time Anda terbaca pada peta Circle & pesan SOS.',
    };
  }

  if (err.code === 3) {
    return {
      kind: 'timeout',
      title: 'Sinyal GPS lambat (timeout)',
      message:
        'Perangkat membutuhkan waktu terlalu lama untuk mengunci sinyal GPS. Coba pindah ke area terbuka atau tekan Muat Ulang GPS.',
    };
  }

  return {
    kind: 'unavailable',
    title: 'Lokasi GPS tidak tersedia',
    message:
      err.message?.trim() ||
      'Layanan lokasi perangkat sedang mati atau tidak dapat diakses.',
  };
}

export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
